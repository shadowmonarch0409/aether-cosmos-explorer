import asyncio
import json
import os
import re
from typing import Any
from openai import AsyncOpenAI
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession
from .models import ExoplanetRecord

DAHL_BASE_URL = os.getenv("LLM_BASE_URL", "https://inference.dahl.global/v1")
DAHL_API_KEY = os.getenv("LLM_API_KEY", "")
DAHL_MODEL = os.getenv("LLM_MODEL", "deepseek-ai/DeepSeek-V4-Flash-0731")

KNOWN_BODIES = {
    "sun": {"body_id": "sun", "universe_id": "solar"},
    "earth": {"body_id": "earth", "universe_id": "solar"},
    "mars": {"body_id": "mars", "universe_id": "solar"},
    "saturn": {"body_id": "saturn", "universe_id": "solar"},
    "trappist-1e": {"body_id": "trappist_1e", "universe_id": "trappist"},
    "trappist": {"body_id": "trappist_1e", "universe_id": "trappist"},
    "sagittarius a*": {"body_id": "sagittarius_a", "universe_id": "galactic_core"},
    "black hole": {"body_id": "sagittarius_a", "universe_id": "galactic_core"},
}

COPILOT_TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "fly_to_body",
            "description": "Engage Alcubierre hyperdrive and fly the spacecraft camera to a celestial body or universe sector.",
            "parameters": {
                "type": "object",
                "properties": {
                    "body_name": {"type": "string"},
                    "zoom_mode": {"type": "string", "enum": ["orbit", "surface_skim"], "default": "orbit"},
                },
                "required": ["body_name"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "query_exoplanet_catalog",
            "description": "Query cached NASA Exoplanet Archive records by minimum Earth Similarity Index (ESI) or max distance in parsecs.",
            "parameters": {
                "type": "object",
                "properties": {
                    "min_esi": {"type": "number"},
                    "max_distance_pc": {"type": "number"},
                    "limit": {"type": "integer", "default": 5},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "compare_habitability",
            "description": "Compare an exoplanet's radius, equilibrium temperature, and orbital period against Earth.",
            "parameters": {
                "type": "object",
                "properties": {
                    "planet_name": {"type": "string"},
                },
                "required": ["planet_name"],
            },
        },
    },
]


async def exec_fly_to_body(body_name: str, zoom_mode: str = "orbit") -> dict[str, Any]:
    key = body_name.strip().lower()
    for candidate, target in KNOWN_BODIES.items():
        if candidate in key or key in candidate:
            return {
                "action": "FLY_TO",
                "body_id": target["body_id"],
                "universe_id": target["universe_id"],
                "zoom_mode": zoom_mode,
                "label": body_name,
            }
    return {"action": "FLY_TO", "body_id": "trappist_1e", "universe_id": "trappist", "zoom_mode": zoom_mode, "label": body_name}


async def exec_query_exoplanet_catalog(
    db: AsyncSession, min_esi: float = 0.0, max_distance_pc: float | None = None, limit: int = 5
) -> list[dict[str, Any]]:
    stmt = select(ExoplanetRecord).where(ExoplanetRecord.esi_score >= min_esi)
    if max_distance_pc is not None:
        stmt = stmt.where(ExoplanetRecord.sy_dist <= max_distance_pc)
    stmt = stmt.order_by(desc(ExoplanetRecord.esi_score)).limit(min(limit, 10))
    res = await db.execute(stmt)
    records = res.scalars().all()
    if not records:
        return [{"pl_name": "TRAPPIST-1 e", "sy_dist": 12.43, "pl_rade": 0.92, "pl_eqt": 251.0, "esi_score": 0.85}]
    return [
        {
            "pl_name": r.pl_name,
            "hostname": r.hostname,
            "sy_dist_pc": r.sy_dist,
            "radius_earth": r.pl_rade,
            "eq_temp_k": r.pl_eqt,
            "esi_score": r.esi_score,
        }
        for r in records
    ]


async def exec_compare_habitability(db: AsyncSession, planet_name: str) -> dict[str, Any]:
    stmt = select(ExoplanetRecord).where(ExoplanetRecord.pl_name.ilike(f"%{planet_name.strip()}%")).limit(1)
    res = await db.execute(stmt)
    rec = res.scalar_one_or_none()
    if not rec:
        return {
            "target": planet_name,
            "earth_baseline": {"radius_earth": 1.0, "eq_temp_k": 255.0, "orbital_period_days": 365.25},
        }
    return {
        "target": rec.pl_name,
        "host_star": rec.hostname,
        "earth_baseline": {"radius_earth": 1.0, "eq_temp_k": 255.0, "orbital_period_days": 365.25},
        "target_metrics": {
            "radius_earth": rec.pl_rade,
            "eq_temp_k": rec.pl_eqt,
            "orbital_period_days": rec.pl_orbper,
            "esi_score": rec.esi_score,
        },
    }


def deterministic_fallback_parser(prompt: str) -> dict[str, Any]:
    q = prompt.lower()
    zoom_mode = "surface_skim" if any(w in q for w in ("surface", "skim", "zoom", "close")) else "orbit"
    for name, target in KNOWN_BODIES.items():
        if re.search(rf"\b{re.escape(name)}\b", q):
            return {
                "mode": "offline_deterministic",
                "reply": f"Engaging local navigation lock on {name.upper()}. Hyperdrive course plotted.",
                "client_action": {
                    "action": "FLY_TO",
                    "body_id": target["body_id"],
                    "universe_id": target["universe_id"],
                    "zoom_mode": zoom_mode,
                    "label": name.upper(),
                },
                "tool_traces": [{"tool": "local_intent_parser", "matched": name}],
            }
    return {
        "mode": "offline_deterministic",
        "reply": "Specify a destination (e.g., Saturn, Mars, Sagittarius A*, TRAPPIST-1e) to engage hyperdrive.",
        "client_action": None,
        "tool_traces": [],
    }


async def run_spatial_copilot(prompt: str, db: AsyncSession) -> dict[str, Any]:
    if not DAHL_API_KEY:
        return deterministic_fallback_parser(prompt)

    client = AsyncOpenAI(base_url=DAHL_BASE_URL, api_key=DAHL_API_KEY, timeout=20.0)
    messages: list[dict[str, Any]] = [
        {
            "role": "system",
            "content": (
                "You are AETHER Flight Director, an astrophysics and spacecraft navigation copilot. "
                "Use the provided tools to navigate the 3D starship camera, query the NASA Exoplanet Archive, "
                "and compare planetary habitability. Keep responses concise and telemetry-accurate."
            ),
        },
        {"role": "user", "content": prompt},
    ]

    client_action = None
    tool_traces = []

    for attempt in range(3):
        try:
            response = await client.chat.completions.create(
                model=DAHL_MODEL,
                messages=messages,
                tools=COPILOT_TOOLS,
                tool_choice="auto",
                temperature=0.2,
            )
            msg = response.choices[0].message
            if msg.tool_calls:
                messages.append(msg.model_dump(exclude_none=True))
                for tc in msg.tool_calls:
                    fn_name = tc.function.name
                    args = json.loads(tc.function.arguments or "{}")
                    if fn_name == "fly_to_body":
                        result = await exec_fly_to_body(**args)
                        client_action = result
                    elif fn_name == "query_exoplanet_catalog":
                        result = await exec_query_exoplanet_catalog(db, **args)
                    elif fn_name == "compare_habitability":
                        result = await exec_compare_habitability(db, **args)
                    else:
                        result = {"error": f"Unknown tool {fn_name}"}
                    tool_traces.append({"tool": fn_name, "args": args, "output": result})
                    messages.append({"role": "tool", "tool_call_id": tc.id, "content": json.dumps(result)})

                followup = await client.chat.completions.create(model=DAHL_MODEL, messages=messages, temperature=0.3)
                final_text = followup.choices[0].message.content or "Course locked."
            else:
                final_text = msg.content or "Awaiting navigation vector."

            return {
                "mode": "dahl_tool_calling",
                "model": DAHL_MODEL,
                "reply": final_text,
                "client_action": client_action,
                "tool_traces": tool_traces,
            }
        except Exception:
            if attempt < 2:
                await asyncio.sleep(0.6 * (2 ** attempt))
            else:
                return deterministic_fallback_parser(prompt)

    return deterministic_fallback_parser(prompt)
