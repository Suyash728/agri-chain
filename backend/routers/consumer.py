from fastapi import APIRouter, HTTPException

import chain
import projection
from common import STATE_LABELS, _resolve_crop_icon, format_local_timestamp
from db import get_connection, run_db
from schemas import ConsumerCheckoutPayload

router = APIRouter()


def _consumer_products_sync():
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT * FROM batches WHERE current_state IN ('AT_RETAIL', 'IN_STORAGE') ORDER BY created_at DESC"
        ).fetchall()
        products = []
        for b in rows:
            bid = b["batch_id"]
            active_paise = int(b["active_price_paise"] or 0)
            farmer_paise = int(b["farmer_base_price_paise"] or 0)
            deduction_paise = int(b["total_spoilage_deduction_paise"] or 0)
            original_paise = (active_paise + deduction_paise) if deduction_paise > 0 else None
            spoil_rows = conn.execute(
                "SELECT reporter_role, deduction_bps, remark FROM spoilage_reports WHERE batch_id = ? ORDER BY id DESC",
                (bid,),
            ).fetchall()
            rev_row = conn.execute(
                "SELECT COUNT(*) as cnt, AVG(rating) as avg_r FROM batch_reviews WHERE batch_id = ?",
                (bid,),
            ).fetchone()
            rev_cnt = int(rev_row["cnt"] or 0) if rev_row else 0
            avg_r = round(float(rev_row["avg_r"]), 1) if rev_cnt and rev_row["avg_r"] is not None else None
            farmer_share = round((farmer_paise * 100.0) / active_paise, 1) if active_paise > 0 and farmer_paise > 0 else None
            products.append({
                "id": f"prod-{bid}",
                "batchId": bid,
                "name": b["crop_name"],
                "quantityKg": float(b["quantity_kg"]),
                "weight": f"{int(b['quantity_kg'])} kg lot",
                "pricePaise": active_paise,
                "price": round(active_paise / 100.0, 2),
                "originalPricePaise": original_paise,
                "originalPrice": round(original_paise / 100.0, 2) if original_paise else None,
                "farmerSharePct": farmer_share,
                "isSpoiled": bool(b["is_spoiled"]),
                "spoilageRemarks": [dict(s) for s in spoil_rows],
                "rating": avg_r,
                "reviewsCount": rev_cnt,
                "category": b["category"],
                "image": _resolve_crop_icon(b["crop_name"], b["category"]),
                "origin": b["origin_farm"],
                "harvestDate": b["harvest_date"],
                "status": b["current_state"],
                "statusLabel": STATE_LABELS.get(b["current_state"], b["current_state"]),
            })
        return products
    finally:
        conn.close()


@router.get("/consumer/products")
@router.get("/api/consumer/products")
async def get_consumer_products():
    return await run_db(_consumer_products_sync)


@router.get("/consumer/categories")
@router.get("/api/consumer/categories")
async def get_consumer_categories():
    products = await run_db(_consumer_products_sync)
    counts = {}
    for p in products:
        counts[p["category"]] = counts.get(p["category"], 0) + 1
    meta = [
        {"id": "vegetables", "name": "Vegetables", "image": "/images/vegetables_ref.png"},
        {"id": "fruits", "name": "Fruits", "image": "/images/fruits_ref.png"},
        {"id": "grains", "name": "Grains", "image": "/images/grains_ref.png"},
        {"id": "pulses", "name": "Pulses & Legumes", "image": "/images/pulses_ref.png"},
        {"id": "spices", "name": "Spices", "image": "/images/spices_ref.png"},
        {"id": "dryfruits", "name": "Dry Fruits & Nuts", "image": "/images/dryfruits_ref.png"},
    ]
    return [{"id": "all", "name": "All Products", "count": len(products), "image": "/images/vegetables_ref.png"}] + [
        {**c, "count": counts.get(c["id"], 0)} for c in meta
    ]


