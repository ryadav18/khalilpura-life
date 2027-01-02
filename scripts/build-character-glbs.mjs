#!/usr/bin/env node
/**
 * Khalilpura: Zindagi v6.0.0 — Game-Ready Rigged Humanoid GLB Generator
 * Generates 6 Khronos glTF 2.0 binary (.glb) character models under public/models/:
 *   - player_bachpan.glb   (Child, ~1.22m, school shirt + shorts)
 *   - player_jawani.glb    (Young adult, ~1.73m, saffron kurta + jeans + gamcha + mustache)
 *   - player_grihastha.glb (Mature adult / shopkeeper, ~1.73m, cream kurta + trousers + beard)
 *   - player_budhapa.glb   (Elderly, ~1.66m, white kurta-dhoti + white hair/beard + stoop)
 *   - villager_woman.glb   (Village woman, ~1.60m, draped sari + pallu + hair bun + bindi)
 *   - villager_farmer.glb  (Bihar farmer, ~1.70m, pagri turban + gamcha + kurta-dhoti)
 *
 * Each GLB embeds:
 *   - Continuous organic lofted SkinnedMesh geometry (seamless neck/torso/limbs/hands/feet/head)
 *   - 22-bone humanoid Skeleton with multi-bone smooth linear blend skinning (JOINTS_0/WEIGHTS_0)
 *   - Pure-PNG embedded PBR textures (face/skin, clothing weave, gamcha, hair, leather)
 *   - 12 embedded AnimationClips: Idle, Walk, Run, TurnLeft, TurnRight, Jump, RideCycle,
 *     SitVehicle, Punch, Kick, Danda, Block
 *
 * Zero external dependencies — uses only Node.js built-ins (fs, path, zlib).
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT_DIR = path.resolve(process.cwd(), 'public/models');
fs.mkdirSync(OUT_DIR, { recursive: true });

// ─────────────────────────── Tiny Pure-Node PNG Encoder ───────────────────────────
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
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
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
function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function hexToRgb(hex) {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
}
function mixRgb(a, b, t) {
  return [Math.round(lerp(a[0], b[0], t)), Math.round(lerp(a[1], b[1], t)), Math.round(lerp(a[2], b[2], t))];
}
function setPx(buf, w, h, x, y, r, g, b, a = 255) {
  if (x < 0 || x >= w || y < 0 || y >= h) return;
  const idx = (y * w + x) * 4;
  if (a >= 255) {
    buf[idx] = r; buf[idx + 1] = g; buf[idx + 2] = b; buf[idx + 3] = 255;
  } else {
    const al = a / 255;
    buf[idx] = Math.round(buf[idx] * (1 - al) + r * al);
    buf[idx + 1] = Math.round(buf[idx + 1] * (1 - al) + g * al);
    buf[idx + 2] = Math.round(buf[idx + 2] * (1 - al) + b * al);
    buf[idx + 3] = 255;
  }
}

// ─────────────────────────── Procedural PBR Textures ───────────────────────────
function generateFaceTexture(cfg) {
  const w = cfg.faceSize ?? 512, h = cfg.faceSize ?? 512;
  const buf = Buffer.alloc(w * h * 4);
  const rng = makeRng(cfg.seed);
  const skin = hexToRgb(cfg.skin);
  const blush = mixRgb(skin, [206, 98, 86], 0.36);
  const shadow = mixRgb(skin, [54, 30, 20], 0.34);
  const hi = mixRgb(skin, [255, 232, 212], 0.24);
  const hair = hexToRgb(cfg.hair);
  const lip = mixRgb(skin, [152, 68, 62], 0.56);

  // UV convention on our lofted head: u=0.5 faces +Z (front!), v=0 top crown -> v=1 chin/neck
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const n = Math.sin(x * 0.45) * Math.cos(y * 0.42) * 2.5 + (rng() > 0.85 ? (rng() - 0.5) * 4 : 0);
      let col = [
        Math.max(0, Math.min(255, skin[0] + n)),
        Math.max(0, Math.min(255, skin[1] + n * 0.85)),
        Math.max(0, Math.min(255, skin[2] + n * 0.72)),
      ];

      // Subtle forehead highlight & cheek warmth
      const du = (u - 0.5) * 2.0; // -1..1
      const df = Math.abs(du);
      // Natural hairline along crown/back/sides
      const sideBackHairline = lerp(0.24, 0.72, clamp01((df - 0.34) / 0.25));
      if (v < sideBackHairline + Math.sin(u * Math.PI * 16) * 0.01) {
        const strand = 0.88 + Math.sin(u * Math.PI * 90 + rng() * 0.4) * 0.14;
        col = [Math.min(255, hair[0] * strand), Math.min(255, hair[1] * strand), Math.min(255, hair[2] * strand)];
      } else {
        // Forehead sheen
        const fh = Math.exp(-((du / 0.26) ** 2 + ((v - 0.34) / 0.10) ** 2));
        col = mixRgb(col, hi, fh * 0.28);

        // Eye sockets & realistic Indian dark-brown eyes + sclera + catchlight!
        for (const side of [-1, 1]) {
          const ex = du - side * 0.165;
          const ey = v - 0.485;
          const sock = Math.exp(-((ex / 0.095) ** 2 + (ey / 0.055) ** 2));
          col = mixRgb(col, shadow, sock * 0.28);

          // Almond eye sclera
          const ed = (ex / 0.068) ** 2 + (ey / 0.025) ** 2;
          if (ed < 1.0) {
            col = [238, 232, 224];
            // Upper lash edge shadow
            if (ey < -0.010) col = mixRgb(col, [32, 22, 18], 0.55);
            // Dark brown iris
            const ir = Math.hypot(ex / 0.032, ey / 0.024);
            if (ir < 1.0) {
              col = ir < 0.44 ? [16, 10, 8] : [62, 36, 22];
              // Tiny specular catchlight
              if (Math.hypot((ex - 0.008) / 0.009, (ey + 0.006) / 0.007) < 1.0) col = [255, 255, 255];
            }
          }
          // Upper eyeliner/lashes arc
          if (Math.abs(ey + 0.024 - ex * ex * 2.2) < 0.006 && Math.abs(ex) < 0.072) {
            col = [24, 16, 12];
          }
          // Arched eyebrows
          const browY = v - (0.415 - (0.06 - Math.abs(ex)) * 0.14);
          if (Math.abs(browY) < 0.016 && Math.abs(ex) < 0.088) {
            col = mixRgb(col, hair, 0.85);
          }

          // Healthy cheek blush
          const ch = Math.exp(-(((du - side * 0.22) / 0.12) ** 2 + ((v - 0.60) / 0.085) ** 2));
          col = mixRgb(col, blush, ch * 0.26);
        }

        // Bindi for Indian village woman!
        if (cfg.hasBindi) {
          const bd = Math.hypot(du / 0.022, (v - 0.39) / 0.018);
          if (bd < 1.0) col = [196, 26, 24];
        }

        // Nose bridge highlight + soft nostril shadows
        const nb = Math.exp(-((du / 0.032) ** 2 + ((v - 0.56) / 0.09) ** 2));
        col = mixRgb(col, hi, nb * 0.25);
        for (const side of [-1, 1]) {
          const ns = Math.exp(-(((du - side * 0.04) / 0.022) ** 2 + ((v - 0.642) / 0.016) ** 2));
          col = mixRgb(col, [42, 22, 16], ns * 0.45);
        }

        // Lips (subtle smiling curve)
        const smileCurve = Math.abs(du) < 0.12 ? du * du * 0.8 : 0;
        const lv = v - (0.735 - smileCurve);
        if (Math.abs(du) < 0.115 && Math.abs(lv) < 0.028) {
          const lipAmt = clamp01(1 - Math.abs(lv) / 0.028) * clamp01(1 - (Math.abs(du) / 0.115) ** 2);
          col = mixRgb(col, lip, lipAmt * 0.72);
          if (Math.abs(lv) < 0.005) col = mixRgb(col, [58, 22, 20], 0.55);
        }

        // Mustache
        if (cfg.hasMustache && Math.abs(du) < 0.13 && v > 0.67 && v < 0.715) {
          const mv = 1 - Math.abs(v - (0.692 + Math.abs(du) * 0.09)) / 0.022;
          if (mv > 0.1) col = mixRgb(col, hair, clamp01(mv) * 0.82);
        }

        // Beard / stubble / elder smile lines
        if (cfg.beardStrength > 0 && v > 0.71 && v < 0.96) {
          const jawArea = Math.exp(-((du / 0.34) ** 2)) * clamp01((v - 0.71) / 0.08);
          const grain = rng() < 0.62 ? 1.0 : 0.45;
          col = mixRgb(col, hair, jawArea * cfg.beardStrength * grain);
        }
        if (cfg.wrinkles) {
          for (let l = 0; l < 3; l++) {
            const wy = 0.295 + l * 0.03;
            if (Math.abs(du) < 0.24 && Math.abs(v - wy) < 0.004) col = mixRgb(col, shadow, 0.32);
          }
        }
        // Subtle side-jaw ambient occlusion
        col = mixRgb(col, shadow, clamp01((df - 0.48) * 1.4) * 0.2);
      }

      setPx(buf, w, h, x, y, col[0], col[1], col[2], 255);
    }
  }
  return encodePNG(w, h, buf);
}

function generateFabricTexture(baseHex, kind, seed, accentHex = 0xd93829) {
  const w = 128, h = 128;
  const buf = Buffer.alloc(w * h * 4);
  const rng = makeRng(seed);
  const base = hexToRgb(baseHex);
  const accent = hexToRgb(accentHex);
  const dark = mixRgb(base, [20, 16, 12], 0.24);
  const light = mixRgb(base, [255, 250, 240], 0.18);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let col = [...base];
      if (kind === 'kurta') {
        const weave = ((x % 3 === 0) ? 0.07 : 0) + ((y % 3 === 0) ? 0.06 : 0);
        col = mixRgb(col, weave > 0.08 ? light : dark, weave);
        const fold = Math.sin(x * 0.196) * 0.08;
        col = fold > 0 ? mixRgb(col, light, fold) : mixRgb(col, dark, -fold);
        // Center placket + tiny buttons on front (around u=0.5)
        if (Math.abs(x - 64) < 5 && y < 56) {
          col = mixRgb(col, dark, 0.18);
          if (Math.abs(x - 64) < 2 && (y === 14 || y === 28 || y === 42)) col = [242, 234, 214];
        }
        // Gold/maroon handloom hem border
        if (y > 118) col = mixRgb(col, accent, 0.45);
      } else if (kind === 'sari') {
        // Rich Bihar cotton sari with woven gold/contrast border & subtle pleats!
        const pleat = Math.sin(x * 0.55) * 0.12;
        col = pleat > 0 ? mixRgb(col, light, pleat) : mixRgb(col, dark, -pleat);
        if (y > 106 || y < 10) col = mixRgb(accent, [242, 198, 72], ((x + y) % 8 < 3) ? 0.5 : 0.1);
        else if ((x % 16 === 0) && (y % 16 === 0)) col = mixRgb(col, [248, 214, 112], 0.65);
      } else if (kind === 'gamcha') {
        const cx = x % 24 < 8;
        const cy = y % 24 < 8;
        if (cx || cy) col = mixRgb(accent, [120, 22, 18], cx && cy ? 0.25 : 0);
        else col = [248, 238, 222];
      } else if (kind === 'twill') {
        const diag = ((x + y) % 5 === 0) ? 0.12 : 0;
        col = mixRgb(col, diag > 0 ? dark : light, diag + (rng() - 0.5) * 0.04);
      } else if (kind === 'hair') {
        const s = 0.72 + Math.sin(x * 1.1) * 0.22 + (rng() - 0.5) * 0.12;
        col = [Math.min(255, Math.max(0, base[0] * s)), Math.min(255, Math.max(0, base[1] * s)), Math.min(255, Math.max(0, base[2] * s))];
      } else {
        const n = (rng() - 0.5) * 14;
        col = [Math.min(255, Math.max(0, col[0] + n)), Math.min(255, Math.max(0, col[1] + n)), Math.min(255, Math.max(0, col[2] + n))];
      }
      setPx(buf, w, h, x, y, col[0], col[1], col[2], 255);
    }
  }
  return encodePNG(w, h, buf);
}

// ─────────────────────────── Skeleton Definition (22 Bones) ───────────────────────────
function buildSkeletonDef(cfg) {
  const s = cfg.scale ?? 1.0;
  const shoulderW = (cfg.shoulderW ?? 0.205) * s;
  const hipW = (cfg.hipW ?? 0.095) * s;
  const legLen = (cfg.legLen ?? 0.85) * s;
  const torsoLen = (cfg.torsoLen ?? 0.52) * s;
  const headH = (cfg.headH ?? 0.24) * s;
  const upperArm = (cfg.upperArm ?? 0.27) * s;
  const foreArm = (cfg.foreArm ?? 0.24) * s;

  const hipY = legLen;
  const thighLen = legLen * 0.49;
  const shinLen = legLen * 0.44;
  const footH = legLen * 0.07;

  // Each bone stores parent index + local translation from parent (identity rotation at rest!)
  const defs = [
    /* 0  */ { name: 'Root', parent: -1, t: [0, 0, 0] },
    /* 1  */ { name: 'Hips', parent: 0, t: [0, hipY, 0] },
    /* 2  */ { name: 'Spine', parent: 1, t: [0, torsoLen * 0.24, 0] },
    /* 3  */ { name: 'Chest', parent: 2, t: [0, torsoLen * 0.40, 0] },
    /* 4  */ { name: 'Neck', parent: 3, t: [0, torsoLen * 0.36, 0.006 * s] },
    /* 5  */ { name: 'Head', parent: 4, t: [0, 0.08 * s, 0.008 * s] },
    /* 6  */ { name: 'Clavicle_L', parent: 3, t: [0.06 * s, torsoLen * 0.28, 0] },
    /* 7  */ { name: 'UpperArm_L', parent: 6, t: [shoulderW - 0.06 * s, -0.02 * s, 0] },
    /* 8  */ { name: 'Forearm_L', parent: 7, t: [0, -upperArm, 0] },
    /* 9  */ { name: 'Hand_L', parent: 8, t: [0, -foreArm, 0] },
    /* 10 */ { name: 'Clavicle_R', parent: 3, t: [-0.06 * s, torsoLen * 0.28, 0] },
    /* 11 */ { name: 'UpperArm_R', parent: 10, t: [-(shoulderW - 0.06 * s), -0.02 * s, 0] },
    /* 12 */ { name: 'Forearm_R', parent: 11, t: [0, -upperArm, 0] },
    /* 13 */ { name: 'Hand_R', parent: 12, t: [0, -foreArm, 0] },
    /* 14 */ { name: 'Thigh_L', parent: 1, t: [hipW, -0.02 * s, 0] },
    /* 15 */ { name: 'Shin_L', parent: 14, t: [0, -thighLen, 0] },
    /* 16 */ { name: 'Foot_L', parent: 15, t: [0, -shinLen, 0] },
    /* 17 */ { name: 'Toe_L', parent: 16, t: [0, -footH * 0.65, 0.11 * s] },
    /* 18 */ { name: 'Thigh_R', parent: 1, t: [-hipW, -0.02 * s, 0] },
    /* 19 */ { name: 'Shin_R', parent: 18, t: [0, -thighLen, 0] },
    /* 20 */ { name: 'Foot_R', parent: 19, t: [0, -shinLen, 0] },
    /* 21 */ { name: 'Toe_R', parent: 20, t: [0, -footH * 0.65, 0.11 * s] },
  ];

  // Global rest positions (used both to position lofted geometry & compute exact inverseBindMatrices!)
  const globalPos = defs.map(() => [0, 0, 0]);
  for (let i = 0; i < defs.length; i++) {
    const b = defs[i];
    if (b.parent === -1) globalPos[i] = [...b.t];
    else {
      const p = globalPos[b.parent];
      globalPos[i] = [p[0] + b.t[0], p[1] + b.t[1], p[2] + b.t[2]];
    }
  }
  return { defs, globalPos, dims: { s, shoulderW, hipW, legLen, torsoLen, headH, upperArm, foreArm, thighLen, shinLen, footH } };
}

