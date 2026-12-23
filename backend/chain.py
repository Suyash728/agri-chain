import asyncio
import os
import json
import time
import shutil
import logging
import threading
import pathlib
import subprocess
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from dotenv import load_dotenv
from web3 import Web3
from web3.middleware import ExtraDataToPOAMiddleware

from common import PARTICIPANT_ADDRESSES, address_to_role, normalize_role

logger = logging.getLogger("agrichain.chain")

ROOT_DIR = pathlib.Path(__file__).resolve().parents[1]
load_dotenv(dotenv_path=ROOT_DIR / ".env")

raw_rpc_url = os.getenv("RPC_URL", "http://127.0.0.1:8545").strip()
RPC_URL = (
    "https://polygon-amoy-bor-rpc.publicnode.com"
    if "rpc-amoy.polygon.technology" in raw_rpc_url
    else raw_rpc_url
)
_raw_pk = (os.getenv("PRIVATE_KEY") or "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80").strip()
PRIVATE_KEY = _raw_pk if _raw_pk.startswith("0x") else f"0x{_raw_pk}"
TX_RECEIPT_TIMEOUT = int(os.getenv("TX_RECEIPT_TIMEOUT", "120"))
MIN_PRIORITY_FEE_WEI = Web3.to_wei(float(os.getenv("MIN_PRIORITY_FEE_GWEI", "0")), "gwei")

# Standard Hardhat local node accounts #0..#4 (ONLY used when chain_id == 31337 and not production)
HARDHAT_ROLE_KEYS = {
    "admin": "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
    "farmer": "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
    "logistics": "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
    "darkstore": "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
    "consumer": "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a",
}

HARDHAT_DEFAULT_ADDRESS = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"

w3 = Web3(Web3.HTTPProvider(RPC_URL, request_kwargs={"timeout": 15}))
w3.middleware_onion.inject(ExtraDataToPOAMiddleware, layer=0)
default_account = w3.eth.account.from_key(PRIVATE_KEY)
owner_address = default_account.address

if os.getenv("APP_ENV", "").strip().lower() == "production" and owner_address.lower() == HARDHAT_DEFAULT_ADDRESS.lower():
    raise RuntimeError("APP_ENV=production with public Hardhat test key: set PRIVATE_KEY to a dedicated relayer key")

_SIGNER_LOCKS: Dict[str, threading.Lock] = {}
_LOCK_GUARD = threading.Lock()


def _lock_for(address: str) -> threading.Lock:
    low = address.lower()
    with _LOCK_GUARD:
        if low not in _SIGNER_LOCKS:
            _SIGNER_LOCKS[low] = threading.Lock()
        return _SIGNER_LOCKS[low]


def load_abi(contract_name: str) -> Optional[list]:
    mod_path = ROOT_DIR / "backend" / "modular-abis" / f"{contract_name}.json"
    if mod_path.exists():
        with open(mod_path, "r", encoding="utf-8") as f:
            data = json.load(f)
            return data if isinstance(data, list) else data.get("abi", data)
    art_path = ROOT_DIR / "contracts" / "artifacts" / "contracts" / f"{contract_name}.sol" / f"{contract_name}.json"
    if art_path.exists():
        with open(art_path, "r", encoding="utf-8") as f:
            data = json.load(f)
            return data.get("abi", data)
    return None


MODULAR_DEPLOYMENTS_PATH = ROOT_DIR / "backend" / "modular-deployments.json"
AMOY_DEPLOYMENTS_PATH = ROOT_DIR / "contracts" / "amoy-deployments.json"

modular_deployments: Dict[str, Any] = {}
deployed_contracts: Dict[str, str] = {}
wallet_ledger_addr: Optional[str] = None
product_registry_addr: Optional[str] = None
custody_transfer_addr: Optional[str] = None
cold_chain_monitor_addr: Optional[str] = None
policy_config_addr: Optional[str] = None

wallet_ledger_contract = None
product_registry_contract = None
custody_transfer_contract = None
cold_chain_monitor_contract = None
policy_config_contract = None
contract = None
_CONTRACTS_BY_ADDR: Dict[str, tuple[str, Any]] = {}


def _derive_public_role_address(role_name: str, network_name: str = "amoy") -> str:
    if role_name == "admin":
        return owner_address
    digest = Web3.keccak(text=f"agrichain-{network_name}-{role_name}-{owner_address.lower()}")
    return Web3.to_checksum_address(digest[-20:].hex())


