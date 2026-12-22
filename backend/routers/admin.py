from fastapi import APIRouter, HTTPException, Query

import chain
import projection
from common import PARTICIPANT_ADDRESSES, ROLE_LABELS, ROLE_TO_ONCHAIN_MAP, normalize_role
from db import get_connection, reset_system_data, run_db
from schemas import AuthLoginRequest, ContractPauseRequest, RoleGrantRequest, WalletFundRequest

router = APIRouter()


@router.get("/admin/blockchain")
@router.get("/api/admin/blockchain")
async def get_admin_blockchain(limit: int = Query(20, ge=1, le=100)):
    """Live EVM RPC inspection: mined blocks, gas metrics, decoded transactions & Solidity events."""
    return await chain.exec_chain(chain.get_recent_blocks, limit)


def _contracts_projection_sync():
    conn = get_connection()
    try:
        state_rows = conn.execute(
            "SELECT current_state, COUNT(*) as cnt FROM batches GROUP BY current_state"
        ).fetchall()
        state_counts = {r["current_state"]: int(r["cnt"]) for r in state_rows}
        spoiled_cnt = conn.execute("SELECT COUNT(*) as cnt FROM batches WHERE is_spoiled = 1").fetchone()["cnt"]
        feed_rows = conn.execute(
            """
            SELECT wt.*, b.crop_name FROM wallet_transactions wt
            LEFT JOIN batches b ON b.batch_id = wt.batch_id
            ORDER BY wt.id DESC LIMIT 30
            """
        ).fetchall()
        wallet_rows = conn.execute("SELECT * FROM role_wallets ORDER BY role").fetchall()
        return {
            "stateCounts": state_counts,
            "spoiledBatchCount": int(spoiled_cnt),
            "walletsDb": [dict(w) for w in wallet_rows],
            "executionFeed": [dict(f) for f in feed_rows],
        }
    finally:
        conn.close()


@router.get("/admin/contracts")
@router.get("/api/admin/contracts")
async def get_admin_contracts():
    """Live smart contract state, on-chain INR wallet balances, RBAC accounts, and execution feed."""
    proj, onchain_balances, pause_status = (
        await run_db(_contracts_projection_sync),
        await chain.exec_chain(chain.get_onchain_role_balances),
        await chain.exec_chain(chain.get_contracts_pause_status),
    )

    wallets = []
    for role_key in ("admin", "farmer", "logistics", "darkstore", "consumer"):
        db_w = next((w for w in proj["walletsDb"] if w["role"] == role_key), {})
        live_paise = onchain_balances.get(role_key, int(db_w.get("balance_paise", 0)))
        wallets.append({
            "role": role_key,
            "displayName": ROLE_LABELS[role_key],
            "onchainRole": ROLE_TO_ONCHAIN_MAP[role_key],
            "address": PARTICIPANT_ADDRESSES[role_key],
            "balancePaise": live_paise,
            "totalCreditedPaise": int(db_w.get("total_credited_paise", 0)),
            "totalDebitedPaise": int(db_w.get("total_debited_paise", 0)),
        })

    return {
        "compiler": "solc 0.8.28 (EVM Paris)",
        "network": chain.modular_deployments.get("network", "localhost"),
        "chainId": chain.modular_deployments.get("chainId", 31337),
        "contracts": {
            "INRWalletLedger": chain.wallet_ledger_addr,
            "ProductRegistry": chain.product_registry_addr,
            "CustodyTransfer": chain.custody_transfer_addr,
            "ColdChainMonitor": chain.cold_chain_monitor_addr,
            "PolicyConfig": chain.policy_config_addr,
        },
        "pauseStatus": pause_status,
        "wallets": wallets,
        "stateMachine": {
            "REGISTERED": proj["stateCounts"].get("REGISTERED", 0),
            "IN_TRANSIT": proj["stateCounts"].get("IN_TRANSIT", 0),
            "IN_STORAGE": proj["stateCounts"].get("IN_STORAGE", 0),
            "AT_RETAIL": proj["stateCounts"].get("AT_RETAIL", 0),
            "SOLD": proj["stateCounts"].get("SOLD", 0),
            "SPOILAGE_DEGRADED": proj["spoiledBatchCount"],
        },
        "executionFeed": proj["executionFeed"],
    }


