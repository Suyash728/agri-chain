# MEMORY.md — Decision Log

Dated record of what changed and **why**, newest first. It is not a specification. The current system is described in [`CLAUDE.md`](CLAUDE.md) and the constraints in [`RULES.md`](RULES.md). The session-by-session history up to 2026-11-08 is in [`docs/archive/MEMORY_FULL_ARCHIVE.md`](docs/archive/MEMORY_FULL_ARCHIVE.md).

**How to add an entry:** date, what changed, why, and anything a later agent must not undo. Keep it to a few lines and link to code or reports for detail.

---

## 2026-12-22 — Stage 5: Admin Portal Rebuild & Full Capstone V2 Verification (branch `overhaul/capstone-v2` -> `main`)
- **Clean-slate 3-page Admin portal:** Rebuilt `AdminPortalView.jsx`, `AdminSidebar.jsx`, and `AdminBottomNav.jsx` (and deleted obsolete `CleanSlateModal.jsx` + final fictional placeholder `"Kavita Deshmukh"` in `LoginModal.jsx`) into `Blockchain Explorer`, `Contracts & Visualizer`, and `Seed & Full Reset`.
- **Live Explorer & Contract Visualizer:** Queries `/api/admin/blockchain` and `/api/admin/contracts` for mined blocks, gas metrics, decoded Solidity events (`BatchRegistered`, `CustodyInitialized`, `CustodyTransferred`, `TransactionSettled`, `SpoilageLogged`), 5-role INR wallet balances with funding controls, pause/unpause circuit breakers, custody state-machine counters, and live on-chain sample seeding (`/api/admin/seed`). Auto-expands up to the 3 newest blocks containing transactions.
- **Verification:** `npm run build` (1.99s), Stage 5 + Full 5-Role Cross-Portal E2E Playwright audit (`[E2E 1/5 FARMER OK]` -> `[E2E 5/5 ADMIN EXPLORER OK]`, `/admin/*` latency 1.34ms–159.79ms, zero console/HTTP errors), Hardhat (`27/27`, 686ms), Pytest (`2/2`, 5.61s).

## 2026-12-22 — Stage 4: Consumer Portal Overhaul (branch `overhaul/capstone-v2`)
- **Consolidated marketplace & removed duplicate views:** Deleted 18 overlapping/redundant Consumer files (`ProductsView.jsx`, `ScanProductView.jsx`, `ProductJourneyView.jsx`, `BlockchainVerificationView.jsx`, `AddressModal.jsx`, `CartView.jsx`, `OrdersView.jsx`, etc.), removed `"Priya Sharma"` and the multi-address switcher, and standardized on 4 clean tabs (`Home`, `Origin & QR Trace`, `Transactions`, `Profile`).
- **Home & Checkout:** Built `HomeView.jsx` combining retail marketplace search/category filtering, Farmer share `%`, spoilage discount comparisons, INR cart/instant checkout (`POST /consumer/checkout`), and post-delivery spoilage remark submission (`reporter_role: "consumer"`).
- **Origin & QR Trace:** Built `OriginQRTraceView.jsx` merging `Farm Origin` and `Scan QR` with `/consumer/trace?batch=...` URL parsing, optional `BarcodeDetector` QR image decode, vertical `BatchDropdownSelector.jsx`, 4-stage custody timestamps, Farmer Fair Share vs Final Paid `₹`, and chain spoilage remarks.
- **Navigation fix:** Fixed a `ConsumerApp.jsx` effect dependency bug where `currentTab` locked deep-linked QR sessions onto `journey`.
- **Verification:** `npm run build` (2.03s), Stage 4 Playwright E2E + latency (`1.31ms`–`3.04ms`, zero console/HTTP errors), Hardhat (`27/27`, 689ms), Pytest (`2/2`, 5.63s).

