"""IoT device registry and physical ESP32 device-to-batch linking."""
from typing import Optional

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

import iot
from common import _resolve_crop_icon
from db import get_connection, run_db

router = APIRouter()


class DeviceRegisterRequest(BaseModel):
    device_id: str
    label: Optional[str] = None
    kind: Optional[str] = None


class DeviceAssignRequest(BaseModel):
    batch_id: str
    assigned_by: Optional[str] = None


class DeviceUnassignRequest(BaseModel):
    reason: Optional[str] = None


def _require_device(conn, device_id: str):
    row = conn.execute("SELECT * FROM iot_devices WHERE device_id = ?", (device_id,)).fetchone()
    if not row:
        raise LookupError(f"Device {device_id} is not registered")
    return row


def _list_devices_sync():
    conn = get_connection()
    try:
        rows = conn.execute("SELECT * FROM iot_devices ORDER BY kind, device_id").fetchall()
        return [iot.device_summary(conn, r) for r in rows]
    finally:
        conn.close()


@router.get("/devices")
@router.get("/api/devices")
async def list_devices():
    return await run_db(_list_devices_sync)


def _register_device_sync(payload: DeviceRegisterRequest):
    device_id = payload.device_id.strip()
    conn = get_connection()
    try:
        iot.register_device(conn, device_id, label=payload.label, kind=payload.kind, touch=True)
        conn.commit()
        return iot.device_summary(conn, _require_device(conn, device_id))
    finally:
        conn.close()


@router.post("/devices/register")
@router.post("/api/devices/register")
async def register_device(payload: DeviceRegisterRequest):
    if not payload.device_id.strip():
        raise HTTPException(status_code=400, detail="device_id is required")
    return await run_db(_register_device_sync, payload)


def _get_assignment_sync(device_id: str):
    conn = get_connection()
    try:
        _require_device(conn, device_id)
        return {"deviceId": device_id, "assignment": iot.active_assignment(conn, device_id)}
    finally:
        conn.close()


@router.get("/devices/{device_id}/assignment")
@router.get("/api/devices/{device_id}/assignment")
async def get_assignment(device_id: str):
    try:
        return await run_db(_get_assignment_sync, device_id)
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))


def _assign_device_sync(device_id: str, payload: DeviceAssignRequest):
    conn = get_connection()
    try:
        result = iot.assign_device(conn, device_id, payload.batch_id.strip(), payload.assigned_by)
        conn.commit()
        return {"deviceId": device_id, **result}
    finally:
        conn.close()


@router.post("/devices/{device_id}/assign")
@router.post("/api/devices/{device_id}/assign")
async def assign_device(device_id: str, payload: DeviceAssignRequest):
    try:
        return await run_db(_assign_device_sync, device_id, payload)
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))


def _unassign_device_sync(device_id: str, reason: Optional[str]):
    conn = get_connection()
    try:
        _require_device(conn, device_id)
        previous = iot.unassign_device(conn, device_id, reason)
        conn.commit()
        return {"deviceId": device_id, "previousBatchId": previous, "assignment": None}
    finally:
        conn.close()


@router.post("/devices/{device_id}/unassign")
@router.post("/api/devices/{device_id}/unassign")
async def unassign_device(device_id: str, payload: Optional[DeviceUnassignRequest] = None):
    try:
        return await run_db(_unassign_device_sync, device_id, payload.reason if payload else None)
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))


def _assignment_history_sync(device_id: str, limit: int):
    conn = get_connection()
    try:
        _require_device(conn, device_id)
        rows = conn.execute(
            """
            SELECT batch_id, assigned_at, unassigned_at, assigned_by, unassign_reason
            FROM device_assignments WHERE device_id = ? ORDER BY id DESC LIMIT ?
            """,
            (device_id, limit),
        ).fetchall()
        return [
            {
                "batchId": r["batch_id"],
                "assignedAt": r["assigned_at"],
                "unassignedAt": r["unassigned_at"],
                "assignedBy": r["assigned_by"],
                "reason": r["unassign_reason"],
            }
            for r in rows
        ]
    finally:
        conn.close()


@router.get("/devices/{device_id}/history")
@router.get("/api/devices/{device_id}/history")
async def assignment_history(device_id: str, limit: int = Query(50, ge=1, le=500)):
    try:
        return await run_db(_assignment_history_sync, device_id, limit)
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))


def _assignable_batches_sync(include_sold: bool):
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT batch_id, crop_name, origin_farm, farmer_name, current_state, created_at FROM batches ORDER BY created_at DESC"
        ).fetchall()
        out = []
        for r in rows:
            state = r["current_state"]
            if state == "SOLD" and not include_sold:
                continue
            linked = conn.execute(
                "SELECT device_id FROM device_assignments WHERE batch_id = ? AND unassigned_at IS NULL",
                (r["batch_id"],),
            ).fetchall()
            out.append({
                "batchId": r["batch_id"],
                "cropName": r["crop_name"],
                "originFarm": r["origin_farm"],
                "farmerName": r["farmer_name"],
                "image": _resolve_crop_icon(r["crop_name"]),
                "state": state,
                "stateLabel": iot.STATE_LABELS.get(state, state.title()),
                "linkedDevices": [x["device_id"] for x in linked],
            })
        order = {s: i for i, s in enumerate(["IN_TRANSIT", "IN_STORAGE", "AT_RETAIL", "REGISTERED", "SOLD"])}
        out.sort(key=lambda b: order.get(b["state"], 9))
        return out
    finally:
        conn.close()


@router.get("/iot/assignable-batches")
@router.get("/api/iot/assignable-batches")
async def assignable_batches(include_sold: bool = False):
    return await run_db(_assignable_batches_sync, include_sold)


def _batch_iot_sync(batch_id: str, recent: int):
    conn = get_connection()
    try:
        if not conn.execute("SELECT 1 FROM batches WHERE batch_id = ?", (batch_id,)).fetchone():
            raise LookupError(f"Batch {batch_id} not found")
        return iot.batch_iot(conn, batch_id, recent) or {
            "batchId": batch_id,
            "linked": False,
            "devices": [],
            "live": False,
            "latest": None,
            "lastFix": None,
            "shockEvents": 0,
            "tamperSeen": False,
            "recent": [],
        }
    finally:
        conn.close()


@router.get("/batches/{batch_id}/iot")
@router.get("/api/batches/{batch_id}/iot")
async def batch_iot(batch_id: str, recent: int = Query(20, ge=1, le=200)):
    try:
        return await run_db(_batch_iot_sync, batch_id, recent)
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))
