from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException

import chain
import iot
import projection
from common import ROLE_LABELS, STATE_LABELS, _resolve_crop_icon, format_local_timestamp, iso_utc
from db import get_connection, run_db
from schemas import DarkStoreCheckoutRequest, DarkStoreReceiveRequest, DarkStoreRetailListRequest

router = APIRouter()


def _darkstore_kpis_sync():
    conn = get_connection()
    try:
        batches = conn.execute("SELECT * FROM batches").fetchall()
        wallet = conn.execute("SELECT balance_paise, total_credited_paise, total_debited_paise FROM role_wallets WHERE role = 'darkstore'").fetchone()
        in_transit_batches = [b for b in batches if b["current_state"] == "IN_TRANSIT"]
        in_storage = [b for b in batches if b["current_state"] in ("IN_STORAGE", "AT_RETAIL")]
        retail_listed = [b for b in in_storage if b["current_state"] == "AT_RETAIL"]
        sold = [b for b in batches if b["current_state"] == "SOLD"]
        inv_paise = sum(int(b["active_price_paise"] or 0) for b in in_storage)
        storage_weight_kg = sum(float(b["quantity_kg"] or 0) for b in in_storage)
        spoiled_count = sum(1 for b in in_storage if b["is_spoiled"])
        bal_paise = int(wallet["balance_paise"]) if wallet else 0
        credited_paise = int(wallet["total_credited_paise"] or 0) if wallet else 0
        debited_paise = int(wallet["total_debited_paise"] or 0) if wallet else 0
        now = datetime.now(timezone.utc)
        expiring_soon = 0
        for b in in_storage:
            if b["expires_at"]:
                try:
                    exp = datetime.fromisoformat(str(b["expires_at"]).replace("Z", "+00:00"))
                    if exp.tzinfo is None:
                        exp = exp.replace(tzinfo=timezone.utc)
                    if (exp - now).total_seconds() <= 48 * 3600:
                        expiring_soon += 1
                except ValueError:
                    pass
        return {
            "walletBalancePaise": bal_paise,
            "walletBalanceInr": f"₹ {bal_paise / 100:,.2f}",
            "totalCreditedPaise": credited_paise,
            "totalDebitedPaise": debited_paise,
            "inventoryValue": f"₹ {inv_paise / 100:,.2f}",
            "inventoryValuePaise": inv_paise,
            "storageWeightKg": round(storage_weight_kg, 1),
            "incomingToday": len(in_transit_batches),
            "incomingCount": len(in_transit_batches),
            "totalProducts": len(in_storage),
            "activeSKUs": len(in_storage),
            "inStorageOnlyCount": len(in_storage) - len(retail_listed),
            "retailListedCount": len(retail_listed),
            "spoiledCount": spoiled_count,
            "soldCount": len(sold),
            "expiryAlerts": expiring_soon,
            "storeName": "Dark Store Manager",
        }
    finally:
        conn.close()


@router.get("/darkstore/kpis")
@router.get("/api/darkstore/kpis")
async def get_darkstore_kpis():
    return await run_db(_darkstore_kpis_sync)


def _darkstore_inbound_sync():
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT * FROM batches WHERE current_state = 'IN_TRANSIT' ORDER BY created_at DESC"
        ).fetchall()
        deliveries = []
        for b in rows:
            bid = b["batch_id"]
            iot_view = iot.batch_iot(conn, bid, recent=5)
            latest_iot = iot_view["latest"] if iot_view else None
            deliveries.append({
                "id": bid,
                "batchId": bid,
                "cropName": b["crop_name"],
                "category": b["category"].capitalize(),
                "image": _resolve_crop_icon(b["crop_name"], b["category"]),
                "quantity": f"{int(b['quantity_kg'])} kg",
                "quantityKg": float(b["quantity_kg"]),
                "originFarm": b["origin_farm"],
                "harvestDate": b["harvest_date"],
                "fromRole": "Logistics Manager",
                "activePricePaise": int(b["active_price_paise"]),
                "priceInr": f"₹ {b['active_price_paise'] / 100:,.2f}",
                "isSpoiled": bool(b["is_spoiled"]),
                "totalSpoilageDeductionPaise": int(b["total_spoilage_deduction_paise"] or 0),
                "temp": f"{latest_iot['tempC']:.1f}°C" if latest_iot and latest_iot.get("tempC") is not None else "No sensor linked",
                "iot": iot_view,
                "status": "In Transit",
                "dispatchedAt": format_local_timestamp(b["created_at"]),
            })
        return deliveries
    finally:
        conn.close()


