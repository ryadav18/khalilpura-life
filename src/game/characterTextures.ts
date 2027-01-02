import * as THREE from 'three';

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function makeTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface CharacterTextureBundle {
  skinMap: THREE.CanvasTexture;
  skinBump: THREE.CanvasTexture;
  faceYoungMap: THREE.CanvasTexture;
  faceAdultMap: THREE.CanvasTexture;
  faceElderMap: THREE.CanvasTexture;
  kurtaMap: THREE.CanvasTexture;
  fabricBump: THREE.CanvasTexture;
  bottomMap: THREE.CanvasTexture;
  bottomBump: THREE.CanvasTexture;
  hairMap: THREE.CanvasTexture;
  hairBump: THREE.CanvasTexture;
  gamchaMap: THREE.CanvasTexture;
  leatherMap: THREE.CanvasTexture;
  bambooMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
}

let cachedBundle: CharacterTextureBundle | null = null;

function buildSkinMaps(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);
  const rand = seededRand(5101);

  // Neutral-warm near-white skin modulator so skinMat.color cleanly sets skin tone
  ctx.fillStyle = '#f2e8df';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Soft subsurface mottled warmth & natural pore variation
  for (let i = 0; i < 160; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 10 + rand() * 34;
    const warm = rand() > 0.45;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, warm ? 'rgba(225,180,152,0.14)' : 'rgba(255,244,236,0.12)');
    g.addColorStop(1, 'rgba(242,232,223,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  for (let i = 0; i < 3600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const dark = rand() > 0.5;
    ctx.fillStyle = dark ? 'rgba(138,94,68,0.06)' : 'rgba(255,242,230,0.05)';
    ctx.fillRect(x, y, 1.5, 1.5);
    const bv = dark ? 114 : 142;
    bctx.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
    bctx.fillRect(x, y, 1.5, 1.5);
  }

  return {
    map: makeTex(c, true, 1, 1),
    bump: makeTex(bc, false, 2, 2),
  };
}

/**
 * Dedicated UV-mapped head/face modulator for Three.js SphereGeometry:
 * SphereGeometry faces +Z around u = 0.25 (left-right seam at -X, wait: phi=0 is +X, +Z is u=0.25).
 * Soft facial contours wrap gracefully around u = 0.25 so even close-up portraits read lifelike!
 */