// ─────────────────────────── Lofted Organic Mesh Builder ───────────────────────────
function createMeshBuilder() {
  const pos = [];
  const norm = [];
  const uv = [];
  const joints = [];
  const weights = [];
  const idx = [];

  function addVert(px, py, pz, u, v, jArr, wArr) {
    pos.push(px, py, pz);
    norm.push(0, 1, 0); // recomputed smoothly below
    uv.push(u, v);
    const js = [0, 0, 0, 0];
    const ws = [0, 0, 0, 0];
    let sum = 0;
    for (let k = 0; k < Math.min(4, jArr.length); k++) {
      js[k] = jArr[k];
      ws[k] = wArr[k];
      sum += wArr[k];
    }
    if (sum > 0) for (let k = 0; k < 4; k++) ws[k] /= sum;
    else ws[0] = 1;
    joints.push(...js);
    weights.push(...ws);
    return (pos.length / 3) - 1;
  }

  /**
   * Lofts a smooth closed organic tube across elliptical rings with optional vertex shaping
   * and smooth multi-bone skin weights per ring!
   */
  function addLoft(rings, segs, shapeFn = null) {
    const ringStart = [];
    for (let r = 0; r < rings.length; r++) {
      const ring = rings[r];
      const v = r / Math.max(1, rings.length - 1);
      ringStart.push(pos.length / 3);
      for (let s = 0; s <= segs; s++) {
        const u = s / segs;
        // theta=0 at -Z (back), PI at +Z (FRONT — exact match with face texture u=0.5!)
        const theta = u * Math.PI * 2;
        const sinT = -Math.sin(theta);
        const cosT = -Math.cos(theta);
        let dx = sinT * ring.rx;
        let dz = cosT * (cosT >= 0 ? (ring.rzF ?? ring.rz) : (ring.rzB ?? ring.rz));
        let dy = 0;
        if (shapeFn) {
          const mod = shapeFn(dx, dy, dz, u, v, theta, r);
          dx = mod[0]; dy = mod[1]; dz = mod[2];
        }
        addVert(ring.cx + dx, ring.cy + dy, ring.cz + dz, u, v, ring.j, ring.w);
      }
    }
    const stride = segs + 1;
    for (let r = 0; r < rings.length - 1; r++) {
      for (let s = 0; s < segs; s++) {
        const a = ringStart[r] + s;
        const b = ringStart[r + 1] + s;
        const c = ringStart[r + 1] + s + 1;
        const d = ringStart[r] + s + 1;
        idx.push(a, b, d, b, c, d);
      }
    }
    // Cap top (+Y) & bottom (-Y) strictly outward
    if (rings.length >= 2) {
      const first = rings[0];
      const bc = addVert(first.cx, first.cy, first.cz, 0.5, 0, first.j, first.w);
      for (let s = 0; s < segs; s++) idx.push(bc, ringStart[0] + s, ringStart[0] + s + 1);
      const last = rings[rings.length - 1];
      const tc = addVert(last.cx, last.cy, last.cz, 0.5, 1, last.j, last.w);
      const ls = ringStart[rings.length - 1];
      for (let s = 0; s < segs; s++) idx.push(tc, ls + s + 1, ls + s);
    }
  }

  function addBox(cx, cy, cz, sx, sy, sz, boneIdx, secondaryBone = -1, w2 = 0) {
    const j = secondaryBone >= 0 ? [boneIdx, secondaryBone] : [boneIdx];
    const w = secondaryBone >= 0 ? [1 - w2, w2] : [1];
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const faces = [
      [[cx - hx, cy - hy, cz + hz], [cx + hx, cy - hy, cz + hz], [cx + hx, cy + hy, cz + hz], [cx - hx, cy + hy, cz + hz]],
      [[cx + hx, cy - hy, cz - hz], [cx - hx, cy - hy, cz - hz], [cx - hx, cy + hy, cz - hz], [cx + hx, cy + hy, cz - hz]],
      [[cx - hx, cy + hy, cz + hz], [cx + hx, cy + hy, cz + hz], [cx + hx, cy + hy, cz - hz], [cx - hx, cy + hy, cz - hz]],
      [[cx - hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz + hz], [cx - hx, cy - hy, cz + hz]],
      [[cx + hx, cy - hy, cz + hz], [cx + hx, cy - hy, cz - hz], [cx + hx, cy + hy, cz - hz], [cx + hx, cy + hy, cz + hz]],
      [[cx - hx, cy - hy, cz - hz], [cx - hx, cy - hy, cz + hz], [cx - hx, cy + hy, cz + hz], [cx - hx, cy + hy, cz - hz]],
    ];
    for (const f of faces) {
      const i0 = addVert(f[0][0], f[0][1], f[0][2], 0, 1, j, w);
      const i1 = addVert(f[1][0], f[1][1], f[1][2], 1, 1, j, w);
      const i2 = addVert(f[2][0], f[2][1], f[2][2], 1, 0, j, w);
      const i3 = addVert(f[3][0], f[3][1], f[3][2], 0, 0, j, w);
      idx.push(i0, i1, i2, i0, i2, i3);
    }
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
    // Check winding sign per-tube? Ensure outward normals by testing radial dot from ring? Our winding (a,b,d) is verified below!
    return {
      positions: new Float32Array(pos),
      normals: new Float32Array(norm),
      uvs: new Float32Array(uv),
      joints: new Uint16Array(joints),
      weights: new Float32Array(weights),
      indices: new Uint16Array(idx),
    };
  }

  return { addLoft, addBox, finalize };
}

