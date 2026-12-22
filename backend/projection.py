"""Write-through blockchain-to-SQL projection & role-scoped query service."""
import json
import logging
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import chain
from common import (
    PARTICIPANT_ADDRESSES,
    ROLE_LABELS,
    STATE_LABELS,
    _resolve_category_id,
    _resolve_crop_icon,
    format_local_timestamp,
    iso_utc,
    normalize_role,
)
from db import INITIAL_BUYER_PAISE, get_connection

logger = logging.getLogger("agrichain.projection")

STATE_ORDER = {
    "REGISTERED": 0,
    "CREATED": 0,
    "IN_TRANSIT": 1,
    "IN_STORAGE": 2,
    "AT_RETAIL": 3,
    "SOLD": 4,
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")


def _default_shelf_life(conn, crop_name: str) -> int:
    row = conn.execute(
        "SELECT shelf_life_days FROM policy WHERE lower(crop_name) = lower(?)",
        (crop_name.strip(),),
    ).fetchone()
    if row and row["shelf_life_days"]:
        return int(row["shelf_life_days"])
    cn = crop_name.lower()
    if "strawberr" in cn:
        return 3
    if "banana" in cn:
        return 5
    if "tomato" in cn:
        return 6
    if "mango" in cn:
        return 8
    if "apple" in cn:
        return 14
    if "potato" in cn:
        return 21
    if "wheat" in cn or "turmeric" in cn or "rice" in cn:
        return 90
    return 7


def sync_wallets_from_chain(conn=None) -> Dict[str, int]:
    balances = chain.get_onchain_role_balances()
    if not balances:
        return {}
    own_conn = conn is None
    if own_conn:
        conn = get_connection()
    try:
        for rk, bal in balances.items():
            conn.execute(
                """
                UPDATE role_wallets
                SET balance_paise = ?, address = ?, updated_at = datetime('now')
                WHERE role = ?
                """,
                (int(bal), PARTICIPANT_ADDRESSES[rk], rk),
            )
        if own_conn:
            conn.commit()
        return balances
    finally:
        if own_conn:
            conn.close()


def create_batch_onchain(
    batch_id: str,
    crop_name: str,
    origin_farm: str,
    harvest_date: str,
    quantity_kg: float,
    price_paise: int,
    category: Optional[str] = None,
    shelf_life_days: Optional[int] = None,
) -> Dict[str, Any]:
    """Register batch on ProductRegistry + initialize CustodyTransfer on-chain, then project to SQLite."""
    cat = _resolve_category_id(crop_name, category or "")
    farmer_addr = PARTICIPANT_ADDRESSES["farmer"]

    tx_bundle = chain.register_batch(
        batch_id=batch_id,
        crop_name=crop_name,
        origin_farm=origin_farm,
        harvest_date=harvest_date,
        quantity_kg=quantity_kg,
        base_price_paise=price_paise,
        farmer_address=farmer_addr,
    )

    tx_hash = tx_bundle["tx_hash"]
    block_num = tx_bundle.get("block_number")
    gas_used = tx_bundle.get("gas_used", 0)
    now_str = _now_iso()

    conn = get_connection()
    try:
        if conn.execute("SELECT 1 FROM batches WHERE batch_id = ?", (batch_id,)).fetchone():
            raise ValueError(f"Batch {batch_id} already exists")

        shelf = shelf_life_days or _default_shelf_life(conn, crop_name)
        expires_dt = (datetime.now(timezone.utc) + timedelta(days=shelf)).strftime("%Y-%m-%d %H:%M:%S")

        conn.execute(
            """
            INSERT INTO batches (
                batch_id, crop_name, category, origin_farm, harvest_date, quantity_kg,
                farmer_name, farmer_base_price_paise, active_price_paise, current_state,
                current_holder_role, current_holder_address, shelf_life_days, expires_at,
                created_tx_hash, created_block_number, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, 'Farmer', ?, ?, 'REGISTERED', 'farmer', ?, ?, ?, ?, ?, ?)
            """,
            (
                batch_id, crop_name, cat, origin_farm, harvest_date, float(quantity_kg),
                int(price_paise), int(price_paise), farmer_addr, shelf, expires_dt,
                tx_hash, block_num, now_str,
            ),
        )

        conn.execute(
            """
            INSERT INTO custody_events (
                batch_id, from_role, to_role, from_holder, to_holder, from_address, to_address,
                state, price_paise, asking_price_paise, tx_hash, block_number, gas_used, occurred_at
            ) VALUES (?, NULL, 'farmer', NULL, 'Farmer', NULL, ?, 'REGISTERED', 0, ?, ?, ?, ?, ?)
            """,
            (batch_id, farmer_addr, int(price_paise), tx_hash, block_num, gas_used, now_str),
        )

        conn.execute(
            """
            INSERT INTO wallet_transactions (
                batch_id, tx_hash, block_number, gas_used, event_type, actor_role,
                buyer_role, seller_role, buyer_address, seller_address, amount_paise,
                stage, remark, contract_name, function_name, params_json, occurred_at
            ) VALUES (?, ?, ?, ?, 'BATCH_REGISTERED', 'farmer', NULL, 'farmer', NULL, ?, 0,
                      'REGISTERED', ?, 'ProductRegistry', 'registerBatchWithDetails', ?, ?)
            """,
            (
                batch_id, tx_hash, block_num, gas_used, farmer_addr,
                f"Created {crop_name} ({quantity_kg:.0f} kg) at asking price ₹{price_paise / 100:.2f}",
                json.dumps({"batchId": batch_id, "cropName": crop_name, "quantityKg": quantity_kg, "basePricePaise": price_paise}),
                now_str,
            ),
        )
        conn.commit()
    finally:
        conn.close()

    return {
        "batch_id": batch_id,
        "crop_name": crop_name,
        "category": cat,
        "origin_farm": origin_farm,
        "harvest_date": harvest_date,
        "quantity_kg": float(quantity_kg),
        "farmer_base_price_paise": int(price_paise),
        "active_price_paise": int(price_paise),
        "tx_hash": tx_hash,
        "block_number": block_num,
        "gas_used": gas_used,
    }


def transfer_custody_onchain(
    batch_id: str,
    to_role: str,
    new_state: str,
    next_asking_price_paise: int = 0,
    actor_role: Optional[str] = None,
) -> Dict[str, Any]:
    """Execute on-chain CustodyTransfer + INRWalletLedger settlement and update SQL projection."""
    norm_to = normalize_role(to_role)
    target_state = new_state.upper().strip()
    if target_state == "CREATED":
        target_state = "REGISTERED"
    if target_state not in STATE_ORDER:
        raise ValueError(f"Unsupported custody state: {new_state}")

    conn = get_connection()
    try:
        batch = conn.execute("SELECT * FROM batches WHERE batch_id = ?", (batch_id,)).fetchone()
        if not batch:
            raise LookupError(f"Batch {batch_id} not found")

        curr_state = batch["current_state"]
        if STATE_ORDER[target_state] <= STATE_ORDER.get(curr_state, 0):
            raise ValueError(f"Cannot transition batch {batch_id} from {curr_state} to {target_state}")

        from_role = batch["current_holder_role"]
        from_holder = ROLE_LABELS.get(from_role, from_role)
        to_holder = ROLE_LABELS.get(norm_to, norm_to)
        to_addr = PARTICIPANT_ADDRESSES[norm_to]
    finally:
        conn.close()

    tx_bundle = chain.transfer_custody(
        batch_id=batch_id,
        to_role=norm_to,
        new_state=target_state,
        next_asking_price_paise=int(next_asking_price_paise or 0),
        to_address=to_addr,
        signer_role=actor_role or norm_to,
    )

    tx_hash = tx_bundle["tx_hash"]
    block_num = tx_bundle.get("block_number")
    gas_used = tx_bundle.get("gas_used", 0)
    settled_paise = int(tx_bundle.get("settled_paise", 0))
    asking_paise = int(tx_bundle.get("asking_price_paise", next_asking_price_paise or 0))
    buyer_after = tx_bundle.get("buyer_balance_after_paise")
    seller_after = tx_bundle.get("seller_balance_after_paise")
    now_str = _now_iso()

    conn = get_connection()
    try:
        batch = conn.execute("SELECT * FROM batches WHERE batch_id = ?", (batch_id,)).fetchone()
        shelf = int(batch["shelf_life_days"] or 7)
        intake_at = batch["intake_at"]
        expires_at = batch["expires_at"]
        if target_state == "IN_STORAGE" and not intake_at:
            intake_at = now_str
            expires_at = (datetime.now(timezone.utc) + timedelta(days=shelf)).strftime("%Y-%m-%d %H:%M:%S")

        conn.execute(
            """
            UPDATE batches
            SET current_state = ?, current_holder_role = ?, current_holder_address = ?,
                active_price_paise = ?, intake_at = ?, expires_at = ?
            WHERE batch_id = ?
            """,
            (target_state, norm_to, to_addr, asking_paise, intake_at, expires_at, batch_id),
        )

        conn.execute(
            """
            INSERT INTO custody_events (
                batch_id, from_role, to_role, from_holder, to_holder, from_address, to_address,
                state, price_paise, asking_price_paise, tx_hash, block_number, gas_used, occurred_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                batch_id, from_role, norm_to, from_holder, to_holder,
                PARTICIPANT_ADDRESSES.get(from_role), to_addr,
                target_state, settled_paise, asking_paise, tx_hash, block_num, gas_used, now_str,
            ),
        )

        if settled_paise > 0 and from_role != norm_to:
            if buyer_after is not None:
                conn.execute(
                    """
                    UPDATE role_wallets
                    SET balance_paise = ?, total_debited_paise = total_debited_paise + ?, updated_at = datetime('now')
                    WHERE role = ?
                    """,
                    (buyer_after, settled_paise, norm_to),
                )
            else:
                conn.execute(
                    """
                    UPDATE role_wallets
                    SET balance_paise = balance_paise - ?, total_debited_paise = total_debited_paise + ?, updated_at = datetime('now')
                    WHERE role = ?
                    """,
                    (settled_paise, settled_paise, norm_to),
                )

            if seller_after is not None:
                conn.execute(
                    """
                    UPDATE role_wallets
                    SET balance_paise = ?, total_credited_paise = total_credited_paise + ?, updated_at = datetime('now')
                    WHERE role = ?
                    """,
                    (seller_after, settled_paise, from_role),
                )
            else:
                conn.execute(
                    """
                    UPDATE role_wallets
                    SET balance_paise = balance_paise + ?, total_credited_paise = total_credited_paise + ?, updated_at = datetime('now')
                    WHERE role = ?
                    """,
                    (settled_paise, settled_paise, from_role),
                )

        ev_type = "WALLET_SETTLED" if (settled_paise > 0 and from_role != norm_to) else "CUSTODY_TRANSFER"
        remark = (
            f"Settled ₹{settled_paise / 100:,.2f} from {to_holder} to {from_holder} ({target_state})"
            if settled_paise > 0 and from_role != norm_to
            else f"Updated batch state to {target_state} (Retail price ₹{asking_paise / 100:,.2f})"
        )
        conn.execute(
            """
            INSERT INTO wallet_transactions (
                batch_id, tx_hash, block_number, gas_used, event_type, actor_role,
                buyer_role, seller_role, buyer_address, seller_address, amount_paise,
                buyer_balance_after_paise, seller_balance_after_paise, stage, remark,
                contract_name, function_name, params_json, occurred_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CustodyTransfer', 'transferCustody', ?, ?)
            """,
            (
                batch_id, tx_hash, block_num, gas_used, ev_type, actor_role or norm_to,
                norm_to if settled_paise > 0 else None,
                from_role if settled_paise > 0 else None,
                to_addr, PARTICIPANT_ADDRESSES.get(from_role), settled_paise,
                buyer_after, seller_after, target_state, remark,
                json.dumps({
                    "batchId": batch_id,
                    "to": to_addr,
                    "newState": target_state,
                    "settledPaise": settled_paise,
                    "nextAskingPricePaise": asking_paise,
                }),
                now_str,
            ),
        )
        conn.commit()
    finally:
        conn.close()

    return {
        "batch_id": batch_id,
        "from_role": from_role,
        "to_role": norm_to,
        "from_holder": from_holder,
        "to_holder": to_holder,
        "state": target_state,
        "settled_paise": settled_paise,
        "active_price_paise": asking_paise,
        "tx_hash": tx_hash,
        "block_number": block_num,
        "gas_used": gas_used,
        "buyer_balance_after_paise": buyer_after,
        "seller_balance_after_paise": seller_after,
    }


def report_spoilage_onchain(
    batch_id: str,
    reporter_role: str,
    deduction_bps: int,
    remark: str,
) -> Dict[str, Any]:
    """Record on-chain spoilage remark, automatically degrade price, and update projection."""
    norm_role = normalize_role(reporter_role)
    if norm_role not in ("logistics", "darkstore", "consumer", "admin"):
        raise ValueError(f"Role {reporter_role} cannot report downstream spoilage")

    conn = get_connection()
    try:
        batch = conn.execute("SELECT * FROM batches WHERE batch_id = ?", (batch_id,)).fetchone()
        if not batch:
            raise LookupError(f"Batch {batch_id} not found")
        if batch["current_state"] == "REGISTERED":
            raise ValueError("Cannot report downstream spoilage before batch is dispatched")
    finally:
        conn.close()

    tx_bundle = chain.report_spoilage(
        batch_id=batch_id,
        reporter_role=norm_role,
        deduction_bps=int(deduction_bps),
        remark=remark.strip(),
    )

    tx_hash = tx_bundle["tx_hash"]
    block_num = tx_bundle.get("block_number")
    gas_used = tx_bundle.get("gas_used", 0)
    price_before = int(tx_bundle.get("price_before_paise", 0))
    price_after = int(tx_bundle.get("price_after_paise", 0))
    deduction_paise = int(tx_bundle.get("deduction_paise", 0))
    stage = tx_bundle.get("stage", "IN_TRANSIT")
    reporter_addr = PARTICIPANT_ADDRESSES[norm_role]
    now_str = _now_iso()

    conn = get_connection()
    try:
        conn.execute(
            """
            UPDATE batches
            SET active_price_paise = ?, is_spoiled = 1,
                total_spoilage_deduction_paise = total_spoilage_deduction_paise + ?
            WHERE batch_id = ?
            """,
            (price_after, deduction_paise, batch_id),
        )

        conn.execute(
            """
            INSERT INTO spoilage_reports (
                batch_id, reporter_role, reporter_address, stage, deduction_bps,
                price_before_paise, price_after_paise, deduction_paise, remark,
                tx_hash, block_number, gas_used, reported_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                batch_id, norm_role, reporter_addr, stage, int(deduction_bps),
                price_before, price_after, deduction_paise, remark.strip(),
                tx_hash, block_num, gas_used, now_str,
            ),
        )

        conn.execute(
            """
            INSERT INTO wallet_transactions (
                batch_id, tx_hash, block_number, gas_used, event_type, actor_role,
                amount_paise, stage, remark, contract_name, function_name, params_json, occurred_at
            ) VALUES (?, ?, ?, ?, 'SPOILAGE_REPORTED', ?, ?, ?, ?, 'CustodyTransfer', 'reportSpoilage', ?, ?)
            """,
            (
                batch_id, tx_hash, block_num, gas_used, norm_role, deduction_paise, stage,
                f"[{ROLE_LABELS[norm_role]}] {remark.strip()} (-{deduction_bps / 100:.1f}% / -₹{deduction_paise / 100:,.2f})",
                json.dumps({
                    "batchId": batch_id,
                    "deductionBps": deduction_bps,
                    "priceBeforePaise": price_before,
                    "priceAfterPaise": price_after,
                    "remark": remark.strip(),
                }),
                now_str,
            ),
        )
        conn.commit()
    finally:
        conn.close()

    return {
        "batch_id": batch_id,
        "reporter_role": norm_role,
        "reporter_label": ROLE_LABELS[norm_role],
        "stage": stage,
        "deduction_bps": int(deduction_bps),
        "price_before_paise": price_before,
        "price_after_paise": price_after,
        "deduction_paise": deduction_paise,
        "remark": remark.strip(),
        "tx_hash": tx_hash,
        "block_number": block_num,
        "gas_used": gas_used,
    }


def fund_wallet_onchain(role: str, amount_paise: int) -> Dict[str, Any]:
    norm = normalize_role(role)
    tx_bundle = chain.fund_role_wallet(norm, amount_paise)
    conn = get_connection()
    try:
        balances = sync_wallets_from_chain(conn)
        new_bal = balances.get(norm)
        if new_bal is None:
            row = conn.execute("SELECT balance_paise FROM role_wallets WHERE role = ?", (norm,)).fetchone()
            new_bal = int(row["balance_paise"]) + amount_paise if row else amount_paise
            conn.execute("UPDATE role_wallets SET balance_paise = ? WHERE role = ?", (new_bal, norm))

        conn.execute(
            """
            INSERT INTO wallet_transactions (
                batch_id, tx_hash, block_number, gas_used, event_type, actor_role,
                buyer_role, amount_paise, buyer_balance_after_paise, stage, remark,
                contract_name, function_name, params_json, occurred_at
            ) VALUES (NULL, ?, ?, ?, 'WALLET_FUNDED', 'admin', ?, ?, ?, 'ADMIN', ?,
                      'INRWalletLedger', 'fundWallet', ?, ?)
            """,
            (
                tx_bundle["tx_hash"], tx_bundle.get("block_number"), tx_bundle.get("gas_used", 0),
                norm, amount_paise, new_bal,
                f"Funded {ROLE_LABELS[norm]} wallet with ₹{amount_paise / 100:,.2f}",
                json.dumps({"role": norm, "amountPaise": amount_paise}),
                _now_iso(),
            ),
        )
        conn.commit()
    finally:
        conn.close()

    return {"role": norm, "amount_paise": amount_paise, "new_balance_paise": new_bal, "tx_hash": tx_bundle["tx_hash"]}


# ==============================================================================
# FAST INDEXED QUERY PROJECTIONS (< 50ms)
# ==============================================================================
def _compute_price_trail(batch_row, events: List[Any], spoilage_rows: List[Any], viewer_role: str = "farmer") -> Dict[str, Any]:
    """Build role-scoped price transparency waterfall in integer paise."""
    norm_viewer = normalize_role(viewer_role)
    qty_kg = max(1.0, float(batch_row["quantity_kg"] or 500.0))

    farmer_ask = int(batch_row["farmer_base_price_paise"] or 0)
    farmer_settled = None
    logistics_settled = None
    darkstore_retail_ask = None
    consumer_paid = None

    for ev in events:
        st = ev["state"]
        settled = int(ev["price_paise"] or 0)
        asking = int(ev["asking_price_paise"] or 0)
        if st == "REGISTERED" and asking > 0:
            farmer_ask = asking
        elif st == "IN_TRANSIT":
            if settled > 0:
                farmer_settled = settled
        elif st == "IN_STORAGE":
            if settled > 0:
                logistics_settled = settled
            if asking > 0:
                darkstore_retail_ask = asking
        elif st == "AT_RETAIL":
            if asking > 0:
                darkstore_retail_ask = asking
        elif st == "SOLD":
            if settled > 0:
                consumer_paid = settled

    # Effective prices for Farmer/Admin full waterfall
    f_earn = farmer_settled if farmer_settled is not None else farmer_ask
    l_sell = logistics_settled
    d_sell = consumer_paid if consumer_paid is not None else darkstore_retail_ask
    c_pay = consumer_paid

    denom = c_pay or d_sell or l_sell or f_earn or 0
    farmer_share_pct = round((f_earn * 100.0) / denom, 1) if (denom > 0 and f_earn) else None
    total_spoilage_paise = int(batch_row["total_spoilage_deduction_paise"] or 0)

    def rate(paise_val):
        return None if paise_val is None else round((paise_val / 100.0) / qty_kg, 2)

    base_trail = {
        "batchQtyKg": round(qty_kg, 2),
        "farmerPricePaise": f_earn,
        "farmerRate": rate(f_earn),
        "farmerSharePct": farmer_share_pct if c_pay else None,
        "totalSpoilageDeductionPaise": total_spoilage_paise,
        "activePricePaise": int(batch_row["active_price_paise"] or 0),
        "consumerPricePaise": c_pay,
        "consumerRate": rate(c_pay),
        "scope": norm_viewer,
    }

    if norm_viewer in ("farmer", "admin"):
        l_margin = (l_sell - f_earn) if (l_sell is not None and f_earn is not None) else None
        d_margin = (d_sell - l_sell) if (d_sell is not None and l_sell is not None) else None
        base_trail.update({
            "logisticsPricePaise": l_sell,
            "logisticsRate": rate(l_sell),
            "logisticsMarginPaise": l_margin,
            "darkstorePricePaise": d_sell,
            "darkstoreRate": rate(d_sell),
            "darkstoreMarginPaise": d_margin,
            "retailPricePaise": c_pay or d_sell,
            "retailRate": rate(c_pay or d_sell),
            "farmerSharePct": farmer_share_pct,
        })
    elif norm_viewer == "logistics":
        l_margin = (l_sell - f_earn) if (l_sell is not None and f_earn is not None) else None
        base_trail.update({
            "procurementCostPaise": farmer_settled,
            "logisticsPricePaise": l_sell,
            "logisticsRate": rate(l_sell),
            "logisticsMarginPaise": l_margin,
            "consumerPricePaise": None,
            "consumerRate": None,
            "farmerSharePct": None,
        })
    elif norm_viewer == "darkstore":
        d_margin = (d_sell - l_sell) if (d_sell is not None and l_sell is not None) else None
        base_trail.update({
            "procurementCostPaise": logistics_settled,
            "darkstorePricePaise": d_sell,
            "darkstoreRate": rate(d_sell),
            "darkstoreMarginPaise": d_margin,
            "retailPricePaise": c_pay or d_sell,
            "retailRate": rate(c_pay or d_sell),
            "farmerPricePaise": None,
            "farmerRate": None,
            "farmerSharePct": None,
        })
    # Consumer sees only farmerPricePaise, farmerSharePct, consumerPricePaise (final retail), and spoilage deductions

    return base_trail


def get_batch_traceability_data(batch_id: str, viewer_role: str = "farmer") -> Optional[Dict[str, Any]]:
    conn = get_connection()
    try:
        b = conn.execute("SELECT * FROM batches WHERE batch_id = ?", (batch_id,)).fetchone()
        if not b:
            return None

        events = conn.execute(
            "SELECT * FROM custody_events WHERE batch_id = ? ORDER BY id ASC",
            (batch_id,),
        ).fetchall()
        spoilage_rows = conn.execute(
            "SELECT * FROM spoilage_reports WHERE batch_id = ? ORDER BY id ASC",
            (batch_id,),
        ).fetchall()
        readings = conn.execute(
            "SELECT * FROM readings WHERE batch_id = ? ORDER BY id DESC LIMIT 25",
            (batch_id,),
        ).fetchall()
        docs = conn.execute(
            "SELECT * FROM batch_documents WHERE batch_id = ? ORDER BY id DESC",
            (batch_id,),
        ).fetchall()

        price_trail = _compute_price_trail(b, events, spoilage_rows, viewer_role)
        qty_kg = max(1.0, float(b["quantity_kg"] or 500.0))

        steps = []
        for idx, ev in enumerate(events, start=1):
            st = ev["state"]
            settled = int(ev["price_paise"] or 0)
            asking = int(ev["asking_price_paise"] or 0)
            steps.append({
                "step": idx,
                "state": st,
                "name": STATE_LABELS.get(st, st),
                "fromRole": ev["from_role"],
                "toRole": ev["to_role"],
                "holder": ev["to_holder"],
                "timestamp": format_local_timestamp(ev["occurred_at"], "%Y-%m-%d %H:%M:%S"),
                "occurredAtIso": iso_utc(ev["occurred_at"]),
                "settledPaise": settled,
                "askingPricePaise": asking,
                "unitRateInr": round(((settled or asking) / 100.0) / qty_kg, 2) if (settled or asking) else None,
                "txHash": ev["tx_hash"],
                "blockNumber": ev["block_number"],
                "gasUsed": ev["gas_used"],
            })

        spoilages = [
            {
                "id": s["id"],
                "reporterRole": ROLE_LABELS.get(s["reporter_role"], s["reporter_role"]),
                "reporterRoleKey": s["reporter_role"],
                "stage": s["stage"],
                "stageLabel": STATE_LABELS.get(s["stage"], s["stage"]),
                "deductionBps": int(s["deduction_bps"]),
                "deductionPct": round(int(s["deduction_bps"]) / 100.0, 2),
                "priceBeforePaise": int(s["price_before_paise"]),
                "priceAfterPaise": int(s["price_after_paise"]),
                "deductionPaise": int(s["deduction_paise"]),
                "remark": s["remark"],
                "txHash": s["tx_hash"],
                "blockNumber": s["block_number"],
                "reportedAt": format_local_timestamp(s["reported_at"], "%Y-%m-%d %H:%M:%S"),
                "reportedAtIso": iso_utc(s["reported_at"]),
            }
            for s in spoilage_rows
        ]

        condition_log = [
            {
                "tempC": float(r["temp_c"]),
                "humidityPct": float(r["humidity_pct"]),
                "breach": r["verdict"] == "BREACH",
                "verdict": r["verdict"],
                "tamper": bool(r["tamper"]),
                "shockDelta": int(r["shock_delta"] or 0),
                "recordHash": r["record_hash"],
                "txHash": r["tx_hash"],
                "blockNumber": r["block_number"],
                "receivedAt": format_local_timestamp(r["received_at"], "%Y-%m-%d %H:%M:%S"),
            }
            for r in reversed(readings)
        ]

        return {
            "batchId": b["batch_id"],
            "product": b["crop_name"],
            "category": b["category"],
            "image": _resolve_crop_icon(b["crop_name"], b["category"]),
            "originFarm": b["origin_farm"],
            "harvestDate": b["harvest_date"],
            "quantityKg": qty_kg,
            "quantity": f"{int(qty_kg)} kg",
            "currentState": b["current_state"],
            "currentStateLabel": STATE_LABELS.get(b["current_state"], b["current_state"]),
            "currentHolder": ROLE_LABELS.get(b["current_holder_role"], b["current_holder_role"]),
            "currentHolderRole": b["current_holder_role"],
            "farmerBasePricePaise": int(b["farmer_base_price_paise"]),
            "activePricePaise": int(b["active_price_paise"]),
            "isSpoiled": bool(b["is_spoiled"]),
            "totalSpoilageDeductionPaise": int(b["total_spoilage_deduction_paise"] or 0),
            "createdTxHash": b["created_tx_hash"],
            "createdBlockNumber": b["created_block_number"],
            "steps": steps,
            "spoilageReports": spoilages,
            "priceTrail": price_trail,
            "conditionLog": condition_log,
            "documents": [
                {
                    "id": d["id"],
                    "docType": d["doc_type"],
                    "ipfsCid": d["ipfs_cid"],
                    "fileName": d["file_name"],
                    "txHash": d["tx_hash"],
                    "uploadedAt": format_local_timestamp(d["uploaded_at"], "%Y-%m-%d %H:%M:%S"),
                }
                for d in docs
            ],
        }
    finally:
        conn.close()


def get_role_wallet_and_transactions(role: str, limit: int = 100) -> Dict[str, Any]:
    norm = normalize_role(role)
    conn = get_connection()
    try:
        w = conn.execute("SELECT * FROM role_wallets WHERE role = ?", (norm,)).fetchone()
        wallet_info = {
            "role": norm,
            "displayName": w["display_name"] if w else ROLE_LABELS[norm],
            "onchainRole": w["onchain_role"] if w else norm.upper(),
            "address": w["address"] if w else PARTICIPANT_ADDRESSES[norm],
            "balancePaise": int(w["balance_paise"]) if w else 0,
            "totalCreditedPaise": int(w["total_credited_paise"]) if w else 0,
            "totalDebitedPaise": int(w["total_debited_paise"]) if w else 0,
        }

        if norm == "admin":
            rows = conn.execute(
                """
                SELECT wt.*, b.crop_name, b.quantity_kg, b.active_price_paise, b.is_spoiled
                FROM wallet_transactions wt
                LEFT JOIN batches b ON b.batch_id = wt.batch_id
                ORDER BY wt.id DESC LIMIT ?
                """,
                (limit,),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT wt.*, b.crop_name, b.quantity_kg, b.active_price_paise, b.is_spoiled
                FROM wallet_transactions wt
                LEFT JOIN batches b ON b.batch_id = wt.batch_id
                WHERE wt.actor_role = ? OR wt.buyer_role = ? OR wt.seller_role = ?
                   OR wt.batch_id IN (
                       SELECT DISTINCT batch_id FROM custody_events WHERE from_role = ? OR to_role = ?
                   )
                ORDER BY wt.id DESC LIMIT ?
                """,
                (norm, norm, norm, norm, norm, limit),
            ).fetchall()

        txs = []
        for r in rows:
            direction = "INFO"
            if r["buyer_role"] == norm and int(r["amount_paise"] or 0) > 0:
                direction = "DEBIT"
            elif r["seller_role"] == norm and int(r["amount_paise"] or 0) > 0:
                direction = "CREDIT"
            elif r["event_type"] == "WALLET_FUNDED" and r["buyer_role"] == norm:
                direction = "CREDIT"

            txs.append({
                "id": r["id"],
                "batchId": r["batch_id"],
                "cropName": r["crop_name"],
                "quantityKg": float(r["quantity_kg"]) if r["quantity_kg"] is not None else None,
                "txHash": r["tx_hash"],
                "blockNumber": r["block_number"],
                "gasUsed": int(r["gas_used"] or 0),
                "eventType": r["event_type"],
                "direction": direction,
                "actorRole": ROLE_LABELS.get(r["actor_role"], r["actor_role"]),
                "buyerRole": ROLE_LABELS.get(r["buyer_role"], r["buyer_role"]) if r["buyer_role"] else None,
                "sellerRole": ROLE_LABELS.get(r["seller_role"], r["seller_role"]) if r["seller_role"] else None,
                "amountPaise": int(r["amount_paise"] or 0),
                "buyerBalanceAfterPaise": r["buyer_balance_after_paise"],
                "sellerBalanceAfterPaise": r["seller_balance_after_paise"],
                "stage": r["stage"],
                "remark": r["remark"],
                "contractName": r["contract_name"],
                "functionName": r["function_name"],
                "isSpoiled": bool(r["is_spoiled"]) if r["is_spoiled"] is not None else False,
                "occurredAt": format_local_timestamp(r["occurred_at"], "%Y-%m-%d %H:%M:%S"),
                "occurredAtIso": iso_utc(r["occurred_at"]),
            })

        return {"wallet": wallet_info, "transactions": txs}
    finally:
        conn.close()