## 2026-12-22 — Stage 3: Dark Store Manager Portal Overhaul (branch `overhaul/capstone-v2`)
- **Removed `Blockchain Verification` & legacy bloat:** Deleted `DarkStoreBlockchainView.jsx`, removed the `blockchain-verification` nav tab/route, deleted 11 cluttered legacy files (including hardcoded fake rider/store views `DispatchView.jsx` and `FulfillmentOrdersView.jsx`), and removed `"Anand Deshmukh"`, `"Pune Fresh Hub"`, `"Zepto"`, and `"Blinkit"` across `Dark_Store/`, `WalletConnect.jsx`, and `LoginModal.jsx`.
- **Rebuilt `Expiry Alerts` from scratch (renamed without slash):** Built `DarkStoreExpiryAlertsView.jsx` with urgency filter summary cards (`ALL`, `CRITICAL <=24h`, `WARNING <=72h`, `HEALTHY`), exact days/hours remaining countdowns, intake timestamps, linked ESP32 sensor telemetry, and inline per-batch on-chain `reportSpoilage` price markdown controls.
- **Streamlined Inventory & INR Ledger:** Built `DarkStoreInventoryView.jsx` (vertical `BatchDropdownSelector.jsx` + Logistics intake + Consumer retail listing), `DarkStoreDashboardView.jsx`, `DarkStoreTransactionsView.jsx` (procurement debits vs Consumer sale credits + spoilage adjustments), and `DarkStoreProfileView.jsx`. Fixed `App.jsx` `agrichain-data-updated` listener so normal mutations no longer unmount active views via `resetKey`.
- **Verification:** `npm run build` (2.15s), Stage 3 Playwright E2E + latency (`1.34ms`–`6.33ms`, zero console/HTTP errors), Hardhat (`27/27`, 697ms), Pytest (`2/2`, 5.63s).

## 2026-12-22 — Stage 2: Logistics Manager Portal Clean-Slate Rebuild (branch `overhaul/capstone-v2`)
- **Removed simulator & legacy bloat:** Deleted 12 legacy Logistics components/views (`LogisticAITrustView.jsx`, `AvailableProduceView.jsx`, `ProcurementOrdersView.jsx`, `TransportationView.jsx`, `StorageView.jsx`, `ShipmentTrackingView.jsx`, `TraceabilityView.jsx`, `InventoryView.jsx`, `LogisticDashboardView.jsx`, `LogisticKPICards.jsx`, and modals) and removed `"Vikram Malhotra"` / `"Safexpress Logistics"` references across `Logistic_Partner/`, `WalletConnect.jsx`, and `LoginModal.jsx`.
- **Minimal 4-tab portal (`overview`, `custody`, `transactions`, `profile`):**
  - Built `LogisticOverviewView.jsx` (INR Wallet Balance, Pending Pickups from Farmer with one-click `Receive into Transit`, Active Transit table).
  - Built `TransitCustodyView.jsx` reusing vertical `BatchDropdownSelector.jsx` for Farmer receipt (`REGISTERED -> IN_TRANSIT`), on-chain `reportSpoilage` remarks (`Minor -5%`, `Moderate -15%`, `Severe -30%`, or custom `%` degrading active price live), optional physical ESP32 hardware device link/unlink (`/devices`), and `Dark Store Manager` custody handoff (`IN_TRANSIT -> IN_STORAGE` settled via `RETAILER_ROLE`).
  - Built `TransactionsView.jsx` displaying Logistics-scoped INR debits/credits, `txHash`, block/gas metadata, Farmer purchase price vs Dark Store settlement margin, and spoilage impact—without leaking unrelated downstream consumer retail margins.
- **Seeder reliability fix:** Added monotonic `_SEED_COUNTER` in `backend/seeder.py` to avoid duplicate on-chain `batch_id` collisions on rapid consecutive calls.
- **Verification:** `npx hardhat test` (27 passing, 694ms), `pytest backend/tests/test_stage0_foundation.py` (2/2 passing, 5.65s), `npm run build` (2.33s), and Stage 2 Playwright audit (`1.31ms`–`6.60ms` API latency, zero console/HTTP errors).

