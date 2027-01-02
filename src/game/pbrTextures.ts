import * as THREE from 'three';

/**
 * Procedural Noise & Full PBR Texture Suite (Albedo + Normal + Roughness + AO)
 * Drives Environment, Vehicles, and Characters with zero external asset bloat.
 */

function hash2(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Tileable smooth 2D value noise (period = periodX/periodY) */
export function tileNoise(x: number, y: number, period: number, seed: number): number {
  const gx = ((x % period) + period) % period;
  const gy = ((y % period) + period) % period;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = gx - ix;
  const fy = gy - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const ix1 = (ix + 1) % period;
  const iy1 = (iy + 1) % period;
  const a = hash2(ix, iy, seed);
  const b = hash2(ix1, iy, seed);
  const c = hash2(ix, iy1, seed);
  const d = hash2(ix1, iy1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Tileable Multi-Octave Fractal Brownian Motion (FBM) */
export function tileFbm(u: number, v: number, basePeriod: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let p = basePeriod;
  for (let i = 0; i < octaves; i++) {
    sum += amp * tileNoise(u * p, v * p, p, seed + i * 31);
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return sum / norm;
}

/** Converts a [0..1] tileable heightfield Float32Array into a tangent-space NormalMap CanvasTexture. */
export function heightToNormalMap(
  height: Float32Array,
  size: number,
  strength: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const hL = height[y * size + xm];
      const hR = height[y * size + xp];
      const hD = height[ym * size + x];
      const hU = height[yp * size + x];
      let nx = (hL - hR) * strength;
      let ny = (hD - hU) * strength;
      let nz = 1.0;
      const inv = 1.0 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;
      const idx = (y * size + x) * 4;
      d[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Converts a [0..1] grayscale field (roughness or AO) into a linear CanvasTexture. */
export function fieldToLinearMap(
  field: Float32Array,
  size: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, Math.round(field[i] * 255)));
    const idx = i * 4;
    d[idx] = v;
    d[idx + 1] = v;
    d[idx + 2] = v;
    d[idx + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.NoColorSpace;
  tex.channel = 0; // Works directly with standard UV attribute on all procedural & GLB meshes!
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export interface PBRMapSet {
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  ao: THREE.CanvasTexture;
}

export interface GlobalPBRLibrary {
  brick: PBRMapSet;
  plaster: PBRMapSet;
  concrete: PBRMapSet;
  road: PBRMapSet;
  kharanja: PBRMapSet;
  grass: PBRMapSet;
  khaprail: PBRMapSet;
  bark: PBRMapSet;
  // Shared PBR micro-maps for GLB Characters & Vehicles
  skin: PBRMapSet;
  fabric: PBRMapSet;
  carPaint: PBRMapSet;
  rubber: PBRMapSet;
  metalBrushed: PBRMapSet;
  dispose: () => void;
}

function buildNoisePBR(
  size: number,
  seed: number,
  basePeriod: number,
  heightFn: (u: number, v: number, n: number) => number,
  roughFn: (h: number, n: number, u: number, v: number) => number,
  aoFn: (h: number, n: number) => number,
  normalStrength: number,
  repX = 1,
  repY = 1,
): PBRMapSet {
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const ao = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n = tileFbm(u, v, basePeriod, 4, seed);
      const h = Math.max(0, Math.min(1, heightFn(u, v, n)));
      const idx = y * size + x;
      height[idx] = h;
      rough[idx] = Math.max(0.05, Math.min(1, roughFn(h, n, u, v)));
      ao[idx] = Math.max(0.28, Math.min(1, aoFn(h, n)));
    }
  }

  return {
    normal: heightToNormalMap(height, size, normalStrength, repX, repY),
    roughness: fieldToLinearMap(rough, size, repX, repY),
    ao: fieldToLinearMap(ao, size, repX, repY),
  };
}

let cachedPBR: GlobalPBRLibrary | null = null;

/** Generates & caches full PBR Normal / Roughness / AO suites with tileable procedural FBM noise. */
export function getGlobalPBR(): GlobalPBRLibrary {
  if (cachedPBR) return cachedPBR;

  const brick = buildNoisePBR(
    256, 101, 8,
    (u, v, n) => {
      const row = Math.floor(v * 16);
      const off = (row % 2) * 0.5;
      const bx = ((u * 8 + off) % 1 + 1) % 1;
      const by = ((v * 16) % 1 + 1) % 1;
      const mortar = bx < 0.06 || bx > 0.94 || by < 0.09 || by > 0.91 ? 0.14 : 0.85;
      return mortar * (0.78 + n * 0.34);
    },
    (h, n) => (h < 0.35 ? 0.96 : 0.78 + n * 0.16),
    (h) => (h < 0.35 ? 0.42 : 0.82 + h * 0.18),
    4.2,
    2, 2,
  );

  const plaster = buildNoisePBR(
    128, 202, 6,
    (_u, _v, n) => n * 0.8 + 0.1,
    (h, n) => 0.76 + (1 - h) * 0.16 + n * 0.06,
    (h) => 0.72 + h * 0.28,
    2.2,
    2, 2,
  );

  const concrete = buildNoisePBR(
    128, 303, 10,
    (u, v, n) => n * 0.72 + tileFbm(u, v, 24, 2, 309) * 0.28,
    (h) => 0.7 + (1 - h) * 0.2,
    (h) => 0.66 + h * 0.34,
    2.6,
    2, 2,
  );

  const road = buildNoisePBR(
    256, 404, 12,
    (u, v, n) => n * 0.6 + tileFbm(u, v, 32, 2, 417) * 0.4,
    (h, n, u) => {
      // Subtle shiny tire-track polish lanes on asphalt!
      const lane = Math.exp(-Math.pow((u - 0.28) * 6.5, 2)) + Math.exp(-Math.pow((u - 0.72) * 6.5, 2));
      return 0.84 - lane * 0.18 - h * 0.1 + n * 0.08;
    },
    (h) => 0.64 + h * 0.36,
    3.2,
    1, 14,
  );

  const kharanja = buildNoisePBR(
    256, 505, 8,
    (u, v, n) => {
      const gx = ((u * 8) % 1 + 1) % 1;
      const gy = ((v * 12) % 1 + 1) % 1;
      const seam = gx < 0.07 || gx > 0.93 || gy < 0.08 || gy > 0.92 ? 0.15 : 0.86;
      return seam * (0.76 + n * 0.3);
    },
    (h) => (h < 0.32 ? 0.96 : 0.74 + h * 0.15),
    (h) => (h < 0.32 ? 0.44 : 0.8 + h * 0.2),
    4.6,
    1, 12,
  );

  const grass = buildNoisePBR(
    256, 606, 12,
    (u, v, n) => n * 0.5 + tileFbm(u, v, 32, 2, 619) * 0.5,
    (h) => 0.76 + (1 - h) * 0.18,
    (h) => 0.6 + h * 0.4,
    2.4,
    28, 28,
  );

  const khaprail = buildNoisePBR(
    128, 707, 6,
    (u, v, n) => {
      const ridge = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 10);
      const step = Math.floor(v * 8) % 2 === 0 ? 0.95 : 0.88;
      const lap = ((v * 8) % 1) < 0.14 ? 0.25 : 1.0;
      return (ridge * 0.65 + n * 0.35) * step * lap;
    },
    (h) => 0.72 + (1 - h) * 0.16,
    (h) => 0.46 + h * 0.54,
    4.0,
    2, 2,
  );

  const bark = buildNoisePBR(
    128, 808, 6,
    (u, v, n) => {
      const furrow = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 14 + n * 3.8);
      return furrow * 0.7 + tileFbm(u, v, 16, 2, 819) * 0.3;
    },
    (h) => 0.84 + (1 - h) * 0.14,
    (h) => 0.42 + h * 0.58,
    4.2,
    2, 3,
  );

  // Subtle realistic skin pores for characters
  const skin = buildNoisePBR(
    128, 909, 16,
    (u, v, n) => n * 0.55 + tileFbm(u, v, 32, 2, 919) * 0.45,
    (h) => 0.42 + h * 0.18,
    (h) => 0.84 + h * 0.16,
    0.75,
    3, 3,
  );

  // Cotton kurta / gamcha weave for characters & NPCs
  const fabric = buildNoisePBR(
    128, 1009, 12,
    (u, v, n) => {
      const wx = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 28);
      const wy = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * 28);
      return (wx * 0.45 + wy * 0.45) * 0.65 + n * 0.35;
    },
    (h) => 0.82 + (1 - h) * 0.14,
    (h) => 0.76 + h * 0.24,
    1.25,
    6, 6,
  );

  // Ultra-subtle automotive paint micro orange-peel
  const carPaint = buildNoisePBR(
    128, 1109, 16,
    (_u, _v, n) => 0.4 + n * 0.2,
    (h) => 0.16 + h * 0.1,
    () => 0.96,
    0.35,
    4, 4,
  );

  // Vehicle rubber tire tread & sidewall micro-grain
  const rubber = buildNoisePBR(
    128, 1209, 12,
    (u, v, n) => {
      const tread = ((Math.floor(v * 20) + Math.floor(u * 6)) % 2 === 0) ? 0.85 : 0.25;
      return tread * 0.6 + n * 0.4;
    },
    (h) => 0.82 + (1 - h) * 0.14,
    (h) => 0.58 + h * 0.42,
    3.2,
    3, 3,
  );

  // Brushed metal for bike chrome, exhaust, tractor rim & utensils
  const metalBrushed = buildNoisePBR(
    128, 1309, 8,
    (u, v, n) => tileNoise(u * 4, v * 48, 48, 1317) * 0.65 + n * 0.35,
    (h) => 0.14 + h * 0.18,
    (h) => 0.84 + h * 0.16,
    0.85,
    2, 2,
  );

  const lib: GlobalPBRLibrary = {
    brick, plaster, concrete, road, kharanja, grass, khaprail, bark,
    skin, fabric, carPaint, rubber, metalBrushed,
    dispose() {
      const sets = [
        brick, plaster, concrete, road, kharanja, grass, khaprail, bark,
        skin, fabric, carPaint, rubber, metalBrushed,
      ];
      for (const s of sets) {
        s.normal.dispose();
        s.roughness.dispose();
        s.ao.dispose();
      }
      cachedPBR = null;
    },
  };
  cachedPBR = lib;
  return lib;
}

