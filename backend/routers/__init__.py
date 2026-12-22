from .common import router as common_router
from .telemetry import router as telemetry_router
from .batches import router as batches_router
from .farmer import router as farmer_router
from .logistics import router as logistics_router
from .darkstore import router as darkstore_router
from .consumer import router as consumer_router
from .admin import router as admin_router
from .devices import router as devices_router

__all__ = [
    "common_router",
    "telemetry_router",
    "batches_router",
    "farmer_router",
    "logistics_router",
    "darkstore_router",
    "consumer_router",
    "admin_router",
    "devices_router",
]