def reload_contracts(deployments_path: Optional[pathlib.Path] = None) -> Dict[str, Any]:
    global modular_deployments, deployed_contracts
    global wallet_ledger_addr, product_registry_addr, custody_transfer_addr, cold_chain_monitor_addr, policy_config_addr
    global wallet_ledger_contract, product_registry_contract, custody_transfer_contract, cold_chain_monitor_contract, policy_config_contract, contract
    global _CONTRACTS_BY_ADDR

    is_prod_env = os.getenv("APP_ENV", "").strip().lower() == "production"
    is_local_rpc = "127.0.0.1" in RPC_URL or "localhost" in RPC_URL
    if deployments_path is not None:
        path_to_read = deployments_path
    elif (is_prod_env or not is_local_rpc) and AMOY_DEPLOYMENTS_PATH.exists():
        path_to_read = AMOY_DEPLOYMENTS_PATH
    elif MODULAR_DEPLOYMENTS_PATH.exists():
        path_to_read = MODULAR_DEPLOYMENTS_PATH
    else:
        path_to_read = AMOY_DEPLOYMENTS_PATH

    modular_deployments = {}
    if path_to_read.exists():
        try:
            with open(path_to_read, "r", encoding="utf-8") as f:
                modular_deployments = json.load(f)
        except Exception as e:
            logger.warning("Error reading %s: %s", path_to_read, e)

    # In production, never fall back to a stale localhost 31337 manifest if amoy-deployments exists
    manifest_is_local = modular_deployments.get("chainId", 31337) == 31337
    if deployments_path is None and (is_prod_env or not is_local_rpc) and manifest_is_local and AMOY_DEPLOYMENTS_PATH.exists():
        try:
            with open(AMOY_DEPLOYMENTS_PATH, "r", encoding="utf-8") as f:
                candidate = json.load(f)
            if candidate.get("chainId", 31337) != 31337:
                modular_deployments = candidate
                manifest_is_local = False
        except Exception:
            pass

    deployed_contracts = modular_deployments.get("contracts", {})
    wallet_ledger_addr = os.getenv("INR_WALLET_LEDGER_ADDRESS") or deployed_contracts.get("INRWalletLedger")
    product_registry_addr = os.getenv("PRODUCT_REGISTRY_ADDRESS") or deployed_contracts.get("ProductRegistry")
    custody_transfer_addr = os.getenv("CUSTODY_TRANSFER_ADDRESS") or deployed_contracts.get("CustodyTransfer")
    cold_chain_monitor_addr = os.getenv("COLD_CHAIN_MONITOR_ADDRESS") or deployed_contracts.get("ColdChainMonitor")
    policy_config_addr = os.getenv("POLICY_CONFIG_ADDRESS") or deployed_contracts.get("PolicyConfig")

    # Update role addresses if manifest specifies them (unless overridden on public networks)
    roles_from_manifest = modular_deployments.get("roles") or {}
    if not (is_prod_env and manifest_is_local):
        for rk in ("admin", "farmer", "logistics", "darkstore", "consumer"):
            if roles_from_manifest.get(rk):
                PARTICIPANT_ADDRESSES[rk] = Web3.to_checksum_address(roles_from_manifest[rk])

    env_role_map = {
        "admin": os.getenv("ADMIN_ADDRESS"),
        "farmer": os.getenv("FARMER_ADDRESS"),
        "logistics": os.getenv("LOGISTICS_ADDRESS"),
        "darkstore": os.getenv("DARKSTORE_ADDRESS") or os.getenv("RETAILER_ADDRESS"),
        "consumer": os.getenv("CONSUMER_ADDRESS"),
    }
    net_name = str(modular_deployments.get("network") or "amoy")
    for rk, addr_override in env_role_map.items():
        if addr_override and addr_override.strip():
            PARTICIPANT_ADDRESSES[rk] = Web3.to_checksum_address(addr_override.strip())
        elif is_prod_env and manifest_is_local:
            PARTICIPANT_ADDRESSES[rk] = _derive_public_role_address(rk, net_name)

    wallet_ledger_contract = None
    product_registry_contract = None
    custody_transfer_contract = None
    cold_chain_monitor_contract = None
    policy_config_contract = None
    _CONTRACTS_BY_ADDR = {}

    specs = [
        ("INRWalletLedger", wallet_ledger_addr),
        ("ProductRegistry", product_registry_addr),
        ("CustodyTransfer", custody_transfer_addr),
        ("ColdChainMonitor", cold_chain_monitor_addr),
        ("PolicyConfig", policy_config_addr),
    ]
    for cname, caddr in specs:
        if not caddr:
            continue
        abi = load_abi(cname)
        if not abi:
            continue
        c_obj = w3.eth.contract(address=w3.to_checksum_address(caddr), abi=abi)
        _CONTRACTS_BY_ADDR[caddr.lower()] = (cname, c_obj)
        if cname == "INRWalletLedger":
            wallet_ledger_contract = c_obj
        elif cname == "ProductRegistry":
            product_registry_contract = c_obj
        elif cname == "CustodyTransfer":
            custody_transfer_contract = c_obj
        elif cname == "ColdChainMonitor":
            cold_chain_monitor_contract = c_obj
        elif cname == "PolicyConfig":
            policy_config_contract = c_obj

    contract = product_registry_contract
    return deployed_contracts


