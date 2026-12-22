import hashlib
import math
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, HTTPException

import chain
import iot
from db import get_connection, run_db
from schemas import (
    TelemetryBatchRequest,
    TelemetryBatchResponse,
    TelemetryRequest,
    TelemetryResponse,
)

router = APIRouter()


def _evaluate_policy(conn, batch_id: str, crop_hint: Optional[str], temp_c: float, humidity_pct: float, tamper: bool, shock_delta: int):
    batch_row = conn.execute("SELECT crop_name FROM batches WHERE batch_id = ?", (batch_id,)).fetchone()
    crop_name = (crop_hint or (batch_row["crop_name"] if batch_row else "tomato")).strip().lower()
    pol = conn.execute(
        "SELECT min_temp_c, max_temp_c, min_humidity, max_humidity FROM policy WHERE lower(crop_name) = ?",
        (crop_name,),
    ).fetchone()
    if not pol:
        for pr in conn.execute("SELECT * FROM policy").fetchall():
            if pr["crop_name"].lower() in crop_name or crop_name in pr["crop_name"].lower():
                pol = pr
                break

    reasons = []
    if pol:
        if temp_c < float(pol["min_temp_c"]) or temp_c > float(pol["max_temp_c"]):
            reasons.append("TEMPERATURE_OUT_OF_POLICY")
        if humidity_pct < float(pol["min_humidity"]) or humidity_pct > float(pol["max_humidity"]):
            reasons.append("HUMIDITY_OUT_OF_POLICY")
    if tamper:
        reasons.append("CRATE_TAMPER_DETECTED")
    if shock_delta > 0:
        reasons.append("TRANSIT_MECHANICAL_SHOCK_DETECTED")

    verdict = "BREACH" if reasons else "VALID"
    return verdict, reasons


def _persist_reading_pending(payload: TelemetryRequest):
    temp_c = payload.temp_c if payload.temp_c is not None else payload.temperature
    humidity_pct = payload.humidity_pct if payload.humidity_pct is not None else payload.humidity
    if temp_c is None or humidity_pct is None:
        raise ValueError("Missing temperature or humidity in telemetry payload")

    temp_f = float(temp_c)
    hum_f = float(humidity_pct)
    if not (math.isfinite(temp_f) and math.isfinite(hum_f)):
        raise ValueError("Non-finite temperature or humidity")
    if not (-40.0 <= temp_f <= 85.0 and 0.0 <= hum_f <= 100.0):
        raise ValueError("Sensor values outside physical hardware bounds")

    tamper = bool(payload.tamper) or (payload.tamper_status == "TAMPER_OPENED")
    shock_delta = int(payload.shock_delta or (1 if payload.tamper_status == "SHOCK_DETECTED" else 0))
    ts_str = payload.timestamp or datetime.now(timezone.utc).isoformat()
    rec_hash = payload.record_hash or hashlib.sha256(
        f"{payload.batch_id}|{payload.device_id or ''}|{ts_str}|{temp_f:.2f}|{hum_f:.2f}".encode()
    ).hexdigest()

    conn = get_connection()
    try:
        # RULES.md §3: persist before validating
        cur = conn.execute(
            """
            INSERT INTO readings (
                batch_id, device_id, temp_c, humidity_pct, record_hash,
                tamper, shock_delta, verdict, measured_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)
            """,
            (
                payload.batch_id, payload.device_id, temp_f, hum_f,
                rec_hash, int(tamper), shock_delta, ts_str,
            ),
        )
        reading_id = cur.lastrowid
        verdict, reasons = _evaluate_policy(conn, payload.batch_id, payload.crop_name, temp_f, hum_f, tamper, shock_delta)
        conn.commit()
        return reading_id, temp_f, hum_f, tamper, shock_delta, rec_hash, verdict, reasons
    finally:
        conn.close()


