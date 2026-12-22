import os
from typing import Optional

from fastapi import APIRouter, HTTPException, Response

import chain
import ipfs
import settings
from common import ROLE_LABELS, format_local_timestamp, get_local_lan_ip, normalize_role
from db import get_connection, is_postgres, run_db

router = APIRouter()


def _health_sync():
    db_ok, db_error = True, None
    try:
        conn = get_connection()
        try:
            conn.execute("SELECT 1").fetchone()
        finally:
            conn.close()
    except Exception as e:
        db_ok, db_error = False, type(e).__name__

    try:
        chain_ok = bool(chain.w3.is_connected())
    except Exception:
        chain_ok = False

    return {
        "status": "ok" if db_ok else "degraded",
        "database": {"backend": "postgres" if is_postgres() else "sqlite_wal", "ok": db_ok, "error": db_error},
        "chain": {"connected": chain_ok},
        "ipfs": "pinata" if (os.getenv("PINATA_JWT") or os.getenv("PINATA_API_KEY")) else "local-fallback",
        **settings.describe(),
    }


@router.get("/health")
@router.get("/api/health")
async def health(response: Response):
    data = await run_db(_health_sync)
    if not data["database"]["ok"]:
        response.status_code = 503
    return data


@router.get("/network/info")
@router.get("/api/network/info")
async def network_info():
    ip = get_local_lan_ip()
    return {
        "lan_ip": ip,
        "frontend_port": 3000,
        "backend_port": 8000,
        "client_url": f"http://{ip}:3000",
        "api_url": f"http://{ip}:8000",
    }


def _notifications_sync(role: Optional[str]):
    conn = get_connection()
    try:
        norm_role = normalize_role(role) if role and role.lower() != "all" else None
        tx_rows = conn.execute(
            """
            SELECT wt.id, wt.batch_id, wt.event_type, wt.actor_role, wt.buyer_role, wt.seller_role,
                   wt.amount_paise, wt.remark, wt.tx_hash, wt.occurred_at, b.crop_name
            FROM wallet_transactions wt
            LEFT JOIN batches b ON b.batch_id = wt.batch_id
            ORDER BY wt.id DESC LIMIT 25
            """
        ).fetchall()

        notifications = []
        for r in tx_rows:
            if norm_role and norm_role not in (r["actor_role"], r["buyer_role"], r["seller_role"]) and norm_role != "admin":
                continue
            ev = r["event_type"]
            title = f"{ev.replace('_', ' ').title()}" + (f" • #{r['batch_id']}" if r["batch_id"] else "")
            notifications.append({
                "id": f"notif-{r['id']}",
                "recipient_role": norm_role or r["actor_role"],
                "category": ev,
                "title": title,
                "desc": r["remark"] or f"{r['crop_name'] or 'Batch'} updated by {ROLE_LABELS.get(r['actor_role'], r['actor_role'])}",
                "time": format_local_timestamp(r["occurred_at"]),
                "txHash": r["tx_hash"],
            })
        return notifications
    finally:
        conn.close()


@router.get("/notifications/all-users")
@router.get("/api/notifications")
async def get_universal_notifications(role: Optional[str] = None):
    return await run_db(_notifications_sync, role)


@router.get("/notifications/count")
@router.get("/api/notifications/count")
async def get_notifications_count(role: Optional[str] = None):
    items = await run_db(_notifications_sync, role)
    return {"count": len(items), "role": role or "all"}


@router.get("/ipfs/{cid}")
async def get_ipfs_asset(cid: str):
    clean_cid = cid.replace("ipfs://", "")
    content = await run_db(ipfs.get_pinned_content, clean_cid)
    if not content:
        raise HTTPException(status_code=404, detail="IPFS asset not found")
    media_type = "application/pdf"
    if clean_cid.endswith(".png") or (len(content) > 8 and b"PNG" in content[:8]):
        media_type = "image/png"
    elif clean_cid.endswith(".jpg") or (len(content) > 10 and (b"JFIF" in content[:10] or b"Exif" in content[:10])):
        media_type = "image/jpeg"
    return Response(content=content, media_type=media_type)