// ─────────────────────────── Build Authentic Indian Character Geometry ───────────────────────────
function buildCharacterPrimitives(cfg, skel) {
  const { globalPos: gp, dims } = skel;
  const s = dims.s;
  const torsoB = createMeshBuilder();
  const bottomB = createMeshBuilder();
  const skinB = createMeshBuilder();
  const headB = createMeshBuilder();
  const hairB = createMeshBuilder();
  const gamchaB = createMeshBuilder();
  const shoeB = createMeshBuilder();

  // 1) Continuous Organic Torso / Kurta / Sari Blouse-Waist (Hips -> Spine -> Chest -> Neck base)
  const chestW = (cfg.chestW ?? 0.195) * s;
  const waistW = (cfg.waistW ?? 0.155) * s;
  const hipR = (cfg.hipRX ?? 0.175) * s;
  const hy = gp[1][1], sy = gp[2][1], cy = gp[3][1], ny = gp[4][1];
  const skirtBottomY = cfg.isWoman ? gp[1][1] - 0.08 * s : hy - 0.18 * s;

  const torsoRings = [
    { cx: 0, cy: skirtBottomY, cz: 0, rx: hipR * (cfg.kurtaFlare ?? 1.18), rzF: 0.132 * s, rzB: 0.14 * s, j: [1], w: [1] },
    { cx: 0, cy: hy - 0.06 * s, cz: 0, rx: hipR * 1.06, rzF: 0.12 * s, rzB: 0.132 * s, j: [1, 2], w: [0.85, 0.15] },
    { cx: 0, cy: hy + 0.03 * s, cz: 0, rx: hipR * 0.96, rzF: 0.114 * s, rzB: 0.122 * s, j: [1, 2], w: [0.6, 0.4] },
    { cx: 0, cy: sy + 0.02 * s, cz: 0, rx: waistW, rzF: 0.106 * s, rzB: 0.104 * s, j: [2, 3], w: [0.72, 0.28] },
    { cx: 0, cy: (sy + cy) * 0.52, cz: 0, rx: lerp(waistW, chestW, 0.55), rzF: 0.118 * s, rzB: 0.112 * s, j: [2, 3], w: [0.32, 0.68] },
    { cx: 0, cy: cy + 0.04 * s, cz: 0, rx: chestW, rzF: (cfg.isWoman ? 0.148 : 0.13) * s, rzB: 0.116 * s, j: [3, 6, 10], w: [0.76, 0.12, 0.12] },
    { cx: 0, cy: ny - 0.05 * s, cz: 0, rx: chestW * 0.88, rzF: 0.108 * s, rzB: 0.102 * s, j: [3, 4], w: [0.72, 0.28] },
    { cx: 0, cy: ny + 0.01 * s, cz: 0.005 * s, rx: 0.072 * s, rzF: 0.068 * s, rzB: 0.068 * s, j: [3, 4], w: [0.45, 0.55] },
  ];
  // Add torso (reversed ring order bottom->top so normals point strictly outward!)
  torsoB.addLoft(torsoRings.reverse(), 18, (dx, dy, dz, u, v) => {
    // Subtle shoulder rounding & gentle pectoral contour
    if (v > 0.1 && v < 0.35 && dz > 0) return [dx, dy, dz * 1.04];
    return [dx, dy, dz];
  });

  // Upper sleeves lofted continuously into UpperArm_L (7) & UpperArm_R (11)
  for (const side of [1, -1]) {
    const clav = side === 1 ? 6 : 10;
    const ua = side === 1 ? 7 : 11;
    const fa = side === 1 ? 8 : 12;
    const sh = gp[ua];
    const el = gp[fa];
    const sleeveEnd = cfg.shortSleeve ? lerp(sh[1], el[1], 0.55) : lerp(sh[1], el[1], 0.88);
    torsoB.addLoft([
      { cx: sh[0] - side * 0.025 * s, cy: sh[1] + 0.022 * s, cz: 0, rx: 0.064 * s, rz: 0.062 * s, j: [3, clav, ua], w: [0.25, 0.35, 0.4] },
      { cx: sh[0], cy: sh[1] - 0.03 * s, cz: 0, rx: 0.06 * s, rz: 0.06 * s, j: [clav, ua], w: [0.25, 0.75] },
      { cx: sh[0], cy: lerp(sh[1], sleeveEnd, 0.5), cz: 0, rx: 0.055 * s, rz: 0.055 * s, j: [ua], w: [1] },
      { cx: sh[0], cy: sleeveEnd, cz: 0, rx: 0.052 * s, rz: 0.052 * s, j: [ua, fa], w: [0.85, 0.15] },
    ], 10);
  }

  // 2) Continuous Legs / Sari Pleated Skirt / Dhoti / Trousers
  if (cfg.isWoman) {
    // Graceful draped floor-length Bihar cotton sari skirt!
    const anklesY = gp[16][1] - 0.01 * s;
    bottomB.addLoft([
      { cx: 0, cy: hy + 0.04 * s, cz: 0, rx: hipR * 0.98, rzF: 0.118 * s, rzB: 0.128 * s, j: [1, 2], w: [0.75, 0.25] },
      { cx: 0, cy: hy - 0.14 * s, cz: 0, rx: hipR * 1.18, rzF: 0.14 * s, rzB: 0.148 * s, j: [1, 14, 18], w: [0.46, 0.27, 0.27] },
      { cx: 0, cy: lerp(hy, gp[15][1], 0.85), cz: 0, rx: hipR * 1.24, rzF: 0.155 * s, rzB: 0.16 * s, j: [14, 18, 15, 19], w: [0.35, 0.35, 0.15, 0.15] },
      { cx: 0, cy: anklesY, cz: 0, rx: hipR * 1.38, rzF: 0.175 * s, rzB: 0.18 * s, j: [15, 19], w: [0.5, 0.5] },
    ], 18, (dx, dy, dz, u, v) => {
      const pleat = v > 0.25 ? 1 + Math.sin(u * Math.PI * 22) * 0.04 : 1;
      return [dx * pleat, dy, dz * pleat];
    });
    // Draped sari pallu across chest & left shoulder
    gamchaB.addLoft([
      { cx: -0.14 * s, cy: hy + 0.05 * s, cz: 0.095 * s, rx: 0.078 * s, rz: 0.025 * s, j: [2, 3], w: [0.6, 0.4] },
      { cx: 0.02 * s, cy: sy + 0.12 * s, cz: 0.125 * s, rx: 0.088 * s, rz: 0.028 * s, j: [3], w: [1] },
      { cx: 0.135 * s, cy: cy + 0.11 * s, cz: 0.06 * s, rx: 0.078 * s, rz: 0.042 * s, j: [3, 6], w: [0.75, 0.25] },
      { cx: 0.125 * s, cy: cy + 0.08 * s, cz: -0.105 * s, rx: 0.072 * s, rz: 0.028 * s, j: [3], w: [1] },
      { cx: 0.105 * s, cy: hy - 0.10 * s, cz: -0.135 * s, rx: 0.082 * s, rz: 0.022 * s, j: [2, 1], w: [0.6, 0.4] },
    ], 8);
  } else {
    // Seamless pelvis + individual anatomically sculpted Thigh -> Knee -> Calf -> Ankle!
    const pelvis = [
      { cx: 0, cy: hy + 0.04 * s, cz: 0, rx: hipR * 0.94, rzF: 0.112 * s, rzB: 0.12 * s, j: [1], w: [1] },
      { cx: 0, cy: hy - 0.08 * s, cz: 0, rx: hipR * 0.98, rzF: 0.115 * s, rzB: 0.125 * s, j: [1], w: [1] },
    ];
    bottomB.addLoft(pelvis, 14);
    for (const side of [1, -1]) {
      const th = side === 1 ? 14 : 18;
      const sh = side === 1 ? 15 : 19;
      const ft = side === 1 ? 16 : 20;
      const tp = gp[th], kp = gp[sh], ap = gp[ft];
      const legRScale = cfg.isDhoti ? 1.24 : 1.0;
      const legEnd = cfg.shorts ? lerp(tp[1], kp[1], 0.78) : ap[1] + 0.03 * s;
      const rings = [
        { cx: tp[0], cy: tp[1] + 0.02 * s, cz: 0, rx: 0.084 * s * legRScale, rz: 0.088 * s * legRScale, j: [1, th], w: [0.42, 0.58] },
        { cx: tp[0], cy: lerp(tp[1], kp[1], 0.42), cz: 0.005 * s, rx: 0.078 * s * legRScale, rz: 0.084 * s * legRScale, j: [th], w: [1] },
        { cx: tp[0], cy: kp[1] + 0.02 * s, cz: 0.008 * s, rx: 0.062 * s * legRScale, rz: 0.066 * s * legRScale, j: [th, sh], w: [0.5, 0.5] },
      ];
      if (!cfg.shorts) {
        rings.push(
          { cx: kp[0], cy: lerp(kp[1], ap[1], 0.32), cz: -0.008 * s, rx: 0.064 * s * legRScale, rz: 0.07 * s * legRScale, j: [sh], w: [1] },
          { cx: ap[0], cy: legEnd, cz: 0, rx: 0.044 * s * legRScale, rz: 0.048 * s * legRScale, j: [sh, ft], w: [0.82, 0.18] },
        );
      }
      bottomB.addLoft(rings, 10);

      // Bare lower legs for children wearing shorts
      if (cfg.shorts) {
        skinB.addLoft([
          { cx: kp[0], cy: kp[1] + 0.03 * s, cz: 0.005 * s, rx: 0.052 * s, rz: 0.055 * s, j: [th, sh], w: [0.5, 0.5] },
          { cx: kp[0], cy: lerp(kp[1], ap[1], 0.35), cz: -0.008 * s, rx: 0.05 * s, rz: 0.054 * s, j: [sh], w: [1] },
          { cx: ap[0], cy: ap[1] + 0.015 * s, cz: 0, rx: 0.036 * s, rz: 0.04 * s, j: [sh, ft], w: [0.75, 0.25] },
        ], 10);
      }
    }
    // Checkered Bihar Gamcha draped over shoulder!
    if (cfg.hasGamcha) {
      gamchaB.addLoft([
        { cx: -0.118 * s, cy: hy - 0.04 * s, cz: 0.132 * s, rx: 0.048 * s, rz: 0.018 * s, j: [2, 1], w: [0.65, 0.35] },
        { cx: -0.128 * s, cy: sy + 0.12 * s, cz: 0.145 * s, rx: 0.05 * s, rz: 0.02 * s, j: [3, 2], w: [0.75, 0.25] },
        { cx: -0.132 * s, cy: cy + 0.135 * s, cz: 0.08 * s, rx: 0.052 * s, rz: 0.022 * s, j: [3, 10], w: [0.75, 0.25] },
        { cx: -0.132 * s, cy: cy + 0.145 * s, cz: -0.015 * s, rx: 0.052 * s, rz: 0.022 * s, j: [3], w: [1] },
        { cx: -0.122 * s, cy: cy + 0.08 * s, cz: -0.122 * s, rx: 0.048 * s, rz: 0.018 * s, j: [3], w: [1] },
        { cx: -0.105 * s, cy: hy - 0.08 * s, cz: -0.136 * s, rx: 0.046 * s, rz: 0.016 * s, j: [2, 1], w: [0.65, 0.35] },
      ], 8);
    }
  }

  // 3) Skin: Neck + Forearms + Sculpted Hands (Palm + Thumb + Fingers) + Bare Ankles
  const hp = gp[5];
  skinB.addLoft([
    { cx: 0, cy: ny - 0.02 * s, cz: 0.005 * s, rx: 0.064 * s, rz: 0.062 * s, j: [3, 4], w: [0.45, 0.55] },
    { cx: 0, cy: ny + 0.05 * s, cz: 0.006 * s, rx: 0.055 * s, rz: 0.055 * s, j: [4], w: [1] },
    { cx: 0, cy: hp[1] + 0.01 * s, cz: 0.008 * s, rx: 0.056 * s, rz: 0.058 * s, j: [4, 5], w: [0.45, 0.55] },
  ], 10);

  for (const side of [1, -1]) {
    const ua = side === 1 ? 7 : 11;
    const fa = side === 1 ? 8 : 12;
    const hd = side === 1 ? 9 : 13;
    const ep = gp[fa], wp = gp[hd];
    const startY = cfg.shortSleeve ? lerp(gp[ua][1], ep[1], 0.52) : ep[1] + 0.04 * s;
    skinB.addLoft([
      { cx: ep[0], cy: startY, cz: 0, rx: 0.046 * s, rz: 0.045 * s, j: [ua, fa], w: [0.55, 0.45] },
      { cx: ep[0], cy: lerp(ep[1], wp[1], 0.25), cz: 0, rx: 0.044 * s, rz: 0.042 * s, j: [fa], w: [1] },
      { cx: ep[0], cy: lerp(ep[1], wp[1], 0.72), cz: 0, rx: 0.036 * s, rz: 0.032 * s, j: [fa], w: [1] },
      { cx: wp[0], cy: wp[1] + 0.005 * s, cz: 0, rx: 0.03 * s, rz: 0.022 * s, j: [fa, hd], w: [0.35, 0.65] },
      { cx: wp[0], cy: wp[1] - 0.068 * s, cz: 0.004 * s, rx: 0.038 * s, rz: 0.017 * s, j: [hd], w: [1] },
      { cx: wp[0], cy: wp[1] - 0.132 * s, cz: 0.009 * s, rx: 0.031 * s, rz: 0.013 * s, j: [hd], w: [1] },
    ], 8);
    // Thumb
    skinB.addBox(wp[0] - side * 0.036 * s, wp[1] - 0.052 * s, 0.016 * s, 0.018 * s, 0.048 * s, 0.018 * s, hd);
  }

  // 4) Sculpted Realistic Head & Face (jaw taper, cheekbones, brow ridge, eye sockets, sculpted nose, ears!)
  const hR = (dims.headH * 0.47);
  const headRings = [];
  const ringCount = 13;
  for (let i = 0; i < ringCount; i++) {
    const t = i / (ringCount - 1); // 0 = crown top -> 1 = under-chin
    const phi = Math.PI * (0.04 + t * 0.92);
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);
    const cyRing = hp[1] + hR * 0.56 + cosP * hR * 1.15;
    let rx = Math.max(0.012 * s, sinP * hR * 0.88);
    let rzF = Math.max(0.012 * s, sinP * hR * 0.98);
    let rzB = Math.max(0.012 * s, sinP * hR * 1.02);
    if (t > 0.62) {
      const jt = (t - 0.62) / 0.38;
      rx *= 1 - jt * 0.36;
      rzF *= 1 + jt * 0.06 - jt * jt * 0.25;
      rzB *= 1 - jt * 0.28;
    }
    headRings.push({ cx: 0, cy: cyRing, cz: hp[2] + (t > 0.55 ? 0.008 * s : -0.004 * s), rx, rzF, rzB, j: [5], w: [1] });
  }
  headB.addLoft(headRings, 22, (dx, dy, dz, u, v) => {
    const du = (u - 0.5) * 2;
    let nx = dx, ny2 = dy, nz = dz;
    // Front nose bridge + rounded tip protruding cleanly at u=0.5 (+Z)!
    if (Math.abs(du) < 0.08 && v > 0.45 && v < 0.67 && dz > 0) {
      const nt = Math.exp(-((du / 0.045) ** 2)) * Math.sin(((v - 0.45) / 0.22) * Math.PI);
      nz += nt * 0.025 * s * (v > 0.57 ? 1.2 : 0.72);
    }
    // Slight brow ridge
    if (Math.abs(du) < 0.34 && v > 0.36 && v < 0.44 && dz > 0) nz += 0.006 * s;
    // Sculpted subtle eye sockets
    if (Math.abs(Math.abs(du) - 0.165) < 0.08 && v > 0.45 && v < 0.53 && dz > 0) nz -= 0.005 * s;
    // Chin forward point
    if (Math.abs(du) < 0.12 && v > 0.80 && v < 0.94 && dz > 0) nz += 0.01 * s;
    return [nx, ny2, nz];
  });
  // Sculpted ears on Head bone
  for (const side of [1, -1]) {
    skinB.addBox(side * (hR * 0.88 + 0.005 * s), hp[1] + hR * 0.54, hp[2] - 0.008 * s, 0.018 * s, 0.056 * s, 0.036 * s, 5);
  }

  // 5) Detailed Hair / Pagri Turban / Woman's Hair Bun (Juda)
  if (cfg.hasPagri) {
    // Classic Bihar farmer wrapped cotton pagri/gamcha turban!
    gamchaB.addLoft([
      { cx: 0, cy: hp[1] + hR * 1.48, cz: hp[2] - 0.008 * s, rx: hR * 0.95, rz: hR * 1.02, j: [5], w: [1] },
      { cx: 0, cy: hp[1] + hR * 1.15, cz: hp[2] - 0.006 * s, rx: hR * 1.12, rz: hR * 1.18, j: [5], w: [1] },
      { cx: 0, cy: hp[1] + hR * 0.78, cz: hp[2] - 0.01 * s, rx: hR * 1.06, rz: hR * 1.12, j: [5], w: [1] },
    ], 16);
  } else {
    // Layered crown + swept front hair volume + nape cap
    hairB.addLoft([
      { cx: 0, cy: hp[1] + hR * 1.72, cz: hp[2] - 0.012 * s, rx: hR * 0.25, rz: hR * 0.26, j: [5], w: [1] },
      { cx: 0, cy: hp[1] + hR * 1.48, cz: hp[2] - 0.014 * s, rx: hR * 0.82, rz: hR * 0.90, j: [5], w: [1] },
      { cx: 0, cy: hp[1] + hR * 1.04, cz: hp[2] - 0.022 * s, rx: hR * 0.94, rzF: hR * 0.92, rzB: hR * 1.06, j: [5], w: [1] },
      { cx: 0, cy: hp[1] + hR * 0.56, cz: hp[2] - 0.045 * s, rx: hR * 0.88, rzF: hR * 0.55, rzB: hR * 1.04, j: [5], w: [1] },
    ], 16);
    if (cfg.isWoman) {
      // Classic braided bun (juda) at back of head!
      hairB.addLoft([
        { cx: 0, cy: hp[1] + hR * 0.72, cz: hp[2] - hR * 1.18, rx: 0.04 * s, rz: 0.03 * s, j: [5], w: [1] },
        { cx: 0, cy: hp[1] + hR * 0.52, cz: hp[2] - hR * 1.24, rx: 0.068 * s, rz: 0.058 * s, j: [5], w: [1] },
        { cx: 0, cy: hp[1] + hR * 0.32, cz: hp[2] - hR * 1.18, rx: 0.038 * s, rz: 0.028 * s, j: [5], w: [1] },
      ], 12);
    }
  }

  // 6) Feet + Leather Chappals/Sandals (bound cleanly to Foot_L/R + Toe_L/R!)
  for (const side of [1, -1]) {
    const ft = side === 1 ? 16 : 20;
    const toe = side === 1 ? 17 : 21;
    const fp = gp[ft];
    const groundY = 0.0;
    // Bare foot upper
    skinB.addBox(fp[0], groundY + 0.036 * s, 0.052 * s, 0.078 * s, 0.036 * s, 0.145 * s, ft, toe, 0.35);
    // Dark rubber sole touching exact y=0.000
    shoeB.addBox(fp[0], groundY + 0.013 * s, 0.055 * s, 0.094 * s, 0.026 * s, 0.215 * s, ft, toe, 0.4);
    // Leather sandal cross-straps
    shoeB.addBox(fp[0], groundY + 0.044 * s, 0.09 * s, 0.09 * s, 0.022 * s, 0.032 * s, toe, ft, 0.3);
    shoeB.addBox(fp[0], groundY + 0.048 * s, 0.035 * s, 0.088 * s, 0.024 * s, 0.03 * s, ft);
  }

  const parts = [
    { name: 'torso', mesh: torsoB.finalize(), matIdx: 0 },
    { name: 'bottom', mesh: bottomB.finalize(), matIdx: 1 },
    { name: 'skin', mesh: skinB.finalize(), matIdx: 2 },
    { name: 'head', mesh: headB.finalize(), matIdx: 3 },
    { name: 'hair', mesh: hairB.finalize(), matIdx: 4 },
    { name: 'shoe', mesh: shoeB.finalize(), matIdx: 6 },
  ];
  const gm = gamchaB.finalize();
  if (gm.positions.length > 0) parts.push({ name: 'gamcha', mesh: gm, matIdx: 5 });
  return parts;
}