def _consumer_orders_sync():
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT * FROM batches WHERE current_state = 'SOLD' ORDER BY created_at DESC"
        ).fetchall()
        orders = []
        for b in rows:
            bid = b["batch_id"]
            ev = conn.execute(
                "SELECT * FROM custody_events WHERE batch_id = ? AND state = 'SOLD' ORDER BY id DESC LIMIT 1",
                (bid,),
            ).fetchone()
            paid_paise = int(ev["price_paise"] or b["active_price_paise"]) if ev else int(b["active_price_paise"])
            orders.append({
                "id": f"ORD-{bid}",
                "batchId": bid,
                "cropName": b["crop_name"],
                "quantityKg": float(b["quantity_kg"]),
                "date": format_local_timestamp(ev["occurred_at"] if ev else b["created_at"]),
                "status": "Purchased",
                "totalPaise": paid_paise,
                "total": round(paid_paise / 100.0, 2),
                "isSpoiled": bool(b["is_spoiled"]),
                "txHash": ev["tx_hash"] if ev else None,
                "blockNumber": ev["block_number"] if ev else None,
                "image": _resolve_crop_icon(b["crop_name"], b["category"]),
                "origin": b["origin_farm"],
            })
        return orders
    finally:
        conn.close()


@router.get("/consumer/orders")
@router.get("/api/consumer/orders")
async def get_consumer_orders():
    return await run_db(_consumer_orders_sync)


@router.post("/consumer/checkout")
@router.post("/api/consumer/checkout")
async def post_consumer_checkout(payload: ConsumerCheckoutPayload):
    if not payload.items:
        raise HTTPException(status_code=400, detail="Checkout cart is empty")

    processed = []
    for item in payload.items:
        if not item.batchId:
            raise HTTPException(status_code=400, detail="Each checkout item must specify a valid batchId")
        try:
            res = await chain.exec_chain(
                projection.transfer_custody_onchain,
                batch_id=item.batchId,
                to_role="consumer",
                new_state="SOLD",
                next_asking_price_paise=0,
                actor_role="consumer",
            )
            processed.append(res)
        except LookupError as e:
            raise HTTPException(status_code=404, detail=str(e))
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"On-chain purchase failed for {item.batchId}: {e}")

    return {
        "success": True,
        "items_processed": len(processed),
        "orders": processed,
        "message": "Purchase settled atomically on-chain via INRWalletLedger.",
    }


def _consumer_reviews_sync():
    conn = get_connection()
    try:
        rows = conn.execute(
            """
            SELECT r.*, b.crop_name, b.origin_farm
            FROM batch_reviews r
            JOIN batches b ON r.batch_id = b.batch_id
            ORDER BY r.id DESC
            """
        ).fetchall()
        reviews = [
            {
                "id": f"rev-{r['id']}",
                "batchId": r["batch_id"],
                "cropName": r["crop_name"],
                "origin": r["origin_farm"],
                "author": "Consumer",
                "date": format_local_timestamp(r["created_at"], "%Y-%m-%d"),
                "comment": r["comment"],
                "rating": int(r["rating"]),
                "freshnessScore": r["freshness_score"],
            }
            for r in rows
        ]
        tot = len(reviews)
        avg_r = round(sum(r["rating"] for r in reviews) / tot, 1) if tot else None
        return {"totalReviews": tot, "averageRating": avg_r, "reviews": reviews}
    finally:
        conn.close()


@router.get("/consumer/reviews")
@router.get("/api/consumer/reviews")
async def get_all_consumer_reviews():
    return await run_db(_consumer_reviews_sync)


def _consumer_wallet_and_txs_sync():
    data = projection.get_role_wallet_and_transactions("consumer")
    conn = get_connection()
    try:
        batches = conn.execute("SELECT batch_id FROM batches WHERE current_state = 'SOLD' ORDER BY created_at DESC LIMIT 30").fetchall()
        scoped_details = {}
        for b in batches:
            tr = projection.get_batch_traceability_data(b["batch_id"], viewer_role="consumer")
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


@router.get("/consumer/wallet")
@router.get("/consumer/transactions")
@router.get("/api/consumer/wallet")
@router.get("/api/consumer/transactions")
async def get_consumer_wallet_and_transactions():
    return await run_db(_consumer_wallet_and_txs_sync)


@router.get("/consumer/profile")
@router.get("/api/consumer/profile")
async def get_consumer_profile():
    data = await run_db(projection.get_role_wallet_and_transactions, "consumer", 1)
    return {
        "name": "Consumer",
        "role": "consumer",
        "displayName": "Consumer",
        "walletAddress": data["wallet"]["address"],
        "balancePaise": data["wallet"]["balancePaise"],
        "verified": True,
    }