## 2026-12-22 — Stage 1: Farmer Portal Overhaul (branch `overhaul/capstone-v2`)
- **Removed legacy Quality / AI Trust & duplicated Shipments/Earnings:** Deleted `FarmerQualityView.jsx`, `AITrustView.jsx`, `ShipmentsView.jsx`, and `EarningsView.jsx`, removed `'ai-trust'` routes, and standardized sidebar/bottom-nav tabs around `Dashboard`, `My Crops`, `Inventory`, `Orders`, `Traceability`, `Transactions`, `Profile`.
- **Single-entity identity & live INR Wallet:** Replaced all fictional `"Rahul Patil"` / `"Patil Organic Farm"` strings in Farmer components, `WalletConnect.jsx`, and `LoginModal.jsx` with canonical `"Farmer"`, and replaced the Dashboard quality card with a live **Transaction History & INR Wallet (`₹`)** summary widget wired to `/farmer/wallet` and `/farmer/transactions`.
- **Vertical dropdowns & traceability waterfall:** Built reusable `BatchDropdownSelector.jsx`, `PriceWaterfallCard.jsx`, `HarvestBatchForm.jsx`, clean `OrdersView.jsx` (inline/modal harvest creation + one-click dispatch settlement), `TraceabilityView.jsx`, `ViewJourneyModal.jsx`, and `TransactionsView.jsx` (expandable smart contract receipt & downstream margin/spoilage view). Synced `qrHelper.js` and `App.jsx` routing to `/consumer/trace?batch=<id>`.
- **Verification:** `npm run build` (2.46s), Playwright E2E across all Farmer views/modals + live API latency (`1.24ms`–`5.75ms`) + zero console/HTTP errors, Hardhat (`27/27`), Pytest (`2/2`).

## 2026-12-22 — Stage 0 Foundation: INR Wallet Ledger, On-Chain Spoilage, Single-Entity Roles & Async Backend
- **Single-entity roles:** Collapsed multi-store/multi-address personas and purged fictional names, `God Mode`, `Demo Lab`, and simulated ML telemetry paths in favor of 5 canonical roles (`Farmer`, `Logistics Manager`, `Dark Store Manager`, `Consumer`, `Admin`) mapped deterministically to Hardhat accounts `#0`–`#4` locally.
- **Contracts (`contracts/contracts/`):** Added `INRWalletLedger.sol` (integer paise balances + atomic `settleTransfer`) and upgraded `CustodyTransfer.sol` with atomic wallet settlement on custody handoff plus `reportSpoilage(batchId, deductionBps, remark)` for automatic on-chain price degradation. Added `SafeCast` and `anchorHardwareBatch` to `ColdChainMonitor.sol`. Hardhat suite: 27/27 passing.
- **Async backend (`backend/`):** Rewrote FastAPI routers as `async` endpoints backed by an indexed SQLite WAL write-through projection (`projection.py`) updated from decoded EVM receipts (`chain.py`), plus live RPC explorer routes (`/api/admin/blockchain`, `/api/admin/contracts`) and on-chain seeding (`/api/admin/seed`, `/api/admin/reset`). Latency benchmark: mean 3.63 ms, P99 38.82 ms (< 300 ms target).

## 2026-11-29 — Windows 10/11 support
- **Launchers.** Every `.sh` has a `.bat` twin, and the `.bat` files share `scripts/windows/find_python.bat`. The old `run.bat` read `%ERRORLEVEL%` inside a parenthesized block, so with no Python installed it still chose `python` and died with a cryptic error, and it never tried `py -3`. `hardware/run_monitor.sh` pointed at `hardware/.venv` and `hardware/hardware/...`; it now delegates to the root script.
- **Monitor.** `monitor_live.py` imported `termios`/`tty` at module level, so it crashed on Windows at import. It now reads keys through `msvcrt` there, auto-detects the ESP32 port by USB VID (COMx), and explains Windows port errors. `platformio.ini` no longer hardcodes `/dev/ttyUSB0`.
- **Smaller fixes:**
  - `hardware/requirements.txt` was added, because pyserial, rich and PlatformIO were in no requirements file.
  - `run.py` gives children `PYTHONUTF8=1`, since redirected Windows output is cp1252 and crashes on emoji (verified).
  - `kill_port` matches the exact local port.
  - The two local-LLM audit scripts lost their hardcoded `/home/suyash` repo path.
  - `.gitattributes` pins CRLF for `.bat` files and LF for `.sh` files.
- **Verified under Wine** with the official Windows CPython 3.12. Every pinned dependency has a win_amd64 wheel. Results: trust-layer suite 147/147, backend `verify_final_system.py` all passing, 52 GET routes with no errors, and the `.bat` launchers exercised in three Python setups. Wine needed native `ucrtbase` (winetricks `ucrtbase2019`) for numpy; that is a Wine gap, not a Windows one. **Not yet run on physical Windows with the ESP32 attached.**

