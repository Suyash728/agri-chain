from fastapi import APIRouter

import iot
import projection
from common import ROLE_LABELS, STATE_LABELS, _resolve_crop_icon, format_local_timestamp
from db import get_connection, run_db

router = APIRouter()


def _logistics_kpis_sync():
    conn = get_connection()
    try:
        batches = conn.execute("SELECT current_state, active_price_paise, quantity_kg FROM batches").fetchall()
        wallet = conn.execute("SELECT balance_paise, total_credited_paise, total_debited_paise FROM role_wallets WHERE role = 'logistics'").fetchone()
        pending_batches = [b for b in batches if b["current_state"] == "REGISTERED"]
        transit_batches = [b for b in batches if b["current_state"] == "IN_TRANSIT"]
        delivered_batches = [b for b in batches if b["current_state"] in ("IN_STORAGE", "AT_RETAIL", "SOLD")]

        pending = len(pending_batches)
        in_transit = len(transit_batches)
        delivered = len(delivered_batches)
        pending_kg = sum(float(b["quantity_kg"] or 0) for b in pending_batches)
        in_transit_kg = sum(float(b["quantity_kg"] or 0) for b in transit_batches)
        total_cargo_tonnes = round((pending_kg + in_transit_kg) / 1000.0, 2)
        fleet_value_paise = sum(int(b["active_price_paise"] or 0) for b in transit_batches)

        spoilage_count = conn.execute("SELECT COUNT(*) as cnt FROM spoilage_reports WHERE reporter_role = 'logistics'").fetchone()["cnt"]
        readings_row = conn.execute(
            "SELECT COUNT(*) as total, SUM(CASE WHEN verdict = 'VALID' THEN 1 ELSE 0 END) as valid_cnt FROM readings"
        ).fetchone()
        total_readings = int(readings_row["total"] or 0) if readings_row else 0
        valid_readings = int(readings_row["valid_cnt"] or 0) if readings_row and readings_row["valid_cnt"] is not None else 0
        cold_chain_health_pct = round((valid_readings * 100.0) / total_readings, 1) if total_readings > 0 else 100.0
        esp32_frames = conn.execute("SELECT COUNT(*) as cnt FROM device_telemetry").fetchone()["cnt"]

        bal_paise = int(wallet["balance_paise"]) if wallet else 0
        credited_paise = int(wallet["total_credited_paise"] or 0) if wallet else 0
        debited_paise = int(wallet["total_debited_paise"] or 0) if wallet else 0
        return {
            "walletBalancePaise": bal_paise,
            "walletBalanceInr": f"₹ {bal_paise / 100:,.2f}",
            "totalCreditedPaise": credited_paise,
            "totalDebitedPaise": debited_paise,
            "pendingPickups": pending,
            "pendingOrders": pending,
            "pendingKg": round(pending_kg, 1),
            "inTransitCount": in_transit,
            "shipmentsInTransit": in_transit,
            "totalShipments": in_transit,
            "inTransitKg": round(in_transit_kg, 1),
            "totalCargoTonnes": total_cargo_tonnes,
            "fleetValuePaise": fleet_value_paise,
            "deliveredCount": delivered,
            "spoilageReportsCount": int(spoilage_count),
            "coldChainHealthPct": cold_chain_health_pct,
            "totalReadingsCount": total_readings,
            "esp32FramesCount": int(esp32_frames),
        }
    finally:
        conn.close()


@router.get("/logistics/kpis")
@router.get("/api/logistics/kpis")
async def get_logistics_kpis():
    return await run_db(_logistics_kpis_sync)


