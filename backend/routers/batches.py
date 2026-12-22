import time
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile

import chain
import ipfs
import projection
from common import ROLE_LABELS, STATE_LABELS, _resolve_crop_icon, format_local_timestamp, normalize_role
from db import get_connection, run_db
from schemas import (
    BatchDocumentResponse,
    CreateBatchRequest,
    CreateBatchResponse,
    CustodyTransferRequest,
    CustodyTransferResponse,
    ReviewCreateRequest,
    SpoilageReportRequest,
    SpoilageReportResponse,
)

router = APIRouter()


@router.post("/batches", response_model=CreateBatchResponse)
@router.post("/api/batches", response_model=CreateBatchResponse)
async def post_batch(payload: CreateBatchRequest):
    batch_id = (payload.batch_id or f"BAT-{payload.crop_name[:3].upper()}-{int(time.time())}").strip()
    harvest_date = payload.harvest_date or datetime.now(timezone.utc).strftime("%Y-%m-%d")

    if payload.quantity_kg is not None:
        qty_kg = float(payload.quantity_kg)
    elif payload.quantity_tonnes is not None:
        qty_kg = float(payload.quantity_tonnes) * 1000.0
    else:
        qty_kg = 500.0

    if payload.price_paise is not None:
        price_paise = int(payload.price_paise)
    elif payload.price_inr is not None:
        price_paise = int(round(float(payload.price_inr) * 100))
    else:
        price_paise = 100_000  # Rs. 1,000.00 default if omitted

    try:
        res = await chain.exec_chain(
            projection.create_batch_onchain,
            batch_id=batch_id,
            crop_name=payload.crop_name.strip(),
            origin_farm=payload.origin_farm.strip(),
            harvest_date=harvest_date,
            quantity_kg=qty_kg,
            price_paise=price_paise,
            category=payload.category,
            shelf_life_days=payload.shelf_life_days,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"On-chain batch registration failed: {e}")

    return CreateBatchResponse(
        batch_id=res["batch_id"],
        crop_name=res["crop_name"],
        origin_farm=res["origin_farm"],
        harvest_date=res["harvest_date"],
        quantity_kg=res["quantity_kg"],
        farmer_base_price_paise=res["farmer_base_price_paise"],
        active_price_paise=res["active_price_paise"],
        tx_hash=res["tx_hash"],
        block_number=res.get("block_number"),
        gas_used=res.get("gas_used"),
    )


@router.post("/batches/{batch_id}/custody", response_model=CustodyTransferResponse)
@router.post("/api/batches/{batch_id}/custody", response_model=CustodyTransferResponse)
async def post_custody(batch_id: str, payload: CustodyTransferRequest):
    state_upper = payload.state.strip().upper()
    default_to_role = {
        "IN_TRANSIT": "logistics",
        "IN_STORAGE": "darkstore",
        "AT_RETAIL": "darkstore",
        "SOLD": "consumer",
    }.get(state_upper, "logistics")
    to_role = payload.to_role or payload.to_holder or default_to_role

    try:
        res = await chain.exec_chain(
            projection.transfer_custody_onchain,
            batch_id=batch_id,
            to_role=to_role,
            new_state=state_upper,
            next_asking_price_paise=int(payload.price_paise or 0),
            actor_role=payload.actor_role,
        )
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"On-chain custody transfer failed: {e}")

    return CustodyTransferResponse(**res)


@router.post("/batches/{batch_id}/spoilage", response_model=SpoilageReportResponse)
@router.post("/api/batches/{batch_id}/spoilage", response_model=SpoilageReportResponse)
async def post_spoilage(batch_id: str, payload: SpoilageReportRequest):
    if payload.deduction_bps is not None:
        bps = int(payload.deduction_bps)
    elif payload.deduction_pct is not None:
        bps = int(round(float(payload.deduction_pct) * 100))
    else:
        raise HTTPException(status_code=400, detail="Provide deduction_bps (1..10000) or deduction_pct (0..100)")

    if not (1 <= bps <= 10000):
        raise HTTPException(status_code=400, detail="Deduction must be between 1 and 10000 bps (0.01% - 100%)")

    try:
        res = await chain.exec_chain(
            projection.report_spoilage_onchain,
            batch_id=batch_id,
            reporter_role=payload.reporter_role,
            deduction_bps=bps,
            remark=payload.remark,
        )
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"On-chain spoilage report failed: {e}")

    return SpoilageReportResponse(
        batch_id=res["batch_id"],
        reporter_role=res["reporter_label"],
        stage=res["stage"],
        deduction_bps=res["deduction_bps"],
        price_before_paise=res["price_before_paise"],
        price_after_paise=res["price_after_paise"],
        deduction_paise=res["deduction_paise"],
        remark=res["remark"],
        tx_hash=res["tx_hash"],
        block_number=res.get("block_number"),
        gas_used=res.get("gas_used"),
    )


