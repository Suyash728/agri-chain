-- AgriChain V2 PostgreSQL / Supabase Write-Through Projection Schema

CREATE TABLE IF NOT EXISTS role_wallets (
    role                 VARCHAR(32) PRIMARY KEY,
    display_name         VARCHAR(100) NOT NULL,
    onchain_role         VARCHAR(64) NOT NULL,
    address              VARCHAR(66) NOT NULL,
    balance_paise        BIGINT NOT NULL DEFAULT 0,
    total_credited_paise BIGINT NOT NULL DEFAULT 0,
    total_debited_paise  BIGINT NOT NULL DEFAULT 0,
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS batches (
    batch_id                       VARCHAR(66) PRIMARY KEY,
    crop_name                      VARCHAR(100) NOT NULL,
    category                       VARCHAR(50) NOT NULL DEFAULT 'vegetables',
    origin_farm                    TEXT NOT NULL,
    harvest_date                   VARCHAR(50) NOT NULL,
    quantity_kg                    DOUBLE PRECISION NOT NULL DEFAULT 500.0,
    farmer_name                    VARCHAR(100) NOT NULL DEFAULT 'Farmer',
    farmer_base_price_paise        BIGINT NOT NULL DEFAULT 0,
    active_price_paise             BIGINT NOT NULL DEFAULT 0,
    current_state                  VARCHAR(32) NOT NULL DEFAULT 'REGISTERED',
    current_holder_role            VARCHAR(32) NOT NULL DEFAULT 'farmer',
    current_holder_address         VARCHAR(66),
    is_spoiled                     INTEGER NOT NULL DEFAULT 0,
    total_spoilage_deduction_paise BIGINT NOT NULL DEFAULT 0,
    shelf_life_days                INTEGER NOT NULL DEFAULT 7,
    intake_at                      TEXT,
    expires_at                     TEXT,
    created_tx_hash                VARCHAR(66),
    created_block_number           INTEGER,
    created_at                     TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_batches_state_created ON batches(current_state, created_at DESC);

CREATE TABLE IF NOT EXISTS custody_events (
    id                 SERIAL PRIMARY KEY,
    batch_id           VARCHAR(66) NOT NULL REFERENCES batches(batch_id) ON DELETE CASCADE,
    from_role          VARCHAR(32),
    to_role            VARCHAR(32) NOT NULL,
    from_holder        VARCHAR(100),
    to_holder          VARCHAR(100) NOT NULL,
    from_address       VARCHAR(66),
    to_address         VARCHAR(66),
    state              VARCHAR(32) NOT NULL,
    price_paise        BIGINT NOT NULL DEFAULT 0,
    asking_price_paise BIGINT NOT NULL DEFAULT 0,
    tx_hash            VARCHAR(66),
    block_number       INTEGER,
    gas_used           INTEGER DEFAULT 0,
    occurred_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_custody_batch_id ON custody_events(batch_id, id);
CREATE INDEX IF NOT EXISTS idx_custody_state ON custody_events(state, id DESC);

CREATE TABLE IF NOT EXISTS wallet_transactions (
    id                         SERIAL PRIMARY KEY,
    batch_id                   VARCHAR(66),
    tx_hash                    VARCHAR(66) NOT NULL,
    block_number               INTEGER,
    gas_used                   INTEGER DEFAULT 0,
    event_type                 VARCHAR(64) NOT NULL,
    actor_role                 VARCHAR(32) NOT NULL,
    buyer_role                 VARCHAR(32),
    seller_role                VARCHAR(32),
    buyer_address              VARCHAR(66),
    seller_address             VARCHAR(66),
    amount_paise               BIGINT NOT NULL DEFAULT 0,
    buyer_balance_after_paise  BIGINT,
    seller_balance_after_paise BIGINT,
    stage                      VARCHAR(32),
    remark                     TEXT,
    contract_name              VARCHAR(64),
    function_name              VARCHAR(64),
    params_json                TEXT,
    occurred_at                TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_wtx_batch ON wallet_transactions(batch_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_wtx_roles ON wallet_transactions(buyer_role, seller_role, actor_role, id DESC);
CREATE INDEX IF NOT EXISTS idx_wtx_block ON wallet_transactions(block_number DESC, id DESC);

CREATE TABLE IF NOT EXISTS spoilage_reports (
    id                 SERIAL PRIMARY KEY,
    batch_id           VARCHAR(66) NOT NULL REFERENCES batches(batch_id) ON DELETE CASCADE,
    reporter_role      VARCHAR(32) NOT NULL,
    reporter_address   VARCHAR(66),
    stage              VARCHAR(32) NOT NULL,
    deduction_bps      INTEGER NOT NULL,
    price_before_paise BIGINT NOT NULL,
    price_after_paise  BIGINT NOT NULL,
    deduction_paise    BIGINT NOT NULL,
    remark             TEXT NOT NULL,
    tx_hash            VARCHAR(66),
    block_number       INTEGER,
    gas_used           INTEGER DEFAULT 0,
    reported_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_spoilage_batch ON spoilage_reports(batch_id, id DESC);

CREATE TABLE IF NOT EXISTS readings (
    id            SERIAL PRIMARY KEY,
    batch_id      VARCHAR(66) NOT NULL,
    device_id     VARCHAR(100),
    temp_c        DOUBLE PRECISION NOT NULL,
    humidity_pct  DOUBLE PRECISION NOT NULL,
    record_hash   VARCHAR(100),
    tamper        INTEGER DEFAULT 0,
    shock_delta   INTEGER DEFAULT 0,
    verdict       VARCHAR(32) NOT NULL,
    reason        TEXT,
    tx_hash       VARCHAR(66),
    block_number  INTEGER,
    measured_at   TEXT,
    received_at   TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_readings_batch_id ON readings(batch_id, id DESC);

CREATE TABLE IF NOT EXISTS policy (
    crop_name       VARCHAR(100) PRIMARY KEY,
    min_temp_c      DOUBLE PRECISION NOT NULL,
    max_temp_c      DOUBLE PRECISION NOT NULL,
    min_humidity    DOUBLE PRECISION NOT NULL,
    max_humidity    DOUBLE PRECISION NOT NULL,
    shelf_life_days INTEGER NOT NULL DEFAULT 7
);

CREATE TABLE IF NOT EXISTS batch_documents (
    id            SERIAL PRIMARY KEY,
    batch_id      VARCHAR(66) NOT NULL REFERENCES batches(batch_id) ON DELETE CASCADE,
    doc_type      VARCHAR(50) NOT NULL,
    ipfs_cid      VARCHAR(100) NOT NULL,
    file_name     VARCHAR(255) NOT NULL,
    uploaded_at   TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    tx_hash       VARCHAR(66),
    block_number  INTEGER
);
CREATE INDEX IF NOT EXISTS idx_docs_batch_id ON batch_documents(batch_id, id DESC);

CREATE TABLE IF NOT EXISTS batch_reviews (
    id               SERIAL PRIMARY KEY,
    batch_id         VARCHAR(66) NOT NULL REFERENCES batches(batch_id) ON DELETE CASCADE,
    rating           INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
    comment          TEXT,
    freshness_score  INTEGER,
    reviewer_address VARCHAR(66),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_reviews_batch_id ON batch_reviews(batch_id, id DESC);

CREATE TABLE IF NOT EXISTS iot_devices (
    device_id        TEXT PRIMARY KEY,
    label            TEXT,
    kind             TEXT NOT NULL DEFAULT 'HARDWARE',
    registered_at    TEXT NOT NULL,
    last_seen_epoch  DOUBLE PRECISION
);

CREATE TABLE IF NOT EXISTS device_assignments (
    id               SERIAL PRIMARY KEY,
    device_id        TEXT NOT NULL,
    batch_id         TEXT NOT NULL,
    assigned_at      TEXT NOT NULL,
    unassigned_at    TEXT,
    assigned_by      TEXT,
    unassign_reason  TEXT
);
CREATE INDEX IF NOT EXISTS idx_device_assignments_device ON device_assignments(device_id, unassigned_at);
CREATE INDEX IF NOT EXISTS idx_device_assignments_batch ON device_assignments(batch_id, unassigned_at);

CREATE TABLE IF NOT EXISTS device_telemetry (
    id               SERIAL PRIMARY KEY,
    device_id        TEXT NOT NULL,
    batch_id         TEXT,
    received_at      TEXT NOT NULL,
    measured_at      TEXT,
    source           TEXT,
    temp_c           DOUBLE PRECISION,
    humidity_pct     DOUBLE PRECISION,
    shocks           INTEGER,
    shock_delta      INTEGER,
    tamper           INTEGER,
    gps_fix          INTEGER,
    latitude         DOUBLE PRECISION,
    longitude        DOUBLE PRECISION,
    voc_ppm          DOUBLE PRECISION,
    light_lux        DOUBLE PRECISION,
    verdict          TEXT,
    reading_id       INTEGER
);
CREATE INDEX IF NOT EXISTS idx_device_telemetry_batch ON device_telemetry(batch_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_device_telemetry_device ON device_telemetry(device_id, id DESC);