reload_contracts()


def _is_local_hardhat() -> bool:
    if os.getenv("APP_ENV", "").strip().lower() == "production":
        return False
    try:
        return w3.eth.chain_id == 31337
    except Exception:
        return False


def _signer_for_role(role: Optional[str] = None):
    norm = normalize_role(role) if role else "admin"
    if _is_local_hardhat() and norm in HARDHAT_ROLE_KEYS:
        key = HARDHAT_ROLE_KEYS[norm]
        acct = w3.eth.account.from_key(key)
        return acct.address, key
    return owner_address, PRIVATE_KEY


def to_bytes32(batch_id: str | bytes) -> bytes:
    if isinstance(batch_id, bytes):
        if len(batch_id) == 32:
            return batch_id
        return batch_id.ljust(32, b"\0")[:32]
    if isinstance(batch_id, str):
        if batch_id.startswith("0x") and len(batch_id) == 66:
            return bytes.fromhex(batch_id[2:])
        raw = batch_id.encode("utf-8")
        if len(raw) <= 32:
            return raw.ljust(32, b"\0")
        return Web3.keccak(text=batch_id)
    raise ValueError(f"Unsupported batch_id type: {type(batch_id)}")


def _fee_params() -> dict:
    try:
        base_fee = w3.eth.get_block("latest").get("baseFeePerGas")
    except Exception:
        base_fee = None
    max_prio_env = os.getenv("MAX_PRIORITY_FEE_GWEI", "").strip()
    if base_fee is not None:
        try:
            priority = w3.eth.max_priority_fee
        except Exception:
            priority = Web3.to_wei(1, "gwei")
        priority = max(priority, MIN_PRIORITY_FEE_WEI)
        if max_prio_env:
            priority = min(priority, Web3.to_wei(float(max_prio_env), "gwei"))
            max_fee = base_fee + priority + Web3.to_wei(12, "gwei")
        else:
            max_fee = base_fee * 2 + priority
        return {"maxPriorityFeePerGas": priority, "maxFeePerGas": max_fee}
    return {"gasPrice": max(w3.eth.gas_price, MIN_PRIORITY_FEE_WEI)}


def _decode_receipt_events(receipt) -> List[Dict[str, Any]]:
    decoded: List[Dict[str, Any]] = []
    for log in getattr(receipt, "logs", []):
        addr = (log.get("address") or "").lower()
        pair = _CONTRACTS_BY_ADDR.get(addr)
        if not pair:
            continue
        cname, c_obj = pair
        for ev_abi in c_obj.abi:
            if ev_abi.get("type") != "event":
                continue
            ev_name = ev_abi["name"]
            try:
                ev_cls = getattr(c_obj.events, ev_name)
                parsed = ev_cls().process_log(log)
                args_clean = {}
                for k, v in dict(parsed["args"]).items():
                    if isinstance(v, (bytes, bytearray)):
                        args_clean[k] = "0x" + v.hex()
                    else:
                        args_clean[k] = v
                decoded.append({
                    "contract": cname,
                    "event": ev_name,
                    "args": args_clean,
                })
                break
            except Exception:
                continue
    return decoded


def _send_tx_bundle(target_contract, method_name: str, *args, signer_role: Optional[str] = None) -> Dict[str, Any]:
    if target_contract is None:
        raise RuntimeError(f"Target contract not configured for {method_name}")
    sender_addr, sender_key = _signer_for_role(signer_role)
    func = getattr(target_contract.functions, method_name)(*args)
    try:
        estimated_gas = func.estimate_gas({"from": sender_addr})
        gas_limit = int(estimated_gas * 1.3)
    except Exception as est_err:
        # Surface revert reasons immediately if estimate_gas reverted
        msg = str(est_err)
        if "revert" in msg.lower() or "custodytransfer:" in msg.lower() or "inrwalletledger:" in msg.lower() or "productregistry:" in msg.lower():
            raise RuntimeError(msg)
        gas_limit = 3_000_000

    lock = _lock_for(sender_addr)
    with lock:
        tx_params = {
            "chainId": w3.eth.chain_id,
            "from": sender_addr,
            "nonce": w3.eth.get_transaction_count(sender_addr, "pending"),
            "gas": gas_limit,
            **_fee_params(),
        }
        transaction = func.build_transaction(tx_params)
        signed_tx = w3.eth.account.sign_transaction(transaction, sender_key)
        raw_tx = getattr(signed_tx, "raw_transaction", None) or getattr(signed_tx, "rawTransaction")
        tx_hash = w3.eth.send_raw_transaction(raw_tx)

    receipt = w3.eth.wait_for_transaction_receipt(tx_hash, timeout=TX_RECEIPT_TIMEOUT)
    if receipt.status != 1:
        raise RuntimeError(f"Transaction reverted on-chain (status=0): {tx_hash.hex()}")

    hex_str = tx_hash.hex()
    tx_hex = f"0x{hex_str}" if not hex_str.startswith("0x") else hex_str
    events = _decode_receipt_events(receipt)
    return {
        "tx_hash": tx_hex,
        "block_number": int(receipt.blockNumber),
        "gas_used": int(receipt.gasUsed),
        "from_address": sender_addr,
        "to_address": target_contract.address,
        "events": events,
    }


