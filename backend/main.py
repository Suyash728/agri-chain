import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

import settings
from db import init_db
from routers import (
    admin_router,
    batches_router,
    common_router,
    consumer_router,
    darkstore_router,
    devices_router,
    farmer_router,
    logistics_router,
    telemetry_router,
)

logger = logging.getLogger("agrichain")


@asynccontextmanager
async def lifespan(app_instance: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="AgriChain V2 Blockchain Traceability API",
    description="Async Write-Through Supply Chain Provenance, INR Wallet Settlement & Spoilage Engine",
    version="3.0.0",
    lifespan=lifespan,
)


@app.middleware("http")
async def access_policy(request, call_next):
    if request.method != "OPTIONS":
        denied = settings.check_access(request.method, request.url.path, request.headers)
        if denied is not None:
            return denied
    return await call_next(request)


app.add_middleware(CORSMiddleware, **settings.cors_kwargs())

if settings.IS_PRODUCTION:
    if not settings.ALLOWED_ORIGINS and not settings.ALLOWED_ORIGIN_REGEX:
        logger.warning("APP_ENV=production but ALLOWED_ORIGINS is empty")
    if not settings.ADMIN_API_TOKEN:
        logger.warning("APP_ENV=production without ADMIN_API_TOKEN")

app.include_router(common_router, tags=["Common & System"])
app.include_router(telemetry_router, tags=["Physical IoT Telemetry"])
app.include_router(batches_router, tags=["Produce Batches, Custody & Spoilage"])
app.include_router(farmer_router, tags=["Farmer Portal"])
app.include_router(logistics_router, tags=["Logistics Manager Portal"])
app.include_router(darkstore_router, tags=["Dark Store Manager Portal"])
app.include_router(consumer_router, tags=["Consumer Portal"])
app.include_router(admin_router, tags=["Admin & Live Blockchain Explorer"])
app.include_router(devices_router, tags=["Physical ESP32 Devices"])

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
