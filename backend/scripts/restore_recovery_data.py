"""
Restore recovered late-Nov / early-Dec ESP32 telemetry & batches from agrichain_esp32_recovery.zip
onto both Supabase PostgreSQL (+ Polygon Amoy V2 contracts) and local SQLite (+ local Hardhat EVM).

Usage:
  .venv/bin/python backend/scripts/restore_recovery_data.py --target supabase
  .venv/bin/python backend/scripts/restore_recovery_data.py --target local
"""
import argparse
import hashlib
import json
import os
import pathlib
import sys
import zipfile
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from dotenv import dotenv_values

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
BACKEND_DIR = REPO_ROOT / "backend"
DEFAULT_ZIP = pathlib.Path("/home/suyash/Desktop/agrichain_esp32_recovery.zip")
LOCAL_TRANSIT_DIR = REPO_ROOT / "hardware" / "transit_logs"


def _normalize_key(raw: str) -> str:
    k = (raw or "").strip().strip('"').strip("'")
    if not k:
        return ""
    return k if k.startswith("0x") else f"0x{k}"


def _configure_env(target: str, sqlite_path: Optional[str] = None, rpc_url: Optional[str] = None) -> None:
    root_env = dotenv_values(REPO_ROOT / ".env") if (REPO_ROOT / ".env").exists() else {}
    amoy_env = dotenv_values(REPO_ROOT / ".env.amoy") if (REPO_ROOT / ".env.amoy").exists() else {}

    if target == "supabase":
        db_url = (os.getenv("DATABASE_URL") or root_env.get("DATABASE_URL") or "").strip()
        if not db_url:
            raise RuntimeError("Missing DATABASE_URL in .env / environment for Supabase target")
        pk = _normalize_key(os.getenv("AMOY_PRIVATE_KEY") or amoy_env.get("PRIVATE_KEY") or root_env.get("PRIVATE_KEY") or "")
        if not pk:
            raise RuntimeError("Missing Polygon Amoy relayer PRIVATE_KEY")
        dep = json.loads((REPO_ROOT / "contracts" / "amoy-deployments.json").read_text(encoding="utf-8"))
        c = dep["contracts"]
        os.environ["APP_ENV"] = "production"
        os.environ["DATABASE_URL"] = db_url
        os.environ["RPC_URL"] = rpc_url or os.getenv("RPC_URL") or "https://polygon-amoy-bor-rpc.publicnode.com"
        os.environ["PRIVATE_KEY"] = pk
        os.environ["MIN_PRIORITY_FEE_GWEI"] = "26"
        os.environ["MAX_PRIORITY_FEE_GWEI"] = "28"
        os.environ["INR_WALLET_LEDGER_ADDRESS"] = c["INRWalletLedger"]
        os.environ["PRODUCT_REGISTRY_ADDRESS"] = c["ProductRegistry"]
        os.environ["CUSTODY_TRANSFER_ADDRESS"] = c["CustodyTransfer"]
        os.environ["COLD_CHAIN_MONITOR_ADDRESS"] = c["ColdChainMonitor"]
        os.environ["POLICY_CONFIG_ADDRESS"] = c["PolicyConfig"]
    elif target == "local":
        os.environ["APP_ENV"] = "development"
        os.environ["DATABASE_URL"] = ""
        os.environ["SQLITE_DB_PATH"] = sqlite_path or str(BACKEND_DIR / "agrichain.db")
        os.environ["RPC_URL"] = rpc_url or "http://127.0.0.1:8545"
        os.environ["PRIVATE_KEY"] = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"
        dev_dep = pathlib.Path("/tmp/agrichain-local-dev/deployments.json")
        if dev_dep.exists() and (rpc_url or "8545") in os.environ["RPC_URL"]:
            c = json.loads(dev_dep.read_text(encoding="utf-8"))["contracts"]
            os.environ["INR_WALLET_LEDGER_ADDRESS"] = c["INRWalletLedger"]
            os.environ["PRODUCT_REGISTRY_ADDRESS"] = c["ProductRegistry"]
            os.environ["CUSTODY_TRANSFER_ADDRESS"] = c["CustodyTransfer"]
            os.environ["COLD_CHAIN_MONITOR_ADDRESS"] = c["ColdChainMonitor"]
            os.environ["POLICY_CONFIG_ADDRESS"] = c["PolicyConfig"]
    else:
        raise ValueError(f"Unsupported target: {target}")