function buildFaceMap(variant: 'young' | 'adult' | 'elder'): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const [c, ctx] = makeCanvas(w, h);
  const rand = seededRand(variant === 'young' ? 601 : variant === 'adult' ? 602 : 603);

  ctx.fillStyle = '#f3eae1';
  ctx.fillRect(0, 0, w, h);

  // Subtle organic skin mottling
  for (let i = 0; i < 220; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 8 + rand() * 26;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rand() > 0.5 ? 'rgba(218,170,140,0.1)' : 'rgba(255,246,238,0.1)');
    g.addColorStop(1, 'rgba(243,234,225,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Front face center on default SphereGeometry is u=0.25 (+Z) — draw rosy cheeks, forehead sheen & soft jaw depth
  const fx = w * 0.25;
  const fy = h * 0.5;

  // Forehead soft warmth
  const fh = ctx.createRadialGradient(fx, fy - 42, 4, fx, fy - 42, 54);
  fh.addColorStop(0, 'rgba(255,244,234,0.28)');
  fh.addColorStop(1, 'rgba(255,244,234,0)');
  ctx.fillStyle = fh;
  ctx.fillRect(fx - 60, fy - 96, 120, 108);

  // Healthy cheek blush
  for (const side of [-1, 1]) {
    const cg = ctx.createRadialGradient(fx + side * 34, fy + 10, 3, fx + side * 34, fy + 10, 28);
    cg.addColorStop(0, 'rgba(205,112,92,0.19)');
    cg.addColorStop(1, 'rgba(205,112,92,0)');
    ctx.fillStyle = cg;
    ctx.fillRect(fx + side * 34 - 30, fy - 20, 60, 60);

    // Subtle soft eye-socket shading
    const eg = ctx.createRadialGradient(fx + side * 24, fy - 12, 2, fx + side * 24, fy - 12, 18);
    eg.addColorStop(0, 'rgba(110,74,56,0.16)');
    eg.addColorStop(1, 'rgba(110,74,56,0)');
    ctx.fillStyle = eg;
    ctx.fillRect(fx + side * 24 - 20, fy - 32, 40, 40);
  }

  // Hairline / nape subtle shadow so hair meets skin organically
  const topGrad = ctx.createLinearGradient(0, 0, 0, h * 0.28);
  topGrad.addColorStop(0, 'rgba(42,32,26,0.28)');
  topGrad.addColorStop(1, 'rgba(42,32,26,0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, w, h * 0.28);

  // Adult subtle trimmed stubble shading / elder laugh lines
  if (variant === 'adult') {
    const beard = ctx.createRadialGradient(fx, fy + 48, 10, fx, fy + 44, 58);
    beard.addColorStop(0, 'rgba(46,38,34,0.22)');
    beard.addColorStop(0.7, 'rgba(46,38,34,0.12)');
    beard.addColorStop(1, 'rgba(46,38,34,0)');
    ctx.fillStyle = beard;
    ctx.fillRect(fx - 64, fy + 10, 128, 92);
    for (let i = 0; i < 650; i++) {
      const bx = fx + (rand() - 0.5) * 90;
      const by = fy + 24 + rand() * 52;
      if (Math.hypot((bx - fx) / 48, (by - (fy + 48)) / 32) < 1) {
        ctx.fillStyle = 'rgba(30,24,20,0.18)';
        ctx.fillRect(bx, by, 1.5, 2.2);
      }
    }
  } else if (variant === 'elder') {
    ctx.strokeStyle = 'rgba(115,82,62,0.22)';
    ctx.lineWidth = 1.6;
    for (let l = 0; l < 3; l++) {
      ctx.beginPath();
      ctx.moveTo(fx - 26, fy - 42 + l * 7);
      ctx.quadraticCurveTo(fx, fy - 45 + l * 7, fx + 26, fy - 42 + l * 7);
      ctx.stroke();
    }
    const sBeard = ctx.createRadialGradient(fx, fy + 48, 10, fx, fy + 44, 56);
    sBeard.addColorStop(0, 'rgba(220,224,228,0.45)');
    sBeard.addColorStop(1, 'rgba(220,224,228,0)');
    ctx.fillStyle = sBeard;
    ctx.fillRect(fx - 60, fy + 16, 120, 82);
  }

  return makeTex(c, true, 1, 1);
}

function buildCottonKurtaMaps(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);
  const rand = seededRand(5202);

  // Neutral-white woven cotton khadi slub texture (tints cleanly via topMat.color!)
  ctx.fillStyle = '#f2f0ec';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Cross-hatch handloom weave
  for (let y = 0; y < size; y += 3) {
    const shade = 228 + Math.floor(rand() * 20);
    ctx.fillStyle = `rgba(${shade},${shade - 2},${shade - 6},0.48)`;
    ctx.fillRect(0, y, size, 1.5);
    const bv = 112 + Math.floor(rand() * 34);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(0, y, size, 1.5);
  }
  for (let x = 0; x < size; x += 3) {
    const shade = 220 + Math.floor(rand() * 26);
    ctx.fillStyle = `rgba(${shade},${shade - 2},${shade - 6},0.42)`;
    ctx.fillRect(x, 0, 1.5, size);
    const bv = 108 + Math.floor(rand() * 40);
    bctx.fillStyle = `rgba(${bv},${bv},${bv},0.6)`;
    bctx.fillRect(x, 0, 1.5, size);
  }

  // Soft vertical drapery fold shadows
  for (let i = 0; i < 6; i++) {
    const fx = (i / 6) * size + rand() * 14;
    const fg = ctx.createLinearGradient(fx - 16, 0, fx + 16, 0);
    fg.addColorStop(0, 'rgba(110,104,96,0)');
    fg.addColorStop(0.5, 'rgba(92,86,78,0.12)');
    fg.addColorStop(1, 'rgba(110,104,96,0)');
    ctx.fillStyle = fg;
    ctx.fillRect(fx - 16, 0, 32, size);
  }

  return {
    map: makeTex(c, true, 2, 2),
    bump: makeTex(bc, false, 2, 2),
  };
}

function buildBottomTwillMaps(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);
  const rand = seededRand(5303);

  ctx.fillStyle = '#eceef0';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Diagonal denim/cotton twill lines
  ctx.strokeStyle = 'rgba(180,186,196,0.34)';
  ctx.lineWidth = 1.4;
  bctx.strokeStyle = 'rgba(165,165,165,0.45)';
  bctx.lineWidth = 1.4;
  for (let d = -size; d < size * 2; d += 4) {
    ctx.beginPath();
    ctx.moveTo(d, 0);
    ctx.lineTo(d + size, size);
    ctx.stroke();
    bctx.beginPath();
    bctx.moveTo(d, 0);
    bctx.lineTo(d + size, size);
    bctx.stroke();
  }

  for (let i = 0; i < 1600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(60,64,72,0.09)';
    ctx.fillRect(x, y, 2, 2);
  }

  return {
    map: makeTex(c, true, 2, 2),
    bump: makeTex(bc, false, 2, 2),
  };
}