def _send_tx(target_contract, method_name: str, *args, signer_role: Optional[str] = None) -> str:
    return _send_tx_bundle(target_contract, method_name, *args, signer_role=signer_role)["tx_hash"]


async def exec_chain(fn, *args, **kwargs):
    return await asyncio.to_thread(fn, *args, **kwargs)


# ==============================================================================
# DOMAIN CONTRACT WRITES
# ==============================================================================
def register_batch(
    batch_id: str,
    crop_name: str,
    origin_farm: str,
    harvest_date: int | str,
    quantity_kg: float = 500.0,
    base_price_paise: int = 0,
    farmer_address: Optional[str] = None,
) -> Dict[str, Any]:
    b32 = to_bytes32(batch_id)
    if isinstance(harvest_date, str):
        try:
            h_int = int(datetime.fromisoformat(harvest_date).timestamp())
        except Exception:
            try:
                h_int = int(harvest_date)
            except Exception:
                h_int = int(datetime.now(timezone.utc).timestamp())
    else:
        h_int = int(harvest_date)

    farmer_addr = w3.to_checksum_address(farmer_address or PARTICIPANT_ADDRESSES["farmer"])
    qty_int = max(1, int(round(quantity_kg)))
    price_int = max(0, int(base_price_paise))

    reg_bundle = _send_tx_bundle(
        product_registry_contract,
        "registerBatchWithDetails",
        b32, crop_name, origin_farm, h_int, qty_int, price_int, farmer_addr,
        signer_role="farmer",
    )

    cust_bundle = None
    if custody_transfer_contract:
        cust_bundle = _send_tx_bundle(
            custody_transfer_contract,
            "initializeCustodyWithPrice",
            b32, farmer_addr, price_int,
            signer_role="farmer",
        )

    return {
        "tx_hash": cust_bundle["tx_hash"] if cust_bundle else reg_bundle["tx_hash"],
        "register_tx_hash": reg_bundle["tx_hash"],
        "block_number": cust_bundle["block_number"] if cust_bundle else reg_bundle["block_number"],
        "gas_used": reg_bundle["gas_used"] + (cust_bundle["gas_used"] if cust_bundle else 0),
        "events": reg_bundle["events"] + (cust_bundle["events"] if cust_bundle else []),
        "farmer_address": farmer_addr,
    }


def transfer_custody(
    batch_id: str,
    to_role: str,
    new_state: int | str,
    next_asking_price_paise: int = 0,
    to_address: Optional[str] = None,
    signer_role: Optional[str] = None,
) -> Dict[str, Any]:
    b32 = to_bytes32(batch_id)
    state_map = {"REGISTERED": 0, "CREATED": 0, "IN_TRANSIT": 1, "IN_STORAGE": 2, "AT_RETAIL": 3, "SOLD": 4}
    state_int = state_map[new_state.upper()] if isinstance(new_state, str) else int(new_state)

    norm_to = normalize_role(to_role)
    target_addr = w3.to_checksum_address(to_address or PARTICIPANT_ADDRESSES[norm_to])
    actor = signer_role or norm_to

    bundle = _send_tx_bundle(
        custody_transfer_contract,
        "transferCustody",
        b32, target_addr, state_int, int(max(0, next_asking_price_paise)),
        signer_role=actor,
    )

    settled_paise = 0
    asking_paise = int(next_asking_price_paise)
    buyer_after = None
    seller_after = None
    from_addr = None

    for ev in bundle["events"]:
        if ev["event"] == "CustodyTransferred":
            from_addr = ev["args"].get("from")
            settled_paise = int(ev["args"].get("settledPaise", 0))
            asking_paise = int(ev["args"].get("nextAskingPricePaise", asking_paise))
        elif ev["event"] == "TransactionSettled":
            settled_paise = int(ev["args"].get("amountPaise", settled_paise))
            buyer_after = int(ev["args"].get("buyerBalanceAfterPaise"))
            seller_after = int(ev["args"].get("sellerBalanceAfterPaise"))

    return {
        **bundle,
        "from_address": from_addr,
        "to_address": target_addr,
        "settled_paise": settled_paise,
        "asking_price_paise": asking_paise,
        "buyer_balance_after_paise": buyer_after,
        "seller_balance_after_paise": seller_after,
    }