/**
 * Generates a real HDR Float Equirectangular Sky Environment Texture (HDRI Sky)
 * baked dynamically for PMREM IBL reflections on vehicles, wet roads, water, glass & characters!
 */
export function createProceduralHDRISky(
  sunDir: THREE.Vector3,
  topColor: THREE.Color,
  horizonColor: THREE.Color,
  groundColor: THREE.Color,
  nightAmount: number,
): THREE.DataTexture {
  const w = 128;
  const h = 64;
  const data = new Float32Array(w * h * 4);
  const sDir = sunDir.clone().normalize();
  const dir = new THREE.Vector3();

  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    const phi = (1 - v) * Math.PI; // 0 = zenith, PI = nadir
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const theta = u * Math.PI * 2;
      dir.set(sinPhi * Math.cos(theta), cosPhi, sinPhi * Math.sin(theta));

      let r = 0;
      let g = 0;
      let b = 0;
      if (dir.y >= 0) {
        const t = Math.pow(dir.y, 0.55);
        r = horizonColor.r + (topColor.r - horizonColor.r) * t;
        g = horizonColor.g + (topColor.g - horizonColor.g) * t;
        b = horizonColor.b + (topColor.b - horizonColor.b) * t;

        // HDR Solar / Moon disk + Mie bloom halo (values > 1.0 create crisp chrome reflections!)
        const sDot = Math.max(0, dir.dot(sDir));
        const glow = Math.pow(sDot, 12) * (1 - nightAmount * 0.85) * 1.4;
        const disk = Math.pow(sDot, 220) * (1 - nightAmount * 0.9) * 12.0;
        r += glow * 1.0 + disk * 1.0;
        g += glow * 0.72 + disk * 0.92;
        b += glow * 0.42 + disk * 0.72;

        // Subtle warm twilight horizon scatter
        const horizBand = Math.exp(-dir.y * 8.0) * (0.2 + 0.3 * sDot) * (1 - nightAmount * 0.75);
        r += horizBand * 0.55;
        g += horizBand * 0.36;
        b += horizBand * 0.2;

        // Soft cloud bounce variation
        const cloud = tileFbm(u, v, 8, 2, 77);
        if (cloud > 0.55 && dir.y > 0.08) {
          const cf = (cloud - 0.55) * 0.8 * (1 - nightAmount * 0.85);
          r += cf;
          g += cf * 0.98;
          b += cf * 0.95;
        }
      } else {
        const gt = Math.min(1, -dir.y * 1.8);
        r = horizonColor.r + (groundColor.r - horizonColor.r) * gt;
        g = horizonColor.g + (groundColor.g - horizonColor.g) * gt;
        b = horizonColor.b + (groundColor.b - horizonColor.b) * gt;
      }

      const idx = (y * w + x) * 4;
      data[idx] = Math.min(20, Math.max(0.01, r));
      data[idx + 1] = Math.min(20, Math.max(0.01, g));
      data[idx + 2] = Math.min(20, Math.max(0.01, b));
      data[idx + 3] = 1.0;
    }
  }

  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Shared Subsurface Scattering (SSS) wrap-lighting & sunlit translucency injector!
 * Safe across WebGL2 & Three.js r172-r188 via `#include <lights_fragment_end>`.
 */