def extract_hardware_dumps_to_repo(zip_path: pathlib.Path) -> None:
    """Copy recovered .jsonl, .meta.json, chain_state.json, device_link.json into hardware/transit_logs/."""
    LOCAL_TRANSIT_DIR.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path) as z:
        for info in z.infolist():
            if info.is_dir():
                continue
            if info.filename.startswith("agri-chain/hardware/transit_logs/") and not info.filename.endswith(".gitkeep"):
                rel = info.filename.replace("agri-chain/hardware/transit_logs/", "")
                dest = LOCAL_TRANSIT_DIR / rel
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(z.read(info.filename))


def load_recovered_telemetry(zip_path: pathlib.Path) -> Tuple[Dict[str, Any], Dict[str, Any], List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Parse device_link.json, chain_state.json, and all 43 recovered .jsonl dumps."""
    sessions: List[Dict[str, Any]] = []
    frames: List[Dict[str, Any]] = []

    with zipfile.ZipFile(zip_path) as z:
        device_link = json.loads(z.read("agri-chain/hardware/transit_logs/device_link.json").decode("utf-8"))
        chain_state = json.loads(z.read("agri-chain/hardware/transit_logs/chain_state.json").decode("utf-8"))
        jsonl_names = sorted(f for f in z.namelist() if f.startswith("agri-chain/hardware/transit_logs/") and f.endswith(".jsonl"))

        for jf in jsonl_names:
            meta_name = jf.replace(".jsonl", ".meta.json")
            meta = json.loads(z.read(meta_name).decode("utf-8")) if meta_name in z.namelist() else {}
            fallback_iso = meta.get("synced_at")
            if not fallback_iso:
                stamp = pathlib.Path(jf).stem.replace("transit_dump_", "")
                fallback_iso = datetime.strptime(stamp, "%Y%m%d_%H%M%S").replace(tzinfo=timezone.utc).isoformat()

            session_frames = []
            for raw_line in z.read(jf).decode("utf-8", errors="replace").splitlines():
                if not raw_line.strip():
                    continue
                try:
                    rec = json.loads(raw_line)
                except Exception:
                    continue
                ts_val = rec.get("ts") or 0
                if isinstance(ts_val, (int, float)) and ts_val > 1_700_000_000:
                    measured_iso = datetime.fromtimestamp(float(ts_val), tz=timezone.utc).isoformat(timespec="seconds")
                else:
                    measured_iso = fallback_iso

                temp_c = rec.get("temp")
                hum_pct = rec.get("hum")
                shocks = int(rec.get("shocks") or 0)
                shock_delta = int(rec.get("shock_delta") or 0)
                tamper = 1 if rec.get("tamper") else 0
                # Wheat cold/ambient policy: 15-30C, 40-70% RH
                reasons = []
                if temp_c is not None and (float(temp_c) < 15.0 or float(temp_c) > 30.0):
                    reasons.append("TEMPERATURE_OUT_OF_POLICY")
                if hum_pct is not None and (float(hum_pct) < 40.0 or float(hum_pct) > 70.0):
                    reasons.append("HUMIDITY_OUT_OF_POLICY")
                if tamper:
                    reasons.append("CRATE_TAMPER_DETECTED")
                if shock_delta > 0:
                    reasons.append("TRANSIT_MECHANICAL_SHOCK_DETECTED")
                verdict = "BREACH" if reasons else "VALID"

                voc_vals = [v for v in (rec.get("co2_ppm"), rec.get("nh3_ppm")) if v is not None]
                voc_ppm = float(rec.get("nh3_ppm")) if rec.get("nh3_ppm") is not None else (float(voc_vals[0]) if voc_vals else None)

                item = {
                    "file": pathlib.Path(jf).name,
                    "measured_at": measured_iso,
                    "temp_c": float(temp_c) if temp_c is not None else None,
                    "humidity_pct": float(hum_pct) if hum_pct is not None else None,
                    "shocks": shocks,
                    "shock_delta": shock_delta,
                    "tamper": tamper,
                    "gps_fix": 1 if rec.get("gps_fix") else 0,
                    "latitude": float(rec.get("lat") or 0.0),
                    "longitude": float(rec.get("lon") or 0.0),
                    "voc_ppm": voc_ppm,
                    "light_lux": float(rec.get("lux")) if rec.get("lux") is not None else None,
                    "hash": rec.get("hash") or hashlib.sha256(raw_line.encode()).hexdigest(),
                    "verdict": verdict,
                    "reasons": reasons,
                }
                session_frames.append(item)
                frames.append(item)

            if session_frames:
                valid_temps = [x["temp_c"] for x in session_frames if x["temp_c"] is not None]
                valid_hums = [x["humidity_pct"] for x in session_frames if x["humidity_pct"] is not None]
                last = session_frames[-1]
                has_breach = any(x["verdict"] == "BREACH" for x in session_frames)
                all_reasons = sorted({r for x in session_frames for r in x["reasons"]})
                sessions.append({
                    "file": pathlib.Path(jf).name,
                    "measured_at": last["measured_at"],
                    "avg_temp_c": round(sum(valid_temps) / len(valid_temps), 2) if valid_temps else 29.0,
                    "avg_humidity_pct": round(sum(valid_hums) / len(valid_hums), 2) if valid_hums else 55.0,
                    "record_hash": last["hash"],
                    "tamper": 1 if any(x["tamper"] for x in session_frames) else 0,
                    "shock_delta": sum(x["shock_delta"] for x in session_frames),
                    "verdict": "BREACH" if has_breach else "VALID",
                    "reason": ", ".join(all_reasons) if all_reasons else None,
                })

    return device_link, chain_state, sessions, frames


def _ensure_batch_lifecycle(batch_id: str, crop_name: str, origin_farm: str, harvest_date: str,
                            qty_kg: float, base_paise: int, category: str, shelf_life: int,
                            steps: List[Tuple[str, str, int]]) -> None:
    import chain
    import projection
    from db import get_connection

    conn = get_connection()
    try:
        row = conn.execute("SELECT batch_id, current_state FROM batches WHERE batch_id = ?", (batch_id,)).fetchone()
    finally:
        conn.close()

    if not row:
        print(f"[+] Registering {batch_id} ({crop_name}) on-chain...")
        projection.create_batch_onchain(
            batch_id=batch_id,
            crop_name=crop_name,
            origin_farm=origin_farm,
            harvest_date=harvest_date,
            quantity_kg=qty_kg,
            price_paise=base_paise,
            category=category,
            shelf_life_days=shelf_life,
        )
        cur_state = "REGISTERED"
    else:
        cur_state = row["current_state"]
        print(f"[=] Batch {batch_id} already in DB ({cur_state})")

    order = {"REGISTERED": 0, "IN_TRANSIT": 1, "IN_STORAGE": 2, "AT_RETAIL": 3, "SOLD": 4}
    for to_role, next_state, next_price in steps:
        if order.get(cur_state, 0) >= order.get(next_state, 0):
            continue
        print(f"    -> Transferring {batch_id} to {next_state} ({to_role})...")
        projection.transfer_custody_onchain(batch_id, to_role, next_state, next_asking_price_paise=next_price)
        cur_state = next_state


def run_restore(target: str, zip_path: pathlib.Path, sqlite_path: Optional[str] = None, rpc_url: Optional[str] = None) -> None:
    _configure_env(target, sqlite_path=sqlite_path, rpc_url=rpc_url)
    if str(BACKEND_DIR) not in sys.path:
        sys.path.insert(0, str(BACKEND_DIR))

    import chain
    import iot
    import projection
    from db import PostgresConnectionWrapper, init_db, get_connection

    chain.reload_contracts()
    print(f"[*] Target={target} | ChainId={chain.w3.eth.chain_id} | Ledger={chain.wallet_ledger_addr} | Custody={chain.custody_transfer_addr}")

    # Initialize schema non-destructively & sync wallet balances from chain
    init_db()
    conn = get_connection()
    try:
        projection.sync_wallets_from_chain(conn)
        conn.commit()
    finally:
        conn.close()

    device_link, chain_state, sessions, frames = load_recovered_telemetry(zip_path)
    esp_meta = device_link.get("ESP32-PENTAD-01", {})
    esp_batch_id = esp_meta.get("batch_id") or "BATCH-MXBNFN3Q"
    esp_crop = "Sharbati Golden Wheat" if str(esp_meta.get("crop_name", "")).lower() == "wheat" else (esp_meta.get("crop_name") or "Sharbati Golden Wheat")
    esp_head = (chain_state.get("ESP32-PENTAD-01") or {}).get("head") or sessions[-1]["record_hash"]

    # 1. Recovered physical ESP32 batch: BATCH-MXBNFN3Q (SOLD)
    _ensure_batch_lifecycle(
        batch_id=esp_batch_id,
        crop_name=esp_crop,
        origin_farm="Sehore Wheat Cluster (ESP32 Node)",
        harvest_date="2026-11-29",
        qty_kg=500.0,
        base_paise=1_500_000,
        category="grains",
        shelf_life=90,
        steps=[
            ("logistics", "IN_TRANSIT", 1_850_000),
            ("darkstore", "IN_STORAGE", 2_250_000),
            ("darkstore", "AT_RETAIL", 2_250_000),
            ("consumer", "SOLD", 0),
        ],
    )

    # 2. Two companion active V2 batches so Consumer/DarkStore/Logistics/Farmer workflows are also testable
    _ensure_batch_lifecycle(
        batch_id="BAT-TOM-1206",
        crop_name="Organic Field Tomatoes",
        origin_farm="Nashik Valley Cluster",
        harvest_date="2026-12-06",
        qty_kg=400.0,
        base_paise=1_000_000,
        category="vegetables",
        shelf_life=10,
        steps=[
            ("logistics", "IN_TRANSIT", 1_280_000),
            ("darkstore", "IN_STORAGE", 1_520_000),
            ("darkstore", "AT_RETAIL", 1_520_000),
        ],
    )
    _ensure_batch_lifecycle(
        batch_id="BAT-MGO-1205",
        crop_name="Alphonso Mango",
        origin_farm="Ratnagiri Orchard Cluster",
        harvest_date="2026-12-05",
        qty_kg=250.0,
        base_paise=1_250_000,
        category="fruits",
        shelf_life=8,
        steps=[],
    )

    # 3. Anchor final ESP32 SHA-256 head on-chain via ColdChainMonitor
    conn = get_connection()
    try:
        already_readings = conn.execute(
            "SELECT COUNT(*) as c FROM readings WHERE batch_id = ? AND device_id = 'ESP32-PENTAD-01'",
            (esp_batch_id,),
        ).fetchone()["c"]
        already_telem = conn.execute(
            "SELECT COUNT(*) as c FROM device_telemetry WHERE batch_id = ? AND device_id = 'ESP32-PENTAD-01'",
            (esp_batch_id,),
        ).fetchone()["c"]
        iot.register_device(conn, "ESP32-PENTAD-01", label="ESP32 Crate Node (Physical)", kind="HARDWARE", touch=False)
        existing_link = iot.active_assignment(conn, "ESP32-PENTAD-01")
        if not existing_link or existing_link["batchId"] != esp_batch_id:
            iot.assign_device(conn, "ESP32-PENTAD-01", esp_batch_id, assigned_by="recovery-restore")
        conn.commit()
    finally:
        conn.close()

    anchor_tx, anchor_block = None, None
    if int(already_readings) == 0:
        final_sess = sessions[-1]
        print(f"[+] Anchoring ESP32-PENTAD-01 final SHA-256 chain head {esp_head[:16]}... on ColdChainMonitor...")
        anchor_bundle = chain.anchor_hardware_batch(
            batch_id=esp_batch_id,
            device_id="ESP32-PENTAD-01",
            record_hash_hex=esp_head,
            temp_deci_c=int(round(final_sess["avg_temp_c"] * 10)),
            humidity_pct=int(round(final_sess["avg_humidity_pct"])),
            tamper=bool(final_sess["tamper"]),
            shock_delta=int(final_sess["shock_delta"]),
        )
        anchor_tx = anchor_bundle["tx_hash"]
        anchor_block = anchor_bundle.get("block_number")

        conn = get_connection()
        try:
            is_pg = isinstance(conn, PostgresConnectionWrapper)
            last_reading_id = None
            for i, s in enumerate(sessions):
                is_last = (i == len(sessions) - 1)
                cur = conn.execute(
                    """
                    INSERT INTO readings (
                        batch_id, device_id, temp_c, humidity_pct, record_hash,
                        tamper, shock_delta, verdict, reason, tx_hash, block_number, measured_at
                    ) VALUES (?, 'ESP32-PENTAD-01', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        esp_batch_id,
                        s["avg_temp_c"],
                        s["avg_humidity_pct"],
                        s["record_hash"],
                        s["tamper"],
                        s["shock_delta"],
                        s["verdict"],
                        s["reason"],
                        anchor_tx if is_last else None,
                        anchor_block if is_last else None,
                        s["measured_at"],
                    ),
                )
                last_reading_id = cur.lastrowid

            # Record on-chain hardware anchor transaction in wallet_transactions for Admin explorer visibility
            conn.execute(
                """
                INSERT INTO wallet_transactions (
                    batch_id, tx_hash, block_number, gas_used, event_type, actor_role,
                    amount_paise, stage, remark, contract_name, function_name, params_json
                ) VALUES (?, ?, ?, ?, 'HARDWARE_ANCHOR', 'logistics', 0, 'IN_TRANSIT', ?, 'ColdChainMonitor', 'anchorHardwareBatch', ?)
                """,
                (
                    esp_batch_id,
                    anchor_tx,
                    anchor_block,
                    int(anchor_bundle.get("gas_used", 0)),
                    f"Restored 43 ESP32-PENTAD-01 sessions (4,101 frames, Nov 29 - Dec 6) SHA-256 head {esp_head[:16]}...",
                    json.dumps({"device_id": "ESP32-PENTAD-01", "sessions": len(sessions), "frames": len(frames), "head": esp_head}),
                ),
            )
            conn.commit()
            print(f"[+] Inserted {len(sessions)} session readings for {esp_batch_id} (anchor tx={anchor_tx})")
        finally:
            conn.close()

    if int(already_telem) == 0:
        print(f"[+] Bulk-inserting {len(frames)} ESP32-PENTAD-01 frames into device_telemetry...")
        conn = get_connection()
        try:
            is_pg = isinstance(conn, PostgresConnectionWrapper)
            rows_to_insert = [
                (
                    "ESP32-PENTAD-01",
                    esp_batch_id,
                    f["measured_at"],
                    f["measured_at"],
                    "esp32_flash_recovery",
                    f["temp_c"],
                    f["humidity_pct"],
                    f["shocks"],
                    f["shock_delta"],
                    f["tamper"],
                    f["gps_fix"],
                    f["latitude"],
                    f["longitude"],
                    f["voc_ppm"],
                    f["light_lux"],
                    f["verdict"],
                    None,
                )
                for f in frames
            ]
            sql = """
                INSERT INTO device_telemetry (
                    device_id, batch_id, received_at, measured_at, source, temp_c, humidity_pct,
                    shocks, shock_delta, tamper, gps_fix, latitude, longitude, voc_ppm, light_lux, verdict, reading_id
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """ if is_pg else """
                INSERT INTO device_telemetry (
                    device_id, batch_id, received_at, measured_at, source, temp_c, humidity_pct,
                    shocks, shock_delta, tamper, gps_fix, latitude, longitude, voc_ppm, light_lux, verdict, reading_id
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """
            if is_pg:
                with conn._conn.cursor() as pg_cur:
                    pg_cur.executemany(sql, rows_to_insert)
            else:
                conn.executemany(sql, rows_to_insert)
            conn.commit()
            print(f"[+] Restored {len(frames)} device_telemetry rows cleanly.")
        finally:
            conn.close()

    conn = get_connection()
    try:
        summary = {
            "batches": conn.execute("SELECT COUNT(*) as c FROM batches").fetchone()["c"],
            "custody_events": conn.execute("SELECT COUNT(*) as c FROM custody_events").fetchone()["c"],
            "wallet_transactions": conn.execute("SELECT COUNT(*) as c FROM wallet_transactions").fetchone()["c"],
            "readings": conn.execute("SELECT COUNT(*) as c FROM readings").fetchone()["c"],
            "device_telemetry": conn.execute("SELECT COUNT(*) as c FROM device_telemetry").fetchone()["c"],
            "iot_devices": conn.execute("SELECT COUNT(*) as c FROM iot_devices").fetchone()["c"],
            "device_assignments": conn.execute("SELECT COUNT(*) as c FROM device_assignments").fetchone()["c"],
        }
        print(f"[OK] {target.upper()} SUMMARY:", summary)
    finally:
        conn.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--target", choices=["supabase", "local"], required=True)
    parser.add_argument("--zip", default=str(DEFAULT_ZIP))
    parser.add_argument("--sqlite-path", default=None)
    parser.add_argument("--rpc-url", default=None)
    parser.add_argument("--extract-logs", action="store_true")
    args = parser.parse_args()

    zp = pathlib.Path(args.zip)
    if args.extract_logs:
        extract_hardware_dumps_to_repo(zp)
        print(f"[+] Extracted hardware dumps to {LOCAL_TRANSIT_DIR}")
    run_restore(args.target, zp, sqlite_path=args.sqlite_path, rpc_url=args.rpc_url)