def report_spoilage(
    batch_id: str,
    reporter_role: str,
    deduction_bps: int,
    remark: str,
) -> Dict[str, Any]:
    b32 = to_bytes32(batch_id)
    norm_reporter = normalize_role(reporter_role)
    bundle = _send_tx_bundle(
        custody_transfer_contract,
        "reportSpoilage",
        b32, int(deduction_bps), remark,
        signer_role=norm_reporter,
    )

    spoil_data = {
        "price_before_paise": 0,
        "price_after_paise": 0,
        "deduction_paise": 0,
        "stage": "IN_TRANSIT",
        "reporter_role_label": norm_reporter,
    }
    state_names = {0: "REGISTERED", 1: "IN_TRANSIT", 2: "IN_STORAGE", 3: "AT_RETAIL", 4: "SOLD"}
    for ev in bundle["events"]:
        if ev["event"] == "SpoilageReported":
            a = ev["args"]
            spoil_data["price_before_paise"] = int(a.get("priceBeforePaise", 0))
            spoil_data["price_after_paise"] = int(a.get("priceAfterPaise", 0))
            spoil_data["deduction_paise"] = int(a.get("deductionPaise", 0))
            spoil_data["stage"] = state_names.get(int(a.get("stage", 1)), "IN_TRANSIT")
            spoil_data["reporter_role_label"] = a.get("reporterRole", norm_reporter)

    return {**bundle, **spoil_data}


def record_condition(batch_id: str, temp_deci_c: int, humidity_pct: int, breach: bool = False) -> Dict[str, Any]:
    b32 = to_bytes32(batch_id)
    return _send_tx_bundle(
        cold_chain_monitor_contract,
        "recordCondition",
        b32, int(temp_deci_c), int(humidity_pct), bool(breach),
        signer_role="admin",
    )


def anchor_hardware_batch(
    batch_id: str,
    device_id: str,
    record_hash_hex: str,
    temp_deci_c: int,
    humidity_pct: int,
    tamper: bool,
    shock_delta: int,
) -> Dict[str, Any]:
    b32 = to_bytes32(batch_id)
    clean_hex = record_hash_hex.replace("0x", "").ljust(64, "0")[:64]
    hash_bytes = bytes.fromhex(clean_hex)
    return _send_tx_bundle(
        cold_chain_monitor_contract,
        "anchorHardwareBatch",
        b32, device_id, hash_bytes, int(temp_deci_c), int(humidity_pct), bool(tamper), int(shock_delta),
        signer_role="admin",
    )


def record_conditions_batch(batch_ids: list, temps_deci_c: list, hums_pct: list, breaches: list) -> Dict[str, Any]:
    b32_list = [to_bytes32(b) for b in batch_ids]
    t_list = [int(t) for t in temps_deci_c]
    h_list = [int(h) for h in hums_pct]
    br_list = [bool(br) for br in breaches]
    return _send_tx_bundle(
        cold_chain_monitor_contract,
        "recordConditionsBatch",
        b32_list, t_list, h_list, br_list,
        signer_role="admin",
    )


def set_batch_document(batch_id: str, doc_type: str, ipfs_cid: str) -> Dict[str, Any]:
    b32 = to_bytes32(batch_id)
    return _send_tx_bundle(
        product_registry_contract,
        "setBatchDocument",
        b32, doc_type, ipfs_cid,
        signer_role="farmer",
    )


def fund_role_wallet(role: str, amount_paise: int) -> Dict[str, Any]:
    norm = normalize_role(role)
    addr = PARTICIPANT_ADDRESSES[norm]
    return _send_tx_bundle(
        wallet_ledger_contract,
        "fundWallet",
        Web3.to_checksum_address(addr), int(amount_paise),
        signer_role="admin",
    )


def get_onchain_role_balances() -> Dict[str, int]:
    if not wallet_ledger_contract:
        return {}
    try:
        f_b, l_b, d_b, c_b = wallet_ledger_contract.functions.getAllRoleBalances().call()
        return {
            "farmer": int(f_b),
            "logistics": int(l_b),
            "darkstore": int(d_b),
            "consumer": int(c_b),
        }
    except Exception as e:
        logger.warning("getAllRoleBalances failed: %s", e)
        return {}


ROLE_IDENTIFIERS = {
    "DEFAULT_ADMIN_ROLE": b"\x00" * 32,
    "FARMER_ROLE": Web3.keccak(text="FARMER_ROLE"),
    "LOGISTICS_ROLE": Web3.keccak(text="LOGISTICS_ROLE"),
    "RETAILER_ROLE": Web3.keccak(text="RETAILER_ROLE"),
    "CONSUMER_ROLE": Web3.keccak(text="CONSUMER_ROLE"),
    "ORACLE_ROLE": Web3.keccak(text="ORACLE_ROLE"),
}