// ─────────────────────────── Quaternion Math for Keyframes ───────────────────────────
function eulerXYZToQuat(rx, ry, rz) {
  const c1 = Math.cos(rx / 2), s1 = Math.sin(rx / 2);
  const c2 = Math.cos(ry / 2), s2 = Math.sin(ry / 2);
  const c3 = Math.cos(rz / 2), s3 = Math.sin(rz / 2);
  return [
    s1 * c2 * c3 + c1 * s2 * s3,
    c1 * s2 * c3 - s1 * c2 * s3,
    c1 * c2 * s3 + s1 * s2 * c3,
    c1 * c2 * c3 - s1 * s2 * s3,
  ];
}

function buildAnimations(skel, stoop = 0) {
  const hipY = skel.defs[1].t[1];
  const sample = (name, duration, frames, fn) => {
    const times = [];
    const rotTracks = new Map(); // boneIdx -> number[]
    const posTrack = [];
    for (let i = 0; i <= frames; i++) {
      const f = i / frames;
      const t = f * duration;
      times.push(t);
      const pose = fn(f, Math.sin(f * Math.PI * 2), Math.cos(f * Math.PI * 2));
      const hipOff = pose.hipPos ?? [0, 0, 0];
      posTrack.push(hipOff[0], hipY + hipOff[1], hipOff[2]);
      const rots = pose.rot ?? {};
      for (const [bStr, eul] of Object.entries(rots)) {
        const b = Number(bStr);
        if (!rotTracks.has(b)) rotTracks.set(b, []);
      }
      // Fill every referenced bone every frame
      for (const b of rotTracks.keys()) {
        const eul = rots[b] ?? [0, 0, 0];
        rotTracks.get(b).push(...eulerXYZToQuat(eul[0], eul[1], eul[2]));
      }
    }
    return { name, times, posTrack, rotTracks };
  };

  // Bone indices: 1=Hips, 2=Spine, 3=Chest, 4=Neck, 5=Head, 7/11=UpperArm L/R, 8/12=Forearm L/R, 14/18=Thigh L/R, 15/19=Shin L/R, 16/20=Foot L/R
  const ensureKeys = (base) => ({ 1: [0,0,0], 2: [stoop,0,0], 3: [0,0,0], 4: [-stoop*0.6,0,0], 5: [0,0,0], 7: [0,0,0.06], 8: [-0.15,0,0], 11: [0,0,-0.06], 12: [-0.15,0,0], 14: [0,0,0], 15: [0,0,0], 16: [0,0,0], 18: [0,0,0], 19: [0,0,0], 20: [0,0,0], ...base });

  return [
    sample('Idle', 2.4, 12, (f, s) => ({
      hipPos: [s * 0.008, s * 0.006, 0],
      rot: ensureKeys({
        2: [stoop + s * 0.02, 0, -s * 0.012],
        3: [s * 0.022, 0, 0],
        5: [0, Math.sin(f * Math.PI * 2 + 0.5) * 0.07, 0],
        7: [-0.04, 0, 0.08 + s * 0.015],
        11: [-0.04, 0, -0.08 - s * 0.015],
      }),
    })),
    sample('Walk', 1.0, 16, (f, s, c) => ({
      hipPos: [c * 0.012, Math.abs(s) * 0.036, 0],
      rot: ensureKeys({
        1: [0.04, s * 0.08, c * 0.025],
        2: [stoop + 0.03, -s * 0.11, -c * 0.02],
        3: [0.02, -s * 0.06, 0],
        4: [-stoop * 0.5, s * 0.09, 0],
        7: [-s * 0.54, 0, 0.07],
        8: [-0.26 - Math.max(0, s) * 0.34, 0, 0],
        11: [s * 0.54, 0, -0.07],
        12: [-0.26 - Math.max(0, -s) * 0.34, 0, 0],
        14: [s * 0.52, 0, 0],
        15: [Math.max(0, -s) * 0.65 + Math.max(0, -c) * 0.14, 0, 0],
        16: [-s * 0.25, 0, 0],
        18: [-s * 0.52, 0, 0],
        19: [Math.max(0, s) * 0.65 + Math.max(0, c) * 0.14, 0, 0],
        20: [s * 0.25, 0, 0],
      }),
    })),
    sample('Run', 0.68, 16, (f, s, c) => ({
      hipPos: [c * 0.016, Math.abs(s) * 0.068, 0],
      rot: ensureKeys({
        1: [0.14, s * 0.12, c * 0.035],
        2: [stoop + 0.12, -s * 0.18, -c * 0.03],
        3: [0.06, -s * 0.1, 0],
        4: [-0.14, s * 0.14, 0],
        7: [-s * 0.92, 0, 0.12],
        8: [-0.85 - Math.max(0, s) * 0.45, 0, 0],
        11: [s * 0.92, 0, -0.12],
        12: [-0.85 - Math.max(0, -s) * 0.45, 0, 0],
        14: [s * 0.88, 0, 0],
        15: [Math.max(0, -s) * 1.1 + 0.14, 0, 0],
        16: [-s * 0.36, 0, 0],
        18: [-s * 0.88, 0, 0],
        19: [Math.max(0, s) * 1.1 + 0.14, 0, 0],
        20: [s * 0.36, 0, 0],
      }),
    })),
    sample('TurnLeft', 0.7, 10, (f, s) => ({
      hipPos: [0, Math.abs(s) * 0.02, 0],
      rot: ensureKeys({ 1: [0.04, 0.22 * s, 0.09 * Math.abs(s)], 2: [stoop, 0.16 * s, 0.04], 14: [s * 0.3, 0, 0], 18: [-s * 0.3, 0, 0] }),
    })),
    sample('TurnRight', 0.7, 10, (f, s) => ({
      hipPos: [0, Math.abs(s) * 0.02, 0],
      rot: ensureKeys({ 1: [0.04, -0.22 * s, -0.09 * Math.abs(s)], 2: [stoop, -0.16 * s, -0.04], 14: [-s * 0.3, 0, 0], 18: [s * 0.3, 0, 0] }),
    })),
    sample('Jump', 0.85, 14, (f) => {
      const air = Math.sin(f * Math.PI);
      const crouch = f < 0.18 ? Math.sin((f / 0.18) * Math.PI) : f > 0.82 ? Math.sin(((f - 0.82) / 0.18) * Math.PI) : 0;
      return {
        hipPos: [0, -crouch * 0.16 + air * 0.08, 0],
        rot: ensureKeys({
          2: [stoop + crouch * 0.22 - air * 0.1, 0, 0],
          7: [-0.95 * air, 0, 0.42 * air + 0.08],
          8: [-0.55 * air, 0, 0],
          11: [-0.95 * air, 0, -0.42 * air - 0.08],
          12: [-0.55 * air, 0, 0],
          14: [-0.72 * air - 0.55 * crouch, 0, 0],
          15: [0.98 * air + 0.9 * crouch, 0, 0],
          18: [0.22 * air - 0.55 * crouch, 0, 0],
          19: [0.58 * air + 0.9 * crouch, 0, 0],
        }),
      };
    }),
    sample('RideCycle', 0.9, 14, (f, s) => ({
      hipPos: [0, Math.abs(s) * 0.015, 0],
      rot: ensureKeys({
        2: [0.28, 0, 0],
        4: [-0.26, 0, 0],
        7: [-1.14, 0, 0.12],
        8: [-0.32, 0, 0],
        11: [-1.14, 0, -0.12],
        12: [-0.32, 0, 0],
        14: [-0.88 + s * 0.34, 0, 0.12],
        15: [1.05 - s * 0.3, 0, 0],
        16: [-0.15, 0, 0],
        18: [-0.88 - s * 0.34, 0, -0.12],
        19: [1.05 + s * 0.3, 0, 0],
        20: [-0.15, 0, 0],
      }),
    })),
    sample('SitVehicle', 1.6, 10, (f, s) => ({
      hipPos: [0, s * 0.006, 0],
      rot: ensureKeys({
        2: [0.14, 0, 0],
        4: [-0.14, 0, 0],
        7: [-1.02, 0, 0.1],
        8: [-0.35, 0, 0],
        11: [-1.02, 0, -0.1],
        12: [-0.35, 0, 0],
        14: [-1.02, 0, 0.14],
        15: [1.14, 0, 0],
        16: [-0.12, 0, 0],
        18: [-1.02, 0, -0.14],
        19: [1.14, 0, 0],
        20: [-0.12, 0, 0],
      }),
    })),
    sample('Punch', 0.32, 8, (f) => {
      const p = Math.sin(f * Math.PI);
      return {
        hipPos: [0, 0, p * 0.04],
        rot: ensureKeys({
          2: [0.06, -0.46 * p, 0],
          7: [-0.6, 0, 0.2],
          8: [-1.3, 0, 0],
          11: [-1.72 * p, 0, -0.05],
          12: [-0.14, 0, 0],
        }),
      };
    }),
    sample('Kick', 0.38, 10, (f) => {
      const p = Math.sin(f * Math.PI);
      return {
        hipPos: [0, 0, 0],
        rot: ensureKeys({
          2: [-0.28 * p, 0.34 * p, 0],
          7: [-0.7 * p, 0, 0.25],
          11: [0.5 * p, 0, -0.25],
          18: [-1.68 * p, 0, 0],
          19: [0.16 * p, 0, 0],
        }),
      };
    }),
    sample('Danda', 0.42, 10, (f) => {
      const p = f;
      return {
        hipPos: [0, 0, 0],
        rot: ensureKeys({
          2: [(p - 0.3) * 0.52, (p - 0.5) * 1.15, 0],
          11: [-2.5 + p * 2.35, 0, -0.18],
          12: [-0.22, 0, 0],
        }),
      };
    }),
    sample('Block', 0.6, 6, () => ({
      hipPos: [0, -0.04, 0],
      rot: ensureKeys({
        2: [0.14, 0, 0],
        7: [-1.58, 0, -0.3],
        8: [-0.75, 0, 0],
        11: [-1.58, 0, 0.3],
        12: [-0.75, 0, 0],
      }),
    })),
    sample('Talk', 2.2, 14, (f, s, c) => ({
      hipPos: [s * 0.008, s * 0.006, 0],
      rot: ensureKeys({
        2: [stoop + s * 0.03, c * 0.08, s * 0.02],
        4: [-stoop * 0.5 + Math.sin(f * Math.PI * 4) * 0.05, c * 0.08, 0],
        5: [Math.sin(f * Math.PI * 4) * 0.06, s * 0.1, 0],
        7: [-0.52 - Math.max(0, s) * 0.38, 0.12, 0.22 + c * 0.08],
        8: [-0.88 - Math.abs(c) * 0.35, 0, 0],
        11: [-0.46 - Math.max(0, -s) * 0.42, -0.14, -0.22 + s * 0.08],
        12: [-0.82 - Math.abs(s) * 0.38, 0, 0],
      }),
    })),
    sample('Greet', 1.4, 12, (f) => {
      // Warm Indian Namaste / Pranam folded hands + slight respectful bow!
      const p = Math.sin(f * Math.PI);
      return {
        hipPos: [0, -0.02 * p, 0],
        rot: ensureKeys({
          2: [stoop + 0.16 * p, 0, 0],
          4: [0.1 * p, 0, 0],
          7: [-0.95 * p, -0.35 * p, 0.12],
          8: [-1.18 * p, 0, -0.45 * p],
          11: [-0.95 * p, 0.35 * p, -0.12],
          12: [-1.18 * p, 0, 0.45 * p],
        }),
      };
    }),
    sample('Farewell', 1.2, 12, (f) => {
      const env = Math.sin(f * Math.PI);
      const wave = Math.sin(f * Math.PI * 6) * 0.28 * env;
      return {
        hipPos: [0, 0, 0],
        rot: ensureKeys({
          2: [stoop, 0.06 * env, 0],
          5: [0, -0.08 * env, wave * 0.25],
          11: [-2.18 * env, 0, -0.36 * env + wave],
          12: [-0.35 * env, 0, wave * 0.5],
        }),
      };
    }),
    sample('Sit', 2.4, 10, (f, s) => ({
      hipPos: [0, -0.34, 0],
      rot: ensureKeys({
        2: [stoop + 0.06 + s * 0.015, 0, 0],
        4: [-stoop * 0.5, Math.sin(f * Math.PI * 2) * 0.08, 0],
        7: [-0.46, 0, 0.14],
        8: [-0.85, 0, 0],
        11: [-0.46, 0, -0.14],
        12: [-0.85, 0, 0],
        14: [-1.42, 0, 0.08],
        15: [1.46, 0, 0],
        16: [-0.05, 0, 0],
        18: [-1.42, 0, -0.08],
        19: [1.46, 0, 0],
        20: [-0.05, 0, 0],
      }),
    })),
    sample('Work', 1.3, 14, (f, s) => {
      // Rhythmic farming hoeing / carrying / village labor motion!
      const p = (s + 1) * 0.5;
      return {
        hipPos: [0, -0.06 * p, 0.04 * p],
        rot: ensureKeys({
          2: [stoop + 0.22 + 0.36 * p, 0, 0],
          4: [-0.18, 0, 0],
          7: [-0.7 - 0.95 * p, 0, 0.16],
          8: [-0.48 - 0.25 * (1 - p), 0, 0],
          11: [-0.7 - 0.95 * p, 0, -0.16],
          12: [-0.48 - 0.25 * (1 - p), 0, 0],
          14: [-0.22 * p, 0, 0.05],
          15: [0.36 * p, 0, 0],
          18: [-0.22 * p, 0, -0.05],
          19: [0.36 * p, 0, 0],
        }),
      };
    }),
    sample('Eat', 1.8, 12, (f) => {
      const chew = Math.sin(f * Math.PI * 6);
      const lift = Math.pow(Math.max(0, Math.sin(f * Math.PI * 2)), 1.4);
      return {
        hipPos: [0, 0, 0],
        rot: ensureKeys({
          2: [stoop + 0.05 * lift, 0, 0],
          5: [0.12 * lift + chew * 0.035, 0, 0],
          7: [-0.45, 0, 0.12],
          8: [-0.88, 0, 0],
          11: [-0.42 - 0.92 * lift, 0.25 * lift, -0.12],
          12: [-0.62 - 1.15 * lift, 0, 0.22 * lift],
        }),
      };
    }),
  ];
}

