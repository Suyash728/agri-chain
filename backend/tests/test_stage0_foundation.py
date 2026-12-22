import json
import os
import pathlib
import socket
import subprocess
import sys
import time
import urllib.request
from contextlib import contextmanager

import httpx
import numpy as np
import pytest
import pytest_asyncio

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
BACKEND_DIR = REPO_ROOT / "backend"
CONTRACTS_DIR = REPO_ROOT / "contracts"


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def _wait_rpc(url: str, timeout: float = 20.0) -> None:
    deadline = time.time() + timeout
    payload = json.dumps({"jsonrpc": "2.0", "method": "eth_blockNumber", "params": [], "id": 1}).encode()
    while time.time() < deadline:
        try:
            req = urllib.request.Request(url, data=payload, headers={"Content-Type": "application/json"}, method="POST")
            with urllib.request.urlopen(req, timeout=1.0) as resp:
                if resp.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError(f"Hardhat RPC at {url} did not start within {timeout}s")


@pytest.fixture(scope="module")
def isolated_env(tmp_path_factory):
    """Spin up an isolated SQLite WAL DB and an ephemeral Hardhat EVM node."""
    tmp_dir = tmp_path_factory.mktemp("stage0_isolated")
    db_file = tmp_dir / "stage0_test.db"
    port = _free_port()
    rpc_url = f"http://127.0.0.1:{port}"

    # Configure isolated env BEFORE importing backend modules
    os.environ["DATABASE_URL"] = ""
    os.environ["SQLITE_DB_PATH"] = str(db_file)
    os.environ["RPC_URL"] = rpc_url
    os.environ["APP_ENV"] = "development"
    os.environ["PRIVATE_KEY"] = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"

    if str(BACKEND_DIR) not in sys.path:
        sys.path.insert(0, str(BACKEND_DIR))

    # Start ephemeral Hardhat node
    log_path = tmp_dir / "hardhat_test.log"
    log_f = open(log_path, "w", encoding="utf-8")
    proc = subprocess.Popen(
        ["npx", "hardhat", "node", "--port", str(port)],
        cwd=str(CONTRACTS_DIR),
        stdout=log_f,
        stderr=log_f,
    )
    try:
        _wait_rpc(rpc_url, timeout=25.0)

        # Deploy contracts directly onto the ephemeral Hardhat node WITHOUT touching repo manifests or :8545
        deploy_out = tmp_dir / "deployments.json"
        node_script = tmp_dir / "deploy_rpc.mjs"
        node_script.write_text(
            f"""
import {{ ethers }} from "{(CONTRACTS_DIR / 'node_modules/ethers/lib.esm/index.js').as_posix()}";
import fs from "fs";

const provider = new ethers.JsonRpcProvider("{rpc_url}");
const keys = [
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
  "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
  "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a",
];
const wallets = keys.map((k) => new ethers.NonceManager(new ethers.Wallet(k, provider)));
const [admin, farmer, logistics, darkstore, consumer] = wallets;
const [adminAddr, farmerAddr, logisticsAddr, darkstoreAddr, consumerAddr] = await Promise.all(
  wallets.map((w) => w.getAddress())
);

function loadArt(name) {{
  return JSON.parse(fs.readFileSync("{CONTRACTS_DIR.as_posix()}/artifacts/contracts/" + name + ".sol/" + name + ".json", "utf-8"));
}}

async function deployContract(name, ...args) {{
  const art = loadArt(name);
  const factory = new ethers.ContractFactory(art.abi, art.bytecode, admin);
  const c = await factory.deploy(...args);
  await c.waitForDeployment();
  return c;
}}

const ledger = await deployContract("INRWalletLedger");
const registry = await deployContract("ProductRegistry");
const custody = await deployContract("CustodyTransfer", await ledger.getAddress());
const monitor = await deployContract("ColdChainMonitor");
const policy = await deployContract("PolicyConfig");

await (await ledger.grantRole(await ledger.SETTLER_ROLE(), await custody.getAddress())).wait();
const FARMER_ROLE = await registry.FARMER_ROLE();
const LOGISTICS_ROLE = await custody.LOGISTICS_ROLE();
const RETAILER_ROLE = await custody.RETAILER_ROLE();
const CONSUMER_ROLE = await custody.CONSUMER_ROLE();
const ORACLE_ROLE = await monitor.ORACLE_ROLE();

await (await registry.grantRole(FARMER_ROLE, adminAddr)).wait();
await (await registry.grantRole(FARMER_ROLE, farmerAddr)).wait();
await (await custody.grantRole(FARMER_ROLE, adminAddr)).wait();
await (await custody.grantRole(FARMER_ROLE, farmerAddr)).wait();
await (await custody.grantRole(LOGISTICS_ROLE, adminAddr)).wait();
await (await custody.grantRole(LOGISTICS_ROLE, logisticsAddr)).wait();
await (await custody.grantRole(RETAILER_ROLE, adminAddr)).wait();
await (await custody.grantRole(RETAILER_ROLE, darkstoreAddr)).wait();
await (await custody.grantRole(CONSUMER_ROLE, adminAddr)).wait();
await (await custody.grantRole(CONSUMER_ROLE, consumerAddr)).wait();
await (await monitor.grantRole(ORACLE_ROLE, adminAddr)).wait();

await (await ledger.setAllRoleAccounts(adminAddr, farmerAddr, logisticsAddr, darkstoreAddr, consumerAddr)).wait();
await (await ledger.setWalletBalance(farmerAddr, 0)).wait();
await (await ledger.setWalletBalance(logisticsAddr, 10_000_000)).wait();
await (await ledger.setWalletBalance(darkstoreAddr, 10_000_000)).wait();
await (await ledger.setWalletBalance(consumerAddr, 10_000_000)).wait();

const out = {{
  network: "localhost",
  chainId: 31337,
  roles: {{
    admin: adminAddr,
    farmer: farmerAddr,
    logistics: logisticsAddr,
    darkstore: darkstoreAddr,
    consumer: consumerAddr,
  }},
  contracts: {{
    INRWalletLedger: await ledger.getAddress(),
    ProductRegistry: await registry.getAddress(),
    CustodyTransfer: await custody.getAddress(),
    ColdChainMonitor: await monitor.getAddress(),
    PolicyConfig: await policy.getAddress(),
  }},
}};
fs.writeFileSync({json.dumps(str(deploy_out))}, JSON.stringify(out, null, 2));
""",
            encoding="utf-8",
        )
        subprocess.run(["node", str(node_script)], check=True)

        import chain
        from web3 import Web3
        chain.RPC_URL = rpc_url
        chain.w3 = Web3(Web3.HTTPProvider(rpc_url, request_kwargs={"timeout": 15}))
        chain.reload_contracts(deploy_out)

        from db import init_db
        init_db(db_file)

        from main import app
        yield app
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
        log_f.close()


