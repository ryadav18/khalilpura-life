#!/usr/bin/env node
/**
 * Khalilpura: Zindagi — Phase 4 Rigged Village Animal GLB Generator
 * Generates 7 Khronos glTF 2.0 binary (.glb) animal models under public/models/:
 *   1. animal_cow.glb     (Indian Zebu/Sahiwal cow with hump, dewlap, horns, udder, tufted tail)
 *   2. animal_buffalo.glb (Indian Murrah buffalo, heavy slate body, sweeping crescent horns)
 *   3. animal_goat.glb    (Deshi/Black Bengal goat, agile build, pointed ears, beard, stubby tail)
 *   4. animal_sheep.glb   (Village woolly sheep, plump curly fleece body, soft ears)
 *   5. animal_chicken.glb (Deshi hen, red comb/wattle, fan tail, wings, yellow feet)
 *   6. animal_rooster.glb (Village murga, proud chest, arched plume tail, larger scarlet comb)
 *   7. animal_dog.glb     (Indian Desi street dog, lean torso, pointed ears, sickle tail, snout)
 *
 * Each GLB embeds:
 *   - Organic multi-part lofted SkinnedMesh geometry with outward-verified normals
 *   - Lightweight quadruped (9-bone) or avian (8-bone) skeleton
 *   - Pure-PNG embedded PBR textures (coat/fur/wool/feather grain, horn, skin, comb)
 *   - Species-appropriate embedded AnimationClips
 *
 * Zero external dependencies — Node.js built-ins only (fs, path, zlib).
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT_DIR = path.resolve(process.cwd(), 'public/models');
fs.mkdirSync(OUT_DIR, { recursive: true });

// ─────────────────────────── Pure-Node PNG Encoder ───────────────────────────
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crcBuf]);
}
function encodePNG(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 4)] = 0;
    rgba.copy(raw, y * (1 + width * 4) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function clamp255(v) { return Math.max(0, Math.min(255, Math.round(v))); }
function hexToRgb(hex) { return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]; }
function mixRgb(a, b, t) {
  return [clamp255(a[0] + (b[0] - a[0]) * t), clamp255(a[1] + (b[1] - a[1]) * t), clamp255(a[2] + (b[2] - a[2]) * t)];
}

// ─────────────────────────── Procedural PBR Coat Textures ───────────────────────────
function generateCoatTexture(style, baseHex, seed, accentHex = 0x5c4033) {
  const w = 128, h = 128;
  const buf = Buffer.alloc(w * h * 4);
  const rng = makeRng(seed);
  const base = hexToRgb(baseHex);
  const dark = mixRgb(base, [28, 22, 18], 0.25);
  const light = mixRgb(base, [255, 250, 240], 0.22);
  const accent = hexToRgb(accentHex);

  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      let col = [...base];

      if (style === 'fur' || style === 'dog') {
        const streak = Math.sin(u * 68 + Math.sin(v * 20) * 1.4) * 0.5 + Math.sin(v * 40) * 0.3;
        const n = (rng() - 0.5) * 16 + streak * 10;
        col = [col[0] + n, col[1] + n * 0.95, col[2] + n * 0.9];
        // Lighter belly/underside gradient
        const under = Math.max(0, Math.abs(u - 0.5) - 0.32) * 0.6;
        col = mixRgb(col, light, under * 0.45);
      } else if (style === 'cow_spotted') {
        const n = (rng() - 0.5) * 12;
        col = [col[0] + n, col[1] + n, col[2] + n];
        const spot =
          Math.hypot(u - 0.32, v - 0.38) < 0.16 ||
          Math.hypot(u - 0.72, v - 0.62) < 0.18 ||
          Math.hypot(u - 0.15, v - 0.75) < 0.12;
        if (spot) col = mixRgb(col, accent, 0.85);
      } else if (style === 'hide') {
        const grain = Math.sin(u * 30 + v * 12) * 6 + Math.sin(v * 80) * 4 + (rng() - 0.5) * 10;
        col = [col[0] + grain, col[1] + grain, col[2] + grain];
      } else if (style === 'wool') {
        const curl = Math.sin(u * 36) * Math.sin(v * 36) * 0.5 + Math.sin((u + v) * 28) * 0.5;
        col = mixRgb(dark, light, 0.48 + curl * 0.35 + (rng() - 0.5) * 0.16);
      } else if (style === 'feather') {
        const row = Math.floor(v * 14);
        const shift = (row % 2) * 0.5;
        const fx = ((u * 10 + shift) % 1) - 0.5;
        const fy = (v * 14) % 1;
        const tip = Math.hypot(fx * 1.8, fy - 0.25);
        col = tip > 0.72 ? mixRgb(base, dark, 0.4) : mixRgb(base, light, 0.25 * (1 - fy));
        if (rng() > 0.88) col = mixRgb(col, accent, 0.35);
      } else if (style === 'rooster') {
        const band = Math.sin(v * 24 + u * 8) * 0.5 + 0.5;
        col = mixRgb(base, accent, band * 0.55 + (rng() - 0.5) * 0.15);
        if (v > 0.72) col = mixRgb(col, [18, 42, 34], 0.75); // dark emerald tail glint
      } else if (style === 'horn') {
        const ridge = Math.sin(v * 64) * 12 + (rng() - 0.5) * 8;
        col = [col[0] + ridge, col[1] + ridge * 0.9, col[2] + ridge * 0.8];
      }

      const idx = (y * w + x) * 4;
      buf[idx] = clamp255(col[0]);
      buf[idx + 1] = clamp255(col[1]);
      buf[idx + 2] = clamp255(col[2]);
      buf[idx + 3] = 255;
    }
  }
  return encodePNG(w, h, buf);
}

// ─────────────────────────── Math & Quaternion Helpers ───────────────────────────
function quatFromEulerXYZ(rx, ry, rz) {
  const cx = Math.cos(rx / 2), sx = Math.sin(rx / 2);
  const cy = Math.cos(ry / 2), sy = Math.sin(ry / 2);
  const cz = Math.cos(rz / 2), sz = Math.sin(rz / 2);
  return [
    sx * cy * cz + cx * sy * sz,
    cx * sy * cz - sx * cy * sz,
    cx * cy * sz + sx * sy * cz,
    cx * cy * cz - sx * sy * sz,
  ];
}
function vSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function vAdd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function vScale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function vCross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function vDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function vNorm(a) {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

// ─────────────────────────── Axis-Agnostic Mesh Builder ───────────────────────────
function createMeshBuilder() {
  const pos = [];
  const norm = [];
  const uv = [];
  const joints = [];
  const weights = [];
  const idx = [];

  function addVert(x, y, z, u, v, jArr, wArr) {
    const id = pos.length / 3;
    pos.push(x, y, z);
    norm.push(0, 1, 0);
    uv.push(u, v);
    const j = [0, 0, 0, 0];
    const w = [0, 0, 0, 0];
    let wSum = 0;
    for (let k = 0; k < Math.min(4, jArr.length); k++) {
      j[k] = jArr[k];
      w[k] = wArr[k];
      wSum += w[k];
    }
    if (wSum <= 0) w[0] = 1;
    else if (Math.abs(wSum - 1) > 1e-5) {
      for (let k = 0; k < 4; k++) w[k] /= wSum;
    }
    joints.push(...j);
    weights.push(...w);
    return id;
  }

  /**
   * Builds a smooth closed organic tube through arbitrary 3D rings.
   * Each ring: { c: [x,y,z], rx, ry, j: [...], w: [...] }
   * Automatically orients triangles outward against each ring centroid.
   */
  function addTube(rings, segs = 10, upHint = [0, 1, 0]) {
    if (rings.length < 2) return;
    const tangents = rings.map((_, i) => {
      if (i === 0) return vNorm(vSub(rings[1].c, rings[0].c));
      if (i === rings.length - 1) return vNorm(vSub(rings[i].c, rings[i - 1].c));
      return vNorm(vSub(rings[i + 1].c, rings[i - 1].c));
    });
    const ringVerts = [];
    for (let r = 0; r < rings.length; r++) {
      const ring = rings[r];
      const t = tangents[r];
      let ref = upHint;
      if (Math.abs(vDot(t, ref)) > 0.92) ref = [0, 0, 1];
      const right = vNorm(vCross(ref, t));
      const up = vNorm(vCross(t, right));
      const vCoord = r / (rings.length - 1);
      const start = pos.length / 3;
      ringVerts.push(start);
      for (let s = 0; s <= segs; s++) {
        const u = s / segs;
        const th = u * Math.PI * 2;
        const lx = Math.cos(th) * ring.rx;
        const ly = Math.sin(th) * ring.ry;
        const p = vAdd(ring.c, vAdd(vScale(right, lx), vScale(up, ly)));
        addVert(p[0], p[1], p[2], u, vCoord, ring.j, ring.w);
      }
    }
    const pushTriOutward = (ia, ib, ic, centroid) => {
      const a = [pos[ia * 3], pos[ia * 3 + 1], pos[ia * 3 + 2]];
      const b = [pos[ib * 3], pos[ib * 3 + 1], pos[ib * 3 + 2]];
      const c = [pos[ic * 3], pos[ic * 3 + 1], pos[ic * 3 + 2]];
      const n = vCross(vSub(b, a), vSub(c, a));
      const mid = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
      if (vDot(n, vSub(mid, centroid)) >= 0) idx.push(ia, ib, ic);
      else idx.push(ia, ic, ib);
    };
    for (let r = 0; r < rings.length - 1; r++) {
      const cent = vScale(vAdd(rings[r].c, rings[r + 1].c), 0.5);
      for (let s = 0; s < segs; s++) {
        const a = ringVerts[r] + s;
        const b = ringVerts[r + 1] + s;
        const c = ringVerts[r + 1] + s + 1;
        const d = ringVerts[r] + s + 1;
        pushTriOutward(a, b, d, cent);
        pushTriOutward(b, c, d, cent);
      }
    }
    // End caps strictly outward (scaled to actual segment length so tiny eyes/combs orient cleanly)
    const first = rings[0];
    const seg0Len = Math.hypot(rings[1].c[0] - first.c[0], rings[1].c[1] - first.c[1], rings[1].c[2] - first.c[2]) || 0.01;
    const c0 = addVert(first.c[0], first.c[1], first.c[2], 0.5, 0, first.j, first.w);
    const cent0 = vAdd(first.c, vScale(tangents[0], seg0Len * 0.5));
    for (let s = 0; s < segs; s++) pushTriOutward(c0, ringVerts[0] + s, ringVerts[0] + s + 1, cent0);

    const last = rings[rings.length - 1];
    const prev = rings[rings.length - 2];
    const seg1Len = Math.hypot(last.c[0] - prev.c[0], last.c[1] - prev.c[1], last.c[2] - prev.c[2]) || 0.01;
    const c1 = addVert(last.c[0], last.c[1], last.c[2], 0.5, 1, last.j, last.w);
    const cent1 = vSub(last.c, vScale(tangents[rings.length - 1], seg1Len * 0.5));
    const ls = ringVerts[rings.length - 1];
    for (let s = 0; s < segs; s++) pushTriOutward(c1, ls + s + 1, ls + s, cent1);
  }

  function addEllipsoid(cx, cy, cz, rx, ry, rz, j, w, segs = 10, stacks = 6) {
    const rings = [];
    for (let i = 0; i <= stacks; i++) {
      const t = i / stacks;
      const phi = (t - 0.5) * Math.PI;
      const rr = Math.max(0.008, Math.cos(phi));
      rings.push({
        c: [cx, cy, cz + Math.sin(phi) * rz],
        rx: rx * rr,
        ry: ry * rr,
        j,
        w,
      });
    }
    addTube(rings, segs, [0, 1, 0]);
  }

  function finalize() {
    const vCount = pos.length / 3;
    const nAcc = new Float32Array(pos.length);
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
      const abx = pos[b] - pos[a], aby = pos[b + 1] - pos[a + 1], abz = pos[b + 2] - pos[a + 2];
      const acx = pos[c] - pos[a], acy = pos[c + 1] - pos[a + 1], acz = pos[c + 2] - pos[a + 2];
      const nx = aby * acz - abz * acy;
      const ny = abz * acx - abx * acz;
      const nz = abx * acy - aby * acx;
      for (const k of [a, b, c]) { nAcc[k] += nx; nAcc[k + 1] += ny; nAcc[k + 2] += nz; }
    }
    for (let i = 0; i < vCount; i++) {
      const k = i * 3;
      const l = Math.hypot(nAcc[k], nAcc[k + 1], nAcc[k + 2]) || 1;
      norm[k] = nAcc[k] / l; norm[k + 1] = nAcc[k + 1] / l; norm[k + 2] = nAcc[k + 2] / l;
    }
    return {
      positions: new Float32Array(pos),
      normals: new Float32Array(norm),
      uvs: new Float32Array(uv),
      joints: new Uint16Array(joints),
      weights: new Float32Array(weights),
      indices: new Uint16Array(idx),
    };
  }
  return { addTube, addEllipsoid, finalize };
}

