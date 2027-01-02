import * as THREE from 'three';

/**
 * Shared zero-GC scratch objects for hot per-frame loops (avoids JS Garbage Collector micro-stutters).
 */
export const SCRATCH = {
  v3a: new THREE.Vector3(),
  v3b: new THREE.Vector3(),
  v3c: new THREE.Vector3(),
  cA: new THREE.Color(),
  cB: new THREE.Color(),
  cC: new THREE.Color(),
  cD: new THREE.Color(),
};

/**
 * Performance & Smoothness Manager for 90 / 120 / 144Hz Android WebView:
 * - Adaptive Dynamic Resolution Scaling (DRS) with smooth hysteresis
 * - Sustained thermal/throttling detector ("Cool Mode" suggestion pill)
 * - Shader warmup helper (prevents first-turn camera hitches)
 * - Staggered round-robin tick helper for NPC/animal background updates
 */
export class PerfManager {
  public drsMultiplier = 1.0;
  public avgFrameMs = 16.6;
  public coolModeSuggested = false;
  public coolModeDismissed = false;
  public frameIndex = 0;

  private sampleAccum = 0;
  private sampleFrames = 0;
  private lastAppliedRatio = 0;
  private lowPerfStreakSec = 0;
  private drsCooldown = 0;
  private shaderWarmed = false;

  public warmupShaders(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
  ): void {
    if (this.shaderWarmed) return;
    this.shaderWarmed = true;
    try {
      renderer.compile(scene, camera);
    } catch {
      // Safe fallback on constrained WebGL drivers
    }
  }

  public resetCoolPrompt(): void {
    this.coolModeSuggested = false;
    this.coolModeDismissed = false;
    this.lowPerfStreakSec = 0;
  }

  public dismissCoolPrompt(): void {
    this.coolModeSuggested = false;
    this.coolModeDismissed = true;
    this.lowPerfStreakSec = 0;
  }

  /**
   * Call once per rendered frame. Returns new effective pixelRatio if changed, else null.
   */
  public tick(
    rawDt: number,
    targetFpsCap: number,
    basePixelRatioCap: number,
    started: boolean,
  ): number | null {
    this.frameIndex++;
    if (!started || rawDt <= 0 || rawDt > 0.25) return null;

    this.sampleAccum += rawDt;
    this.sampleFrames++;
    this.drsCooldown = Math.max(0, this.drsCooldown - rawDt);

    if (this.sampleAccum < 0.75) return null;

    const avgDt = this.sampleAccum / Math.max(1, this.sampleFrames);
    this.avgFrameMs = avgDt * 1000;
    const actualFps = 1 / avgDt;
    this.sampleAccum = 0;
    this.sampleFrames = 0;

    // Gentle hysteresis target based on chosen FPS cap (avoid over-scaling on software renderers!)
    const effectiveGoal = Math.min(targetFpsCap, 90);
    const targetMs = 1000 / Math.max(24, effectiveGoal);

    // Thermal guard: if real FPS stays below 55% of cap for >14s, offer Cool Smooth Mode once
    if (!this.coolModeDismissed && targetFpsCap >= 60 && actualFps < effectiveGoal * 0.55) {
      this.lowPerfStreakSec += 0.75;
      if (this.lowPerfStreakSec >= 14 && actualFps >= 12) {
        this.coolModeSuggested = true;
      }
    } else if (actualFps > effectiveGoal * 0.72) {
      this.lowPerfStreakSec = Math.max(0, this.lowPerfStreakSec - 1.5);
    }

    // Dynamic Resolution Scaling (DRS) between 0.74x and 1.0x of preset pixelRatioCap
    if (this.drsCooldown <= 0) {
      let nextDrs = this.drsMultiplier;
      if (this.avgFrameMs > targetMs * 1.24 && actualFps >= 15) {
        nextDrs = Math.max(0.74, +(this.drsMultiplier - 0.08).toFixed(2));
      } else if (this.avgFrameMs < targetMs * 0.92 && this.drsMultiplier < 1.0) {
        nextDrs = Math.min(1.0, +(this.drsMultiplier + 0.06).toFixed(2));
      }
      if (nextDrs !== this.drsMultiplier) {
        this.drsMultiplier = nextDrs;
        this.drsCooldown = 1.6;
        const dpr = window.devicePixelRatio || 1;
        const ratio = Math.max(0.85, Math.min(dpr, basePixelRatioCap) * this.drsMultiplier);
        if (Math.abs(ratio - this.lastAppliedRatio) > 0.04) {
          this.lastAppliedRatio = ratio;
          return ratio;
        }
      }
    }
    return null;
  }

  public shouldRunSlice(sliceIdx: number, totalSlices: number): boolean {
    return this.frameIndex % totalSlices === sliceIdx % totalSlices;
  }
}
