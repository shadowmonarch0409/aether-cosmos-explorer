import asyncio
import logging
import math
import httpx
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from .models import ExoplanetRecord, SatelliteGP, SpaceWeatherKp

logger = logging.getLogger("aether.ingestion")

CELESTRAK_STATIONS_URL = "https://celestrak.org/NORAD/elements/gp.php?GROUP=stations&FORMAT=json"
NOAA_KP_URL = "https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json"
NASA_EXOPLANET_TAP_URL = (
    "https://exoplanetarchive.ipac.caltech.edu/TAP/sync?"
    "query=select+top+300+pl_name,hostname,sy_dist,pl_rade,pl_bmasse,pl_eqt,pl_orbper,st_teff+"
    "from+pscomppars+where+pl_rade+is+not+null+and+pl_eqt+is+not+null+order+by+sy_dist+asc&format=json"
)


def compute_esi(rade: float | None, eqt: float | None) -> float:
    if not rade or not eqt or rade <= 0 or eqt <= 0:
        return 0.0
    r_term = 1.0 - abs((rade - 1.0) / (rade + 1.0))
    t_term = 1.0 - abs((eqt - 255.0) / (eqt + 255.0))
    return round(math.sqrt(max(0.0, r_term) * max(0.0, t_term)), 3)


def kp_to_noaa_scale(kp: float) -> str:
    if kp >= 9.0:
        return "G5"
    if kp >= 8.0:
        return "G4"
    if kp >= 7.0:
        return "G3"
    if kp >= 6.0:
        return "G2"
    if kp >= 5.0:
        return "G1"
    return "G0"


async def ingest_celestrak(session: AsyncSession, client: httpx.AsyncClient) -> int:
    resp = await client.get(CELESTRAK_STATIONS_URL, timeout=20.0)
    resp.raise_for_status()
    items = resp.json()
    rows = [
        {
            "norad_cat_id": int(item["NORAD_CAT_ID"]),
            "object_name": item.get("OBJECT_NAME", "UNKNOWN"),
            "object_id": item.get("OBJECT_ID", ""),
            "epoch": item.get("EPOCH", ""),
            "mean_motion": float(item.get("MEAN_MOTION", 0.0)),
            "eccentricity": float(item.get("ECCENTRICITY", 0.0)),
            "inclination": float(item.get("INCLINATION", 0.0)),
            "ra_of_asc_node": float(item.get("RA_OF_ASC_NODE", 0.0)),
            "arg_of_pericenter": float(item.get("ARG_OF_PERICENTER", 0.0)),
            "mean_anomaly": float(item.get("MEAN_ANOMALY", 0.0)),
        }
        for item in items
        if "NORAD_CAT_ID" in item
    ]
    if not rows:
        return 0
    stmt = insert(SatelliteGP).values(rows)
    stmt = stmt.on_conflict_do_update(
        index_elements=["norad_cat_id"],
        set_={
            "object_name": stmt.excluded.object_name,
            "epoch": stmt.excluded.epoch,
            "mean_motion": stmt.excluded.mean_motion,
            "eccentricity": stmt.excluded.eccentricity,
            "inclination": stmt.excluded.inclination,
            "mean_anomaly": stmt.excluded.mean_anomaly,
        },
    )
    await session.execute(stmt)
    await session.commit()
    return len(rows)


async def ingest_noaa_kp(session: AsyncSession, client: httpx.AsyncClient) -> int:
    resp = await client.get(NOAA_KP_URL, timeout=15.0)
    resp.raise_for_status()
    raw = resp.json()
    rows = []
    for entry in raw[1:]:
        try:
            kp_val = float(entry[1])
            rows.append(
                {
                    "time_tag": str(entry[0]),
                    "kp_index": kp_val,
                    "a_running": float(entry[2]) if entry[2] is not None else 0.0,
                    "station_count": int(entry[3]) if entry[3] is not None else 0,
                    "storm_scale": kp_to_noaa_scale(kp_val),
                }
            )
        except (IndexError, ValueError, TypeError):
            continue
    if not rows:
        return 0
    stmt = insert(SpaceWeatherKp).values(rows[-24:])
    stmt = stmt.on_conflict_do_update(
        index_elements=["time_tag"],
        set_={
            "kp_index": stmt.excluded.kp_index,
            "a_running": stmt.excluded.a_running,
            "station_count": stmt.excluded.station_count,
            "storm_scale": stmt.excluded.storm_scale,
        },
    )
    await session.execute(stmt)
    await session.commit()
    return len(rows[-24:])


async def ingest_nasa_exoplanets(session: AsyncSession, client: httpx.AsyncClient) -> int:
    resp = await client.get(NASA_EXOPLANET_TAP_URL, timeout=30.0)
    resp.raise_for_status()
    items = resp.json()
    rows = []
    for p in items:
        name = p.get("pl_name")
        if not name:
            continue
        rade = p.get("pl_rade")
        eqt = p.get("pl_eqt")
        rows.append(
            {
                "pl_name": name,
                "hostname": p.get("hostname") or "Unknown",
                "sy_dist": p.get("sy_dist"),
                "pl_rade": rade,
                "pl_bmasse": p.get("pl_bmasse"),
                "pl_eqt": eqt,
                "pl_orbper": p.get("pl_orbper"),
                "st_teff": p.get("st_teff"),
                "esi_score": compute_esi(rade, eqt),
            }
        )
    if not rows:
        return 0
    stmt = insert(ExoplanetRecord).values(rows)
    stmt = stmt.on_conflict_do_update(
        index_elements=["pl_name"],
        set_={
            "sy_dist": stmt.excluded.sy_dist,
            "pl_rade": stmt.excluded.pl_rade,
            "pl_bmasse": stmt.excluded.pl_bmasse,
            "pl_eqt": stmt.excluded.pl_eqt,
            "pl_orbper": stmt.excluded.pl_orbper,
            "st_teff": stmt.excluded.st_teff,
            "esi_score": stmt.excluded.esi_score,
        },
    )
    await session.execute(stmt)
    await session.commit()
    return len(rows)


async def run_ingestion_cycle(session_factory) -> dict[str, int]:
    counts = {"satellites": 0, "kp_records": 0, "exoplanets": 0}
    async with httpx.AsyncClient(headers={"User-Agent": "AetherCosmosExplorer/1.0"}) as client:
        async with session_factory() as session:
            for key, fn in [
                ("satellites", ingest_celestrak),
                ("kp_records", ingest_noaa_kp),
                ("exoplanets", ingest_nasa_exoplanets),
            ]:
                try:
                    counts[key] = await fn(session, client)
                except Exception as exc:
                    logger.warning("Ingestion source %s failed (using cached DB rows): %s", key, exc)
    logger.info("Ingestion cycle completed: %s", counts)
    return counts


async def periodic_ingestion_worker(session_factory, interval_seconds: int = 1800):
    while True:
        await run_ingestion_cycle(session_factory)
        await asyncio.sleep(interval_seconds)