function computeGlobalPos(defs) {
  const gp = [];
  for (let i = 0; i < defs.length; i++) {
    const d = defs[i];
    if (d.parent < 0) gp.push([...d.t]);
    else {
      const p = gp[d.parent];
      gp.push([p[0] + d.t[0], p[1] + d.t[1], p[2] + d.t[2]]);
    }
  }
  return gp;
}

// ─────────────────────────── Quadruped Builder (Cow/Buffalo/Goat/Sheep/Dog) ───────────────────────────
function buildQuadruped(spec) {
  // Bone indices: 0 Root, 1 Body, 2 Neck, 3 Head, 4 Tail, 5 LegFL, 6 LegFR, 7 LegBL, 8 LegBR
  const d = spec.dims;
  const defs = [
    { name: 'Root', parent: -1, t: [0, 0, 0] },
    { name: 'Body', parent: 0, t: [0, d.bodyY, 0] },
    { name: 'Neck', parent: 1, t: [0, d.neckOffY, d.bodyHalfL * 0.85] },
    { name: 'Head', parent: 2, t: [0, d.headOffY, d.headOffZ] },
    { name: 'Tail', parent: 1, t: [0, d.tailOffY, -d.bodyHalfL * 0.92] },
    { name: 'LegFL', parent: 1, t: [-d.legX, -d.bodyRY * 0.55, d.legFrontZ] },
    { name: 'LegFR', parent: 1, t: [d.legX, -d.bodyRY * 0.55, d.legFrontZ] },
    { name: 'LegBL', parent: 1, t: [-d.legX, -d.bodyRY * 0.55, d.legBackZ] },
    { name: 'LegBR', parent: 1, t: [d.legX, -d.bodyRY * 0.55, d.legBackZ] },
  ];
  const gp = computeGlobalPos(defs);

  const bodyB = createMeshBuilder();   // mat 0: tintable coat
  const darkB = createMeshBuilder();   // mat 1: hooves / nose / eyes
  const hornB = createMeshBuilder();   // mat 2: horns / muzzle accent
  const pinkB = createMeshBuilder();   // mat 3: udder / ear inner

  // Organic Torso
  const torsoRings = [
    { c: [0, d.bodyY - 0.02, -d.bodyHalfL], rx: d.bodyRX * 0.48, ry: d.bodyRY * 0.55, j: [1], w: [1] },
    { c: [0, d.bodyY + 0.01, -d.bodyHalfL * 0.65], rx: d.bodyRX * 0.92, ry: d.bodyRY * 0.94, j: [1], w: [1] },
    { c: [0, d.bodyY, 0], rx: d.bodyRX, ry: d.bodyRY, j: [1], w: [1] },
    { c: [0, d.bodyY + (d.hump ? d.hump * 0.25 : 0.02), d.bodyHalfL * 0.58], rx: d.bodyRX * 0.96, ry: d.bodyRY * 1.02, j: [1], w: [1] },
    { c: [0, d.bodyY + 0.04, d.bodyHalfL * 0.96], rx: d.bodyRX * 0.66, ry: d.bodyRY * 0.72, j: [1, 2], w: [0.7, 0.3] },
  ];
  bodyB.addTube(torsoRings, 12, [0, 1, 0]);

  // Indian Zebu shoulder hump!
  if (d.hump) {
    bodyB.addEllipsoid(0, d.bodyY + d.bodyRY * 0.85 + d.hump * 0.35, d.bodyHalfL * 0.46, d.bodyRX * 0.42, d.hump * 0.8, d.bodyHalfL * 0.28, [1], [1], 8, 5);
  }
  // Cow dewlap flap under chest/neck
  if (d.dewlap) {
    bodyB.addTube([
      { c: [0, d.bodyY - d.bodyRY * 0.5, d.bodyHalfL * 0.45], rx: 0.04, ry: 0.08, j: [1], w: [1] },
      { c: [0, d.bodyY - d.bodyRY * 0.15, d.bodyHalfL * 0.92], rx: 0.045, ry: 0.14, j: [1, 2], w: [0.4, 0.6] },
      { c: [0, gp[2][1] - 0.08, gp[2][2] + 0.12], rx: 0.035, ry: 0.09, j: [2], w: [1] },
    ], 6, [0, 1, 0]);
  }
  // Udder for cows & buffaloes
  if (d.udder) {
    pinkB.addEllipsoid(0, d.bodyY - d.bodyRY * 0.84, -d.bodyHalfL * 0.48, d.bodyRX * 0.34, d.bodyRY * 0.26, d.bodyHalfL * 0.2, [1], [1], 8, 5);
  }

  // Neck
  const neckStart = [0, d.bodyY + 0.04, d.bodyHalfL * 0.8];
  const neckEnd = gp[3];
  bodyB.addTube([
    { c: neckStart, rx: d.neckR * 1.25, ry: d.neckR * 1.38, j: [1, 2], w: [0.5, 0.5] },
    { c: vScale(vAdd(neckStart, neckEnd), 0.5), rx: d.neckR * 1.02, ry: d.neckR * 1.15, j: [2], w: [1] },
    { c: neckEnd, rx: d.neckR * 0.88, ry: d.neckR * 0.95, j: [2, 3], w: [0.35, 0.65] },
  ], 10, [0, 1, 0]);

  // Head + tapered snout
  const hc = gp[3];
  const headRings = [
    { c: [hc[0], hc[1] + d.headH * 0.08, hc[2] - d.headL * 0.32], rx: d.headW * 0.72, ry: d.headH * 0.68, j: [3], w: [1] },
    { c: [hc[0], hc[1] + d.headH * 0.06, hc[2] + d.headL * 0.08], rx: d.headW, ry: d.headH * 0.92, j: [3], w: [1] },
    { c: [hc[0], hc[1] - d.headH * 0.08, hc[2] + d.headL * 0.55], rx: d.snoutW, ry: d.snoutH, j: [3], w: [1] },
    { c: [hc[0], hc[1] - d.headH * 0.14, hc[2] + d.headL * 0.92], rx: d.snoutW * 0.76, ry: d.snoutH * 0.78, j: [3], w: [1] },
  ];
  bodyB.addTube(headRings, 10, [0, 1, 0]);

  // Dark muzzle tip / wet nose
  darkB.addEllipsoid(hc[0], hc[1] - d.headH * 0.14, hc[2] + d.headL * 0.96, d.snoutW * 0.68, d.snoutH * 0.56, d.headL * 0.1, [3], [1], 8, 4);
  // Expressive Eyes
  for (const s of [-1, 1]) {
    darkB.addEllipsoid(
      hc[0] + s * d.headW * 0.78,
      hc[1] + d.headH * 0.24,
      hc[2] + d.headL * 0.18,
      d.headW * 0.16,
      d.headH * 0.16,
      d.headL * 0.11,
      [3], [1], 6, 4,
    );
  }
  // Ears
  for (const s of [-1, 1]) {
    const earStart = [hc[0] + s * d.headW * 0.72, hc[1] + d.headH * 0.42, hc[2] - d.headL * 0.08];
    const earMid = [hc[0] + s * (d.headW + d.earL * 0.55), hc[1] + d.headH * 0.35 + d.earUp * 0.5, hc[2] - d.headL * 0.18];
    const earTip = [hc[0] + s * (d.headW + d.earL * 0.9), hc[1] + d.headH * 0.15 + d.earUp, hc[2] - d.headL * 0.25];
    bodyB.addTube([
      { c: earStart, rx: d.earW, ry: d.earW * 0.55, j: [3], w: [1] },
      { c: earMid, rx: d.earW * 0.85, ry: d.earW * 0.38, j: [3], w: [1] },
      { c: earTip, rx: d.earW * 0.28, ry: d.earW * 0.18, j: [3], w: [1] },
    ], 6, [0, 1, 0]);
  }
  // Horns (Cow curved forward-up, Buffalo wide crescent back, Goat short backward!)
  if (d.hornStyle) {
    for (const s of [-1, 1]) {
      const h0 = [hc[0] + s * d.headW * 0.56, hc[1] + d.headH * 0.52, hc[2] - d.headL * 0.08];
      let h1, h2;
      if (d.hornStyle === 'buffalo') {
        h1 = [h0[0] + s * 0.26, h0[1] - 0.03, h0[2] - 0.20];
        h2 = [h0[0] + s * 0.18, h0[1] + 0.16, h0[2] - 0.36];
      } else if (d.hornStyle === 'cow') {
        h1 = [h0[0] + s * 0.16, h0[1] + 0.12, h0[2] + 0.04];
        h2 = [h0[0] + s * 0.11, h0[1] + 0.26, h0[2] + 0.14];
      } else {
        // goat
        h1 = [h0[0] + s * 0.05, h0[1] + 0.10, h0[2] - 0.06];
        h2 = [h0[0] + s * 0.07, h0[1] + 0.17, h0[2] - 0.14];
      }
      const r0 = d.hornR ?? 0.035;
      hornB.addTube([
        { c: h0, rx: r0, ry: r0, j: [3], w: [1] },
        { c: h1, rx: r0 * 0.72, ry: r0 * 0.72, j: [3], w: [1] },
        { c: h2, rx: r0 * 0.22, ry: r0 * 0.22, j: [3], w: [1] },
      ], 6, [0, 1, 0]);
    }
  }
  // Goat beard
  if (d.beard) {
    hornB.addTube([
      { c: [hc[0], hc[1] - d.headH * 0.42, hc[2] + d.headL * 0.5], rx: 0.028, ry: 0.028, j: [3], w: [1] },
      { c: [hc[0], hc[1] - d.headH * 0.9, hc[2] + d.headL * 0.46], rx: 0.012, ry: 0.012, j: [3], w: [1] },
    ], 5, [0, 0, 1]);
  }

  // Tail (sickle up for dog, hanging + tuft for cow/buffalo, short perky for goat/sheep)
  const tc = gp[4];
  if (d.tailStyle === 'sickle') {
    bodyB.addTube([
      { c: tc, rx: 0.032, ry: 0.032, j: [4], w: [1] },
      { c: [tc[0], tc[1] + 0.14, tc[2] - 0.18], rx: 0.026, ry: 0.026, j: [4], w: [1] },
      { c: [tc[0], tc[1] + 0.29, tc[2] - 0.11], rx: 0.018, ry: 0.018, j: [4], w: [1] },
      { c: [tc[0], tc[1] + 0.34, tc[2] - 0.02], rx: 0.010, ry: 0.010, j: [4], w: [1] },
    ], 6, [0, 1, 0]);
  } else if (d.tailStyle === 'short') {
    bodyB.addTube([
      { c: tc, rx: d.tailR, ry: d.tailR, j: [4], w: [1] },
      { c: [tc[0], tc[1] + (d.tailUp ?? 0.06), tc[2] - d.tailL], rx: d.tailR * 0.55, ry: d.tailR * 0.55, j: [4], w: [1] },
    ], 6, [0, 1, 0]);
  } else {
    // long hanging cow/buffalo tail with dark brush tuft
    bodyB.addTube([
      { c: tc, rx: d.tailR, ry: d.tailR, j: [4], w: [1] },
      { c: [tc[0], tc[1] - d.tailL * 0.45, tc[2] - 0.08], rx: d.tailR * 0.72, ry: d.tailR * 0.72, j: [4], w: [1] },
      { c: [tc[0], tc[1] - d.tailL * 0.88, tc[2] - 0.11], rx: d.tailR * 0.52, ry: d.tailR * 0.52, j: [4], w: [1] },
    ], 6, [0, 0, 1]);
    darkB.addEllipsoid(tc[0], tc[1] - d.tailL * 0.96, tc[2] - 0.11, d.tailR * 1.15, 0.12, d.tailR * 1.15, [4], [1], 6, 4);
  }

  // 4 Tapered Articulated Legs + Hooves/Paws touching Y = 0
  const legBones = [5, 6, 7, 8];
  for (let i = 0; i < 4; i++) {
    const bi = legBones[i];
    const lp = gp[bi];
    const topY = lp[1] + d.legR * 0.5;
    const isBack = i >= 2;
    bodyB.addTube([
      { c: [lp[0], topY, lp[2]], rx: d.legR * (isBack ? 1.24 : 1.12), ry: d.legR * (isBack ? 1.32 : 1.15), j: [1, bi], w: [0.35, 0.65] },
      { c: [lp[0], topY * 0.52, lp[2] + (isBack ? -0.03 : 0.02)], rx: d.legR * 0.84, ry: d.legR * 0.88, j: [bi], w: [1] },
      { c: [lp[0], 0.08, lp[2]], rx: d.legR * 0.68, ry: d.legR * 0.7, j: [bi], w: [1] },
    ], 8, [0, 0, 1]);
    darkB.addTube([
      { c: [lp[0], 0.08, lp[2]], rx: d.legR * 0.74, ry: d.legR * 0.78, j: [bi], w: [1] },
      { c: [lp[0], 0.005, lp[2] + 0.025], rx: d.legR * 0.82, ry: d.legR * 0.9, j: [bi], w: [1] },
    ], 7, [0, 0, 1]);
  }

  const prims = [
    { mesh: bodyB.finalize(), matIdx: 0 },
    { mesh: darkB.finalize(), matIdx: 1 },
    { mesh: hornB.finalize(), matIdx: 2 },
  ];
  const pinkM = pinkB.finalize();
  if (pinkM.indices.length > 0) prims.push({ mesh: pinkM, matIdx: 3 });

  const texturesPng = [
    generateCoatTexture(spec.coatStyle, spec.coatHex, spec.seed, spec.accentHex),
    generateCoatTexture('hide', 0x26201c, spec.seed + 7),
    generateCoatTexture('horn', spec.hornHex ?? 0x9c8b70, spec.seed + 13),
    generateCoatTexture('hide', 0xdca8a8, spec.seed + 21),
  ];
  const roughnesses = [spec.coatRough ?? 0.88, 0.55, 0.62, 0.72];

  const anims = buildQuadrupedAnims(defs, spec.kind);
  return { defs, gp, prims, texturesPng, roughnesses, anims };
}

