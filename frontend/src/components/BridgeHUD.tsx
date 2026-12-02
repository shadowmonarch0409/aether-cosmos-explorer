'use client';

import React, { useState } from 'react';
import { CelestialBodySpec, CopilotAction, GovernorMetrics } from '../types/cosmos';
import { UNIVERSE_SECTORS } from '../engine/CosmosEngine';

interface Props {
  metrics: GovernorMetrics;
  activeBody: CelestialBodySpec;
  spaceWeather: { kp_index: number; storm_scale: string };
  onFlyTo: (bodyId: string, zoomMode?: 'orbit' | 'surface_skim') => void;
  onBlackHoleTuning: (spin: number, temp: number) => void;
}

export const BridgeHUD: React.FC<Props> = ({
  metrics,
  activeBody,
  spaceWeather,
  onFlyTo,
  onBlackHoleTuning,
}) => {
  const [prompt, setPrompt] = useState('');
  const [copilotReply, setCopilotReply] = useState('AETHER Spatial Copilot online. Enter a destination or exoplanet query.');
  const [copilotMode, setCopilotMode] = useState<string>('READY');
  const [loading, setLoading] = useState(false);
  const [spin, setSpin] = useState(0.72);
  const [tempScale, setTempScale] = useState(1.0);

  const handleCopilotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || loading) return;
    setLoading(true);
    try {
      const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
      const res = await fetch(`${apiBase}/api/copilot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
      });
      const data = await res.json();
      setCopilotReply(data.reply);
      setCopilotMode(data.mode?.toUpperCase() || 'ACTIVE');

      const action: CopilotAction | null = data.client_action;
      if (action?.action === 'FLY_TO') {
        onFlyTo(action.body_id, action.zoom_mode);
      }
    } catch {
      setCopilotReply('Backend offline — using local navigation lock.');
    } finally {
      setLoading(false);
      setPrompt('');
    }
  };

  return (
    <div className="pointer-events-none fixed inset-0 flex flex-col justify-between p-5 font-mono text-xs text-sky-100">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="pointer-events-auto rounded-lg border border-sky-500/30 bg-slate-950/80 px-4 py-3 backdrop-blur-md">
          <div className="text-sm font-bold tracking-widest text-sky-400">AETHER // COSMOS BRIDGE</div>
          <div className="mt-1 flex gap-4 text-[11px] text-slate-300">
            <span>NOAA Kp: <strong className="text-amber-300">{spaceWeather.kp_index} ({spaceWeather.storm_scale})</strong></span>
            <span>TARGET: <strong className="text-emerald-300">{activeBody.name}</strong></span>
          </div>
        </div>

        <div className="pointer-events-auto rounded-lg border border-emerald-500/30 bg-slate-950/80 px-4 py-3 backdrop-blur-md">
          <div className="text-[10px] uppercase tracking-wider text-emerald-400">Adaptive Frame Governor</div>
          <div className="mt-1 flex gap-4 text-[11px]">
            <span>FPS: <strong>{metrics.fps}</strong></span>
            <span>RAYMARCH: <strong>{metrics.raymarchSteps} STEPS</strong></span>
            <span>DPR: <strong>{metrics.dpr}x</strong></span>
            <span className="text-sky-300">[{metrics.tier}]</span>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <div className="pointer-events-auto flex flex-col gap-1.5 rounded-lg border border-slate-700/60 bg-slate-950/75 p-3 backdrop-blur-md">
          <div className="mb-1 text-[10px] tracking-widest text-slate-400">SECTOR NAVIGATION</div>
          {UNIVERSE_SECTORS.flatMap((s) => s.bodies).map((body) => (
            <button
              key={body.id}
              onClick={() => onFlyTo(body.id, 'orbit')}
              className={`rounded px-2.5 py-1 text-left transition ${
                activeBody.id === body.id
                  ? 'bg-sky-500/30 text-sky-200 border border-sky-400/50'
                  : 'hover:bg-slate-800/80 text-slate-300'
              }`}
            >
              {body.name}
            </button>
          ))}
        </div>

        <div className="pointer-events-auto w-72 rounded-lg border border-sky-500/30 bg-slate-950/80 p-4 backdrop-blur-md">
          <div className="text-sm font-bold text-sky-300">{activeBody.name}</div>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-300">{activeBody.description}</p>
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-800 pt-2 text-[11px]">
            <div>TEMP: <span className="text-amber-300">{activeBody.tempK.toLocaleString()} K</span></div>
            <div>GRAV: <span className="text-sky-300">{activeBody.gravityG} g</span></div>
          </div>
          <button
            onClick={() => onFlyTo(activeBody.id, 'surface_skim')}
            className="mt-3 w-full rounded border border-sky-400/40 bg-sky-500/20 py-1.5 font-bold tracking-wider text-sky-200 hover:bg-sky-500/30"
          >
            ENGAGE SURFACE SKIM
          </button>

          {activeBody.kind === 'black_hole' && (
            <div className="mt-3 space-y-2 border-t border-slate-800 pt-3">
              <label className="block text-[10px] text-orange-300">
                KERR SPIN / DOPPLER: {spin.toFixed(2)}
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.02"
                  value={spin}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    setSpin(v);
                    onBlackHoleTuning(v, tempScale);
                  }}
                  className="mt-1 w-full"
                />
              </label>
              <label className="block text-[10px] text-orange-300">
                ACCRETION PLASMA TEMP: {tempScale.toFixed(2)}x
                <input
                  type="range"
                  min="0.5"
                  max="1.6"
                  step="0.05"
                  value={tempScale}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    setTempScale(v);
                    onBlackHoleTuning(spin, v);
                  }}
                  className="mt-1 w-full"
                />
              </label>
            </div>
          )}
        </div>
      </div>

      <div className="pointer-events-auto mx-auto w-full max-w-2xl rounded-lg border border-sky-500/40 bg-slate-950/85 p-3 backdrop-blur-md">
        <div className="mb-1.5 flex items-center justify-between text-[10px] text-sky-400">
          <span>SPATIAL COPILOT // TOOL-CALLING AGENT</span>
          <span>MODE: {copilotMode}</span>
        </div>
        <div className="mb-2 text-[11px] text-slate-200">{copilotReply}</div>
        <form onSubmit={handleCopilotSubmit} className="flex gap-2">
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder='Try: "Fly to Sagittarius A*" or "Find Earth-like exoplanets"'
            className="flex-1 rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white outline-none focus:border-sky-400"
          />
          <button
            type="submit"
            disabled={loading}
            className="rounded bg-sky-500 px-4 py-1.5 font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
          >
            {loading ? 'ROUTING...' : 'EXECUTE'}
          </button>
        </form>
      </div>
    </div>
  );
};
