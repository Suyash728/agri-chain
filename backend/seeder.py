"""
backend/seeder.py
-----------------
Seeds the AgriChain sample dataset using REAL Solidity smart contract executions
(ProductRegistry, CustodyTransfer, INRWalletLedger, ColdChainMonitor) so every
seeded batch, custody settlement, spoilage markdown, and wallet balance produces
real mined EVM blocks, gas receipts, and decoded events.
"""

import logging
import time
from datetime import datetime, timezone
from typing import Any, Dict

import chain
import iot
import projection
from db import get_connection, reset_system_data

logger = logging.getLogger("agrichain.seeder")
_SEED_COUNTER = 0


def seed_optimal_demo_dataset(reset_first: bool = True, reset_chain: bool = False) -> Dict[str, Any]:
    global _SEED_COUNTER
    _SEED_COUNTER += 1
    if reset_chain:
        chain.reset_evm_and_redeploy()
    if reset_first:
        reset_system_data(preserve_policies=True)
        conn = get_connection()
        try:
            projection.sync_wallets_from_chain(conn)
            conn.commit()
        finally:
            conn.close()

    today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    suffix = f"{int(time.time()) % 10000:04d}{_SEED_COUNTER}"
    seeded_batches = []

    # 1. Completed Golden Lifecycle: Alphonso Mango -> SOLD to Consumer
    b1 = f"BAT-MGO-{suffix}1"
    projection.create_batch_onchain(
        batch_id=b1,
        crop_name="Alphonso Mango",
        origin_farm="Ratnagiri Orchard Cluster",
        harvest_date=today_str,
        quantity_kg=250.0,
        price_paise=1_250_000,  # Rs. 12,500 (Rs. 50/kg)
        category="fruits",
        shelf_life_days=8,
    )
    projection.transfer_custody_onchain(b1, "logistics", "IN_TRANSIT", next_asking_price_paise=1_550_000)
    projection.transfer_custody_onchain(b1, "darkstore", "IN_STORAGE", next_asking_price_paise=1_950_000)
    projection.transfer_custody_onchain(b1, "darkstore", "AT_RETAIL", next_asking_price_paise=1_950_000)
    projection.transfer_custody_onchain(b1, "consumer", "SOLD", next_asking_price_paise=0)
    seeded_batches.append({"batch_id": b1, "crop": "Alphonso Mango", "state": "SOLD"})

    # 2. Transit Spoilage + Price Degradation Demo: Organic Field Tomatoes -> IN_STORAGE (ready for retail)
    b2 = f"BAT-TOM-{suffix}2"
    projection.create_batch_onchain(
        batch_id=b2,
        crop_name="Organic Field Tomatoes",
        origin_farm="Nashik Valley Cluster",
        harvest_date=today_str,
        quantity_kg=400.0,
        price_paise=1_000_000,  # Rs. 10,000 (Rs. 25/kg)
        category="vegetables",
        shelf_life_days=5,
    )
    projection.transfer_custody_onchain(b2, "logistics", "IN_TRANSIT", next_asking_price_paise=1_300_000)
    # Logistics logs 20% spoilage markdown on-chain -> active price drops from Rs. 13,000 to Rs. 10,400
    projection.report_spoilage_onchain(
        batch_id=b2,
        reporter_role="logistics",
        deduction_bps=2000,
        remark="Transit reefer cooling pause on NH-60 (20% bruising markdown applied)",
    )
    projection.transfer_custody_onchain(b2, "darkstore", "IN_STORAGE", next_asking_price_paise=1_280_000)
    projection.transfer_custody_onchain(b2, "darkstore", "AT_RETAIL", next_asking_price_paise=1_280_000)
    seeded_batches.append({"batch_id": b2, "crop": "Organic Field Tomatoes", "state": "AT_RETAIL (Spoilage Marked Down)"})

    # 3. Active In-Transit Batch (linked to physical ESP32 slot): Shimla Royal Apples -> IN_TRANSIT
    b3 = f"BAT-APL-{suffix}3"
    projection.create_batch_onchain(
        batch_id=b3,
        crop_name="Shimla Royal Apples",
        origin_farm="Himachal Orchard Hub",
        harvest_date=today_str,
        quantity_kg=300.0,
        price_paise=1_800_000,  # Rs. 18,000 (Rs. 60/kg)
        category="fruits",
        shelf_life_days=14,
    )
    projection.transfer_custody_onchain(b3, "logistics", "IN_TRANSIT", next_asking_price_paise=2_150_000)
    seeded_batches.append({"batch_id": b3, "crop": "Shimla Royal Apples", "state": "IN_TRANSIT"})

    # 4. Dark Store Storage (Near-Expiry candidate): Fresh Strawberries -> IN_STORAGE
    b4 = f"BAT-STR-{suffix}4"
    projection.create_batch_onchain(
        batch_id=b4,
        crop_name="Fresh Strawberries",
        origin_farm="Mahabaleshwar Berry Co-op",
        harvest_date=today_str,
        quantity_kg=100.0,
        price_paise=800_000,  # Rs. 8,000 (Rs. 80/kg)
        category="fruits",
        shelf_life_days=1,
    )
    projection.transfer_custody_onchain(b4, "logistics", "IN_TRANSIT", next_asking_price_paise=950_000)
    projection.transfer_custody_onchain(b4, "darkstore", "IN_STORAGE", next_asking_price_paise=1_150_000)
    seeded_batches.append({"batch_id": b4, "crop": "Fresh Strawberries", "state": "IN_STORAGE"})

    # 5. Fresh Harvest at Farm Gate: Sharbati Golden Wheat -> REGISTERED (waiting for Logistics pickup)
    b5 = f"BAT-WHT-{suffix}5"
    projection.create_batch_onchain(
        batch_id=b5,
        crop_name="Sharbati Golden Wheat",
        origin_farm="Sehore Grain Cluster",
        harvest_date=today_str,
        quantity_kg=500.0,
        price_paise=1_500_000,  # Rs. 15,000 (Rs. 30/kg)
        category="grains",
        shelf_life_days=90,
    )
    seeded_batches.append({"batch_id": b5, "crop": "Sharbati Golden Wheat", "state": "REGISTERED"})

    # Register physical ESP32 hardware slot (never virtual simulators)
    conn = get_connection()
    try:
        iot.register_device(conn, "ESP32-PENTAD-01", label="ESP32 Crate Node (Physical)", kind="HARDWARE")
        conn.commit()
        total_batches = conn.execute("SELECT COUNT(*) as c FROM batches").fetchone()["c"]
        total_custody = conn.execute("SELECT COUNT(*) as c FROM custody_events").fetchone()["c"]
        total_wtx = conn.execute("SELECT COUNT(*) as c FROM wallet_transactions").fetchone()["c"]
        total_spoilage = conn.execute("SELECT COUNT(*) as c FROM spoilage_reports").fetchone()["c"]
        wallets = chain.get_onchain_role_balances()
    finally:
        conn.close()

    return {
        "status": "success",
        "message": "Seeded live dataset via real Solidity smart contract transactions.",
        "seeded_batches": seeded_batches,
        "batches_seeded": int(total_batches),
        "counts": {
            "batches": int(total_batches),
            "custody_events": int(total_custody),
            "wallet_transactions": int(total_wtx),
            "spoilage_reports": int(total_spoilage),
        },
        "wallets_paise": wallets,
    }


if __name__ == "__main__":
    print("[*] Seeding AgriChain V2 dataset via smart contracts...")
    result = seed_optimal_demo_dataset(reset_first=True)
    print(f"[+] {result['message']}")
    print(f"    Counts: {result['counts']}")