export function applySubsurfaceScattering(
  mat: THREE.MeshStandardMaterial,
  cacheKey: string,
  sssColorHex: number,
  sssStrength: number,
  sssSunDirUniform: THREE.IUniform<THREE.Vector3>,
): void {
  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
  const col = new THREE.Color(sssColorHex);

  mat.customProgramCacheKey = () => `${prevKey}|sss:${cacheKey}`;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    shader.uniforms.uSssColor = { value: col };
    shader.uniforms.uSssPower = { value: sssStrength };
    shader.uniforms.uSssSunDir = sssSunDirUniform;
    shader.fragmentShader =
      `uniform vec3 uSssColor;\nuniform float uSssPower;\nuniform vec3 uSssSunDir;\n` +
      shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      {
        vec3 sssL = normalize(uSssSunDir);
        vec3 sssV = normalize(vViewPosition);
        vec3 sssN = normalize(normal);
        float sssBack = pow(clamp(dot(sssV, -(sssL + sssN * 0.45)), 0.0, 1.0), 2.6);
        float sssWrap = clamp((dot(sssN, sssL) + 0.48) / 1.48, 0.0, 1.0) * 0.35;
        float sssLit = (sssBack * 0.85 + sssWrap) * uSssPower;
        reflectedLight.directDiffuse += diffuseColor.rgb * uSssColor * sssLit;
      }`,
    );
  };
  mat.needsUpdate = true;
}

/**
 * Shared Volumetric Ground-Height Fog injector for realistic morning mist & monsoon haze!
 * Low terrain gets rich atmospheric depth while upper tree crowns & temple shikhara stay crisp.
 */
export function applyHeightFog(
  mat: THREE.MeshStandardMaterial,
  cacheKey: string,
  fogUniforms: {
    uVolFogColor: THREE.IUniform<THREE.Color>;
    uVolFogDensity: THREE.IUniform<number>;
    uVolFogHeight: THREE.IUniform<number>;
  },
): void {
  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
  mat.customProgramCacheKey = () => `${prevKey}|hfog:${cacheKey}`;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    shader.uniforms.uVolFogColor = fogUniforms.uVolFogColor;
    shader.uniforms.uVolFogDensity = fogUniforms.uVolFogDensity;
    shader.uniforms.uVolFogHeight = fogUniforms.uVolFogHeight;
    shader.vertexShader =
      `varying vec3 vHfWorldPos;\n` +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vHfWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader =
      `uniform vec3 uVolFogColor;\nuniform float uVolFogDensity;\nuniform float uVolFogHeight;\nvarying vec3 vHfWorldPos;\n` +
      shader.fragmentShader.replace(
        '#include <fog_fragment>',
        `#include <fog_fragment>
        {
          float hfDist = length(vHfWorldPos - cameraPosition);
          float hfBand = exp(-max(0.0, vHfWorldPos.y) / max(1.0, uVolFogHeight));
          float hfAmt = clamp((1.0 - exp(-hfDist * uVolFogDensity * hfBand)) * 0.78, 0.0, 0.75);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, uVolFogColor, hfAmt);
        }`,
      );
  };
  mat.needsUpdate = true;
}