@router.get("/darkstore/inbound")
@router.get("/api/darkstore/inbound")
async def get_darkstore_inbound():
    return await run_db(_darkstore_inbound_sync)


def _darkstore_inventory_sync():
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT * FROM batches WHERE current_state IN ('IN_STORAGE', 'AT_RETAIL') ORDER BY created_at DESC"
        ).fetchall()
        out = []
        now = datetime.now(timezone.utc)
        for idx, b in enumerate(rows, start=1):
            bid = b["batch_id"]
            iot_view = iot.batch_iot(conn, bid, recent=5)
            latest_iot = iot_view["latest"] if iot_view else None
            hours_left = None
            if b["expires_at"]:
                try:
                    exp = datetime.fromisoformat(str(b["expires_at"]).replace("Z", "+00:00"))
                    if exp.tzinfo is None:
                        exp = exp.replace(tzinfo=timezone.utc)
                    hours_left = round((exp - now).total_seconds() / 3600.0, 1)
                except ValueError:
                    pass
            out.append({
                "binId": f"Bin-{idx:02d}",
                "batchId": bid,
                "item": b["crop_name"],
                "cropName": b["crop_name"],
                "category": b["category"].capitalize(),
                "image": _resolve_crop_icon(b["crop_name"], b["category"]),
                "quantity": f"{int(b['quantity_kg'])} kg",
                "quantityKg": float(b["quantity_kg"]),
                "currentState": b["current_state"],
                "status": STATE_LABELS.get(b["current_state"], b["current_state"]),
                "activePricePaise": int(b["active_price_paise"]),
                "priceInr": round(int(b["active_price_paise"]) / 100.0, 2),
                "isSpoiled": bool(b["is_spoiled"]),
                "totalSpoilageDeductionPaise": int(b["total_spoilage_deduction_paise"] or 0),
                "intakeAt": format_local_timestamp(b["intake_at"]) if b["intake_at"] else format_local_timestamp(b["created_at"]),
                "expiresAt": format_local_timestamp(b["expires_at"]) if b["expires_at"] else None,
                "hoursRemaining": hours_left,
                "temp": f"{latest_iot['tempC']:.1f}°C" if latest_iot and latest_iot.get("tempC") is not None else None,
                "humidity": f"{latest_iot['humidityPct']:.0f}%" if latest_iot and latest_iot.get("humidityPct") is not None else None,
                "iot": iot_view,
            })
        return out
    finally:
        conn.close()


@router.get("/darkstore/inventory")
@router.get("/api/darkstore/inventory")
async def get_darkstore_inventory():
    return await run_db(_darkstore_inventory_sync)


def _darkstore_expiry_alerts_sync():
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT * FROM batches WHERE current_state IN ('IN_STORAGE', 'AT_RETAIL') ORDER BY expires_at ASC"
        ).fetchall()
        now = datetime.now(timezone.utc)
        alerts = []
        counts = {"critical": 0, "warning": 0, "healthy": 0, "expired": 0}
        for b in rows:
            bid = b["batch_id"]
            shelf_days = max(1, int(b["shelf_life_days"] or 7))
            hours_left = float(shelf_days * 24)
            if b["expires_at"]:
                try:
                    exp = datetime.fromisoformat(str(b["expires_at"]).replace("Z", "+00:00"))
                    if exp.tzinfo is None:
                        exp = exp.replace(tzinfo=timezone.utc)
                    hours_left = (exp - now).total_seconds() / 3600.0
                except ValueError:
                    pass

            if hours_left <= 0:
                urgency = "EXPIRED"
                counts["expired"] += 1
            elif hours_left <= 24:
                urgency = "CRITICAL"
                counts["critical"] += 1
            elif hours_left <= 72:
                urgency = "WARNING"
                counts["warning"] += 1
            else:
                urgency = "HEALTHY"
                counts["healthy"] += 1

            total_hours = shelf_days * 24.0
            remaining_pct = max(0, min(100, int(round((hours_left / total_hours) * 100))))
            iot_view = iot.batch_iot(conn, bid, recent=3)
            latest_iot = iot_view["latest"] if iot_view else None

            alerts.append({
                "batchId": bid,
                "cropName": b["crop_name"],
                "category": b["category"].capitalize(),
                "image": _resolve_crop_icon(b["crop_name"], b["category"]),
                "quantityKg": float(b["quantity_kg"]),
                "quantity": f"{int(b['quantity_kg'])} kg",
                "currentState": b["current_state"],
                "status": STATE_LABELS.get(b["current_state"], b["current_state"]),
                "intakeAt": format_local_timestamp(b["intake_at"]) if b["intake_at"] else format_local_timestamp(b["created_at"]),
                "expiresAt": format_local_timestamp(b["expires_at"]) if b["expires_at"] else None,
                "shelfLifeDays": shelf_days,
                "hoursRemaining": round(hours_left, 1),
                "daysRemaining": round(hours_left / 24.0, 1),
                "remainingPct": remaining_pct,
                "urgency": urgency,
                "activePricePaise": int(b["active_price_paise"]),
                "isSpoiled": bool(b["is_spoiled"]),
                "totalSpoilageDeductionPaise": int(b["total_spoilage_deduction_paise"] or 0),
                "tempC": latest_iot["tempC"] if latest_iot else None,
                "humidityPct": latest_iot["humidityPct"] if latest_iot else None,
            })

        return {"counts": counts, "totalCount": len(alerts), "alerts": alerts}
    finally:
        conn.close()


