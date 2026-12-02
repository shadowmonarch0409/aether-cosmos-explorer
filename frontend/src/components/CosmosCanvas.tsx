'use client';

import React, { useEffect, useRef, useState } from 'react';
import { CosmosEngine, UNIVERSE_SECTORS } from '../engine/CosmosEngine';
import { CelestialBodySpec, GovernorMetrics } from '../types/cosmos';
import { BridgeHUD } from './BridgeHUD';

export const CosmosCanvas: React.FC = () => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CosmosEngine | null>(null);

  const [metrics, setMetrics] = useState<GovernorMetrics>({
    fps: 60,
    raymarchSteps: 170,
    dpr: 2,
    tier: 'ULTRA',
  });
  const [activeBody, setActiveBody] = useState<CelestialBodySpec>(UNIVERSE_SECTORS[0].bodies[1]);
  const [spaceWeather, setSpaceWeather] = useState({ kp_index: 2.33, storm_scale: 'G0' });

  useEffect(() => {
    if (!mountRef.current) return;
    const engine = new CosmosEngine(mountRef.current, setMetrics, setActiveBody);
    engineRef.current = engine;

    const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
    fetch(`${apiBase}/api/telemetry/live`)
      .then((r) => r.json())
      .then((d) => {
        if (d?.space_weather) setSpaceWeather(d.space_weather);
      })
      .catch(() => {});

    return () => engine.dispose();
  }, []);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-black">
      <div ref={mountRef} className="h-full w-full" />
      <BridgeHUD
        metrics={metrics}
        activeBody={activeBody}
        spaceWeather={spaceWeather}
        onFlyTo={(id, mode) => engineRef.current?.flyToBody(id, mode)}
        onBlackHoleTuning={(spin, temp) => engineRef.current?.setBlackHoleParams(spin, temp)}
      />
    </div>
  );
};