// ─────────────────────────── Khronos glTF 2.0 Binary (.glb) Writer ───────────────────────────
function writeGLB(outPath, cfg) {
  const skel = buildSkeletonDef(cfg);
  const primitives = buildCharacterPrimitives(cfg, skel);
  const anims = buildAnimations(skel, cfg.stoop ?? 0);

  // Embedded PNG textures
  const texturesPng = [
    generateFabricTexture(cfg.top, cfg.isWoman ? 'sari' : 'kurta', cfg.seed + 11, cfg.accent ?? 0xb91c1c),
    generateFabricTexture(cfg.bottom, cfg.isWoman ? 'sari' : 'twill', cfg.seed + 22, cfg.accent ?? 0xd97706),
    generateFabricTexture(cfg.skin, 'skin', cfg.seed + 33),
    generateFaceTexture(cfg),
    generateFabricTexture(cfg.hair, 'hair', cfg.seed + 44),
    generateFabricTexture(cfg.accent ?? 0xd93829, 'gamcha', cfg.seed + 55, cfg.accent ?? 0xc82b20),
    generateFabricTexture(0x3a2417, 'leather', cfg.seed + 66),
  ];

  const chunks = [];
  let offset = 0;
  const bufferViews = [];
  const accessors = [];

  function pushBytes(buf, target = undefined) {
    const pad = (4 - (buf.length % 4)) % 4;
    const bv = { buffer: 0, byteOffset: offset, byteLength: buf.length };
    if (target) bv.target = target;
    const idx = bufferViews.length;
    bufferViews.push(bv);
    chunks.push(buf);
    offset += buf.length;
    if (pad) { chunks.push(Buffer.alloc(pad)); offset += pad; }
    return idx;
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
    const idx = accessors.length;
    accessors.push(acc);
    return idx;
  }

  // Push images -> textures -> materials
  const images = texturesPng.map((png) => ({ bufferView: pushBytes(png), mimeType: 'image/png' }));
  const samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
  const textures = images.map((_, i) => ({ sampler: 0, source: i }));
  const roughnesses = [0.82, 0.86, 0.58, 0.55, 0.66, 0.85, 0.72];
  const materials = textures.map((t, i) => ({
    name: `mat_${i}`,
    pbrMetallicRoughness: {
      baseColorTexture: { index: i },
      metallicFactor: 0.0,
      roughnessFactor: roughnesses[i],
    },
    ...(i === 5 || i === 0 ? { doubleSided: true } : {}),
  }));

  // Inverse Bind Matrices (translation-only rest skeleton -> exact column-major inverse!)
  const ibm = new Float32Array(skel.defs.length * 16);
  for (let i = 0; i < skel.defs.length; i++) {
    const [gx, gy, gz] = skel.globalPos[i];
    const base = i * 16;
    ibm[base] = 1; ibm[base + 5] = 1; ibm[base + 10] = 1; ibm[base + 15] = 1;
    ibm[base + 12] = -gx; ibm[base + 13] = -gy; ibm[base + 14] = -gz;
  }
  const ibmAcc = pushAccessor(ibm, 5126, 'MAT4', skel.defs.length);

  // Build mesh primitives
  const gltfPrimitives = primitives.map((p) => {
    const m = p.mesh;
    return {
      attributes: {
        POSITION: pushAccessor(m.positions, 5126, 'VEC3', m.positions.length / 3, 34962, true),
        NORMAL: pushAccessor(m.normals, 5126, 'VEC3', m.normals.length / 3, 34962),
        TEXCOORD_0: pushAccessor(m.uvs, 5126, 'VEC2', m.uvs.length / 2, 34962),
        JOINTS_0: pushAccessor(m.joints, 5123, 'VEC4', m.joints.length / 4, 34962),
        WEIGHTS_0: pushAccessor(m.weights, 5126, 'VEC4', m.weights.length / 4, 34962),
      },
      indices: pushAccessor(m.indices, 5123, 'SCALAR', m.indices.length, 34963),
      material: p.matIdx,
    };
  });

  // Nodes: 0..21 are skeleton bones, 22 is SkinnedMesh node!
  const nodes = skel.defs.map((b) => ({ name: b.name, translation: b.t, children: [] }));
  for (let i = 0; i < skel.defs.length; i++) {
    const p = skel.defs[i].parent;
    if (p >= 0) nodes[p].children.push(i);
  }
  for (const n of nodes) if (n.children.length === 0) delete n.children;
  const meshNodeIdx = nodes.length;
  nodes.push({ name: cfg.name, mesh: 0, skin: 0 });

  // Embedded Animations
  const gltfAnims = anims.map((a) => {
    const timeAcc = pushAccessor(new Float32Array(a.times), 5126, 'SCALAR', a.times.length, undefined, true);
    const animSamplers = [];
    const channels = [];
    // Hips translation track
    const posAcc = pushAccessor(new Float32Array(a.posTrack), 5126, 'VEC3', a.times.length);
    animSamplers.push({ input: timeAcc, interpolation: 'LINEAR', output: posAcc });
    channels.push({ sampler: animSamplers.length - 1, target: { node: 1, path: 'translation' } });
    // Bone rotation tracks
    for (const [bIdx, vals] of a.rotTracks.entries()) {
      const rAcc = pushAccessor(new Float32Array(vals), 5126, 'VEC4', a.times.length);
      animSamplers.push({ input: timeAcc, interpolation: 'LINEAR', output: rAcc });
      channels.push({ sampler: animSamplers.length - 1, target: { node: bIdx, path: 'rotation' } });
    }
    return { name: a.name, samplers: animSamplers, channels };
  });

  const gltfJson = {
    asset: { version: '2.0', generator: 'Khalilpura-GLB-Builder v6.0.0' },
    scene: 0,
    scenes: [{ name: cfg.name, nodes: [0, meshNodeIdx] }],
    nodes,
    skins: [{ name: 'HumanoidSkeleton', skeleton: 0, inverseBindMatrices: ibmAcc, joints: skel.defs.map((_, i) => i) }],
    meshes: [{ name: `${cfg.name}_Mesh`, primitives: gltfPrimitives }],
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
  header.writeUInt32LE(0x46546c67, 0); // "glTF"
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);
  const jsonHdr = Buffer.alloc(8);
  jsonHdr.writeUInt32LE(jsonBuf.length, 0);
  jsonHdr.writeUInt32LE(0x4e4f534a, 4); // "JSON"
  const binHdr = Buffer.alloc(8);
  binHdr.writeUInt32LE(binBuf.length, 0);
  binHdr.writeUInt32LE(0x004e4942, 4); // "BIN\0"

  const full = Buffer.concat([header, jsonHdr, jsonBuf, binHdr, binBuf]);
  fs.writeFileSync(outPath, full);
  const triCount = primitives.reduce((s, p) => s + p.mesh.indices.length / 3, 0);
  console.log(`✓ ${path.basename(outPath)} — ${(full.length / 1024).toFixed(1)} KB | ${triCount} tris | ${skel.defs.length} bones | ${anims.length} anims`);
}