@router.get("/darkstore/expiry-alerts")
@router.get("/api/darkstore/expiry-alerts")
async def get_darkstore_expiry_alerts():
    return await run_db(_darkstore_expiry_alerts_sync)


@router.post("/darkstore/receive")
@router.post("/api/darkstore/receive")
async def post_darkstore_receive(payload: DarkStoreReceiveRequest):
    try:
        res = await chain.exec_chain(
            projection.transfer_custody_onchain,
            batch_id=payload.batch_id,
            to_role="darkstore",
            new_state="IN_STORAGE",
            next_asking_price_paise=int(payload.price_paise or 0),
            actor_role="darkstore",
        )
        if payload.list_for_retail:
            res = await chain.exec_chain(
                projection.transfer_custody_onchain,
                batch_id=payload.batch_id,
                to_role="darkstore",
                new_state="AT_RETAIL",
                next_asking_price_paise=int(payload.price_paise or 0),
                actor_role="darkstore",
            )
        return {"success": True, **res}
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"On-chain dark store receive failed: {e}")


@router.post("/darkstore/list-retail")
@router.post("/api/darkstore/list-retail")
async def post_darkstore_list_retail(payload: DarkStoreRetailListRequest):
    try:
        res = await chain.exec_chain(
            projection.transfer_custody_onchain,
            batch_id=payload.batch_id,
            to_role="darkstore",
            new_state="AT_RETAIL",
            next_asking_price_paise=int(payload.price_paise or 0),
            actor_role="darkstore",
        )
        return {"success": True, **res}
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"On-chain retail listing failed: {e}")


@router.post("/darkstore/checkout")
@router.post("/api/darkstore/checkout")
async def post_darkstore_checkout(payload: DarkStoreCheckoutRequest):
    try:
        res = await chain.exec_chain(
            projection.transfer_custody_onchain,
            batch_id=payload.batch_id,
            to_role="consumer",
            new_state="SOLD",
            next_asking_price_paise=0,
            actor_role="consumer",
        )
        return {"success": True, **res}
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"On-chain checkout failed: {e}")


def _darkstore_wallet_and_txs_sync():
    data = projection.get_role_wallet_and_transactions("darkstore")
    conn = get_connection()
    try:
        batches = conn.execute("SELECT batch_id FROM batches ORDER BY created_at DESC LIMIT 30").fetchall()
        scoped_details = {}
        for b in batches:
            tr = projection.get_batch_traceability_data(b["batch_id"], viewer_role="darkstore")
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


@router.get("/darkstore/wallet")
@router.get("/darkstore/transactions")
@router.get("/api/darkstore/wallet")
@router.get("/api/darkstore/transactions")
async def get_darkstore_wallet_and_transactions():
    return await run_db(_darkstore_wallet_and_txs_sync)


@router.get("/darkstore/profile")
@router.get("/api/darkstore/profile")
async def get_darkstore_profile():
    data = await run_db(projection.get_role_wallet_and_transactions, "darkstore", 1)
    return {
        "name": "Dark Store Manager",
        "role": "darkstore",
        "displayName": "Dark Store Manager",
        "walletAddress": data["wallet"]["address"],
        "balancePaise": data["wallet"]["balancePaise"],
        "verified": True,
    }
