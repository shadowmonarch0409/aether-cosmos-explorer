import asyncio
from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from .copilot import run_spatial_copilot
from .database import AsyncSessionLocal, Base, engine, get_db
from .ingestion import periodic_ingestion_worker, run_ingestion_cycle
from .models import ExoplanetRecord, SatelliteGP, SpaceWeatherKp


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    task = asyncio.create_task(periodic_ingestion_worker(AsyncSessionLocal, interval_seconds=1800))
    yield
    task.cancel()


app = FastAPI(title="AETHER // Cosmos Telemetry & Copilot API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class CopilotRequest(BaseModel):
    prompt: str


@app.get("/api/health")
async def health():
    return {"status": "online", "service": "aether-cosmos-api"}


@app.post("/api/ingest/trigger")
async def trigger_ingest():
    counts = await run_ingestion_cycle(AsyncSessionLocal)
    return {"status": "synced", "counts": counts}


@app.get("/api/telemetry/live")
async def get_live_telemetry(db: AsyncSession = Depends(get_db)):
    sat_res = await db.execute(select(SatelliteGP).limit(120))
    kp_res = await db.execute(select(SpaceWeatherKp).order_by(desc(SpaceWeatherKp.time_tag)).limit(8))
    exo_res = await db.execute(select(ExoplanetRecord).order_by(desc(ExoplanetRecord.esi_score)).limit(25))

    sats = sat_res.scalars().all()
    kps = kp_res.scalars().all()
    exos = exo_res.scalars().all()

    latest_kp = kps[0] if kps else None
    return {
        "space_weather": {
            "kp_index": latest_kp.kp_index if latest_kp else 2.33,
            "storm_scale": latest_kp.storm_scale if latest_kp else "G0",
            "time_tag": latest_kp.time_tag if latest_kp else "LIVE-CACHE",
        },
        "satellites_count": len(sats),
        "exoplanets_count": len(exos),
    }


@app.post("/api/copilot")
async def copilot_endpoint(payload: CopilotRequest, db: AsyncSession = Depends(get_db)):
    return await run_spatial_copilot(payload.prompt, db)
