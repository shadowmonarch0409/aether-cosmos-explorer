import * as THREE from 'three';
import { GovernorMetrics } from '../types/cosmos';

export class FrameGovernor {
  private emaFrameMs = 16.67;
  private readonly alpha = 0.08;
  private lastAdjustTime = 0;
  private readonly cooldownMs = 1400;

  private currentSteps = 170;
  private readonly minSteps = 80;
  private readonly maxSteps = 170;

  private currentDpr: number;
  private readonly minDpr = 1.25;
  private readonly maxDpr: number;

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    const nativeDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.maxDpr = Math.min(nativeDpr, 2.5);
    this.currentDpr = this.maxDpr;
    this.renderer.setPixelRatio(this.currentDpr);
  }

  public tick(deltaSeconds: number, nowMs: number): GovernorMetrics {
    const frameMs = Math.min(Math.max(deltaSeconds * 1000, 4.0), 120.0);
    this.emaFrameMs = this.alpha * frameMs + (1 - this.alpha) * this.emaFrameMs;

    if (nowMs - this.lastAdjustTime > this.cooldownMs) {
      if (this.emaFrameMs > 18.2) {
        this.stepDown();
        this.lastAdjustTime = nowMs;
      } else if (this.emaFrameMs < 13.5) {
        this.stepUp();
        this.lastAdjustTime = nowMs;
      }
    }
    return this.getMetrics();
  }

  private stepDown(): void {
    if (this.currentSteps > this.minSteps) {
      this.currentSteps = Math.max(this.minSteps, this.currentSteps - 25);
    } else if (this.currentDpr > this.minDpr) {
      this.currentDpr = Math.max(this.minDpr, Number((this.currentDpr - 0.25).toFixed(2)));
      this.renderer.setPixelRatio(this.currentDpr);
    }
  }

  private stepUp(): void {
    if (this.currentDpr < this.maxDpr) {
      this.currentDpr = Math.min(this.maxDpr, Number((this.currentDpr + 0.25).toFixed(2)));
      this.renderer.setPixelRatio(this.currentDpr);
    } else if (this.currentSteps < this.maxSteps) {
      this.currentSteps = Math.min(this.maxSteps, this.currentSteps + 20);
    }
  }

  public getMetrics(): GovernorMetrics {
    const fps = Math.min(120, Math.round(1000 / this.emaFrameMs));
    let tier: GovernorMetrics['tier'] = 'ULTRA';
    if (this.currentSteps <= 95) tier = 'PERFORMANCE';
    else if (this.currentSteps <= 125) tier = 'BALANCED';
    else if (this.currentSteps < 165) tier = 'HIGH';
    return { fps, raymarchSteps: this.currentSteps, dpr: this.currentDpr, tier };
  }
}