def _finalize_reading(reading_id: int, verdict: str, reason: Optional[str], tx_hash: Optional[str], block_num: Optional[int]):
    conn = get_connection()
    try:
        conn.execute(
            "UPDATE readings SET verdict = ?, reason = ?, tx_hash = ?, block_number = ? WHERE id = ?",
            (verdict, reason, tx_hash, block_num, reading_id),
        )
        conn.commit()
    finally:
        conn.close()


@router.post("/telemetry", response_model=TelemetryResponse)
@router.post("/api/telemetry", response_model=TelemetryResponse)
async def post_telemetry(payload: TelemetryRequest, anchor_onchain: bool = True):
    try:
        reading_id, temp_f, hum_f, tamper, shock_delta, rec_hash, verdict, reasons = await run_db(
            _persist_reading_pending, payload
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    reason_str = ", ".join(reasons) if reasons else None
    tx_hash = None
    block_num = None

    if anchor_onchain:
        temp_deci = int(round(temp_f * 10))
        hum_int = int(round(hum_f))
        if payload.device_id:
            bundle = await chain.exec_chain(
                chain.anchor_hardware_batch,
                payload.batch_id,
                payload.device_id,
                rec_hash,
                temp_deci,
                hum_int,
                tamper,
                shock_delta,
            )
        else:
            bundle = await chain.exec_chain(
                chain.record_condition,
                payload.batch_id,
                temp_deci,
                hum_int,
                verdict == "BREACH",
            )
        tx_hash = bundle["tx_hash"]
        block_num = bundle.get("block_number")

    await run_db(_finalize_reading, reading_id, verdict, reason_str, tx_hash, block_num)

    resp = TelemetryResponse(
        verdict=verdict,
        reason=reason_str,
        tx_hash=tx_hash,
        block_number=block_num,
        reading_id=reading_id,
        event_hash=rec_hash,
        disposition="ANCHORED_ON_CHAIN" if tx_hash else "LOGGED",
        reason_codes=reasons,
    )
    await run_db(iot.record_device_telemetry, payload, resp)
    return resp


@router.post("/telemetry/batch", response_model=TelemetryBatchResponse)
@router.post("/api/telemetry/batch", response_model=TelemetryBatchResponse)
async def post_telemetry_batch(batch_payload: TelemetryBatchRequest):
    results = []
    batch_items = []
    breach_count = 0

    for req in batch_payload.readings:
        resp = await post_telemetry(req, anchor_onchain=False)
        results.append(resp)
        if resp.verdict == "BREACH":
            breach_count += 1
        temp_f = float(req.temp_c if req.temp_c is not None else req.temperature)
        hum_f = float(req.humidity_pct if req.humidity_pct is not None else req.humidity)
        batch_items.append((resp.reading_id, req.batch_id, int(round(temp_f * 10)), int(round(hum_f)), resp.verdict == "BREACH"))

    batch_tx_hash = None
    block_num = None
    if batch_items:
        bundle = await chain.exec_chain(
            chain.record_conditions_batch,
            [x[1] for x in batch_items],
            [x[2] for x in batch_items],
            [x[3] for x in batch_items],
            [x[4] for x in batch_items],
        )
        batch_tx_hash = bundle["tx_hash"]
        block_num = bundle.get("block_number")

        def _update_batch_tx():
            conn = get_connection()
            try:
                for rid, _, _, _, _ in batch_items:
                    conn.execute(
                        "UPDATE readings SET tx_hash = ?, block_number = ? WHERE id = ?",
                        (batch_tx_hash, block_num, rid),
                    )
                conn.commit()
            finally:
                conn.close()

        await run_db(_update_batch_tx)
        for r in results:
            r.tx_hash = batch_tx_hash
            r.block_number = block_num

    return TelemetryBatchResponse(
        total_received=len(batch_payload.readings),
        valid_count=len(results) - breach_count,
        breach_count=breach_count,
        tx_hash=batch_tx_hash,
        block_number=block_num,
        results=results,
    )