def _logistics_shipments_sync():
    conn = get_connection()
    try:
        rows = conn.execute("SELECT * FROM batches ORDER BY created_at DESC LIMIT 50").fetchall()
        shipments = []
        for b in rows:
            bid = b["batch_id"]
            st = b["current_state"]
            iot_view = iot.batch_iot(conn, bid, recent=10)
            latest_iot = iot_view["latest"] if iot_view else None
            last_fix = iot_view["lastFix"] if iot_view else None
            shipments.append({
                "batchId": bid,
                "product": b["crop_name"],
                "produce": b["crop_name"],
                "category": b["category"],
                "image": _resolve_crop_icon(b["crop_name"], b["category"]),
                "quantity": f"{int(b['quantity_kg'])} kg",
                "quantityKg": float(b["quantity_kg"]),
                "state": st,
                "status": STATE_LABELS.get(st, st),
                "from": b["origin_farm"],
                "to": "Dark Store Manager" if st in ("IN_STORAGE", "AT_RETAIL", "SOLD") else "In Transit / Awaiting Pickup",
                "activePricePaise": int(b["active_price_paise"]),
                "farmerBasePricePaise": int(b["farmer_base_price_paise"]),
                "isSpoiled": bool(b["is_spoiled"]),
                "totalSpoilageDeductionPaise": int(b["total_spoilage_deduction_paise"] or 0),
                "tempValue": latest_iot["tempC"] if latest_iot else None,
                "humidityValue": latest_iot["humidityPct"] if latest_iot else None,
                "latitude": last_fix["latitude"] if last_fix else None,
                "longitude": last_fix["longitude"] if last_fix else None,
                "iot": iot_view,
                "occurredAt": format_local_timestamp(b["created_at"], "%Y-%m-%d %H:%M:%S"),
            })
        return shipments
    finally:
        conn.close()


@router.get("/logistics/shipments")
@router.get("/api/logistics/shipments")
async def get_logistics_shipments():
    return await run_db(_logistics_shipments_sync)


def _logistics_available_sync():
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT * FROM batches WHERE current_state = 'REGISTERED' ORDER BY created_at DESC"
        ).fetchall()
        return [
            {
                "batchId": b["batch_id"],
                "name": b["crop_name"],
                "category": b["category"].capitalize(),
                "qty": f"{int(b['quantity_kg'])} kg",
                "quantityKg": float(b["quantity_kg"]),
                "pricePaise": int(b["active_price_paise"]),
                "price": f"₹ {b['active_price_paise'] / 100:,.2f}",
                "farm": b["origin_farm"],
                "harvestDate": b["harvest_date"],
                "status": "Ready for Pickup",
                "icon": _resolve_crop_icon(b["crop_name"], b["category"]),
            }
            for b in rows
        ]
    finally:
        conn.close()


@router.get("/logistics/available-produce")
@router.get("/api/logistics/available-produce")
async def get_logistics_available_produce():
    return await run_db(_logistics_available_sync)


def _logistics_wallet_and_txs_sync():
    data = projection.get_role_wallet_and_transactions("logistics")
    conn = get_connection()
    try:
        batches = conn.execute("SELECT batch_id FROM batches ORDER BY created_at DESC LIMIT 30").fetchall()
        scoped_details = {}
        for b in batches:
            tr = projection.get_batch_traceability_data(b["batch_id"], viewer_role="logistics")
            if tr:
                scoped_details[b["batch_id"]] = {
                    "priceTrail": tr["priceTrail"],
                    "spoilageReports": tr["spoilageReports"],
                    "steps": tr["steps"],
                }
    finally:
        conn.close()

    for tx in data["transactions"]:
        bid = tx.get("batchId")
        if bid and bid in scoped_details:
            tx["batchDetail"] = scoped_details[bid]
    return data


@router.get("/logistics/wallet")
@router.get("/logistics/transactions")
@router.get("/api/logistics/wallet")
@router.get("/api/logistics/transactions")
async def get_logistics_wallet_and_transactions():
    return await run_db(_logistics_wallet_and_txs_sync)


@router.get("/logistics/profile")
@router.get("/api/logistics/profile")
async def get_logistics_profile():
    data = await run_db(projection.get_role_wallet_and_transactions, "logistics", 1)
    return {
        "name": "Logistics Manager",
        "role": "logistics",
        "displayName": "Logistics Manager",
        "walletAddress": data["wallet"]["address"],
        "balancePaise": data["wallet"]["balancePaise"],
        "verified": True,
    }
