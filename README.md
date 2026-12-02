# AETHER // COSMOS EXPLORER

A full-stack **Next.js (TypeScript) + Three.js/GLSL + FastAPI + PostgreSQL** spatial telemetry and 3D universe explorer featuring:
- **GPU Spacetime Curvature Starfield (`24,000` stars):** Custom GLSL vertex/fragment shader bending and magnifying stars around your cursor with spring-damped press/bulge response and Alcubierre warp streaks.
- **Relativistic Geodesic Black Hole (`Sagittarius A*`):** Per-pixel Schwarzschild light-bending raymarcher with Doppler beaming, photon-sphere glow, and interactive Kerr spin & plasma temperature controls.
- **Adaptive Frame-Time Governor (`FrameGovernor.ts`):** Tracks a rolling EMA of frame times and scales raymarch steps (`170 -> 80`) and `devicePixelRatio` (`2.5 -> 1.25`) with hysteresis to protect 60 FPS on lower-end GPUs.
- **Live Telemetry Ingestion (`FastAPI + PostgreSQL`):** Async ingestion workers syncing **CelesTrak** GP elements, **NOAA SWPC** Planetary K-index, and **NASA Exoplanet Archive** TAP catalog data.
- **Intent-Routed Spatial Copilot + Optional Tool-Calling:** Works out of the box with zero API keys via a deterministic local intent parser, and supports optional OpenAI-compatible tool calling (`fly_to_body`, `query_exoplanet_catalog`, `compare_habitability`) with retry/backoff when `LLM_API_KEY` is configured.

---

## Quick Start (Zero-Key Local Stack)

1. Copy `.env.example` to `.env` (`LLM_API_KEY` is optional):
   ```bash
   cp .env.example .env
   ```
2. Start PostgreSQL + FastAPI backend:
   ```bash
   docker compose up -d
   ```
3. Trigger an initial live telemetry sync:
   ```bash
   curl -X POST http://localhost:8000/api/ingest/trigger
   ```
4. Start the Next.js frontend:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
5. Open `http://localhost:3000`.

---

## Push to GitHub

```bash
git init
git add .
git commit -m "feat: initial AETHER Cosmos Explorer with WebGL shaders, FastAPI ingestion, and spatial copilot"
git branch -M main
git remote add origin https://github.com/shadowmonarch0409/aether-cosmos-explorer.git
git push -u origin main
```