function buildQuadrupedAnims(defs, kind) {
  const boneBase = (bi) => [defs[bi].t[0], defs[bi].t[1], defs[bi].t[2]];
  const bodyBase = boneBase(1);
  const sample = (name, dur, steps, fn) => {
    const times = [];
    const posTrack = [];
    const rotMap = new Map();
    for (let bi = 1; bi < defs.length; bi++) rotMap.set(bi, []);
    for (let s = 0; s <= steps; s++) {
      const f = s / steps;
      const t = f * dur;
      times.push(t);
      const st = fn(f, f * Math.PI * 2);
      const bp = st.bodyPos ?? bodyBase;
      posTrack.push(bp[0], bp[1], bp[2]);
      for (let bi = 1; bi < defs.length; bi++) {
        const e = st.rot?.[bi] ?? [0, 0, 0];
        rotMap.get(bi).push(...quatFromEulerXYZ(e[0], e[1], e[2]));
      }
    }
    return { name, times, posTrack, bodyNode: 1, rotTracks: rotMap };
  };

  const anims = [
    sample('Idle', 3.0, 12, (_, a) => ({
      bodyPos: [bodyBase[0], bodyBase[1] + Math.sin(a) * 0.012, bodyBase[2]],
      rot: {
        2: [Math.sin(a) * 0.04, Math.sin(a * 0.5) * 0.06, 0],
        3: [Math.sin(a + 0.5) * 0.04, Math.sin(a * 0.5) * 0.08, 0],
        4: [0, Math.sin(a * 2) * 0.24, Math.sin(a * 2) * 0.14],
      },
    })),
    sample('Walk', 1.0, 12, (_, a) => {
      const s1 = Math.sin(a) * 0.44;
      const s2 = Math.sin(a + Math.PI) * 0.44;
      return {
        bodyPos: [bodyBase[0], bodyBase[1] + Math.abs(Math.sin(a)) * 0.032, bodyBase[2]],
        rot: {
          1: [Math.sin(a * 2) * 0.018, 0, Math.sin(a) * 0.025],
          2: [0.06 + Math.sin(a * 2) * 0.04, 0, 0],
          3: [-0.04 + Math.sin(a * 2) * 0.03, 0, 0],
          4: [0, Math.sin(a * 2) * 0.3, 0],
          5: [s1, 0, 0],
          6: [s2, 0, 0],
          7: [s2, 0, 0],
          8: [s1, 0, 0],
        },
      };
    }),
    sample('TailWag', 1.0, 10, (_, a) => ({
      rot: {
        4: [0, Math.sin(a * 3) * 0.58, Math.sin(a * 3) * 0.28],
        3: [0, Math.sin(a) * 0.12, 0],
      },
    })),
    sample('Sit', 2.4, 8, (_, a) => ({
      bodyPos: [bodyBase[0], bodyBase[1] * 0.56 + Math.sin(a) * 0.008, bodyBase[2]],
      rot: {
        1: [-0.04, 0, 0],
        2: [0.06, Math.sin(a * 0.5) * 0.08, 0],
        4: [0.1, Math.sin(a) * 0.12, 0],
        5: [-1.18, 0, 0],
        6: [-1.18, 0, 0],
        7: [1.18, 0, 0],
        8: [1.18, 0, 0],
      },
    })),
  ];

  if (kind === 'cow' || kind === 'buffalo') {
    anims.push(
      sample('Eat', 2.2, 12, (_, a) => ({
        bodyPos: [bodyBase[0], bodyBase[1] - 0.02, bodyBase[2]],
        rot: {
          2: [0.85 + Math.sin(a * 2) * 0.08, Math.sin(a) * 0.08, 0],
          3: [0.35 + Math.sin(a * 3) * 0.08, Math.sin(a) * 0.1, 0],
          4: [0, Math.sin(a * 2) * 0.22, 0],
        },
      })),
      sample('Drink', 2.4, 10, (_, a) => ({
        bodyPos: [bodyBase[0], bodyBase[1] - 0.06, bodyBase[2]],
        rot: {
          2: [0.98 + Math.sin(a) * 0.04, 0, 0],
          3: [0.42 + Math.sin(a * 2) * 0.03, 0, 0],
          4: [0, Math.sin(a) * 0.18, 0],
        },
      })),
      sample('Stand', 0.9, 6, (f) => {
        const k = 1 - f;
        return {
          bodyPos: [bodyBase[0], bodyBase[1] * (0.56 + 0.44 * f), bodyBase[2]],
          rot: {
            5: [-1.18 * k, 0, 0],
            6: [-1.18 * k, 0, 0],
            7: [1.18 * k, 0, 0],
            8: [1.18 * k, 0, 0],
          },
        };
      }),
      sample('HeadMove', 2.0, 10, (_, a) => ({
        rot: {
          2: [Math.sin(a) * 0.12, Math.sin(a) * 0.36, 0],
          3: [Math.sin(a * 2) * 0.08, Math.sin(a) * 0.24, Math.sin(a) * 0.08],
          4: [0, Math.sin(a * 2) * 0.28, 0],
        },
      })),
    );
  } else if (kind === 'goat' || kind === 'sheep') {
    anims.push(
      sample('Graze', 2.0, 10, (_, a) => ({
        bodyPos: [bodyBase[0], bodyBase[1] - 0.02, bodyBase[2]],
        rot: {
          2: [0.82 + Math.sin(a * 2) * 0.1, Math.sin(a) * 0.1, 0],
          3: [0.28 + Math.sin(a * 3) * 0.08, 0, 0],
          4: [0, Math.sin(a * 2) * 0.32, 0],
        },
      })),
      sample('Jump', 0.75, 10, (f, a) => {
        const arc = Math.sin(f * Math.PI);
        return {
          bodyPos: [bodyBase[0], bodyBase[1] + arc * 0.42, bodyBase[2]],
          rot: {
            1: [-Math.cos(f * Math.PI) * 0.26, 0, 0],
            5: [-0.55 * arc, 0, 0],
            6: [-0.55 * arc, 0, 0],
            7: [0.65 * arc, 0, 0],
            8: [0.65 * arc, 0, 0],
            4: [0, Math.sin(a * 2) * 0.25, 0],
          },
        };
      }),
    );
  } else if (kind === 'dog') {
    anims.push(
      sample('Run', 0.56, 10, (_, a) => {
        const s1 = Math.sin(a) * 0.72;
        const s2 = Math.sin(a + Math.PI * 0.85) * 0.72;
        return {
          bodyPos: [bodyBase[0], bodyBase[1] + Math.max(0, Math.sin(a)) * 0.08, bodyBase[2]],
          rot: {
            1: [Math.sin(a) * 0.12, 0, 0],
            2: [0.16, 0, 0],
            4: [0, Math.sin(a * 2) * 0.4, 0],
            5: [s1, 0, 0],
            6: [s1 * 0.9, 0, 0],
            7: [s2, 0, 0],
            8: [s2 * 0.9, 0, 0],
          },
        };
      }),
      sample('Sleep', 3.2, 8, (_, a) => ({
        bodyPos: [bodyBase[0], bodyBase[1] * 0.34 + Math.sin(a) * 0.008, bodyBase[2]],
        rot: {
          1: [0, 0, 0.12],
          2: [0.46, 0.42, 0],
          3: [0.22, 0.25, 0.1],
          5: [-1.32, 0, 0],
          6: [-1.32, 0, 0],
          7: [1.32, 0, 0],
          8: [1.32, 0, 0],
        },
      })),
      sample('Bark', 0.7, 10, (f) => {
        const bark = Math.sin(f * Math.PI * 2);
        return {
          bodyPos: [bodyBase[0], bodyBase[1] + Math.abs(bark) * 0.04, bodyBase[2]],
          rot: {
            1: [-Math.max(0, bark) * 0.1, 0, 0],
            2: [-0.22 - Math.max(0, bark) * 0.18, 0, 0],
            3: [-0.18 + bark * 0.24, 0, 0],
            4: [0, bark * 0.48, 0],
          },
        };
      }),
    );
  }
  return anims;
}