def grant_role(role_name: str, account_address: str) -> dict:
    role_key = role_name.upper()
    if not role_key.endswith("_ROLE") and role_key != "DEFAULT_ADMIN_ROLE":
        role_key = f"{role_key}_ROLE"
    role_bytes = ROLE_IDENTIFIERS.get(role_key)
    if not role_bytes:
        raise ValueError(f"Unknown role: {role_name}")
    addr = w3.to_checksum_address(account_address)
    tx_hashes = {}
    targets = []
    if role_key in ("DEFAULT_ADMIN_ROLE", "FARMER_ROLE"):
        targets.extend([("ProductRegistry", product_registry_contract), ("CustodyTransfer", custody_transfer_contract)])
    elif role_key in ("LOGISTICS_ROLE", "RETAILER_ROLE", "CONSUMER_ROLE"):
        targets.append(("CustodyTransfer", custody_transfer_contract))
    elif role_key == "ORACLE_ROLE":
        targets.append(("ColdChainMonitor", cold_chain_monitor_contract))
    for name, c in targets:
        if c:
            tx_hashes[name] = _send_tx(c, "grantRole", role_bytes, addr, signer_role="admin")
    return {"role": role_key, "address": addr, "transactions": tx_hashes, "success": True}


def revoke_role(role_name: str, account_address: str) -> dict:
    role_key = role_name.upper()
    if not role_key.endswith("_ROLE") and role_key != "DEFAULT_ADMIN_ROLE":
        role_key = f"{role_key}_ROLE"
    role_bytes = ROLE_IDENTIFIERS.get(role_key)
    if not role_bytes:
        raise ValueError(f"Unknown role: {role_name}")
    addr = w3.to_checksum_address(account_address)
    tx_hashes = {}
    targets = []
    if role_key in ("DEFAULT_ADMIN_ROLE", "FARMER_ROLE"):
        targets.extend([("ProductRegistry", product_registry_contract), ("CustodyTransfer", custody_transfer_contract)])
    elif role_key in ("LOGISTICS_ROLE", "RETAILER_ROLE", "CONSUMER_ROLE"):
        targets.append(("CustodyTransfer", custody_transfer_contract))
    elif role_key == "ORACLE_ROLE":
        targets.append(("ColdChainMonitor", cold_chain_monitor_contract))
    for name, c in targets:
        if c:
            tx_hashes[name] = _send_tx(c, "revokeRole", role_bytes, addr, signer_role="admin")
    return {"role": role_key, "address": addr, "transactions": tx_hashes, "success": True}


def pause_contract(contract_name: str) -> dict:
    cmap = {
        "INRWalletLedger": wallet_ledger_contract,
        "ProductRegistry": product_registry_contract,
        "CustodyTransfer": custody_transfer_contract,
        "ColdChainMonitor": cold_chain_monitor_contract,
    }
    c = cmap.get(contract_name)
    if not c:
        raise ValueError(f"Unknown contract: {contract_name}")
    tx_hash = _send_tx(c, "pause", signer_role="admin")
    return {"contract": contract_name, "tx_hash": tx_hash, "paused": True, "success": True}


def unpause_contract(contract_name: str) -> dict:
    cmap = {
        "INRWalletLedger": wallet_ledger_contract,
        "ProductRegistry": product_registry_contract,
        "CustodyTransfer": custody_transfer_contract,
        "ColdChainMonitor": cold_chain_monitor_contract,
    }
    c = cmap.get(contract_name)
    if not c:
        raise ValueError(f"Unknown contract: {contract_name}")
    tx_hash = _send_tx(c, "unpause", signer_role="admin")
    return {"contract": contract_name, "tx_hash": tx_hash, "paused": False, "success": True}


def get_contracts_pause_status() -> dict:
    cmap = {
        "INRWalletLedger": wallet_ledger_contract,
        "ProductRegistry": product_registry_contract,
        "CustodyTransfer": custody_transfer_contract,
        "ColdChainMonitor": cold_chain_monitor_contract,
    }
    status = {}
    for name, c in cmap.items():
        try:
            status[name] = bool(c.functions.paused().call()) if c else False
        except Exception:
            status[name] = False
    return status


# ==============================================================================
# ADMIN LIVE BLOCKCHAIN EXPLORER & RESET HELPERS
# ==============================================================================
def _json_safe(val: Any) -> Any:
    if isinstance(val, (bytes, bytearray)):
        return "0x" + val.hex()
    if isinstance(val, dict):
        return {str(k): _json_safe(v) for k, v in val.items()}
    if isinstance(val, (list, tuple)):
        return [_json_safe(v) for v in val]
    return val