@router.get("/admin/users")
@router.get("/api/admin/users")
async def get_admin_users():
    wallets = []
    for role_key in ("admin", "farmer", "logistics", "darkstore", "consumer"):
        wallets.append({
            "role": role_key,
            "name": ROLE_LABELS[role_key],
            "onchain_role": ROLE_TO_ONCHAIN_MAP[role_key],
            "address": PARTICIPANT_ADDRESSES[role_key],
            "status": "ACTIVE",
        })
    return {"users": wallets, "participants": wallets}


@router.post("/auth/login")
@router.post("/api/auth/login")
async def auth_login(payload: AuthLoginRequest):
    norm = normalize_role(payload.role or "farmer")
    return {
        "success": True,
        "user": {
            "username": norm,
            "name": ROLE_LABELS[norm],
            "role": norm,
            "onchain_role": ROLE_TO_ONCHAIN_MAP[norm],
            "address": PARTICIPANT_ADDRESSES[norm],
            "status": "ACTIVE",
        },
    }


@router.post("/auth/logout")
@router.post("/api/auth/logout")
async def auth_logout():
    return {"success": True}


@router.post("/admin/wallets/fund")
@router.post("/api/admin/wallets/fund")
async def fund_admin_wallet(payload: WalletFundRequest):
    try:
        return await chain.exec_chain(projection.fund_wallet_onchain, payload.role, payload.amount_paise)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Wallet funding failed: {e}")


@router.post("/admin/roles/grant")
@router.post("/api/admin/roles/grant")
async def grant_admin_role(payload: RoleGrantRequest):
    try:
        return await chain.exec_chain(chain.grant_role, payload.role, payload.address)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"On-chain grantRole failed: {e}")


@router.post("/admin/roles/revoke")
@router.post("/api/admin/roles/revoke")
async def revoke_admin_role(payload: RoleGrantRequest):
    try:
        return await chain.exec_chain(chain.revoke_role, payload.role, payload.address)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"On-chain revokeRole failed: {e}")


@router.get("/admin/contracts/status")
@router.get("/api/admin/contracts/status")
async def get_admin_contracts_status():
    return await chain.exec_chain(chain.get_contracts_pause_status)


@router.post("/admin/contracts/pause")
@router.post("/api/admin/contracts/pause")
async def pause_admin_contract(payload: ContractPauseRequest):
    try:
        return await chain.exec_chain(chain.pause_contract, payload.contract)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to pause contract: {e}")


@router.post("/admin/contracts/unpause")
@router.post("/api/admin/contracts/unpause")
async def unpause_admin_contract(payload: ContractPauseRequest):
    try:
        return await chain.exec_chain(chain.unpause_contract, payload.contract)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to unpause contract: {e}")


@router.post("/admin/reset")
@router.post("/api/admin/reset")
@router.post("/admin/system-reset")
async def post_admin_reset(reset_chain: bool = True):
    try:
        evm_res = await chain.exec_chain(chain.reset_evm_and_redeploy) if reset_chain else {"redeployed": False}
        db_res = await run_db(reset_system_data, True)
        await run_db(projection.sync_wallets_from_chain)
        return {
            "status": "success",
            "message": "EVM chain reset, fresh contracts deployed, and database projection cleared.",
            "evm": evm_res,
            "database": db_res,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"System reset failed: {e}")


@router.post("/admin/seed")
@router.post("/api/admin/seed")
@router.post("/admin/seed-demo-data")
async def post_admin_seed(reset_first: bool = True, reset_chain: bool = False):
    try:
        from seeder import seed_optimal_demo_dataset
        return await chain.exec_chain(seed_optimal_demo_dataset, reset_first=reset_first, reset_chain=reset_chain)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"On-chain seeding failed: {e}")
