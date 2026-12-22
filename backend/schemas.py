from typing import Optional, List, Union
from pydantic import BaseModel, Field


class TelemetryRequest(BaseModel):
    batch_id: str
    crop_name: Optional[str] = None
    temp_c: Optional[float] = None
    humidity_pct: Optional[float] = None
    temperature: Optional[float] = None
    humidity: Optional[float] = None
    device_id: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    lat: Optional[float] = None
    lon: Optional[float] = None
    timestamp: Optional[str] = None
    nonce: Optional[int] = None
    freshness_voc_ppm: Optional[float] = None
    tamper_status: Optional[str] = None
    record_hash: Optional[str] = None
    shocks: Optional[int] = None
    shock_delta: Optional[int] = None
    tamper: Optional[bool] = None
    gps_fix: Optional[bool] = None
    light_lux: Optional[float] = None
    source: Optional[str] = None


class TelemetryResponse(BaseModel):
    verdict: str
    reason: Optional[str] = None
    tx_hash: Optional[str] = None
    block_number: Optional[int] = None
    reading_id: int
    event_hash: Optional[str] = None
    disposition: Optional[str] = None
    reason_codes: Optional[List[str]] = None


class TelemetryBatchRequest(BaseModel):
    readings: List[TelemetryRequest]


class TelemetryBatchResponse(BaseModel):
    total_received: int
    valid_count: int
    breach_count: int = 0
    tx_hash: Optional[str] = None
    block_number: Optional[int] = None
    results: List[TelemetryResponse]


class CreateBatchRequest(BaseModel):
    batch_id: Optional[str] = None
    crop_name: str
    origin_farm: str = "Regional Farm Hub"
    harvest_date: Optional[str] = None
    farmer_name: Optional[str] = "Farmer"
    farmer_address: Optional[str] = None
    category: Optional[str] = "vegetables"
    quantity_kg: Optional[float] = None
    quantity_tonnes: Optional[float] = None
    price_inr: Optional[float] = None
    price_paise: Optional[int] = None
    shelf_life_days: Optional[int] = None


class CreateBatchResponse(BaseModel):
    batch_id: str
    crop_name: str
    origin_farm: str
    harvest_date: str
    quantity_kg: float
    farmer_base_price_paise: int
    active_price_paise: int
    tx_hash: str
    block_number: Optional[int] = None
    gas_used: Optional[int] = None


class CustodyTransferRequest(BaseModel):
    to_holder: Optional[str] = None
    to_role: Optional[str] = None
    to_address: Optional[str] = None
    state: str  # IN_TRANSIT | IN_STORAGE | AT_RETAIL | SOLD
    price_paise: Optional[int] = None  # next asking price in paise (or 0 to keep active)
    actor_role: Optional[str] = None


class CustodyTransferResponse(BaseModel):
    batch_id: str
    from_role: Optional[str]
    to_role: str
    from_holder: Optional[str]
    to_holder: str
    state: str
    settled_paise: int
    active_price_paise: int
    tx_hash: str
    block_number: Optional[int] = None
    gas_used: Optional[int] = None
    buyer_balance_after_paise: Optional[int] = None
    seller_balance_after_paise: Optional[int] = None


class SpoilageReportRequest(BaseModel):
    reporter_role: str  # logistics | darkstore | consumer | admin
    deduction_bps: Optional[int] = Field(default=None, ge=1, le=10000)
    deduction_pct: Optional[float] = Field(default=None, gt=0, le=100)
    remark: str = Field(..., min_length=1, max_length=500)


class SpoilageReportResponse(BaseModel):
    batch_id: str
    reporter_role: str
    stage: str
    deduction_bps: int
    price_before_paise: int
    price_after_paise: int
    deduction_paise: int
    remark: str
    tx_hash: str
    block_number: Optional[int] = None
    gas_used: Optional[int] = None


class BatchDocumentResponse(BaseModel):
    id: int
    batch_id: str
    doc_type: str
    ipfs_cid: str
    file_name: str
    uploaded_at: str
    gateway_url: str
    tx_hash: Optional[str] = None


class DarkStoreReceiveRequest(BaseModel):
    batch_id: str
    price_paise: Optional[int] = None  # asking retail price in paise; settles current active price to Logistics
    list_for_retail: Optional[bool] = True


class DarkStoreRetailListRequest(BaseModel):
    batch_id: str
    price_paise: Optional[int] = None


class DarkStoreCheckoutRequest(BaseModel):
    batch_id: str


class ReviewCreateRequest(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    comment: Optional[str] = ""
    freshness_score: Optional[int] = 95
    reviewer_address: Optional[str] = None


class RoleGrantRequest(BaseModel):
    address: str
    role: str


class WalletFundRequest(BaseModel):
    role: str
    amount_paise: int = Field(..., gt=0)


class AuthLoginRequest(BaseModel):
    username_or_email: Optional[str] = None
    role: Optional[str] = None


class ContractPauseRequest(BaseModel):
    contract: str  # INRWalletLedger | ProductRegistry | CustodyTransfer | ColdChainMonitor


class ConsumerOrderItem(BaseModel):
    id: Optional[Union[str, int]] = None
    name: Optional[str] = None
    quantity: int = 1
    batchId: Optional[str] = None


class ConsumerCheckoutPayload(BaseModel):
    items: List[ConsumerOrderItem]