// ─────────────────────────── Avian Builder (Chicken / Rooster) ───────────────────────────
function buildBird(spec) {
  // Bone indices: 0 Root, 1 Body, 2 Neck, 3 Head, 4 WingL, 5 WingR, 6 LegL, 7 LegR
  const isRooster = spec.kind === 'rooster';
  const s = isRooster ? 1.18 : 1.0;
  const defs = [
    { name: 'Root', parent: -1, t: [0, 0, 0] },
    { name: 'Body', parent: 0, t: [0, 0.28 * s, 0] },
    { name: 'Neck', parent: 1, t: [0, 0.07 * s, 0.12 * s] },
    { name: 'Head', parent: 2, t: [0, 0.12 * s, 0.05 * s] },
    { name: 'WingL', parent: 1, t: [-0.12 * s, 0.02 * s, 0] },
    { name: 'WingR', parent: 1, t: [0.12 * s, 0.02 * s, 0] },
    { name: 'LegL', parent: 1, t: [-0.06 * s, -0.09 * s, -0.01 * s] },
    { name: 'LegR', parent: 1, t: [0.06 * s, -0.09 * s, -0.01 * s] },
  ];
  const gp = computeGlobalPos(defs);

  const bodyB = createMeshBuilder(); // mat 0: feathers (tintable)
  const combB = createMeshBuilder(); // mat 1: scarlet comb & wattle
  const beakB = createMeshBuilder(); // mat 2: yellow beak & legs
  const eyeB = createMeshBuilder();  // mat 3: dark glossy eyes

  // Plump feathered torso
  bodyB.addTube([
    { c: [0, 0.30 * s, -0.18 * s], rx: 0.06 * s, ry: 0.065 * s, j: [1], w: [1] },
    { c: [0, 0.28 * s, -0.06 * s], rx: 0.125 * s, ry: 0.115 * s, j: [1], w: [1] },
    { c: [0, 0.285 * s, 0.06 * s], rx: 0.118 * s, ry: 0.122 * s, j: [1], w: [1] },
    { c: [0, 0.32 * s, 0.15 * s], rx: 0.072 * s, ry: 0.076 * s, j: [1, 2], w: [0.45, 0.55] },
  ], 10, [0, 1, 0]);

  // Tail fan (Rooster has dramatic arched sweeping plume!)
  if (isRooster) {
    for (const off of [-0.04, 0, 0.04]) {
      bodyB.addTube([
        { c: [off * 0.5, 0.33 * s, -0.15 * s], rx: 0.032 * s, ry: 0.055 * s, j: [1], w: [1] },
        { c: [off, 0.50 * s, -0.25 * s], rx: 0.028 * s, ry: 0.06 * s, j: [1], w: [1] },
        { c: [off * 1.4, 0.44 * s, -0.37 * s], rx: 0.015 * s, ry: 0.03 * s, j: [1], w: [1] },
      ], 6, [0, 1, 0]);
    }
  } else {
    bodyB.addTube([
      { c: [0, 0.31 * s, -0.16 * s], rx: 0.055 * s, ry: 0.055 * s, j: [1], w: [1] },
      { c: [0, 0.41 * s, -0.25 * s], rx: 0.045 * s, ry: 0.07 * s, j: [1], w: [1] },
    ], 6, [0, 1, 0]);
  }

  // Neck + Head
  const nc = gp[2], hc = gp[3];
  bodyB.addTube([
    { c: [0, 0.32 * s, 0.13 * s], rx: 0.062 * s, ry: 0.064 * s, j: [1, 2], w: [0.4, 0.6] },
    { c: nc, rx: 0.054 * s, ry: 0.058 * s, j: [2], w: [1] },
    { c: hc, rx: 0.052 * s, ry: 0.054 * s, j: [2, 3], w: [0.3, 0.7] },
  ], 8, [0, 1, 0]);
  bodyB.addEllipsoid(hc[0], hc[1] + 0.01 * s, hc[2] + 0.01 * s, 0.058 * s, 0.058 * s, 0.065 * s, [3], [1], 8, 5);

  // Comb & Wattle
  const combH = (isRooster ? 0.08 : 0.038) * s;
  combB.addEllipsoid(hc[0], hc[1] + 0.058 * s + combH * 0.3, hc[2] + 0.01 * s, 0.016 * s, combH * 0.65, 0.045 * s, [3], [1], 6, 4);
  combB.addEllipsoid(hc[0], hc[1] - 0.035 * s, hc[2] + 0.055 * s, 0.018 * s, (isRooster ? 0.036 : 0.02) * s, 0.02 * s, [3], [1], 6, 4);

  // Sharp Beak
  beakB.addTube([
    { c: [hc[0], hc[1], hc[2] + 0.058 * s], rx: 0.024 * s, ry: 0.022 * s, j: [3], w: [1] },
    { c: [hc[0], hc[1] - 0.008 * s, hc[2] + 0.125 * s], rx: 0.005 * s, ry: 0.005 * s, j: [3], w: [1] },
  ], 6, [0, 1, 0]);
  for (const sx of [-1, 1]) {
    eyeB.addEllipsoid(hc[0] + sx * 0.048 * s, hc[1] + 0.02 * s, hc[2] + 0.028 * s, 0.011 * s, 0.011 * s, 0.01 * s, [3], [1], 5, 4);
  }

  // Wings (L/R)
  for (const [bi, sx] of [[4, -1], [5, 1]]) {
    bodyB.addEllipsoid(sx * 0.125 * s, 0.295 * s, -0.01 * s, 0.034 * s, 0.08 * s, 0.125 * s, [bi], [1], 7, 4);
  }

  // Thin Yellow Legs + Foot Pads touching Y = 0
  for (const [bi, sx] of [[6, -1], [7, 1]]) {
    beakB.addTube([
      { c: [sx * 0.06 * s, 0.21 * s, -0.01 * s], rx: 0.014 * s, ry: 0.014 * s, j: [bi], w: [1] },
      { c: [sx * 0.06 * s, 0.015 * s, 0], rx: 0.012 * s, ry: 0.012 * s, j: [bi], w: [1] },
    ], 6, [0, 0, 1]);
    beakB.addEllipsoid(sx * 0.06 * s, 0.012 * s, 0.028 * s, 0.032 * s, 0.012 * s, 0.048 * s, [bi], [1], 6, 3);
  }

  const prims = [
    { mesh: bodyB.finalize(), matIdx: 0 },
    { mesh: combB.finalize(), matIdx: 1 },
    { mesh: beakB.finalize(), matIdx: 2 },
    { mesh: eyeB.finalize(), matIdx: 3 },
  ];
  const texturesPng = [
    generateCoatTexture(isRooster ? 'rooster' : 'feather', spec.coatHex, spec.seed, spec.accentHex),
    generateCoatTexture('hide', 0xc82323, spec.seed + 5),
    generateCoatTexture('hide', 0xdca02e, spec.seed + 9),
    generateCoatTexture('hide', 0x181414, spec.seed + 13),
  ];
  const roughnesses = [0.78, 0.56, 0.65, 0.22];

  const bBase = [defs[1].t[0], defs[1].t[1], defs[1].t[2]];
  const sample = (name, dur, steps, fn) => {
    const times = [];
    const posTrack = [];
    const rotMap = new Map();
    for (let bi = 1; bi < defs.length; bi++) rotMap.set(bi, []);
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      times.push(f * dur);
      const st = fn(f, f * Math.PI * 2);
      const bp = st.bodyPos ?? bBase;
      posTrack.push(bp[0], bp[1], bp[2]);
      for (let bi = 1; bi < defs.length; bi++) {
        const e = st.rot?.[bi] ?? [0, 0, 0];
        rotMap.get(bi).push(...quatFromEulerXYZ(e[0], e[1], e[2]));
      }
    }
    return { name, times, posTrack, bodyNode: 1, rotTracks: rotMap };
  };

  const anims = [
    sample('Idle', 2.2, 8, (_, a) => ({
      bodyPos: [bBase[0], bBase[1] + Math.sin(a) * 0.008, bBase[2]],
      rot: {
        2: [Math.sin(a) * 0.06, Math.sin(a * 0.5) * 0.22, 0],
        3: [Math.sin(a * 2) * 0.08, Math.sin(a) * 0.18, 0],
      },
    })),
    sample('Walk', 0.6, 10, (_, a) => ({
      bodyPos: [bBase[0], bBase[1] + Math.abs(Math.sin(a)) * 0.02, bBase[2]],
      rot: {
        1: [0, 0, Math.sin(a) * 0.07],
        2: [Math.sin(a * 2) * 0.14, 0, 0],
        6: [Math.sin(a) * 0.55, 0, 0],
        7: [Math.sin(a + Math.PI) * 0.55, 0, 0],
      },
    })),
    sample('Peck', 1.1, 10, (f, a) => {
      const p = Math.max(0, Math.sin(f * Math.PI * 2));
      return {
        rot: {
          1: [p * 0.36, 0, 0],
          2: [p * 0.92, Math.sin(a) * 0.1, 0],
          3: [p * 0.45, 0, 0],
        },
      };
    }),
    sample('Flap', 0.55, 10, (_, a) => ({
      bodyPos: [bBase[0], bBase[1] + Math.max(0, Math.sin(a)) * 0.09, bBase[2]],
      rot: {
        4: [0, 0, -Math.abs(Math.sin(a * 2)) * 1.15 - 0.15],
        5: [0, 0, Math.abs(Math.sin(a * 2)) * 1.15 + 0.15],
      },
    })),
    sample('Rest', 2.6, 6, (_, a) => ({
      bodyPos: [bBase[0], bBase[1] * 0.55 + Math.sin(a) * 0.005, bBase[2]],
      rot: {
        2: [0.22, Math.sin(a * 0.5) * 0.08, 0],
        6: [-1.05, 0, 0],
        7: [-1.05, 0, 0],
      },
    })),
  ];

  if (isRooster) {
    anims.push(
      sample('Crow', 1.5, 12, (f, a) => {
        const up = Math.sin(f * Math.PI);
        return {
          bodyPos: [bBase[0], bBase[1] + up * 0.04, bBase[2]],
          rot: {
            1: [-up * 0.25, 0, 0],
            2: [-up * 0.45, 0, 0],
            3: [-up * 0.5, 0, 0],
            4: [0, 0, -Math.abs(Math.sin(a * 3)) * 0.65],
            5: [0, 0, Math.abs(Math.sin(a * 3)) * 0.65],
          },
        };
      }),
    );
  }
  return { defs, gp, prims, texturesPng, roughnesses, anims };
}

