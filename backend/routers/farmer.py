from fastapi import APIRouter, HTTPException

import chain
import projection
from common import ROLE_LABELS, STATE_LABELS, format_local_timestamp
from db import get_connection, run_db

router = APIRouter()


def _farmer_kpis_sync():
    conn = get_connection()
    try:
        batches = conn.execute("SELECT * FROM batches").fetchall()
        wallet = conn.execute("SELECT balance_paise, total_credited_paise FROM role_wallets WHERE role = 'farmer'").fetchone()
        total_kg = sum(float(b["quantity_kg"] or 0) for b in batches)
        in_transit = sum(1 for b in batches if b["current_state"] == "IN_TRANSIT")
        bal_paise = int(wallet["balance_paise"]) if wallet else 0
        earned_inr = bal_paise / 100.0
        return [
            {"id": "inventory", "title": "Total Inventory", "value": f"{total_kg / 1000.0:.2f}", "unit": "Tonnes", "type": "inventory"},
            {"id": "orders", "title": "Active Batches", "value": str(len(batches)), "unit": "Batches", "type": "orders"},
            {"id": "shipments", "title": "In Transit", "value": str(in_transit), "unit": "Shipments", "type": "shipments"},
            {"id": "earnings", "title": "INR Wallet Balance", "value": f"₹ {earned_inr:,.2f}", "unit": "Settled On-Chain", "type": "earnings"},
        ]
    finally:
        conn.close()


@router.get("/farmer/kpis")
@router.get("/api/farmer/kpis")
async def get_farmer_kpis():
    return await run_db(_farmer_kpis_sync)


def _farmer_crops_sync():
    conn = get_connection()
    try:
        batches = conn.execute("SELECT * FROM batches ORDER BY created_at DESC").fetchall()
        cats = {
            "fruits": {"id": "fruits", "name": "Fruits", "crops": []},
            "vegetables": {"id": "vegetables", "name": "Vegetables", "crops": []},
            "grains": {"id": "grains", "name": "Grains", "crops": []},
            "pulses": {"id": "pulses", "name": "Pulses & Legumes", "crops": []},
            "spices": {"id": "spices", "name": "Spices", "crops": []},
            "dryfruits": {"id": "dryfruits", "name": "Dry Fruits & Nuts", "crops": []},
        }
        totals = {k: {"kg": 0.0, "paise": 0} for k in cats}
        for b in batches:
            cat_id = b["category"] if b["category"] in cats else "vegetables"
            qty_kg = float(b["quantity_kg"] or 0)
            price_p = int(b["farmer_base_price_paise"] or 0)
            totals[cat_id]["kg"] += qty_kg
            totals[cat_id]["paise"] += price_p
            cats[cat_id]["crops"].append({
                "batch_id": b["batch_id"],
                "name": b["crop_name"],
                "quantity": f"{qty_kg / 1000.0:.2f} Tonnes",
                "value": f"₹{price_p / 100:,.2f}",
                "status": STATE_LABELS.get(b["current_state"], b["current_state"]),
            })
        return [
            {
                "id": cid,
                "name": c["name"],
                "count": len(c["crops"]),
                "countLabel": f"{len(c['crops'])} Crops",
                "totalInventory": f"{totals[cid]['kg'] / 1000.0:.2f} Tonnes",
                "totalValue": f"₹{totals[cid]['paise'] / 100:,.2f}",
                "crops": c["crops"],
            }
            for cid, c in cats.items()
        ]
    finally:
        conn.close()


@router.get("/farmer/crops")
@router.get("/api/farmer/crops")
async def get_farmer_crops():
    return await run_db(_farmer_crops_sync)


def _farmer_activity_sync():
    conn = get_connection()
    try:
        rows = conn.execute(
            """
            SELECT ce.*, b.crop_name FROM custody_events ce
            JOIN batches b ON b.batch_id = ce.batch_id
            ORDER BY ce.id DESC LIMIT 12
            """
        ).fetchall()
        out = []
        for r in rows:
            st = r["state"]
            amount_str = f"₹{r['price_paise'] / 100:,.2f}" if r["price_paise"] else f"Ask ₹{r['asking_price_paise'] / 100:,.2f}"
            out.append({
                "id": f"act-{r['id']}",
                "batchId": r["batch_id"],
                "type": "payment" if r["price_paise"] else "order",
                "title": f"{STATE_LABELS.get(st, st)} • #{r['batch_id']}",
                "status": ROLE_LABELS.get(r["to_role"], r["to_role"]),
                "statusType": "payment" if st == "SOLD" else ("intransit" if st == "IN_TRANSIT" else "confirmed"),
                "date": format_local_timestamp(r["occurred_at"]),
                "amount": amount_str,
            })
        return out
    finally:
        conn.close()


@router.get("/farmer/activity")
@router.get("/api/farmer/activity")
async def get_farmer_activity():
    return await run_db(_farmer_activity_sync)


