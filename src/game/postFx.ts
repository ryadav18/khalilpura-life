import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { ColorMode, GraphicsMode } from './settings';

export interface PostFxParams {
  graphicsMode: GraphicsMode;
  colorMode: ColorMode;
  rainAmount: number;
  nightAmount: number;
  lightningFlash: number;
  motionBlurAmount: number; // 0..1 driven by vehicle speed + camera turn velocity
  timeSec: number;
  exposureBoost: number;
}

/**
 * Unified GPU Post-Processing Shader:
 * - Velocity-aware radial Motion Blur (fast turns & speeding vehicles)
 * - Filmic Color Grading (Classic / Colorful / Realistic / Soft / Movie)
 * - Rain-linked Color Grading + subtle screen-edge lens rain streaks & sheen
 * - Subtle optical vignette & lightning lift
 */
const GradeMotionRainShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uMotionBlur: { value: 0 },
    uRain: { value: 0 },
    uNight: { value: 0 },
    uFlash: { value: 0 },
    uSat: { value: 1.08 },
    uContrast: { value: 1.05 },
    uExposure: { value: 1.0 },
    uTint: { value: new THREE.Color(1, 1, 1) },
    uShadowTint: { value: new THREE.Color(0.95, 0.97, 1.03) },
    uWarmth: { value: 0.04 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uMotionBlur;
    uniform float uRain;
    uniform float uNight;
    uniform float uFlash;
    uniform float uSat;
    uniform float uContrast;
    uniform float uExposure;
    uniform vec3 uTint;
    uniform vec3 uShadowTint;
    uniform float uWarmth;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    void main() {
      vec2 uv = vUv;
      vec2 fromCenter = uv - vec2(0.5);
      float dist = length(fromCenter);

      // Subtle rain lens edge refraction streaks during heavy Barish
      if (uRain > 0.12 && dist > 0.25) {
        float edgeMask = smoothstep(0.25, 0.72, dist) * uRain;
        vec2 cell = floor(vec2(uv.x * 26.0, uv.y * 8.0 + uTime * 2.8));
        float h = hash(cell);
        if (h > 0.86) {
          vec2 local = fract(vec2(uv.x * 26.0, uv.y * 8.0 + uTime * 2.8)) - 0.5;
          float drop = smoothstep(0.28, 0.0, length(local * vec2(1.0, 2.2)));
          uv += normalize(local + vec2(0.0001)) * drop * 0.006 * edgeMask;
        }
      }

      // Lightweight 5-tap velocity-aware radial Motion Blur (sharp center, silky speed edges!)
      vec3 col;
      if (uMotionBlur > 0.025 && dist > 0.08) {
        vec2 dir = fromCenter * uMotionBlur * 0.022 * smoothstep(0.08, 0.65, dist);
        col = texture2D(tDiffuse, uv).rgb * 0.34;
        col += texture2D(tDiffuse, clamp(uv - dir * 0.5, 0.002, 0.998)).rgb * 0.24;
        col += texture2D(tDiffuse, clamp(uv + dir * 0.5, 0.002, 0.998)).rgb * 0.24;
        col += texture2D(tDiffuse, clamp(uv - dir, 0.002, 0.998)).rgb * 0.09;
        col += texture2D(tDiffuse, clamp(uv + dir, 0.002, 0.998)).rgb * 0.09;
      } else {
        col = texture2D(tDiffuse, uv).rgb;
      }

      // Exposure & subtle lightning flash lift (linear HDR)
      col = max(col * uExposure * (1.0 + uFlash * 0.45), vec3(0.0));

      // ACES Filmic Tone Mapping (maps HDR sky/diyas/headlights cleanly into 0..1)
      const float a = 2.51;
      const float b = 0.03;
      const float c = 2.43;
      const float d = 0.59;
      const float e = 0.14;
      col = clamp((col * (a * col + b)) / (col * (c * col + d) + e), 0.0, 1.0);

      // Linear -> sRGB perceptual space before color grading & contrast
      col = pow(col, vec3(1.0 / 2.2));

      // Rain Color Grading: cool slate shadows, moody contrast & subtle blue-teal tint
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      float rainSat = mix(uSat, uSat * 0.78, uRain);
      col = mix(vec3(lum), col, rainSat);

      // Filmic S-curve contrast + split-tone shadows/highlights
      col = mix(col * uShadowTint, col * uTint, smoothstep(0.22, 0.8, lum));
      col += vec3(uWarmth, uWarmth * 0.35, -uWarmth * 0.6) * smoothstep(0.35, 0.9, lum) * (1.0 - uRain * 0.85);
      col = mix(col, col * vec3(0.84, 0.93, 1.08), uRain * 0.52);
      col = mix(col, col * vec3(0.86, 0.92, 1.08), uNight * 0.28);

      float effContrast = mix(uContrast, uContrast * 1.09, uRain);
      col = (col - 0.5) * effContrast + 0.5;

      // Subtle optical lens vignette
      float vig = smoothstep(0.88, 0.32, dist * (0.98 + uRain * 0.14));
      col *= mix(0.84 - uRain * 0.07, 1.0, vig);

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

const COLOR_GRADE_TABLE: Record<
  ColorMode,
  { sat: number; contrast: number; tint: number; shadow: number; warmth: number }
> = {
  classic: { sat: 1.04, contrast: 1.03, tint: 0xfff8ec, shadow: 0xf4f6fc, warmth: 0.025 },
  colorful: { sat: 1.26, contrast: 1.07, tint: 0xfffaf0, shadow: 0xf0f7ff, warmth: 0.04 },
  realistic: { sat: 1.08, contrast: 1.06, tint: 0xfff6ea, shadow: 0xecf3ff, warmth: 0.032 },
  soft: { sat: 0.94, contrast: 0.96, tint: 0xfff6eb, shadow: 0xf8f2f5, warmth: 0.035 },
  movie: { sat: 1.12, contrast: 1.14, tint: 0xffe8cc, shadow: 0xd9ecff, warmth: 0.065 },
};

export class PostFxPipeline {
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private renderer: THREE.WebGLRenderer;
  private enabled = false;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.renderer = renderer;
    try {
      const size = new THREE.Vector2();
      renderer.getSize(size);
      const w = Math.max(1, Math.floor(size.x));
      const h = Math.max(1, Math.floor(size.y));

      const composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));

      // Half-res selective UnrealBloomPass for emissive diyas, street bulbs, headlights & shards!
      const bloom = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5))),
        0.26, // strength (tuned dynamically for day/night/storm)
        0.48, // radius
        0.86, // threshold (only truly bright emissives & speculars bloom!)
      );
      composer.addPass(bloom);

      const grade = new ShaderPass(GradeMotionRainShader);
      composer.addPass(grade);

      this.composer = composer;
      this.bloomPass = bloom;
      this.gradePass = grade;
      this.enabled = true;
    } catch (err) {
      console.warn('[PostFxPipeline] Falling back to direct WebGL render:', err);
      this.enabled = false;
    }
  }

  public resize(width: number, height: number, pixelRatio: number): void {
    if (!this.composer) return;
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    if (this.bloomPass) {
      this.bloomPass.resolution.set(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5)));
    }
  }

  public render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, p: PostFxParams): void {
    // Low/Smooth preset skips composer for absolute maximum battery/legacy FPS!
    if (!this.enabled || !this.composer || !this.bloomPass || !this.gradePass || p.graphicsMode === 'smooth') {
      this.renderer.render(scene, camera);
      return;
    }

    const cg = COLOR_GRADE_TABLE[p.colorMode] || COLOR_GRADE_TABLE.realistic;
    const isExtreme = p.graphicsMode === 'ultra_extreme';
    const isUltra = p.graphicsMode === 'ultra' || isExtreme;

    // Selective Emissive Bloom — brighter at dusk/night & rain reflections, gentle in bright sun!
    this.bloomPass.enabled = true;
    const baseBloom = isExtreme ? 0.34 : isUltra ? 0.26 : 0.16;
    this.bloomPass.strength = baseBloom + p.nightAmount * 0.24 + p.rainAmount * 0.08 + p.lightningFlash * 0.22;
    this.bloomPass.threshold = THREE.MathUtils.lerp(0.92, 0.72, p.nightAmount);

    // Unified Color Grading + Rain Grading + Velocity Motion Blur
    const u = this.gradePass.uniforms;
    u.uTime.value = p.timeSec;
    u.uMotionBlur.value = THREE.MathUtils.clamp(p.motionBlurAmount, 0, 1);
    u.uRain.value = p.rainAmount;
    u.uNight.value = p.nightAmount;
    u.uFlash.value = p.lightningFlash;
    u.uSat.value = cg.sat;
    u.uContrast.value = cg.contrast;
    u.uExposure.value = p.exposureBoost;
    (u.uTint.value as THREE.Color).setHex(cg.tint);
    (u.uShadowTint.value as THREE.Color).setHex(cg.shadow);
    u.uWarmth.value = cg.warmth;

    this.composer.render();
  }

  public dispose(): void {
    this.bloomPass?.dispose();
    this.composer?.dispose();
    this.composer = null;
  }
}