## 2026-11-20 — TrustLayer audit (`~/Projects/trustlayer`, `audit --all`)
- **Result:** 6 high / 82 medium / 874 low → 0 / 0 / 586 low (`audit` default: 0 / 0 / 0). 36 findings are suppressed inline, each with `# killscore: ignore[...] -- <reason>`. Don't remove a marker without fixing what it describes.
- **Real bugs fixed:**
  - `logger` was never defined in the `admin`, `consumer` and `demo` routers, so 15 error handlers raised `NameError`. Ruff only reported this as F405 because of `from schemas import *`.
  - Checkout auto-inserted a 5-star review.
  - Checkout and farmer confirm/complete stored a fabricated SHA-256 "tx hash" when the chain write failed. Now: farmer custody returns 500 (as darkstore does), and checkout stores NULL with `anchored: false` and an honest message.
  - The farmer category totals invented 0.5 t / ₹2,500 per unparseable crop.
  - Sale IDs were truncated (`SO-BAT-MGO-`, a duplicate React key) and now use the event ID.
  - `api.js` re-read an already-consumed response body.
  - "Copied" showed even when the clipboard write failed.
  - The app went blank when `localStorage` was blocked.
- **Shared helpers:** `common.origin_meta_value` replaces six copies of the `origin_farm` "||qty=..||price=.." parser. `frontend/src/utils/storage.js` is the only place that touches `localStorage`.
- **Keep `"origin_farm" in b.keys()`** (common.py). `b` is a `sqlite3.Row`, and `in row` tests values, so ruff's SIM118 fix would break it.

## 2026-11-20 — Dashboard end-to-end pass; docs refactor
- **Every screen checked.** All roles and screens were tested on an isolated stack: 31 desktop, 15 mobile, plus a UI-driven journey from farmer to consumer and an admin pause. Results are in the audit report §3b.
- **No invented data anywhere.** The consumer price trail now shows recorded lot prices ÷ weight (integer paise). Fabricated ratings, review counts, best-seller flags, certificates and expiry KPIs are gone. *Why:* the platform's purpose is a trustworthy price and condition trail, and invented numbers defeat it. This is now RULES.md §6.
- **Quick GRN price.** The quick GRN records the lot's latest recorded price; it used to record a fixed ₹1,400. The header GRN passes the real batch ID.
- **Logistics ledger.** It shows only IN_TRANSIT and IN_STORAGE flows plus penalties.
- **Timestamps** are shown in `APP_TIMEZONE` (default Asia/Kolkata) rather than server time. Render runs in UTC.
- **Docs restructured.** CLAUDE.md is the single full guide; AGENTS.md points to it; RULES.md lists the hard constraints; this file is the decision log. Superseded docs moved to `docs/archive/`. Core docs now quote the **reproduced** metrics: gas 54.31% at N=20; F1 0.9722 on synthetic faults with a 40% false-positive rate. The academic guides in `docs/` were deliberately left unchanged.

## 2026-11-19 — IoT device ↔ batch linking (branch `feature/iot-batch-linking`)
- **Who picks the batch.** An operator links a sensor to a batch on the website (Logistics Shipment Tracking, Dark Store Incoming Deliveries) or with the monitor's `[B]` picker, and the monitor follows the website. *Why:* the user chose manual linking with a good picker over automatic linking on custody change.
- **Offline records.** They go to the batch linked at sync time (option B). The monitor syncs to the old batch before every switch, and unlinked syncs are held. Link history is dated so time-window allocation (option A) can be added later.
- **Virtual devices.** Simulators can act as virtual devices with `--virtual`. Only explicitly registered devices are tracked, so default simulators and God Mode behave as before.
- **Frontend rule relaxed** to allow small self-contained additions (RULES.md §5), approved by the user.

## 2026-11-19 — Free-tier deployment config (branch `deploy/free-tier`)
- **Hosting:** Render (backend), Vercel (frontend), Supabase (DB), Polygon Amoy (chain), plus a GitHub Actions keep-alive. See `DEPLOYMENT.md`.
- **`APP_ENV=production` access policy:**
  - a CORS allow-list;
  - `X-Device-Key` for telemetry;
  - `X-Admin-Token` for destructive and admin routes;
  - `/demo/*` hidden unless `DEMO_MODE`.
- **Chain safety:** network-derived fees and a nonce lock. Production refuses Hardhat key #0, and persona roles are granted only on local networks. *Why:* the deploy script granted roles to Hardhat accounts with published keys, on every network.
- Fixed a farm-stage BREACH crash (a non-existent `batches.farmer_address` column).