def _farmer_inventory_sync():
    conn = get_connection()
    try:
        rows = conn.execute("SELECT * FROM batches ORDER BY created_at DESC").fetchall()
        items = []
        total_kg = 0.0
        total_paise = 0
        for b in rows:
            kg = float(b["quantity_kg"] or 0)
            p_paise = int(b["farmer_base_price_paise"] or 0)
            total_kg += kg
            total_paise += p_paise
            items.append({
                "id": f"inv-{b['batch_id']}",
                "batchId": b["batch_id"],
                "name": b["crop_name"],
                "category": b["category"].capitalize(),
                "categoryId": b["category"],
                "quantity": f"{kg / 1000.0:.2f} Tonnes",
                "rawKg": int(kg),
                "value": f"₹{p_paise / 100:,.2f}",
                "activePricePaise": int(b["active_price_paise"]),
                "farmerBasePricePaise": p_paise,
                "status": STATE_LABELS.get(b["current_state"], b["current_state"]),
                "currentState": b["current_state"],
                "isSpoiled": bool(b["is_spoiled"]),
                "harvestDate": b["harvest_date"],
                "farm": b["origin_farm"],
            })
        return {
            "summary": {
                "totalVolume": f"{total_kg / 1000.0:.2f}",
                "volumeUnit": "Tonnes",
                "totalValue": f"₹{total_paise / 100:,.2f}",
                "totalBatches": len(rows),
            },
            "items": items,
        }
    finally:
        conn.close()


@router.get("/farmer/inventory")
@router.get("/api/farmer/inventory")
async def get_farmer_inventory():
    return await run_db(_farmer_inventory_sync)


def _farmer_orders_sync():
    conn = get_connection()
    try:
        rows = conn.execute("SELECT * FROM batches ORDER BY created_at DESC").fetchall()
        orders = []
        for b in rows:
            st = b["current_state"]
            orders.append({
                "id": f"ORD-{b['batch_id']}",
                "batchId": b["batch_id"],
                "cropName": b["crop_name"],
                "buyer": ROLE_LABELS.get(b["current_holder_role"], b["current_holder_role"]),
                "items": f"{b['crop_name']} ({int(b['quantity_kg'])} kg)",
                "quantityKg": float(b["quantity_kg"]),
                "date": format_local_timestamp(b["created_at"]),
                "harvestDate": b["harvest_date"],
                "currentState": st,
                "status": STATE_LABELS.get(st, st),
                "statusType": "completed" if st == "SOLD" else ("confirmed" if st != "REGISTERED" else "pending"),
                "farmerBasePricePaise": int(b["farmer_base_price_paise"]),
                "activePricePaise": int(b["active_price_paise"]),
                "totalAmount": f"₹{b['farmer_base_price_paise'] / 100:,.2f}",
                "isSpoiled": bool(b["is_spoiled"]),
                "totalSpoilageDeductionPaise": int(b["total_spoilage_deduction_paise"] or 0),
                "txHash": b["created_tx_hash"],
            })
        return orders
    finally:
        conn.close()


@router.get("/farmer/orders")
@router.get("/api/farmer/orders")
async def get_farmer_orders():
    return await run_db(_farmer_orders_sync)


@router.post("/farmer/orders/{batch_id}/confirm")
@router.post("/api/farmer/orders/{batch_id}/confirm")
async def confirm_farmer_order(batch_id: str):
    clean_id = batch_id.replace("ORD-", "").strip()
    try:
        res = await chain.exec_chain(
            projection.transfer_custody_onchain,
            batch_id=clean_id,
            to_role="logistics",
            new_state="IN_TRANSIT",
            next_asking_price_paise=0,
            actor_role="logistics",
        )
        return {"success": True, **res}
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"On-chain dispatch failed: {e}")


def _farmer_wallet_and_txs_sync():
    data = projection.get_role_wallet_and_transactions("farmer")
    conn = get_connection()
    try:
        batches = conn.execute("SELECT batch_id FROM batches ORDER BY created_at DESC LIMIT 30").fetchall()
        waterfalls = {}
        for b in batches:
            tr = projection.get_batch_traceability_data(b["batch_id"], viewer_role="farmer")
            if tr:
                waterfalls[b["batch_id"]] = {
                    "priceTrail": tr["priceTrail"],
                    "spoilageReports": tr["spoilageReports"],
                    "steps": tr["steps"],
                }
        total_spoilage = conn.execute("SELECT COALESCE(SUM(deduction_paise), 0) AS tot FROM spoilage_reports").fetchone()["tot"]
    finally:
        conn.close()

    data["wallet"]["totalSpoilageImpactPaise"] = int(total_spoilage or 0)
    for tx in data["transactions"]:
        bid = tx.get("batchId")
        if bid and bid in waterfalls:
            tx["batchDetail"] = waterfalls[bid]
    return data


@router.get("/farmer/wallet")
@router.get("/farmer/transactions")
@router.get("/api/farmer/wallet")
@router.get("/api/farmer/transactions")
async def get_farmer_wallet_and_transactions():
    return await run_db(_farmer_wallet_and_txs_sync)


@router.get("/farmer/profile")
@router.get("/api/farmer/profile")
async def get_farmer_profile():
    data = await run_db(projection.get_role_wallet_and_transactions, "farmer", 1)
    return {
        "name": "Farmer",
        "role": "farmer",
        "displayName": "Farmer",
        "walletAddress": data["wallet"]["address"],
        "balancePaise": data["wallet"]["balancePaise"],
        "verified": True,
    }