def _list_batches_sync(state: Optional[str]):
    conn = get_connection()
    try:
        if state:
            rows = conn.execute(
                "SELECT * FROM batches WHERE current_state = ? ORDER BY created_at DESC",
                (state.upper(),),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM batches ORDER BY created_at DESC").fetchall()

        return [
            {
                "batch_id": r["batch_id"],
                "batchId": r["batch_id"],
                "crop_name": r["crop_name"],
                "cropName": r["crop_name"],
                "category": r["category"],
                "image": _resolve_crop_icon(r["crop_name"], r["category"]),
                "origin_farm": r["origin_farm"],
                "originFarm": r["origin_farm"],
                "harvest_date": r["harvest_date"],
                "harvestDate": r["harvest_date"],
                "quantity_kg": float(r["quantity_kg"]),
                "quantityKg": float(r["quantity_kg"]),
                "quantity": f"{int(r['quantity_kg'])} kg",
                "farmer_name": "Farmer",
                "farmer_base_price_paise": int(r["farmer_base_price_paise"]),
                "active_price_paise": int(r["active_price_paise"]),
                "price_inr": round(int(r["active_price_paise"]) / 100.0, 2),
                "current_state": r["current_state"],
                "currentState": r["current_state"],
                "current_state_label": STATE_LABELS.get(r["current_state"], r["current_state"]),
                "current_holder": ROLE_LABELS.get(r["current_holder_role"], r["current_holder_role"]),
                "current_holder_role": r["current_holder_role"],
                "is_spoiled": bool(r["is_spoiled"]),
                "total_spoilage_deduction_paise": int(r["total_spoilage_deduction_paise"] or 0),
                "created_at": format_local_timestamp(r["created_at"]),
            }
            for r in rows
        ]
    finally:
        conn.close()


@router.get("/batches")
@router.get("/api/batches")
async def list_all_batches(state: Optional[str] = None):
    return await run_db(_list_batches_sync, state)


def _get_batch_sync(batch_id: str, viewer_role: str):
    data = projection.get_batch_traceability_data(batch_id, viewer_role)
    if not data:
        return None
    active_paise = data["activePricePaise"]
    return {
        "batch_id": data["batchId"],
        "crop_name": data["product"],
        "category": data["category"],
        "farmer_name": "Farmer",
        "origin_farm": data["originFarm"],
        "harvest_date": data["harvestDate"],
        "quantity": data["quantity"],
        "quantity_kg": data["quantityKg"],
        "current_state": data["currentState"],
        "current_holder": data["currentHolder"],
        "farmer_base_price_paise": data["farmerBasePricePaise"],
        "active_price_paise": active_paise,
        "latest_price_inr": round(active_paise / 100.0, 2),
        "suggested_logistics_price_inr": round((active_paise * 1.15) / 100.0, 2),
        "suggested_darkstore_price_inr": round((active_paise * 1.15) / 100.0, 2),
        "is_spoiled": data["isSpoiled"],
        "spoilage_reports": data["spoilageReports"],
        "events": data["steps"],
    }


@router.get("/batches/{batch_id}")
@router.get("/api/batches/{batch_id}")
async def get_batch_by_id(batch_id: str, role: str = Query("farmer")):
    data = await run_db(_get_batch_sync, batch_id, role)
    if not data:
        raise HTTPException(status_code=404, detail=f"Batch {batch_id} not found")
    return data


@router.get("/batches/{batch_id}/traceability")
@router.get("/api/batches/{batch_id}/traceability")
async def get_batch_traceability(batch_id: str, role: str = Query("farmer")):
    data = await run_db(projection.get_batch_traceability_data, batch_id, role)
    if not data:
        raise HTTPException(status_code=404, detail=f"Batch {batch_id} not found")
    return data


@router.post("/batches/{batch_id}/documents", response_model=BatchDocumentResponse)
@router.post("/api/batches/{batch_id}/documents", response_model=BatchDocumentResponse)
async def upload_batch_document(
    batch_id: str,
    file: UploadFile = File(...),
    doc_type: str = Form("QUALITY_CERTIFICATE"),
):
    def _exists():
        conn = get_connection()
        try:
            return conn.execute("SELECT 1 FROM batches WHERE batch_id = ?", (batch_id,)).fetchone() is not None
        finally:
            conn.close()

    if not await run_db(_exists):
        raise HTTPException(status_code=404, detail=f"Batch {batch_id} not found")

    file_bytes = await file.read()
    filename = file.filename or "document.pdf"
    pin_result = await run_db(ipfs.pin_document, file_bytes, filename, doc_type.upper())
    ipfs_uri = pin_result["ipfs_uri"]

    tx_bundle = await chain.exec_chain(chain.set_batch_document, batch_id, doc_type.upper(), ipfs_uri)
    tx_hash = tx_bundle["tx_hash"]
    block_num = tx_bundle.get("block_number")

    def _save_doc():
        conn = get_connection()
        try:
            cur = conn.execute(
                """
                INSERT INTO batch_documents (batch_id, doc_type, ipfs_cid, file_name, tx_hash, block_number)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (batch_id, doc_type.upper(), ipfs_uri, filename, tx_hash, block_num),
            )
            doc_id = cur.lastrowid
            conn.commit()
            row = conn.execute("SELECT * FROM batch_documents WHERE id = ?", (doc_id,)).fetchone()
            return BatchDocumentResponse(
                id=doc_id or 1,
                batch_id=batch_id,
                doc_type=doc_type.upper(),
                ipfs_cid=ipfs_uri,
                file_name=filename,
                uploaded_at=str(row["uploaded_at"]) if row else datetime.now(timezone.utc).isoformat(),
                gateway_url=pin_result["gateway_url"],
                tx_hash=tx_hash,
            )
        finally:
            conn.close()

    return await run_db(_save_doc)


def _get_docs_sync(batch_id: str):
    conn = get_connection()
    try:
        rows = conn.execute("SELECT * FROM batch_documents WHERE batch_id = ? ORDER BY id DESC", (batch_id,)).fetchall()
        return [
            BatchDocumentResponse(
                id=r["id"],
                batch_id=r["batch_id"],
                doc_type=r["doc_type"],
                ipfs_cid=r["ipfs_cid"],
                file_name=r["file_name"],
                uploaded_at=str(r["uploaded_at"]),
                gateway_url=f"https://gateway.pinata.cloud/ipfs/{r['ipfs_cid'].replace('ipfs://', '')}",
                tx_hash=r["tx_hash"],
            )
            for r in rows
        ]
    finally:
        conn.close()


@router.get("/batches/{batch_id}/documents", response_model=List[BatchDocumentResponse])
@router.get("/api/batches/{batch_id}/documents", response_model=List[BatchDocumentResponse])
async def get_batch_documents(batch_id: str):
    return await run_db(_get_docs_sync, batch_id)


def _create_review_sync(batch_id: str, payload: ReviewCreateRequest):
    conn = get_connection()
    try:
        b = conn.execute("SELECT current_state FROM batches WHERE batch_id = ?", (batch_id,)).fetchone()
        if not b:
            raise LookupError(f"Batch {batch_id} not found")
        if b["current_state"] != "SOLD":
            raise ValueError(f"Only SOLD batches can receive verified reviews (current: {b['current_state']})")
        now_str = datetime.now(timezone.utc).isoformat()
        conn.execute(
            """
            INSERT INTO batch_reviews (batch_id, rating, comment, freshness_score, reviewer_address, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (batch_id, payload.rating, payload.comment, payload.freshness_score, payload.reviewer_address, now_str),
        )
        conn.commit()
        rows = conn.execute("SELECT rating, freshness_score FROM batch_reviews WHERE batch_id = ?", (batch_id,)).fetchall()
        tot = len(rows)
        avg_r = round(sum(r["rating"] for r in rows) / tot, 1) if tot else payload.rating
        return {"success": True, "batch_id": batch_id, "average_rating": avg_r, "total_reviews": tot}
    finally:
        conn.close()


@router.post("/batches/{batch_id}/reviews")
@router.post("/api/batches/{batch_id}/reviews")
async def create_batch_review(batch_id: str, payload: ReviewCreateRequest):
    try:
        return await run_db(_create_review_sync, batch_id, payload)
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


def _get_reviews_sync(batch_id: str):
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT id, batch_id, rating, comment, freshness_score, reviewer_address, created_at FROM batch_reviews WHERE batch_id = ? ORDER BY id DESC",
            (batch_id,),
        ).fetchall()
        reviews = [dict(r) for r in rows]
        tot = len(reviews)
        avg_r = round(sum(r["rating"] for r in reviews) / tot, 1) if tot else None
        return {"batch_id": batch_id, "average_rating": avg_r, "total_reviews": tot, "reviews": reviews}
    finally:
        conn.close()


@router.get("/batches/{batch_id}/reviews")
@router.get("/api/batches/{batch_id}/reviews")
async def get_batch_reviews(batch_id: str):
    return await run_db(_get_reviews_sync, batch_id)