## 2026-11-18 — Codebase audit
- **Results:** all suites pass, but the headline claims don't hold. Gas savings are 54.31% (not 52.71% or ">60%"). F1 reproduces, but the Isolation Forest adds only false positives.
- **Critical findings:** no authentication; a fabricated price trail (fixed 2026-11-20).
- Full report: `reports/CODEBASE_AUDIT_2026-11-18.md`.
- **Testing rule:** the repo `.env` points at Supabase and a live chain. Always test on isolated copies.

## 2026-11-18 — ESP32 firmware and host bridge (branch `hardware/two-phase-sync`)
- **Two-phase LittleFS sync.** `SYNC` dumps; the host fsyncs, then sends `ACK:n`. Two-segment rotation, no silent format, a device clock (host `TIME`, GPS UTC preferred), `shock_delta` / `tamper`, and a hash chain over stored records that the host verifies. *Why:* the old sync cleared flash without an acknowledgement, and rotation wiped everything.
- **MQ-135 math.** It now accounts for the 1.5 divider and 5 V supply, uses eFuse-calibrated ADC reads, and has stored R0 calibration. VOC is forwarded only when calibrated, because uncalibrated readings exceeded the 50 ppm spoilage threshold in clean air.
- **Host bridge.** It connects without resetting the board, keeps an outbox with retry, reconnects, and maps tamper to the values the backend understands (`TAMPER_OPENED` / `SHOCK_DETECTED`).
- **Hardware state (physical board):**
  - the SW-420 is oversensitive;
  - the LDR saturates in room light;
  - the MQ-135 is uncalibrated.

## 2026-11-09 and earlier — Build history (summary)
- **Aug–Sep 2026:**
  - Phases 1–10 built the frontend design, then Hardhat contracts, the SQLite backend, rule-based validation and the simulator.
  - Next came the AI trust layer (Isolation Forest, 7 fault types), role dashboards and quarantine UI, and modular contracts (RBAC, Pausable, batched writes).
  - Supabase + IPFS, role wallets and reviews came last.
- **Oct 2026:**
  - The quarantine log was separated from on-chain breach recording, and the IsoLog hash chain added.
  - The reference-repository review, quality scoring, God Mode and the presenter walkthrough were also added.
- **Nov 2026:** `main.py` was split into routers, the cross-platform runners (`run.sh`/`run.bat`/`run.ps1`/`run.py`) were added, and CLAUDE.md was created.
- **2026-12-01:** Inverted LDR ADC (`4095.0f - o.avgAdc`) in `hardware/test_pentad/src/main.cpp` (`readOptics`) to match the active-low-in-light divider on the hardware node (dark = `Sealed`, bright light = `OPENED`), and pinned `platform = espressif32 @ ~6.9.0` in `hardware/test_pentad/platformio.ini` because `espressif32@9.0.0` broke `mbedtls/sha256.h`. Updated `wheat`/`rice` grain policy to `15.0–30.0°C`, `40.0–70.0% RH` (`backend/db.py`, `trust-layer/app/services/policy.py`, `contracts/scripts/deploy_amoy.cjs`).
- **2026-12-04:** Added room-temp (`15.0–30.0°C`, `40.0–70.0% RH`) policies for `toor daal`/`dal`, `moong daal`/`dal`, `almonds`, `cashews`, `bajra`, and `peanuts` in `trust-layer/app/services/policy.py` and `backend/db.py`.
- **2026-12-05:** Updated `build_batch_readings()` in `hardware/monitor_live.py` to reconstruct monotonic `up_ms`-relative timestamps (anchored just before `anchor.host_time`) for offline flash records from prior boot sessions (e.g., power-bank runs without GPS), preventing `timestamp=None` from triggering backend `+900s` future-timestamp drift and `TIMESTAMP_OUT_OF_SEQUENCE` / `TIMESTAMP_OUT_OF_ORDER`.
- **2026-12-06:** Replaced hardcoded `"Today, 05:00 PM"` in `backend/routers/darkstore.py` (`expectedDate`) with `format_local_timestamp(r["occurred_at"], "%b %d, %I:%M %p")`. Updated `tamper_status_for()` in `hardware/monitor_live.py` to require `shock_delta >= 3` for `SHOCK_DETECTED` so single micro-vibrations / normal transit hum do not quarantine batches.
