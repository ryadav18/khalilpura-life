#!/usr/bin/env node
/**
 * Khalilpura: Zindagi — Phase 7 Optimized Village Vehicle GLB Generator
 * Generates 6 Khronos glTF 2.0 binary (.glb) models under public/models/:
 *   1. vehicle_cycle.glb   (Hero Cycle — diamond frame, basket, carrier, pedals, spoked wheels)
 *   2. vehicle_bike.glb    (Splendor Motorcycle — sculpted tank, cowls, exhaust, twin shocks, mirrors)
 *   3. vehicle_auto.glb    (BR-56 Auto-Rickshaw / Tempo — curved nose, arched canopy, windshield, rear bench)
 *   4. vehicle_tractor.glb (Kisan Tractor — long bonnet, grille, big lugged rear wheels, exhaust stack, fenders)
 *   5. vehicle_car.glb     (Maruti Village Car — compact sedan/hatch, sloped hood, cabin glass, bumpers, rails)
 *   6. vehicle_pickup.glb  (Chhota Hathi / Goods Pickup — cab-over truck, slatted cargo bed, grain sacks)
 *
 * Hierarchy conventions (shared with src/game/vehicleModelLoader.ts):
 *   - Vehicle faces +Z forward, ground at Y = 0
 *   - Steering pivots named `steer_pivot` (or `steer_pivot_l`, `steer_pivot_r`)
 *   - Spinning wheels named `wheel_f`, `wheel_r`, `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`
 *   - Cycle crankset named `pedals`
 *   - Paintable material named `mat_paint` (white base PBR texture, tinted live in Three.js!)
 *   - Emissive lens/tail materials named `mat_headlight` and `mat_taillight`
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

function makeTexture(style, baseRgb, seed = 101) {
  const w = 64, h = 64;
  const buf = Buffer.alloc(w * h * 4);
  const rng = makeRng(seed);
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      let r = baseRgb[0], g = baseRgb[1], b = baseRgb[2], a = 255;
      if (style === 'tire') {
        const tread = (Math.sin(u * Math.PI * 16) > 0.35 ? -10 : 5) + (Math.sin((u + v) * Math.PI * 20) > 0.4 ? -8 : 0);
        const n = (rng() - 0.5) * 8 + tread;
        r += n; g += n; b += n;
      } else if (style === 'paint') {
        // Neutral glossy white with subtle metallic flake so Three.js material.color tints accurately
        const flake = (rng() - 0.5) * 9 + Math.sin(v * Math.PI * 2) * 4;
        r = 246 + flake; g = 246 + flake; b = 246 + flake;
      } else if (style === 'chrome') {
        const streak = Math.sin(v * Math.PI * 10) * 14 + (rng() - 0.5) * 8;
        r += streak; g += streak; b += streak;
      } else if (style === 'seat') {
        const grain = Math.sin(u * 40) * Math.sin(v * 40) * 5 + (rng() - 0.5) * 12;
        r += grain; g += grain * 0.9; b += grain * 0.85;
      } else if (style === 'wood') {
        const plank = Math.floor(v * 6) % 2 === 0 ? 6 : -6;
        const seam = Math.abs((v * 6) - Math.round(v * 6)) < 0.05 ? -36 : 0;
        const grain = Math.sin(u * 14 + Math.sin(v * 18) * 1.4) * 10 + (rng() - 0.5) * 10;
        r += plank + seam + grain; g += plank + seam + grain * 0.85; b += plank + seam + grain * 0.65;
      } else if (style === 'canopy') {
        const weave = ((x + y) % 2 === 0 ? 5 : -5) + (rng() - 0.5) * 10;
        const seam = Math.abs(u - 0.5) < 0.025 ? -18 : 0;
        r += weave + seam; g += weave + seam; b += weave + seam;
      } else if (style === 'sacks') {
        const jute = (Math.sin(u * 50) * 6 + Math.sin(v * 50) * 6) + (rng() - 0.5) * 12;
        const stripe = Math.abs(u - 0.5) < 0.08 ? 1 : 0;
        r += jute + stripe * 28; g += jute - stripe * 34; b += jute - stripe * 38;
      } else if (style === 'grille') {
        const bar = Math.sin(v * Math.PI * 16) > 0.0 ? 22 : -45;
        r += bar; g += bar; b += bar;
      } else if (style === 'glass') {
        const sheen = Math.max(0, 1 - Math.abs(u + v - 0.9) * 3.5) * 40;
        r += sheen; g += sheen; b += sheen * 1.05;
        a = 175;
      } else {
        const n = (rng() - 0.5) * 8;
        r += n; g += n; b += n;
      }
      const idx = (y * w + x) * 4;
      buf[idx] = clamp255(r);
      buf[idx + 1] = clamp255(g);
      buf[idx + 2] = clamp255(b);
      buf[idx + 3] = clamp255(a);
    }
  }
  return encodePNG(w, h, buf);
}

// Shared PBR materials catalog (same order in every GLB so indexing is clean)
const MAT_DEFS = [
  { name: 'mat_paint',     style: 'paint',  rgb: [248, 248, 248], metal: 0.42, rough: 0.28 },
  { name: 'mat_tire',      style: 'tire',   rgb: [32, 32, 36],    metal: 0.05, rough: 0.92 },
  { name: 'mat_chrome',    style: 'chrome', rgb: [215, 222, 232], metal: 0.92, rough: 0.18 },
  { name: 'mat_metal',     style: 'solid',  rgb: [38, 42, 48],    metal: 0.55, rough: 0.44 },
  { name: 'mat_seat',      style: 'seat',   rgb: [46, 36, 30],    metal: 0.04, rough: 0.80 },
  { name: 'mat_glass',     style: 'glass',  rgb: [158, 205, 228], metal: 0.35, rough: 0.08, alpha: true },
  { name: 'mat_headlight', style: 'solid',  rgb: [255, 248, 210], metal: 0.05, rough: 0.12, emissive: [0.95, 0.88, 0.58] },
  { name: 'mat_taillight', style: 'solid',  rgb: [218, 36, 36],   metal: 0.05, rough: 0.20, emissive: [0.55, 0.06, 0.06] },
  { name: 'mat_accent',    style: 'solid',  rgb: [244, 196, 12],  metal: 0.18, rough: 0.36 },
  { name: 'mat_canopy',    style: 'canopy', rgb: [248, 216, 62],  metal: 0.02, rough: 0.84 },
  { name: 'mat_wood',      style: 'wood',   rgb: [158, 112, 66],  metal: 0.02, rough: 0.86 },
  { name: 'mat_sacks',     style: 'sacks',  rgb: [188, 158, 112], metal: 0.02, rough: 0.94 },
  { name: 'mat_grille',    style: 'grille', rgb: [110, 116, 126], metal: 0.65, rough: 0.38 },
];
const MAT_IDX = Object.fromEntries(MAT_DEFS.map((m, i) => [m.name.replace('mat_', ''), i]));
const MAT_PNGS = MAT_DEFS.map((m, i) => makeTexture(m.style, m.rgb, 200 + i * 37));

// ─────────────────────────── Geometry Helpers ───────────────────────────
function createMeshBuilder() {
  const byMat = new Map(); // matIdx -> { pos, norm, uv, idx }
  function bucket(matIdx) {
    if (!byMat.has(matIdx)) byMat.set(matIdx, { pos: [], norm: [], uv: [], idx: [] });
    return byMat.get(matIdx);
  }
  function pushQuad(b, p0, p1, p2, p3, n, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    const base = b.pos.length / 3;
    b.pos.push(...p0, ...p1, ...p2, ...p3);
    b.norm.push(...n, ...n, ...n, ...n);
    b.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  function addBox(mat, cx, cy, cz, w, h, d, rx = 0, ry = 0, rz = 0) {
    const b = bucket(MAT_IDX[mat]);
    const hw = w / 2, hh = h / 2, hd = d / 2;
    const xf = (x, y, z) => {
      // rotate XYZ then translate
      let y1 = y * Math.cos(rx) - z * Math.sin(rx);
      let z1 = y * Math.sin(rx) + z * Math.cos(rx);
      let x2 = x * Math.cos(ry) + z1 * Math.sin(ry);
      let z2 = -x * Math.sin(ry) + z1 * Math.cos(ry);
      let x3 = x2 * Math.cos(rz) - y1 * Math.sin(rz);
      let y3 = x2 * Math.sin(rz) + y1 * Math.cos(rz);
      return [x3 + cx, y3 + cy, z2 + cz];
    };
    const nf = (nx, ny, nz) => {
      const p = xf(nx, ny, nz);
      const q = [p[0] - cx, p[1] - cy, p[2] - cz];
      const l = Math.hypot(q[0], q[1], q[2]) || 1;
      return [q[0] / l, q[1] / l, q[2] / l];
    };
    const v = [
      xf(-hw, -hh, -hd), xf(hw, -hh, -hd), xf(hw, hh, -hd), xf(-hw, hh, -hd),
      xf(-hw, -hh, hd),  xf(hw, -hh, hd),  xf(hw, hh, hd),  xf(-hw, hh, hd),
    ];
    pushQuad(b, v[4], v[5], v[6], v[7], nf(0, 0, 1));  // +Z
    pushQuad(b, v[1], v[0], v[3], v[2], nf(0, 0, -1)); // -Z
    pushQuad(b, v[5], v[1], v[2], v[6], nf(1, 0, 0));  // +X
    pushQuad(b, v[0], v[4], v[7], v[3], nf(-1, 0, 0)); // -X
    pushQuad(b, v[7], v[6], v[2], v[3], nf(0, 1, 0));  // +Y
    pushQuad(b, v[0], v[1], v[5], v[4], nf(0, -1, 0)); // -Y
  }
  function addCyl(mat, cx, cy, cz, rTop, rBot, h, segs = 12, axis = 'y', rx = 0, ry = 0, rz = 0) {
    const b = bucket(MAT_IDX[mat]);
    const hh = h / 2;
    const xf = (x, y, z) => {
      let ax = x, ay = y, az = z;
      if (axis === 'x') { [ax, ay] = [y, -x]; }
      else if (axis === 'z') { [ay, az] = [-z, y]; }
      let y1 = ay * Math.cos(rx) - az * Math.sin(rx);
      let z1 = ay * Math.sin(rx) + az * Math.cos(rx);
      let x2 = ax * Math.cos(ry) + z1 * Math.sin(ry);
      let z2 = -ax * Math.sin(ry) + z1 * Math.cos(ry);
      let x3 = x2 * Math.cos(rz) - y1 * Math.sin(rz);
      let y3 = x2 * Math.sin(rz) + y1 * Math.cos(rz);
      return [x3 + cx, y3 + cy, z2 + cz];
    };
    const nf = (x, y, z) => {
      const p = xf(x, y, z);
      const q = [p[0] - cx, p[1] - cy, p[2] - cz];
      const l = Math.hypot(q[0], q[1], q[2]) || 1;
      return [q[0] / l, q[1] / l, q[2] / l];
    };
    const base = b.pos.length / 3;
    for (let i = 0; i <= segs; i++) {
      const th = (i / segs) * Math.PI * 2;
      const cs = Math.cos(th), sn = Math.sin(th);
      const pB = xf(cs * rBot, -hh, sn * rBot);
      const pT = xf(cs * rTop, hh, sn * rTop);
      const n = nf(cs, (rBot - rTop) / (h || 1) * 0.4, sn);
      b.pos.push(...pB, ...pT);
      b.norm.push(...n, ...n);
      b.uv.push(i / segs, 0, i / segs, 1);
    }
    for (let i = 0; i < segs; i++) {
      const a = base + i * 2, c = a + 1, d = a + 2, e = a + 3;
      b.idx.push(a, c, d, c, e, d);
    }
    // End caps
    const topC = b.pos.length / 3;
    b.pos.push(...xf(0, hh, 0));
    b.norm.push(...nf(0, 1, 0));
    b.uv.push(0.5, 0.5);
    for (let i = 0; i < segs; i++) {
      const th = (i / segs) * Math.PI * 2;
      b.pos.push(...xf(Math.cos(th) * rTop, hh, Math.sin(th) * rTop));
      b.norm.push(...nf(0, 1, 0));
      b.uv.push(0.5 + Math.cos(th) * 0.45, 0.5 + Math.sin(th) * 0.45);
    }
    for (let i = 0; i < segs; i++) {
      b.idx.push(topC, topC + 1 + ((i + 1) % segs), topC + 1 + i);
    }
    const botC = b.pos.length / 3;
    b.pos.push(...xf(0, -hh, 0));
    b.norm.push(...nf(0, -1, 0));
    b.uv.push(0.5, 0.5);
    for (let i = 0; i < segs; i++) {
      const th = (i / segs) * Math.PI * 2;
      b.pos.push(...xf(Math.cos(th) * rBot, -hh, Math.sin(th) * rBot));
      b.norm.push(...nf(0, -1, 0));
      b.uv.push(0.5 + Math.cos(th) * 0.45, 0.5 + Math.sin(th) * 0.45);
    }
    for (let i = 0; i < segs; i++) {
      b.idx.push(botC, botC + 1 + i, botC + 1 + ((i + 1) % segs));
    }
  }
  function addTorusWheel(mat, majorR, tubeR, segs = 16, tubeSegs = 8) {
    // Tire sits in YZ plane (rolls around X axis)
    const b = bucket(MAT_IDX[mat]);
    const base = b.pos.length / 3;
    for (let i = 0; i <= segs; i++) {
      const u = (i / segs) * Math.PI * 2;
      const cu = Math.cos(u), su = Math.sin(u);
      for (let j = 0; j <= tubeSegs; j++) {
        const v = (j / tubeSegs) * Math.PI * 2;
        const cv = Math.cos(v), sv = Math.sin(v);
        const rr = majorR + tubeR * cv;
        b.pos.push(tubeR * sv, rr * su, rr * cu);
        b.norm.push(sv, cv * su, cv * cu);
        b.uv.push(i / segs, j / tubeSegs);
      }
    }
    const stride = tubeSegs + 1;
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < tubeSegs; j++) {
        const a = base + i * stride + j;
        const c = a + stride;
        b.idx.push(a, a + 1, c, a + 1, c + 1, c);
      }
    }
  }
  function addArcMudguard(mat, radius, tubeR, arc = Math.PI * 0.78, startAng = 0.35, cx = 0, cy = 0, cz = 0, segs = 10) {
    const b = bucket(MAT_IDX[mat]);
    const ring = 6;
    const base = b.pos.length / 3;
    for (let i = 0; i <= segs; i++) {
      const th = startAng + (i / segs) * arc;
      const ct = Math.cos(th), st = Math.sin(th);
      for (let j = 0; j <= ring; j++) {
        const ph = (j / ring) * Math.PI * 2;
        const cp = Math.cos(ph), sp = Math.sin(ph);
        const r = radius + tubeR * 0.5 * cp;
        b.pos.push(cx + tubeR * sp * 1.4, cy + r * st, cz + r * ct);
        b.norm.push(sp, cp * st, cp * ct);
        b.uv.push(i / segs, j / ring);
      }
    }
    const stride = ring + 1;
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < ring; j++) {
        const a = base + i * stride + j;
        const c = a + stride;
        b.idx.push(a, a + 1, c, a + 1, c + 1, c);
      }
    }
  }
  function buildPrimitives() {
    const out = [];
    for (const [matIdx, d] of byMat.entries()) {
      if (d.idx.length === 0) continue;
      out.push({
        matIdx,
        positions: new Float32Array(d.pos),
        normals: new Float32Array(d.norm),
        uvs: new Float32Array(d.uv),
        indices: new Uint16Array(d.idx),
      });
    }
    return out;
  }
  return { addBox, addCyl, addTorusWheel, addArcMudguard, buildPrimitives };
}

function buildWheelMesh(radius, width, rimMat = 'chrome', spokes = 5, tireStyle = 'torus') {
  const m = createMeshBuilder();
  if (tireStyle === 'torus') {
    const tubeR = Math.max(0.035, width * 0.42);
    m.addTorusWheel('tire', Math.max(0.08, radius - tubeR), tubeR, 18, 8);
  } else {
    // Deep lugged cylinder tire for tractor/pickup/auto
    m.addCyl('tire', 0, 0, 0, radius, radius, width, 16, 'x');
    const lugs = radius > 0.55 ? 12 : 8;
    for (let i = 0; i < lugs; i++) {
      const a = (i / lugs) * Math.PI * 2;
      m.addBox('tire', 0, Math.sin(a) * radius, Math.cos(a) * radius, width * 0.96, 0.045, 0.06, -a, 0, 0);
    }
  }
  m.addCyl(rimMat, 0, 0, 0, radius * 0.52, radius * 0.52, width * 0.56, 12, 'x');
  m.addCyl('metal', 0, 0, 0, radius * 0.22, radius * 0.22, width * 0.72, 10, 'x');
  for (let i = 0; i < spokes; i++) {
    const ang = (i / spokes) * Math.PI;
    m.addBox(rimMat, 0, 0, 0, width * 0.24, radius * 1.28, Math.max(0.02, radius * 0.08), ang, 0, 0);
  }
  return m;
}

// ─────────────────────────── GLB Node-Hierarchy Packager ───────────────────────────
function writeVehicleGLB(file, sceneName, nodesSpec) {
  // nodesSpec: [{ name, t: [x,y,z], parent: -1|idx, meshBuilder? }]
  const chunks = [];
  const bufferViews = [];
  const accessors = [];
  let offset = 0;

  function pushBytes(buf, target) {
    const pad = (4 - (buf.length % 4)) % 4;
    const padded = pad ? Buffer.concat([buf, Buffer.alloc(pad)]) : buf;
    const bvIdx = bufferViews.length;
    const bv = { buffer: 0, byteOffset: offset, byteLength: buf.length };
    if (target) bv.target = target;
    bufferViews.push(bv);
    chunks.push(padded);
    offset += padded.length;
    return bvIdx;
  }
  function pushAccessor(typed, compType, type, count, target, minMax = false) {
    const buf = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
    const acc = { bufferView: pushBytes(buf, target), componentType: compType, count, type };
    if (minMax) {
      const nc = type === 'VEC3' ? 3 : 1;
      const mn = new Array(nc).fill(Infinity);
      const mx = new Array(nc).fill(-Infinity);
      for (let i = 0; i < count; i++) {
        for (let k = 0; k < nc; k++) {
          const val = typed[i * nc + k];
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

  const images = MAT_PNGS.map((png) => ({ bufferView: pushBytes(png), mimeType: 'image/png' }));
  const samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
  const textures = images.map((_, i) => ({ sampler: 0, source: i }));
  const materials = MAT_DEFS.map((m, i) => {
    const mat = {
      name: m.name,
      pbrMetallicRoughness: {
        baseColorTexture: { index: i },
        metallicFactor: m.metal,
        roughnessFactor: m.rough,
      },
    };
    if (m.alpha) mat.alphaMode = 'BLEND';
    if (m.emissive) mat.emissiveFactor = m.emissive;
    return mat;
  });

  const meshes = [];
  const gltfNodes = nodesSpec.map((ns) => {
    const node = { name: ns.name, translation: ns.t || [0, 0, 0], children: [] };
    if (ns.meshBuilder) {
      const prims = ns.meshBuilder.buildPrimitives();
      if (prims.length > 0) {
        const meshIdx = meshes.length;
        meshes.push({
          name: `${ns.name}_mesh`,
          primitives: prims.map((p) => ({
            attributes: {
              POSITION: pushAccessor(p.positions, 5126, 'VEC3', p.positions.length / 3, 34962, true),
              NORMAL: pushAccessor(p.normals, 5126, 'VEC3', p.normals.length / 3, 34962),
              TEXCOORD_0: pushAccessor(p.uvs, 5126, 'VEC2', p.uvs.length / 2, 34962),
            },
            indices: pushAccessor(p.indices, 5123, 'SCALAR', p.indices.length, 34963),
            material: p.matIdx,
          })),
        });
        node.mesh = meshIdx;
      }
    }
    return node;
  });

  const rootNodes = [];
  for (let i = 0; i < nodesSpec.length; i++) {
    const p = nodesSpec[i].parent ?? -1;
    if (p >= 0) gltfNodes[p].children.push(i);
    else rootNodes.push(i);
  }
  for (const n of gltfNodes) if (n.children.length === 0) delete n.children;

  const gltfJson = {
    asset: { version: '2.0', generator: 'Khalilpura-Vehicle-GLB-Builder v1.0' },
    scene: 0,
    scenes: [{ name: sceneName, nodes: rootNodes }],
    nodes: gltfNodes,
    meshes,
    materials,
    textures,
    samplers,
    images,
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
  fs.writeFileSync(path.join(OUT_DIR, file), full);

  let tris = 0;
  for (const ns of nodesSpec) {
    if (!ns.meshBuilder) continue;
    for (const p of ns.meshBuilder.buildPrimitives()) tris += p.indices.length / 3;
  }
  console.log(`✓ ${file} — ${(full.length / 1024).toFixed(1)} KB | ${tris} tris | ${gltfNodes.length} nodes`);
}

// ─────────────────────────── 1. Hero Cycle ───────────────────────────
function buildCycle() {
  const body = createMeshBuilder();
  // Classic diamond steel frame
  body.addCyl('paint', 0, 0.88, 0.06, 0.022, 0.022, 0.86, 8, 'z');
  body.addCyl('paint', 0, 0.64, 0.14, 0.024, 0.024, 0.86, 8, 'y', -0.78);
  body.addCyl('paint', 0, 0.72, -0.26, 0.022, 0.022, 0.72, 8, 'y', 0.24);
  // Chain stays & seat stays
  for (const sx of [-0.07, 0.07]) {
    body.addCyl('paint', sx, 0.42, -0.39, 0.015, 0.015, 0.56, 6, 'z');
    body.addCyl('paint', sx, 0.64, -0.45, 0.014, 0.014, 0.56, 6, 'y', 0.56);
  }
  body.addBox('metal', 0.075, 0.44, -0.36, 0.03, 0.16, 0.52); // chain guard
  // Leather sprung saddle
  body.addCyl('chrome', 0, 1.01, -0.32, 0.018, 0.018, 0.16, 6);
  body.addBox('seat', 0, 1.09, -0.34, 0.20, 0.065, 0.28);
  // Rear steel carrier rack + mudguard
  body.addBox('chrome', 0, 0.84, -0.62, 0.24, 0.035, 0.52);
  for (const sx of [-0.1, 0.1]) body.addCyl('chrome', sx, 0.62, -0.62, 0.012, 0.012, 0.48, 6);
  body.addArcMudguard('metal', 0.415, 0.03, Math.PI * 0.82, 0.35, 0, 0.39, -0.62);
  body.addBox('taillight', 0, 0.82, -0.88, 0.08, 0.055, 0.04);

  const steer = createMeshBuilder();
  // Head tube + dual fork legs (local to steer_pivot at (0, 0.82, 0.48))
  steer.addCyl('paint', 0, 0.12, 0.0, 0.028, 0.028, 0.26, 8, 'y', -0.18);
  for (const sx of [-0.075, 0.075]) {
    steer.addCyl('paint', sx, -0.20, 0.08, 0.016, 0.019, 0.52, 6, 'y', -0.24);
  }
  steer.addArcMudguard('metal', 0.415, 0.03, Math.PI * 0.72, 0.5, 0, -0.43, 0.14);
  // Handlebar & grips + brass bell + front wire basket
  steer.addCyl('chrome', 0, 0.32, -0.02, 0.018, 0.018, 0.66, 8, 'x');
  for (const sx of [-0.33, 0.33]) steer.addCyl('seat', sx, 0.32, -0.02, 0.025, 0.025, 0.12, 8, 'x');
  steer.addCyl('accent', 0.16, 0.36, -0.02, 0.032, 0.032, 0.03, 10); // bell
  steer.addBox('chrome', 0, 0.19, 0.20, 0.34, 0.22, 0.25); // basket frame
  steer.addCyl('chrome', 0, 0.14, 0.30, 0.085, 0.075, 0.09, 10, 'z');
  steer.addCyl('headlight', 0, 0.14, 0.35, 0.068, 0.068, 0.02, 10, 'z');

  const pedals = createMeshBuilder();
  pedals.addCyl('chrome', 0, 0, 0, 0.095, 0.095, 0.03, 12, 'x'); // chainring
  pedals.addBox('chrome', 0.10, 0.09, 0, 0.025, 0.18, 0.03);
  pedals.addBox('seat', 0.16, 0.17, 0, 0.09, 0.03, 0.07);
  pedals.addBox('chrome', -0.10, -0.09, 0, 0.025, 0.18, 0.03);
  pedals.addBox('seat', -0.16, -0.17, 0, 0.09, 0.03, 0.07);

  writeVehicleGLB('vehicle_cycle.glb', 'HeroCycle', [
    { name: 'body', t: [0, 0, 0], parent: -1, meshBuilder: body },
    { name: 'steer_pivot', t: [0, 0.82, 0.48], parent: 0, meshBuilder: steer },
    { name: 'wheel_f', t: [0, -0.43, 0.14], parent: 1, meshBuilder: buildWheelMesh(0.39, 0.075, 'chrome', 6) },
    { name: 'wheel_r', t: [0, 0.39, -0.62], parent: 0, meshBuilder: buildWheelMesh(0.39, 0.075, 'chrome', 6) },
    { name: 'pedals', t: [0, 0.42, -0.12], parent: 0, meshBuilder: pedals },
  ]);
}

// ─────────────────────────── 2. Splendor Bike ───────────────────────────
function buildBike() {
  const body = createMeshBuilder();
  // Frame, sculpted tank, side cowls, ribbed engine block
  body.addBox('paint', 0, 0.94, 0.18, 0.36, 0.25, 0.62); // fuel tank
  body.addCyl('paint', 0, 0.96, 0.22, 0.16, 0.18, 0.56, 10, 'z');
  body.addBox('metal', 0, 0.72, -0.06, 0.34, 0.24, 0.56); // side cowls
  body.addBox('chrome', 0, 0.48, 0.06, 0.30, 0.34, 0.48); // engine crankcase
  for (let i = 0; i < 4; i++) body.addBox('metal', 0, 0.56 + i * 0.04, 0.16, 0.32, 0.018, 0.24); // cooling fins
  // Long stitched motorcycle seat + grab rail
  body.addBox('seat', 0, 0.83, -0.44, 0.30, 0.13, 0.88);
  body.addBox('paint', 0, 0.80, -0.78, 0.28, 0.12, 0.32); // tail fairing
  body.addCyl('chrome', 0, 0.92, -0.92, 0.018, 0.018, 0.30, 8, 'x');
  // Dual rear chrome shocks & exhaust pipe with heat shield
  for (const sx of [-0.14, 0.14]) {
    body.addCyl('chrome', sx, 0.56, -0.66, 0.026, 0.026, 0.46, 8, 'y', 0.34);
  }
  body.addCyl('chrome', 0.22, 0.38, -0.46, 0.048, 0.056, 1.06, 10, 'z', -0.06);
  body.addBox('metal', 0.27, 0.40, -0.46, 0.02, 0.075, 0.46); // heat shield
  body.addBox('taillight', 0, 0.83, -0.97, 0.17, 0.09, 0.07);
  body.addBox('accent', 0, 0.65, -0.98, 0.36, 0.11, 0.02); // plate backing
  // Center stand / footrest pegs
  for (const sx of [-0.24, 0.24]) body.addCyl('metal', sx, 0.42, -0.10, 0.02, 0.02, 0.16, 6, 'x');

  const steer = createMeshBuilder();
  for (const sx of [-0.11, 0.11]) {
    steer.addCyl('chrome', sx, -0.14, 0.08, 0.026, 0.028, 0.74, 8, 'y', -0.22);
  }
  steer.addBox('paint', 0, 0.24, 0.08, 0.34, 0.34, 0.26, -0.22); // visor cowl
  steer.addCyl('glass', 0, 0.38, 0.04, 0.14, 0.14, 0.10, 8, 'z', -0.35);
  steer.addCyl('chrome', 0, 0.18, 0.20, 0.12, 0.11, 0.08, 12, 'z');
  steer.addCyl('headlight', 0, 0.18, 0.25, 0.10, 0.10, 0.025, 12, 'z');
  steer.addCyl('chrome', 0, 0.36, -0.02, 0.022, 0.022, 0.78, 8, 'x'); // handlebar
  for (const sx of [-0.36, 0.36]) {
    steer.addCyl('seat', sx, 0.36, -0.02, 0.028, 0.028, 0.14, 8, 'x');
    steer.addCyl('chrome', sx * 0.95, 0.48, -0.02, 0.01, 0.01, 0.20, 6, 'y', 0, 0, sx < 0 ? 0.3 : -0.3);
    steer.addBox('metal', sx * 1.12, 0.56, -0.02, 0.11, 0.07, 0.025); // mirror
  }
  steer.addBox('paint', 0, -0.10, 0.20, 0.19, 0.06, 0.44); // front mudguard

  writeVehicleGLB('vehicle_bike.glb', 'SplendorBike', [
    { name: 'body', t: [0, 0, 0], parent: -1, meshBuilder: body },
    { name: 'steer_pivot', t: [0, 0.84, 0.56], parent: 0, meshBuilder: steer },
    { name: 'wheel_f', t: [0, -0.47, 0.20], parent: 1, meshBuilder: buildWheelMesh(0.37, 0.14, 'chrome', 5) },
    { name: 'wheel_r', t: [0, 0.37, -0.72], parent: 0, meshBuilder: buildWheelMesh(0.37, 0.16, 'chrome', 5) },
  ]);
}

// ─────────────────────────── 3. Auto-Rickshaw (Tempo) ───────────────────────────
function buildAuto() {
  const body = createMeshBuilder();
  body.addBox('paint', 0, 0.68, -0.02, 1.56, 0.72, 2.72);
  body.addBox('accent', 0, 0.86, -0.02, 1.60, 0.14, 2.74); // Bihar yellow beltline
  body.addBox('paint', 0, 0.72, 1.28, 1.18, 0.70, 0.56); // front nose apron
  body.addBox('metal', 0, 0.38, 1.58, 1.24, 0.11, 0.14); // front bumper
  body.addBox('metal', 0, 0.38, -1.42, 1.58, 0.11, 0.12); // rear bumper
  // Driver seat + rear passenger bench
  body.addBox('seat', 0, 0.88, 0.34, 0.56, 0.16, 0.44);
  body.addBox('seat', 0, 1.12, 0.14, 0.54, 0.42, 0.08);
  body.addBox('seat', 0, 0.94, -0.82, 1.38, 0.22, 0.58);
  body.addBox('seat', 0, 1.26, -1.16, 1.38, 0.52, 0.10);
  // Windshield glass + frame
  body.addBox('glass', 0, 1.56, 1.06, 1.36, 0.76, 0.05, -0.14);
  body.addBox('metal', 0, 1.94, 1.00, 1.44, 0.07, 0.08);
  // Arched yellow canopy roof + vertical pillars
  body.addBox('canopy', 0, 2.08, -0.16, 1.58, 0.18, 2.40);
  body.addBox('canopy', 0, 2.18, -0.16, 1.28, 0.12, 2.26);
  for (const px of [-0.72, 0.72]) {
    for (const pz of [0.94, -0.16, -1.24]) {
      body.addCyl('metal', px, 1.58, pz, 0.035, 0.035, 1.16, 6);
    }
  }
  // Headlight, taillights & spare wheel
  body.addCyl('chrome', 0, 0.84, 1.56, 0.14, 0.13, 0.10, 12, 'z');
  body.addCyl('headlight', 0, 0.84, 1.62, 0.11, 0.11, 0.03, 12, 'z');
  for (const sx of [-0.56, 0.56]) {
    body.addBox('taillight', sx, 0.66, -1.40, 0.24, 0.11, 0.07);
    body.addBox('accent', sx, 0.52, -1.40, 0.14, 0.08, 0.06); // indicators
  }
  body.addCyl('tire', 0, 0.78, -1.44, 0.28, 0.28, 0.14, 12, 'z');
  body.addBox('accent', 0, 0.46, 1.58, 0.42, 0.12, 0.02); // front plate
  body.addBox('accent', 0, 0.46, -1.41, 0.44, 0.12, 0.02);

  const steer = createMeshBuilder();
  steer.addCyl('metal', 0, 0.14, -0.12, 0.032, 0.036, 0.56, 8, 'y', 0.2);
  steer.addCyl('chrome', 0, 0.40, -0.22, 0.022, 0.022, 0.68, 8, 'x');
  steer.addCyl('metal', 0, -0.22, 0.06, 0.055, 0.055, 0.54, 8, 'y');

  writeVehicleGLB('vehicle_auto.glb', 'BiharAutoRickshaw', [
    { name: 'body', t: [0, 0, 0], parent: -1, meshBuilder: body },
    { name: 'steer_pivot', t: [0, 0.88, 1.12], parent: 0, meshBuilder: steer },
    { name: 'wheel_f', t: [0, -0.58, 0.06], parent: 1, meshBuilder: buildWheelMesh(0.30, 0.16, 'chrome', 4, 'lug') },
    { name: 'wheel_rl', t: [-0.78, 0.30, -0.92], parent: 0, meshBuilder: buildWheelMesh(0.30, 0.17, 'chrome', 4, 'lug') },
    { name: 'wheel_rr', t: [0.78, 0.30, -0.92], parent: 0, meshBuilder: buildWheelMesh(0.30, 0.17, 'chrome', 4, 'lug') },
  ]);
}

// ─────────────────────────── 4. Kisan Tractor ───────────────────────────
function buildTractor() {
  const body = createMeshBuilder();
  // Heavy chassis, engine block & sculpted bonnet
  body.addBox('metal', 0, 0.72, 0.38, 0.92, 0.62, 1.65);
  body.addBox('paint', 0, 1.18, 0.58, 1.10, 0.82, 2.02);
  body.addBox('grille', 0, 1.16, 1.60, 0.94, 0.64, 0.10);
  for (const sx of [-0.46, 0.46]) {
    body.addCyl('chrome', sx, 1.24, 1.62, 0.12, 0.11, 0.10, 10, 'z');
    body.addCyl('headlight', sx, 1.24, 1.68, 0.095, 0.095, 0.025, 10, 'z');
  }
  // Cab base + wide flared rear mudguard fenders
  body.addBox('paint', 0, 1.12, -0.82, 1.44, 0.56, 1.18);
  for (const sx of [-0.96, 0.96]) {
    body.addBox('paint', sx, 1.64, -0.78, 0.48, 0.16, 1.38);
    body.addBox('paint', sx, 1.42, -1.36, 0.48, 0.42, 0.14);
  }
  // Vertical exhaust muffler + rain flap
  body.addCyl('metal', 0.46, 2.04, 0.98, 0.055, 0.068, 1.36, 8);
  body.addBox('chrome', 0.46, 2.74, 0.98, 0.15, 0.06, 0.15);
  // Operator sprung seat & steering column/wheel
  body.addBox('seat', 0, 1.62, -0.78, 0.58, 0.18, 0.56);
  body.addBox('seat', 0, 1.88, -1.04, 0.54, 0.40, 0.10);
  body.addCyl('metal', 0, 1.76, -0.18, 0.042, 0.046, 0.78, 8, 'y', 0.50);
  body.addCyl('metal', 0, 2.06, -0.36, 0.25, 0.25, 0.04, 12, 'y', 0.95);
  // Taillights & heavy front axle beam + rear hitch
  for (const sx of [-0.92, 0.92]) body.addBox('taillight', sx, 1.64, -1.48, 0.24, 0.12, 0.08);
  body.addBox('metal', 0, 0.44, 1.28, 1.44, 0.14, 0.16);
  body.addBox('metal', 0, 0.62, -1.52, 0.46, 0.12, 0.34); // trailer hitch
  body.addBox('accent', 0, 1.0, -1.45, 0.48, 0.14, 0.02);

  writeVehicleGLB('vehicle_tractor.glb', 'KisanTractor', [
    { name: 'body', t: [0, 0, 0], parent: -1, meshBuilder: body },
    { name: 'steer_pivot_l', t: [-0.76, 0.44, 1.28], parent: 0 },
    { name: 'wheel_fl', t: [0, 0, 0], parent: 1, meshBuilder: buildWheelMesh(0.44, 0.26, 'accent', 5, 'lug') },
    { name: 'steer_pivot_r', t: [0.76, 0.44, 1.28], parent: 0 },
    { name: 'wheel_fr', t: [0, 0, 0], parent: 3, meshBuilder: buildWheelMesh(0.44, 0.26, 'accent', 5, 'lug') },
    { name: 'wheel_rl', t: [-0.98, 0.78, -0.78], parent: 0, meshBuilder: buildWheelMesh(0.78, 0.44, 'accent', 6, 'lug') },
    { name: 'wheel_rr', t: [0.98, 0.78, -0.78], parent: 0, meshBuilder: buildWheelMesh(0.78, 0.44, 'accent', 6, 'lug') },
  ]);
}

// ─────────────────────────── 5. Maruti Village Car ───────────────────────────
function buildCar() {
  const body = createMeshBuilder();
  // Lower body shell + sculpted hood & boot
  body.addBox('paint', 0, 0.68, 0.0, 1.72, 0.62, 3.86);
  body.addBox('paint', 0, 0.90, 1.24, 1.66, 0.28, 1.18, 0.08); // sloped hood
  body.addBox('paint', 0, 0.88, -1.48, 1.66, 0.26, 0.78, -0.05); // boot
  // Cabin pillars + roof + tinted glass greenhouse
  body.addBox('glass', 0, 1.24, -0.08, 1.50, 0.56, 2.02);
  body.addBox('paint', 0, 1.54, -0.10, 1.48, 0.11, 1.92); // roof
  for (const sx of [-0.74, 0.74]) {
    body.addBox('paint', sx, 1.24, 0.78, 0.09, 0.58, 0.12, -0.34); // A-pillar
    body.addBox('paint', sx, 1.24, -0.10, 0.08, 0.56, 0.11); // B-pillar
    body.addBox('paint', sx, 1.24, -0.96, 0.11, 0.58, 0.16, 0.28); // C-pillar
    body.addBox('metal', sx * 1.18, 1.06, 0.54, 0.18, 0.12, 0.10); // side mirror
    body.addBox('metal', sx * 1.18, 0.86, 0.16, 0.04, 0.05, 0.16); // door handle
    body.addBox('metal', sx * 1.18, 0.86, -0.58, 0.04, 0.05, 0.16);
    body.addBox('metal', sx * 0.96, 1.60, -0.10, 0.06, 0.05, 1.46); // roof rails
  }
  // Bumpers, grille, headlights, taillights, plate
  body.addBox('metal', 0, 0.44, 1.95, 1.74, 0.20, 0.18);
  body.addBox('metal', 0, 0.44, -1.95, 1.74, 0.20, 0.18);
  body.addBox('grille', 0, 0.70, 1.94, 0.90, 0.22, 0.06);
  for (const sx of [-0.62, 0.62]) {
    body.addBox('headlight', sx, 0.74, 1.94, 0.30, 0.17, 0.06);
    body.addBox('taillight', sx, 0.76, -1.94, 0.32, 0.16, 0.06);
  }
  body.addBox('accent', 0, 0.48, 2.05, 0.46, 0.12, 0.02);
  body.addBox('accent', 0, 0.48, -2.05, 0.46, 0.12, 0.02);
  // Subtle interior seats (seen through glass)
  body.addBox('seat', 0, 0.96, 0.12, 1.24, 0.36, 0.50);
  body.addBox('seat', 0, 0.96, -0.64, 1.28, 0.40, 0.48);

  writeVehicleGLB('vehicle_car.glb', 'MarutiVillageCar', [
    { name: 'body', t: [0, 0, 0], parent: -1, meshBuilder: body },
    { name: 'steer_pivot_l', t: [-0.84, 0.34, 1.18], parent: 0 },
    { name: 'wheel_fl', t: [0, 0, 0], parent: 1, meshBuilder: buildWheelMesh(0.34, 0.19, 'chrome', 5, 'lug') },
    { name: 'steer_pivot_r', t: [0.84, 0.34, 1.18], parent: 0 },
    { name: 'wheel_fr', t: [0, 0, 0], parent: 3, meshBuilder: buildWheelMesh(0.34, 0.19, 'chrome', 5, 'lug') },
    { name: 'wheel_rl', t: [-0.84, 0.34, -1.16], parent: 0, meshBuilder: buildWheelMesh(0.34, 0.19, 'chrome', 5, 'lug') },
    { name: 'wheel_rr', t: [0.84, 0.34, -1.16], parent: 0, meshBuilder: buildWheelMesh(0.34, 0.19, 'chrome', 5, 'lug') },
  ]);
}

// ─────────────────────────── 6. Small Goods Vehicle (Chhota Hathi) ───────────────────────────
function buildPickup() {
  const body = createMeshBuilder();
  // Heavy ladder chassis rail
  body.addBox('metal', 0, 0.48, -0.04, 1.48, 0.16, 3.74);
  // Cab-over front cabin
  body.addBox('paint', 0, 1.02, 1.12, 1.66, 0.94, 1.40);
  body.addBox('glass', 0, 1.56, 1.38, 1.52, 0.56, 0.88);
  body.addBox('paint', 0, 1.88, 1.12, 1.68, 0.12, 1.36); // cab roof
  for (const sx of [-0.82, 0.82]) {
    body.addBox('paint', sx, 1.56, 1.72, 0.08, 0.58, 0.12);
    body.addBox('paint', sx, 1.56, 0.56, 0.08, 0.58, 0.14);
    body.addBox('metal', sx * 1.14, 1.42, 1.68, 0.16, 0.22, 0.09); // truck mirror
  }
  // Open wooden/steel slatted cargo bed with grain sacks!
  body.addBox('wood', 0, 0.72, -0.78, 1.74, 0.14, 2.26); // bed floor
  for (const sx of [-0.85, 0.85]) {
    body.addBox('paint', sx, 0.98, -0.78, 0.08, 0.42, 2.26);
    body.addBox('wood', sx, 1.28, -0.78, 0.06, 0.14, 2.26);
    body.addBox('wood', sx, 1.48, -0.78, 0.06, 0.14, 2.26);
  }
  body.addBox('paint', 0, 0.98, -1.89, 1.74, 0.42, 0.08); // tailgate
  body.addBox('wood', 0, 1.28, -1.89, 1.74, 0.14, 0.06);
  body.addBox('metal', 0, 1.24, 0.34, 1.68, 0.92, 0.06); // headboard
  // Authentic Bihar market grain sacks in cargo bed
  body.addBox('sacks', -0.34, 0.94, -0.38, 0.66, 0.32, 0.92, 0.03, 0.08);
  body.addBox('sacks', 0.34, 0.94, -0.52, 0.64, 0.30, 0.96, -0.02, -0.06);
  body.addBox('sacks', -0.08, 1.22, -0.44, 0.72, 0.28, 0.86, 0.02, 0.14);
  body.addBox('sacks', 0.18, 0.92, -1.28, 0.94, 0.28, 0.58);
  // Bumpers, grille, headlights, taillights, plate
  body.addBox('metal', 0, 0.46, 1.88, 1.70, 0.18, 0.18);
  body.addBox('metal', 0, 0.46, -1.94, 1.70, 0.16, 0.14);
  body.addBox('grille', 0, 0.84, 1.84, 1.04, 0.28, 0.06);
  for (const sx of [-0.64, 0.64]) {
    body.addBox('headlight', sx, 0.88, 1.84, 0.28, 0.18, 0.06);
    body.addBox('taillight', sx, 0.62, -1.94, 0.26, 0.14, 0.06);
  }
  body.addBox('accent', 0, 0.48, 1.98, 0.46, 0.12, 0.02);
  body.addBox('accent', 0, 0.48, -2.02, 0.46, 0.12, 0.02);
  body.addBox('seat', 0, 1.14, 1.02, 1.38, 0.22, 0.48);

  writeVehicleGLB('vehicle_pickup.glb', 'ChhotaHathiPickup', [
    { name: 'body', t: [0, 0, 0], parent: -1, meshBuilder: body },
    { name: 'steer_pivot_l', t: [-0.80, 0.34, 1.18], parent: 0 },
    { name: 'wheel_fl', t: [0, 0, 0], parent: 1, meshBuilder: buildWheelMesh(0.34, 0.21, 'metal', 5, 'lug') },
    { name: 'steer_pivot_r', t: [0.80, 0.34, 1.18], parent: 0 },
    { name: 'wheel_fr', t: [0, 0, 0], parent: 3, meshBuilder: buildWheelMesh(0.34, 0.21, 'metal', 5, 'lug') },
    { name: 'wheel_rl', t: [-0.80, 0.34, -1.08], parent: 0, meshBuilder: buildWheelMesh(0.34, 0.24, 'metal', 5, 'lug') },
    { name: 'wheel_rr', t: [0.80, 0.34, -1.08], parent: 0, meshBuilder: buildWheelMesh(0.34, 0.24, 'metal', 5, 'lug') },
  ]);
}

buildCycle();
buildBike();
buildAuto();
buildTractor();
buildCar();
buildPickup();
console.log('All 6 Phase 7 vehicle GLBs generated successfully.');