def _decode_tx_item(tx, receipt, contract_map_by_name: dict) -> Dict[str, Any]:
    to_addr = tx.get("to")
    from_addr = tx.get("from")
    tx_hash_raw = tx.get("hash")
    tx_hash = ("0x" + tx_hash_raw.hex()) if isinstance(tx_hash_raw, (bytes, bytearray)) else str(tx_hash_raw)

    contract_name = "EVM Deployment / Transfer"
    function_name = "contractDeploy" if not to_addr else "transfer"
    decoded_args: Dict[str, Any] = {}

    if to_addr and to_addr.lower() in _CONTRACTS_BY_ADDR:
        contract_name, c_obj = _CONTRACTS_BY_ADDR[to_addr.lower()]
        try:
            fn_obj, fn_params = c_obj.decode_function_input(tx.get("input", b""))
            function_name = fn_obj.fn_name
            decoded_args = _json_safe(fn_params)
        except Exception:
            function_name = "unknownCall"

    events = _decode_receipt_events(receipt) if receipt else []
    paise_settled = 0
    for ev in events:
        if ev["event"] == "TransactionSettled":
            paise_settled += int(ev["args"].get("amountPaise", 0))

    return {
        "txHash": tx_hash,
        "fromAddress": from_addr,
        "fromRole": address_to_role(from_addr, contract_map_by_name),
        "toAddress": to_addr,
        "toRole": address_to_role(to_addr, contract_map_by_name) if to_addr else "ContractCreation",
        "contractName": contract_name,
        "functionName": function_name,
        "args": decoded_args,
        "gasUsed": int(receipt.gasUsed) if receipt else 0,
        "status": int(receipt.status) if receipt else 1,
        "paiseSettled": paise_settled,
        "events": events,
    }


def _contract_map() -> Dict[str, Optional[str]]:
    return {
        "INRWalletLedger": wallet_ledger_addr,
        "ProductRegistry": product_registry_addr,
        "CustodyTransfer": custody_transfer_addr,
        "ColdChainMonitor": cold_chain_monitor_addr,
        "PolicyConfig": policy_config_addr,
    }


def _format_block_summary(blk, txs_out: List[Dict[str, Any]]) -> Dict[str, Any]:
    b_hash = blk["hash"].hex() if isinstance(blk["hash"], (bytes, bytearray)) else str(blk["hash"])
    p_hash = blk["parentHash"].hex() if isinstance(blk["parentHash"], (bytes, bytearray)) else str(blk["parentHash"])
    return {
        "number": int(blk["number"]),
        "hash": b_hash if b_hash.startswith("0x") else f"0x{b_hash}",
        "parentHash": p_hash if p_hash.startswith("0x") else f"0x{p_hash}",
        "timestamp": int(blk["timestamp"]),
        "timestampIso": datetime.fromtimestamp(int(blk["timestamp"]), tz=timezone.utc).isoformat(),
        "gasUsed": int(blk["gasUsed"]),
        "gasLimit": int(blk["gasLimit"]),
        "txCount": len(blk.transactions),
        "agrichainTxCount": len(txs_out),
        "transactions": txs_out,
    }


def get_recent_blocks(limit: int = 20) -> Dict[str, Any]:
    """Query live mined blocks, gas metrics, and decoded contract transactions from EVM RPC."""
    try:
        if not w3.is_connected():
            return {"connected": False, "chainId": None, "latestBlock": 0, "blocks": []}
        latest = int(w3.eth.block_number)
    except Exception as e:
        logger.warning("EVM RPC unavailable in get_recent_blocks: %s", e)
        return {"connected": False, "chainId": None, "latestBlock": 0, "blocks": [], "error": str(e)}
    start_block = max(0, latest - limit + 1)
    block_nums = list(range(latest, start_block - 1, -1))
    contract_map = _contract_map()

    def fetch_block(bn: int):
        return w3.eth.get_block(bn, full_transactions=True)

    with ThreadPoolExecutor(max_workers=8) as pool:
        raw_blocks = list(pool.map(fetch_block, block_nums))

        # Only fetch full receipts for AgriChain contracts/participants to keep public RPC latency sub-second
        watched_addrs = {
            a.lower()
            for a in (*contract_map.values(), *PARTICIPANT_ADDRESSES.values(), owner_address)
            if a
        }
        all_txs = []
        for blk in raw_blocks:
            for tx in blk.transactions:
                to_a = (tx.get("to") or "").lower()
                from_a = (tx.get("from") or "").lower()
                if to_a in watched_addrs or from_a in watched_addrs:
                    all_txs.append(tx["hash"])
        receipts_map = {}
        if all_txs:
            receipts = list(pool.map(w3.eth.get_transaction_receipt, all_txs[:50]))
            for h, r in zip(all_txs[:50], receipts):
                receipts_map[h] = r

    blocks_out = []
    for blk in raw_blocks:
        matching_txs = [
            tx for tx in blk.transactions
            if (tx.get("to") or "").lower() in watched_addrs
            or (tx.get("from") or "").lower() in watched_addrs
            or _is_local_hardhat()
        ]
        txs_out = [
            _decode_tx_item(tx, receipts_map.get(tx["hash"]), contract_map)
            for tx in matching_txs
        ]
        blocks_out.append(_format_block_summary(blk, txs_out))

    return {
        "connected": True,
        "chainId": int(w3.eth.chain_id),
        "latestBlock": latest,
        "blocks": blocks_out,
    }