// ─────────────────────────── Khronos glTF 2.0 Binary Writer ───────────────────────────
function writeAnimalGLB(spec) {
  const built = (spec.kind === 'chicken' || spec.kind === 'rooster') ? buildBird(spec) : buildQuadruped(spec);
  const { defs, gp, prims, texturesPng, roughnesses, anims } = built;

  const chunks = [];
  let offset = 0;
  const bufferViews = [];
  const accessors = [];

  function pushBytes(buf, target = undefined) {
    const pad = (4 - (buf.length % 4)) % 4;
    const bv = { buffer: 0, byteOffset: offset, byteLength: buf.length };
    if (target) bv.target = target;
    const id = bufferViews.length;
    bufferViews.push(bv);
    chunks.push(buf);
    offset += buf.length;
    if (pad) { chunks.push(Buffer.alloc(pad)); offset += pad; }
    return id;
  }

  function pushAccessor(typedArr, componentType, type, count, target = undefined, needMinMax = false) {
    const raw = Buffer.from(typedArr.buffer, typedArr.byteOffset, typedArr.byteLength);
    const bv = pushBytes(raw, target);
    const acc = { bufferView: bv, componentType, count, type };
    if (needMinMax) {
      const nComp = type === 'VEC3' ? 3 : type === 'VEC4' ? 4 : 1;
      const mn = new Array(nComp).fill(Infinity);
      const mx = new Array(nComp).fill(-Infinity);
      for (let i = 0; i < count; i++) {
        for (let k = 0; k < nComp; k++) {
          const val = typedArr[i * nComp + k];
          if (val < mn[k]) mn[k] = val;
          if (val > mx[k]) mx[k] = val;
        }
      }
      acc.min = mn;
      acc.max = mx;
    }
    const id = accessors.length;
    accessors.push(acc);
    return id;
  }

  const images = texturesPng.map((png) => ({ bufferView: pushBytes(png), mimeType: 'image/png' }));
  const samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
  const textures = images.map((_, i) => ({ sampler: 0, source: i }));
  const materials = textures.map((_, i) => ({
    name: `mat_${i}`,
    pbrMetallicRoughness: {
      baseColorTexture: { index: i },
      metallicFactor: 0.0,
      roughnessFactor: roughnesses[i] ?? 0.82,
    },
  }));

  const ibm = new Float32Array(defs.length * 16);
  for (let i = 0; i < defs.length; i++) {
    const [gx, gy, gz] = gp[i];
    const base = i * 16;
    ibm[base] = 1; ibm[base + 5] = 1; ibm[base + 10] = 1; ibm[base + 15] = 1;
    ibm[base + 12] = -gx; ibm[base + 13] = -gy; ibm[base + 14] = -gz;
  }
  const ibmAcc = pushAccessor(ibm, 5126, 'MAT4', defs.length);

  const gltfPrimitives = prims.map((p) => ({
    attributes: {
      POSITION: pushAccessor(p.mesh.positions, 5126, 'VEC3', p.mesh.positions.length / 3, 34962, true),
      NORMAL: pushAccessor(p.mesh.normals, 5126, 'VEC3', p.mesh.normals.length / 3, 34962),
      TEXCOORD_0: pushAccessor(p.mesh.uvs, 5126, 'VEC2', p.mesh.uvs.length / 2, 34962),
      JOINTS_0: pushAccessor(p.mesh.joints, 5123, 'VEC4', p.mesh.joints.length / 4, 34962),
      WEIGHTS_0: pushAccessor(p.mesh.weights, 5126, 'VEC4', p.mesh.weights.length / 4, 34962),
    },
    indices: pushAccessor(p.mesh.indices, 5123, 'SCALAR', p.mesh.indices.length, 34963),
    material: p.matIdx,
  }));

  const nodes = defs.map((b) => ({ name: b.name, translation: b.t, children: [] }));
  for (let i = 0; i < defs.length; i++) if (defs[i].parent >= 0) nodes[defs[i].parent].children.push(i);
  for (const n of nodes) if (n.children.length === 0) delete n.children;
  const meshNodeIdx = nodes.length;
  nodes.push({ name: spec.name, mesh: 0, skin: 0 });

  const gltfAnims = anims.map((a) => {
    const timeAcc = pushAccessor(new Float32Array(a.times), 5126, 'SCALAR', a.times.length, undefined, true);
    const animSamplers = [];
    const channels = [];
    const posAcc = pushAccessor(new Float32Array(a.posTrack), 5126, 'VEC3', a.times.length);
    animSamplers.push({ input: timeAcc, interpolation: 'LINEAR', output: posAcc });
    channels.push({ sampler: 0, target: { node: a.bodyNode, path: 'translation' } });
    for (const [bIdx, vals] of a.rotTracks.entries()) {
      const rAcc = pushAccessor(new Float32Array(vals), 5126, 'VEC4', a.times.length);
      animSamplers.push({ input: timeAcc, interpolation: 'LINEAR', output: rAcc });
      channels.push({ sampler: animSamplers.length - 1, target: { node: bIdx, path: 'rotation' } });
    }
    return { name: a.name, samplers: animSamplers, channels };
  });

  const gltfJson = {
    asset: { version: '2.0', generator: 'Khalilpura-Animal-GLB-Builder v1.0' },
    scene: 0,
    scenes: [{ name: spec.name, nodes: [0, meshNodeIdx] }],
    nodes,
    skins: [{ name: `${spec.name}Skeleton`, skeleton: 0, inverseBindMatrices: ibmAcc, joints: defs.map((_, i) => i) }],
    meshes: [{ name: `${spec.name}_Mesh`, primitives: gltfPrimitives }],
    materials,
    textures,
    samplers,
    images,
    animations: gltfAnims,
    accessors,
    bufferViews,
    buffers: [{ byteLength: offset }],
  };

  let jsonBuf = Buffer.from(JSON.stringify(gltfJson), 'utf8');
  const jPad = (4 - (jsonBuf.length % 4)) % 4;
  if (jPad) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jPad, 0x20)]);
  const binBuf = Buffer.concat(chunks);

  const totalLen = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);
  const jsonHdr = Buffer.alloc(8);
  jsonHdr.writeUInt32LE(jsonBuf.length, 0);
  jsonHdr.writeUInt32LE(0x4e4f534a, 4);
  const binHdr = Buffer.alloc(8);
  binHdr.writeUInt32LE(binBuf.length, 0);
  binHdr.writeUInt32LE(0x004e4942, 4);

  const full = Buffer.concat([header, jsonHdr, jsonBuf, binHdr, binBuf]);
  const outPath = path.join(OUT_DIR, spec.file);
  fs.writeFileSync(outPath, full);
  const tris = prims.reduce((s, p) => s + p.mesh.indices.length / 3, 0);
  console.log(`✓ ${spec.file} — ${(full.length / 1024).toFixed(1)} KB | ${tris} tris | ${defs.length} bones | ${anims.length} anims`);
}

