export type BodyKind = 'star' | 'planet' | 'exoplanet' | 'black_hole';

export interface CelestialBodySpec {
  id: string;
  universeId: string;
  name: string;
  kind: BodyKind;
  radius: number;
  orbitRadius: number;
  orbitSpeed: number;
  colorHex: string;
  accentHex: string;
  tempK: number;
  gravityG: number;
  description: string;
}

export interface UniverseSector {
  id: string;
  name: string;
  position: [number, number, number];
  accentHex: string;
  bodies: CelestialBodySpec[];
}

export interface GovernorMetrics {
  fps: number;
  raymarchSteps: number;
  dpr: number;
  tier: 'ULTRA' | 'HIGH' | 'BALANCED' | 'PERFORMANCE';
}

export interface CopilotAction {
  action: 'FLY_TO';
  body_id: string;
  universe_id: string;
  zoom_mode: 'orbit' | 'surface_skim';
  label: string;
}