function buildHairMaps(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);
  const rand = seededRand(5404);

  ctx.fillStyle = '#dcdcdc';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#707070';
  bctx.fillRect(0, 0, size, size);

  for (let x = 0; x < size; x += 2) {
    const tone = 165 + Math.floor(rand() * 88);
    ctx.strokeStyle = `rgba(${tone},${tone},${tone},0.75)`;
    ctx.lineWidth = 1.4 + rand() * 0.9;
    ctx.beginPath();
    const sway = (rand() - 0.5) * 14;
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + sway, size * 0.35, x - sway, size * 0.7, x + sway * 0.3, size);
    ctx.stroke();

    const bv = 80 + Math.floor(rand() * 145);
    bctx.strokeStyle = `rgba(${bv},${bv},${bv},0.8)`;
    bctx.lineWidth = 1.5;
    bctx.beginPath();
    bctx.moveTo(x, 0);
    bctx.bezierCurveTo(x + sway, size * 0.35, x - sway, size * 0.7, x + sway * 0.3, size);
    bctx.stroke();
  }

  return {
    map: makeTex(c, true, 2, 1),
    bump: makeTex(bc, false, 2, 1),
  };
}

function buildGamchaMap(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  // Iconic Bihar handloom checkered gamcha base (near-white + woven bands tinted by gamchaMat.color!)
  ctx.fillStyle = '#f8efe4';
  ctx.fillRect(0, 0, size, size);

  // Broad & fine cross-checks
  ctx.fillStyle = 'rgba(130,36,28,0.52)';
  for (let y = 0; y < size; y += 32) {
    ctx.fillRect(0, y, size, 12);
    ctx.fillRect(0, y + 18, size, 3);
  }
  ctx.fillStyle = 'rgba(130,36,28,0.48)';
  for (let x = 0; x < size; x += 32) {
    ctx.fillRect(x, 0, 12, size);
    ctx.fillRect(x + 18, 0, 3, size);
  }
  // Fine gold/ivory handloom border accent
  ctx.fillStyle = 'rgba(255,232,175,0.48)';
  ctx.fillRect(0, 12, size, 3);
  ctx.fillRect(0, size - 15, size, 3);

  return makeTex(c, true, 1, 3);
}

function buildLeatherMap(): THREE.CanvasTexture {
  const size = 128;
  const [c, ctx] = makeCanvas(size, size);
  const rand = seededRand(5505);
  ctx.fillStyle = '#4a3122';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(98,66,44,0.22)' : 'rgba(32,18,12,0.24)';
    ctx.fillRect(rand() * size, rand() * size, 3, 2);
  }
  return makeTex(c, true, 1, 1);
}

function buildBambooMap(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const [c, ctx] = makeCanvas(w, h);
  ctx.fillStyle = '#b98f46';
  ctx.fillRect(0, 0, w, h);
  // Subtle vertical bamboo fibers
  for (let x = 0; x < w; x += 2) {
    ctx.fillStyle = x % 4 === 0 ? 'rgba(155,112,48,0.25)' : 'rgba(220,185,112,0.22)';
    ctx.fillRect(x, 0, 2, h);
  }
  // Dark bamboo node rings
  for (let y = 32; y < h; y += 52) {
    ctx.fillStyle = '#6c4f24';
    ctx.fillRect(0, y, w, 5);
    ctx.fillStyle = '#d4ad64';
    ctx.fillRect(0, y + 5, w, 3);
  }
  return makeTex(c, true, 1, 2);
}

function buildContactShadowMap(): THREE.CanvasTexture {
  const size = 128;
  const [c, ctx] = makeCanvas(size, size);
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0, 'rgba(18,12,8,0.52)');
  g.addColorStop(0.55, 'rgba(18,12,8,0.24)');
  g.addColorStop(1, 'rgba(18,12,8,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return makeTex(c, true, 1, 1);
}

export function getCharacterTextures(): CharacterTextureBundle {
  if (cachedBundle) return cachedBundle;
  const skin = buildSkinMaps();
  const kurta = buildCottonKurtaMaps();
  const bottom = buildBottomTwillMaps();
  const hair = buildHairMaps();
  cachedBundle = {
    skinMap: skin.map,
    skinBump: skin.bump,
    faceYoungMap: buildFaceMap('young'),
    faceAdultMap: buildFaceMap('adult'),
    faceElderMap: buildFaceMap('elder'),
    kurtaMap: kurta.map,
    fabricBump: kurta.bump,
    bottomMap: bottom.map,
    bottomBump: bottom.bump,
    hairMap: hair.map,
    hairBump: hair.bump,
    gamchaMap: buildGamchaMap(),
    leatherMap: buildLeatherMap(),
    bambooMap: buildBambooMap(),
    contactShadowMap: buildContactShadowMap(),
  };
  return cachedBundle;
}