def inspect_transaction(tx_hash: str) -> Dict[str, Any]:
    """Fetch and decode a live EVM transaction, receipt, inputs, and emitted events."""
    clean_hash = tx_hash.strip()
    if not clean_hash.startswith("0x") or len(clean_hash) != 66:
        raise ValueError("Invalid transaction hash (expected 0x + 64 hex characters)")
    tx = w3.eth.get_transaction(clean_hash)
    receipt = w3.eth.get_transaction_receipt(clean_hash)
    blk = w3.eth.get_block(int(receipt["blockNumber"]), full_transactions=False) if receipt else None

    contract_map = _contract_map()
    item = _decode_tx_item(tx, receipt, contract_map)
    item.update({
        "blockNumber": int(receipt["blockNumber"]) if receipt else None,
        "blockHash": ("0x" + blk["hash"].hex()) if blk and isinstance(blk.get("hash"), (bytes, bytearray)) else (str(blk.get("hash")) if blk else None),
        "timestamp": int(blk["timestamp"]) if blk else None,
        "timestampIso": datetime.fromtimestamp(int(blk["timestamp"]), tz=timezone.utc).isoformat() if blk else None,
        "transactionIndex": int(receipt["transactionIndex"]) if receipt else None,
        "nonce": int(tx.get("nonce", 0)),
        "effectiveGasPriceWei": int(receipt.get("effectiveGasPrice") or tx.get("gasPrice") or 0) if receipt else int(tx.get("gasPrice") or 0),
        "logCount": len(getattr(receipt, "logs", []) or []),
        "chainId": int(w3.eth.chain_id),
    })
    return item


def inspect_block(block_number: int) -> Dict[str, Any]:
    """Fetch and decode a specific block and its AgriChain/matching transactions from EVM RPC."""
    if block_number < 0:
        raise ValueError("Block number must be non-negative")
    blk = w3.eth.get_block(block_number, full_transactions=True)
    contract_map = _contract_map()
    watched_addrs = {
        a.lower()
        for a in (*contract_map.values(), *PARTICIPANT_ADDRESSES.values(), owner_address)
        if a
    }
    matching = [
        tx for tx in blk.transactions
        if (tx.get("to") or "").lower() in watched_addrs
        or (tx.get("from") or "").lower() in watched_addrs
        or _is_local_hardhat()
    ]
    with ThreadPoolExecutor(max_workers=8) as pool:
        receipts = list(pool.map(w3.eth.get_transaction_receipt, [t["hash"] for t in matching[:50]]))
    txs_out = [_decode_tx_item(tx, r, contract_map) for tx, r in zip(matching[:50], receipts)]
    return {"chainId": int(w3.eth.chain_id), "block": _format_block_summary(blk, txs_out)}


def reset_evm_and_redeploy() -> Dict[str, Any]:
    """Reset local Hardhat EVM (`hardhat_reset`) and redeploy modular contracts fresh."""
    if not _is_local_hardhat():
        # Non-Hardhat (e.g. testnet): reset role wallet balances on existing ledger contract
        if wallet_ledger_contract:
            _send_tx(wallet_ledger_contract, "setWalletBalance", PARTICIPANT_ADDRESSES["farmer"], 0, signer_role="admin")
            for rk in ("logistics", "darkstore", "consumer"):
                _send_tx(wallet_ledger_contract, "setWalletBalance", PARTICIPANT_ADDRESSES[rk], 10_000_000, signer_role="admin")
        return {"redeployed": False, "network": "non-hardhat", "contracts": deployed_contracts}

    # 1. Reset Hardhat state back to block 0
    w3.provider.make_request("hardhat_reset", [])

    # 2. Run Hardhat deployment script against localhost
    npx_bin = shutil.which("npx") or shutil.which("npx.cmd") or "npx"
    contracts_dir = ROOT_DIR / "contracts"
    res = subprocess.run(
        [npx_bin, "hardhat", "run", "scripts/deploy_amoy.cjs", "--network", "localhost"],
        cwd=str(contracts_dir),
        capture_output=True,
        text=True,
        timeout=60,
    )
    if res.returncode != 0:
        raise RuntimeError(f"Contract redeployment failed: {res.stderr or res.stdout}")

    new_contracts = reload_contracts()
    return {"redeployed": True, "network": "localhost", "contracts": new_contracts}