@pytest_asyncio.fixture
async def client(isolated_env):
    transport = httpx.ASGITransport(app=isolated_env)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
        yield ac


@pytest.mark.asyncio
async def test_full_lifecycle_wallets_spoilage_and_hardware(client):
    # 1. Seed dataset via real Solidity smart contracts
    seed_resp = await client.post("/api/admin/seed?reset_first=true&reset_chain=false")
    assert seed_resp.status_code == 200, seed_resp.text
    seed_data = seed_resp.json()
    assert seed_data["batches_seeded"] == 5
    assert seed_data["counts"]["spoilage_reports"] >= 1

    # 2. Farmer creates a fresh batch
    b_id = "BAT-TEST-STAGE0"
    r_create = await client.post(
        "/api/batches",
        json={
            "batch_id": b_id,
            "crop_name": "Tomato",
            "origin_farm": "Test Farm Hub",
            "quantity_kg": 100,
            "price_paise": 500_000,  # Rs. 5,000.00
            "category": "vegetables",
        },
    )
    assert r_create.status_code == 200, r_create.text
    created = r_create.json()
    assert created["tx_hash"].startswith("0x")
    assert created["block_number"] >= 1

    # Check wallets before custody handoff
    f_before = (await client.get("/api/farmer/wallet")).json()["wallet"]["balancePaise"]
    l_before = (await client.get("/api/logistics/wallet")).json()["wallet"]["balancePaise"]

    # 3. Logistics Manager accepts custody -> settles Rs. 5,000 to Farmer, asks Rs. 6,000
    r_trans = await client.post(
        f"/api/batches/{b_id}/custody",
        json={"to_role": "logistics", "state": "IN_TRANSIT", "price_paise": 600_000},
    )
    assert r_trans.status_code == 200, r_trans.text
    trans_data = r_trans.json()
    assert trans_data["settled_paise"] == 500_000
    assert trans_data["active_price_paise"] == 600_000

    f_after = (await client.get("/api/farmer/wallet")).json()["wallet"]["balancePaise"]
    l_after = (await client.get("/api/logistics/wallet")).json()["wallet"]["balancePaise"]
    assert f_after == f_before + 500_000
    assert l_after == l_before - 500_000

    # 4. Physical ESP32 hardware registration, batch linking, and SHA-256 anchoring
    assert (await client.post("/devices/register", json={"device_id": "ESP32-PENTAD-01", "kind": "HARDWARE"})).status_code == 200
    assert (await client.post("/devices/ESP32-PENTAD-01/assign", json={"batch_id": b_id})).status_code == 200
    r_tel = await client.post(
        "/telemetry",
        json={
            "batch_id": b_id,
            "device_id": "ESP32-PENTAD-01",
            "temp_c": 4.8,
            "humidity_pct": 89.0,
            "tamper": False,
            "shock_delta": 0,
            "record_hash": "a" * 64,
        },
    )
    assert r_tel.status_code == 200, r_tel.text
    assert r_tel.json()["verdict"] == "VALID"
    assert r_tel.json()["tx_hash"].startswith("0x")

    # 5. Logistics Manager logs 25% spoilage -> Rs. 6,000 degrades to Rs. 4,500
    r_spoil = await client.post(
        f"/api/batches/{b_id}/spoilage",
        json={"reporter_role": "logistics", "deduction_bps": 2500, "remark": "25% bruising from shock"},
    )
    assert r_spoil.status_code == 200, r_spoil.text
    spoil_data = r_spoil.json()
    assert spoil_data["price_before_paise"] == 600_000
    assert spoil_data["price_after_paise"] == 450_000
    assert spoil_data["deduction_paise"] == 150_000

    # 6. Dark Store Manager receives batch -> settles degraded Rs. 4,500 to Logistics, lists at Rs. 5,500
    d_before = (await client.get("/api/darkstore/wallet")).json()["wallet"]["balancePaise"]
    r_ds = await client.post("/api/darkstore/receive", json={"batch_id": b_id, "price_paise": 550_000, "list_for_retail": True})
    assert r_ds.status_code == 200, r_ds.text
    d_after = (await client.get("/api/darkstore/wallet")).json()["wallet"]["balancePaise"]
    assert d_after == d_before - 450_000

    # 7. Consumer purchases batch -> settles Rs. 5,500 to Dark Store
    c_before = (await client.get("/api/consumer/wallet")).json()["wallet"]["balancePaise"]
    r_buy = await client.post("/api/consumer/checkout", json={"items": [{"batchId": b_id, "quantity": 1}]})
    assert r_buy.status_code == 200, r_buy.text
    c_after = (await client.get("/api/consumer/wallet")).json()["wallet"]["balancePaise"]
    assert c_after == c_before - 550_000

    # 8. Verify role-scoped price transparency
    tr_farmer = (await client.get(f"/api/batches/{b_id}/traceability?role=farmer")).json()
    tr_consumer = (await client.get(f"/api/batches/{b_id}/traceability?role=consumer")).json()
    assert tr_farmer["priceTrail"]["logisticsMarginPaise"] == -50_000  # Rs. 4,500 - Rs. 5,000
    assert tr_farmer["priceTrail"]["darkstoreMarginPaise"] == 100_000  # Rs. 5,500 - Rs. 4,500
    assert "logisticsMarginPaise" not in tr_consumer["priceTrail"]
    assert tr_consumer["priceTrail"]["consumerPricePaise"] == 550_000
    assert len(tr_consumer["spoilageReports"]) == 1

    # 9. Verify Admin live blockchain explorer & smart contract state inspector
    blk_res = (await client.get("/api/admin/blockchain?limit=10")).json()
    assert blk_res["connected"] is True
    assert blk_res["latestBlock"] > 0
    assert len(blk_res["blocks"]) > 0

    ctr_res = (await client.get("/api/admin/contracts")).json()
    assert ctr_res["stateMachine"]["SOLD"] >= 2
    assert len(ctr_res["wallets"]) == 5