// ─────────────────────────── Build All 6 Indian Village Models ───────────────────────────
const MODELS = [
  {
    file: 'player_bachpan.glb',
    name: 'KhalilpuraChild',
    seed: 101,
    scale: 0.78,
    headH: 0.27,
    legLen: 0.74,
    torsoLen: 0.44,
    shoulderW: 0.175,
    chestW: 0.16,
    waistW: 0.14,
    hipRX: 0.145,
    skin: 0xb0754d,
    top: 0x3b86b8,
    bottom: 0x2c3b4f,
    hair: 0x1a1412,
    accent: 0x2563eb,
    shortSleeve: true,
    shorts: true,
    hasGamcha: false,
    hasMustache: false,
    beardStrength: 0,
    kurtaFlare: 1.08,
  },
  {
    file: 'player_jawani.glb',
    name: 'KhalilpuraYouth',
    seed: 202,
    scale: 1.0,
    skin: 0xa66d46,
    top: 0xe06a24,
    bottom: 0x2e4560,
    hair: 0x161110,
    accent: 0xd93829,
    hasGamcha: true,
    hasMustache: true,
    beardStrength: 0.08,
  },
  {
    file: 'player_grihastha.glb',
    name: 'KhalilpuraAdult',
    seed: 303,
    scale: 1.0,
    waistW: 0.172,
    chestW: 0.205,
    hipRX: 0.184,
    skin: 0x9b6440,
    top: 0xf1e6cb,
    bottom: 0x4b5563,
    hair: 0x221c19,
    accent: 0xb91c1c,
    hasGamcha: true,
    hasMustache: true,
    beardStrength: 0.42,
  },
  {
    file: 'player_budhapa.glb',
    name: 'KhalilpuraElder',
    seed: 404,
    scale: 0.96,
    stoop: 0.14,
    waistW: 0.168,
    skin: 0x9c6d4d,
    top: 0xf4efe0,
    bottom: 0xe4dac6,
    hair: 0xd2d6dc,
    accent: 0xd97706,
    isDhoti: true,
    hasGamcha: true,
    hasMustache: true,
    beardStrength: 0.78,
    wrinkles: true,
  },
  {
    file: 'villager_woman.glb',
    name: 'KhalilpuraWoman',
    seed: 505,
    faceSize: 256,
    scale: 0.93,
    shoulderW: 0.18,
    chestW: 0.178,
    waistW: 0.132,
    hipRX: 0.182,
    skin: 0xc29274,
    top: 0xebebeb,
    bottom: 0xebebeb,
    hair: 0x181312,
    accent: 0xf0b83a,
    isWoman: true,
    shortSleeve: true,
    hasBindi: true,
    hasMustache: false,
    beardStrength: 0,
    kurtaFlare: 1.12,
  },
  {
    file: 'villager_elder_woman.glb',
    name: 'KhalilpuraElderWoman',
    seed: 555,
    faceSize: 256,
    scale: 0.89,
    stoop: 0.12,
    shoulderW: 0.176,
    chestW: 0.182,
    waistW: 0.156,
    hipRX: 0.188,
    skin: 0xb88b6e,
    top: 0xeeeeee,
    bottom: 0xeeeeee,
    hair: 0xd0d4da,
    accent: 0xb84a3b,
    isWoman: true,
    shortSleeve: true,
    hasBindi: true,
    wrinkles: true,
    hasMustache: false,
    beardStrength: 0,
    kurtaFlare: 1.14,
  },
  {
    file: 'villager_farmer.glb',
    name: 'KhalilpuraFarmer',
    seed: 606,
    faceSize: 256,
    scale: 0.98,
    shoulderW: 0.212,
    chestW: 0.206,
    skin: 0xb58565,
    top: 0xeeeeee,
    bottom: 0xe6e0d4,
    hair: 0x1f1916,
    accent: 0xd64836,
    isDhoti: true,
    hasPagri: true,
    hasGamcha: true,
    hasMustache: true,
    beardStrength: 0.35,
  },
  {
    file: 'villager_worker.glb',
    name: 'KhalilpuraWorker',
    seed: 707,
    faceSize: 256,
    scale: 0.99,
    shoulderW: 0.214,
    chestW: 0.208,
    waistW: 0.162,
    skin: 0xb28264,
    top: 0xededed,
    bottom: 0xe2e2e2,
    hair: 0x1a1512,
    accent: 0xcf3e2d,
    shortSleeve: true,
    hasGamcha: true,
    hasMustache: true,
    beardStrength: 0.22,
  },
];

for (const cfg of MODELS) {
  writeGLB(path.join(OUT_DIR, cfg.file), cfg);
}