// ─────────────────────────── Species Definitions ───────────────────────────
const ANIMALS = [
  {
    file: 'animal_cow.glb',
    name: 'IndianZebuCow',
    kind: 'cow',
    seed: 1001,
    coatStyle: 'cow_spotted',
    coatHex: 0xf4efe6,
    accentHex: 0xb46a38,
    hornHex: 0xa69274,
    coatRough: 0.84,
    dims: {
      bodyY: 0.96, bodyHalfL: 0.84, bodyRX: 0.36, bodyRY: 0.38,
      hump: 0.24, dewlap: true, udder: true,
      neckOffY: 0.24, neckR: 0.16, headOffY: 0.24, headOffZ: 0.42,
      headW: 0.18, headH: 0.19, headL: 0.34, snoutW: 0.11, snoutH: 0.10,
      earL: 0.22, earW: 0.065, earUp: -0.06,
      hornStyle: 'cow', hornR: 0.036,
      tailOffY: 0.18, tailL: 0.68, tailR: 0.032, tailStyle: 'long',
      legX: 0.23, legR: 0.072, legFrontZ: 0.56, legBackZ: -0.58,
    },
  },
  {
    file: 'animal_buffalo.glb',
    name: 'IndianMurrahBuffalo',
    kind: 'buffalo',
    seed: 1102,
    coatStyle: 'hide',
    coatHex: 0x3b3836,
    hornHex: 0x262423,
    coatRough: 0.62,
    dims: {
      bodyY: 0.98, bodyHalfL: 0.90, bodyRX: 0.44, bodyRY: 0.43,
      hump: 0.0, dewlap: false, udder: true,
      neckOffY: 0.14, neckR: 0.21, headOffY: 0.14, headOffZ: 0.44,
      headW: 0.21, headH: 0.21, headL: 0.36, snoutW: 0.14, snoutH: 0.12,
      earL: 0.20, earW: 0.075, earUp: -0.08,
      hornStyle: 'buffalo', hornR: 0.052,
      tailOffY: 0.16, tailL: 0.66, tailR: 0.038, tailStyle: 'long',
      legX: 0.28, legR: 0.088, legFrontZ: 0.58, legBackZ: -0.60,
    },
  },
  {
    file: 'animal_goat.glb',
    name: 'IndianDeshiGoat',
    kind: 'goat',
    seed: 1203,
    coatStyle: 'fur',
    coatHex: 0xd9cbb8,
    hornHex: 0x6b5d4e,
    coatRough: 0.88,
    dims: {
      bodyY: 0.56, bodyHalfL: 0.44, bodyRX: 0.18, bodyRY: 0.20,
      neckOffY: 0.22, neckR: 0.085, headOffY: 0.24, headOffZ: 0.18,
      headW: 0.10, headH: 0.11, headL: 0.19, snoutW: 0.06, snoutH: 0.058,
      earL: 0.14, earW: 0.04, earUp: -0.04,
      hornStyle: 'goat', hornR: 0.022, beard: true,
      tailOffY: 0.14, tailL: 0.12, tailR: 0.028, tailUp: 0.08, tailStyle: 'short',
      legX: 0.12, legR: 0.038, legFrontZ: 0.28, legBackZ: -0.28,
    },
  },
  {
    file: 'animal_sheep.glb',
    name: 'VillageSheep',
    kind: 'sheep',
    seed: 1304,
    coatStyle: 'wool',
    coatHex: 0xebe4d6,
    hornHex: 0x8b7e6d,
    coatRough: 0.96,
    dims: {
      bodyY: 0.54, bodyHalfL: 0.46, bodyRX: 0.26, bodyRY: 0.24,
      neckOffY: 0.14, neckR: 0.10, headOffY: 0.14, headOffZ: 0.20,
      headW: 0.11, headH: 0.12, headL: 0.18, snoutW: 0.065, snoutH: 0.062,
      earL: 0.12, earW: 0.04, earUp: -0.07,
      tailOffY: 0.08, tailL: 0.15, tailR: 0.038, tailUp: -0.06, tailStyle: 'short',
      legX: 0.14, legR: 0.042, legFrontZ: 0.28, legBackZ: -0.28,
    },
  },
  {
    file: 'animal_chicken.glb',
    name: 'DeshiChicken',
    kind: 'chicken',
    seed: 1405,
    coatHex: 0xded4c3,
    accentHex: 0x8a5a3c,
  },
  {
    file: 'animal_rooster.glb',
    name: 'VillageRooster',
    kind: 'rooster',
    seed: 1506,
    coatHex: 0xb85224,
    accentHex: 0xdc9a2b,
  },
  {
    file: 'animal_dog.glb',
    name: 'IndianDesiDog',
    kind: 'dog',
    seed: 1607,
    coatStyle: 'dog',
    coatHex: 0xe3d8c6,
    hornHex: 0x3b3026,
    coatRough: 0.86,
    dims: {
      bodyY: 0.45, bodyHalfL: 0.39, bodyRX: 0.135, bodyRY: 0.145,
      neckOffY: 0.12, neckR: 0.072, headOffY: 0.13, headOffZ: 0.18,
      headW: 0.095, headH: 0.095, headL: 0.17, snoutW: 0.052, snoutH: 0.048,
      earL: 0.09, earW: 0.034, earUp: 0.07,
      tailOffY: 0.10, tailL: 0.28, tailR: 0.025, tailStyle: 'sickle',
      legX: 0.095, legR: 0.033, legFrontZ: 0.27, legBackZ: -0.27,
    },
  },
];

for (const a of ANIMALS) writeAnimalGLB(a);
console.log('All 7 Phase 4 animal GLBs generated successfully.');