@pytest.mark.asyncio
async def test_all_get_endpoints_sub_300ms_latency(client):
    # Ensure seeded data exists
    await client.post("/api/admin/seed?reset_first=true&reset_chain=false")
    batches = (await client.get("/api/batches")).json()
    bid = batches[0]["batchId"]

    endpoints = [
        "/api/health",
        "/api/batches",
        f"/api/batches/{bid}",
        f"/api/batches/{bid}/traceability?role=farmer",
        f"/api/batches/{bid}/traceability?role=consumer",
        "/api/farmer/kpis",
        "/api/farmer/crops",
        "/api/farmer/activity",
        "/api/farmer/inventory",
        "/api/farmer/orders",
        "/api/farmer/transactions",
        "/api/logistics/kpis",
        "/api/logistics/shipments",
        "/api/logistics/available-produce",
        "/api/logistics/transactions",
        "/api/darkstore/kpis",
        "/api/darkstore/inbound",
        "/api/darkstore/inventory",
        "/api/darkstore/expiry-alerts",
        "/api/darkstore/transactions",
        "/api/consumer/products",
        "/api/consumer/categories",
        "/api/consumer/orders",
        "/api/consumer/transactions",
        "/api/admin/contracts",
        "/api/admin/blockchain?limit=10",
        "/api/devices",
        "/api/iot/assignable-batches",
    ]

    all_ms = []
    per_endpoint_max = {}
    for ep in endpoints:
        timings = []
        for _ in range(5):
            t0 = time.perf_counter()
            resp = await client.get(ep)
            dt_ms = (time.perf_counter() - t0) * 1000.0
            assert resp.status_code == 200, f"{ep} returned {resp.status_code}: {resp.text}"
            timings.append(dt_ms)
            all_ms.append(dt_ms)
        per_endpoint_max[ep] = round(max(timings), 2)

    p95 = float(np.percentile(all_ms, 95))
    p99 = float(np.percentile(all_ms, 99))
    max_ms = max(all_ms)
    print(f"\n[Latency Benchmark] samples={len(all_ms)} mean={np.mean(all_ms):.2f}ms p95={p95:.2f}ms p99={p99:.2f}ms max={max_ms:.2f}ms")
    for ep, mx in sorted(per_endpoint_max.items(), key=lambda x: -x[1])[:5]:
        print(f"  slowest: {ep} -> {mx:.2f}ms")

    assert p99 < 300.0, f"P99 latency {p99:.2f}ms exceeded 300ms target!"
    assert max_ms < 300.0, f"Max endpoint latency {max_ms:.2f}ms exceeded 300ms target! Worst: {max(per_endpoint_max.items(), key=lambda x: x[1])}"
