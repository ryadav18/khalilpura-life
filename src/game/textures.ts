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
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function configureTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1, isColor = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface TextureBundle {
  brickMap: THREE.CanvasTexture;
  brickBump: THREE.CanvasTexture;
  plasterBump: THREE.CanvasTexture;
  mudWallMap: THREE.CanvasTexture;
  khaprailMap: THREE.CanvasTexture;
  khaprailBump: THREE.CanvasTexture;
  tinMap: THREE.CanvasTexture;
  concreteMap: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  kharanjaMap: THREE.CanvasTexture;
  kharanjaBump: THREE.CanvasTexture;
  roadMap: THREE.CanvasTexture;
  roadBump: THREE.CanvasTexture;
  grassMap: THREE.CanvasTexture;
  grassClumpMap: THREE.CanvasTexture;
  leafClusterMap: THREE.CanvasTexture;
  palmFrondMap: THREE.CanvasTexture;
  bambooLeafMap: THREE.CanvasTexture;
  soilMap: THREE.CanvasTexture;
  doorMap: THREE.CanvasTexture;
  shutterMap: THREE.CanvasTexture;
  windowGlowMap: THREE.CanvasTexture;
  barkMap: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  headlightGlowMap: THREE.CanvasTexture;
  signs: Record<string, THREE.CanvasTexture>;
}

function createBrickTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 512;
  const [c, ctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);
  const rand = seededRand(101);

  // Mortar base
  ctx.fillStyle = '#9a8c78';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#404040';
  bctx.fillRect(0, 0, size, size);

  const rows = 16;
  const cols = 8;
  const bh = size / rows;
  const bw = size / cols;

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : bw * 0.5;
    for (let col = -1; col <= cols; col++) {
      const x = col * bw + offset;
      const y = r * bh;
      const pad = 2.5;
      const tone = rand();
      // Authentic Bihar kiln-fired red clay brick palette (eent)
      const red = Math.floor(148 + tone * 52 + (rand() - 0.5) * 18);
      const grn = Math.floor(68 + tone * 30 + (rand() - 0.5) * 12);
      const blu = Math.floor(46 + tone * 20 + (rand() - 0.5) * 10);
      ctx.fillStyle = `rgb(${red},${grn},${blu})`;
      ctx.fillRect(x + pad, y + pad, bw - pad * 2, bh - pad * 2);

      // Subtle brick edge wear & dark fire mark
      if (rand() < 0.25) {
        ctx.fillStyle = `rgba(40,22,16,${0.12 + rand() * 0.16})`;
        ctx.fillRect(x + pad, y + pad, (bw - pad * 2) * (0.4 + rand() * 0.5), bh - pad * 2);
      }
      ctx.fillStyle = `rgba(255,215,180,${0.05 + rand() * 0.06})`;
      ctx.fillRect(x + pad, y + pad, bw - pad * 2, 3);

      // Bump height
      const bv = Math.floor(190 + rand() * 55);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x + pad, y + pad, bw - pad * 2, bh - pad * 2);
    }
  }

  // Subtle surface grain
  for (let i = 0; i < 4500; i++) {
    const px = rand() * size;
    const py = rand() * size;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,240,220,0.06)' : 'rgba(20,12,8,0.09)';
    ctx.fillRect(px, py, 2, 2);
  }

  // Bottom damp moss gradient
  const grad = ctx.createLinearGradient(0, size * 0.65, 0, size);
  grad.addColorStop(0, 'rgba(65,68,42,0)');
  grad.addColorStop(1, 'rgba(48,54,32,0.34)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, size * 0.65, size, size * 0.35);

  return {
    map: configureTex(c, 2, 1.3, true),
    bump: configureTex(bc, 2, 1.3, false),
  };
}

function createPlasterBump(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  const rand = seededRand(202);
  ctx.fillStyle = '#a8a8a8';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 240; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 6 + rand() * 24;
    const v = Math.floor(135 + rand() * 70);
    ctx.fillStyle = `rgba(${v},${v},${v},0.16)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 2200; i++) {
    const v = Math.floor(100 + rand() * 120);
    ctx.fillStyle = `rgba(${v},${v},${v},0.2)`;
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }
  // Subtle damp hairline cracks
  ctx.strokeStyle = 'rgba(55,55,55,0.45)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 6; i++) {
    let cx = rand() * size;
    let cy = rand() * size;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let j = 0; j < 6; j++) {
      cx += (rand() - 0.5) * 28;
      cy += rand() * 22;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }
  return configureTex(c, 1.6, 1.2, false);
}

function createMudWallTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  const rand = seededRand(303);
  ctx.fillStyle = '#b98f61';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 320; i++) {
    const v = rand();
    ctx.fillStyle = v > 0.5 ? 'rgba(218,180,128,0.16)' : 'rgba(116,78,42,0.16)';
    ctx.beginPath();
    ctx.ellipse(rand() * size, rand() * size, 8 + rand() * 24, 4 + rand() * 12, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Straw flecks mixed into Bihar mud plaster (gobar-mitti)
  ctx.strokeStyle = 'rgba(224,200,140,0.28)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 380; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const a = rand() * Math.PI;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * 8, y + Math.sin(a) * 8);
    ctx.stroke();
  }
  // Darker damp bottom plinth
  const g = ctx.createLinearGradient(0, size * 0.72, 0, size);
  g.addColorStop(0, 'rgba(72,48,28,0)');
  g.addColorStop(1, 'rgba(72,48,28,0.42)');
  ctx.fillStyle = g;
  ctx.fillRect(0, size * 0.72, size, size * 0.28);
  return configureTex(c, 1.5, 1, true);
}

function createKhaprailTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);
  const rand = seededRand(404);

  const cols = 10;
  const rows = 8;
  const tw = size / cols;
  const th = size / rows;

  ctx.fillStyle = '#5c2a1b';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#303030';
  bctx.fillRect(0, 0, size, size);

  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const x = col * tw;
      const y = r * th;
      const tone = rand();
      const grad = ctx.createLinearGradient(x, y, x + tw, y);
      const rCol = Math.floor(155 + tone * 45);
      const gCol = Math.floor(72 + tone * 26);
      const bCol = Math.floor(42 + tone * 18);
      grad.addColorStop(0, `rgb(${Math.max(0, rCol - 48)},${Math.max(0, gCol - 28)},${Math.max(0, bCol - 18)})`);
      grad.addColorStop(0.45, `rgb(${rCol + 22},${gCol + 16},${bCol + 10})`);
      grad.addColorStop(1, `rgb(${Math.max(0, rCol - 42)},${Math.max(0, gCol - 24)},${Math.max(0, bCol - 16)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, tw, th - 2);

      // Overlap shadow between rows
      ctx.fillStyle = 'rgba(28,12,8,0.48)';
      ctx.fillRect(x, y + th - 4, tw, 4);

      if (rand() < 0.16) {
        ctx.fillStyle = 'rgba(58,64,34,0.28)';
        ctx.fillRect(x + 2, y + 4, tw - 4, th * 0.55);
      }

      const bg = bctx.createLinearGradient(x, y, x + tw, y);
      bg.addColorStop(0, '#383838');
      bg.addColorStop(0.5, '#f0f0f0');
      bg.addColorStop(1, '#383838');
      bctx.fillStyle = bg;
      bctx.fillRect(x, y, tw, th - 2);
    }
  }

  return {
    map: configureTex(c, 2.5, 1.5, true),
    bump: configureTex(bc, 2.5, 1.5, false),
  };
}

function createTinTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  const rand = seededRand(505);
  const ribs = 18;
  const rw = size / ribs;
  for (let i = 0; i < ribs; i++) {
    const g = ctx.createLinearGradient(i * rw, 0, (i + 1) * rw, 0);
    g.addColorStop(0, '#5d6c75');
    g.addColorStop(0.45, '#b6c2c9');
    g.addColorStop(1, '#4c5961');
    ctx.fillStyle = g;
    ctx.fillRect(i * rw, 0, rw + 1, size);
  }
  // Rust patina streaks
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = `rgba(138,68,36,${0.12 + rand() * 0.25})`;
    ctx.fillRect(rand() * size, rand() * size, 3 + rand() * 8, 12 + rand() * 48);
  }
  return configureTex(c, 2, 1.5, true);
}

function createConcreteTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  const rand = seededRand(606);
  ctx.fillStyle = '#a7a296';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 4000; i++) {
    const v = Math.floor(125 + rand() * 70);
    ctx.fillStyle = `rgba(${v},${v - 4},${v - 10},0.28)`;
    ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 2, 2 + rand() * 2);
  }
  for (let i = 0; i < 35; i++) {
    ctx.fillStyle = `rgba(80,76,65,${0.08 + rand() * 0.1})`;
    ctx.beginPath();
    ctx.arc(rand() * size, rand() * size, 12 + rand() * 28, 0, Math.PI * 2);
    ctx.fill();
  }
  return configureTex(c, 2, 2, true);
}

function createKharanjaTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 512;
  const [c, ctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);
  const rand = seededRand(707);

  // Dusty alluvial soil between bricks
  ctx.fillStyle = '#8b7152';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#484848';
  bctx.fillRect(0, 0, size, size);

  const rows = 14;
  const cols = 7;
  const rh = size / rows;
  const cw = size / cols;

  for (let r = 0; r < rows; r++) {
    const off = r % 2 === 0 ? 0 : cw * 0.5;
    for (let col = -1; col <= cols; col++) {
      const x = col * cw + off;
      const y = r * rh;
      const t = rand();
      // Sun-baked dusty red-terracotta brick lane (kharanja gali)
      const rr = Math.floor(156 + t * 38);
      const gg = Math.floor(96 + t * 28);
      const bb = Math.floor(68 + t * 22);
      ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
      ctx.fillRect(x + 3, y + 3, cw - 6, rh - 6);

      // Dust patches
      if (rand() < 0.35) {
        ctx.fillStyle = `rgba(176,144,102,${0.18 + rand() * 0.25})`;
        ctx.fillRect(x + 3, y + 3, cw - 6, rh - 6);
      }

      const bv = Math.floor(175 + rand() * 65);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x + 3, y + 3, cw - 6, rh - 6);
    }
  }

  for (let i = 0; i < 4000; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(205,172,128,0.1)' : 'rgba(42,26,18,0.1)';
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }

  return {
    map: configureTex(c, 1, 1, true),
    bump: configureTex(bc, 1, 1, false),
  };
}

function createRoadTexture(): THREE.CanvasTexture {
  const size = 512;
  const [c, ctx] = makeCanvas(size, size);
  const rand = seededRand(808);
  ctx.fillStyle = '#6f6d69';
  ctx.fillRect(0, 0, size, size);

  // Aggregate speckles
  for (let i = 0; i < 9000; i++) {
    const v = Math.floor(85 + rand() * 65);
    ctx.fillStyle = `rgba(${v},${v - 2},${v - 6},0.35)`;
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }
  // Subtle twin wheel-wear tracks along both lanes
  for (const tx of [148, 364]) {
    const tg = ctx.createLinearGradient(tx - 46, 0, tx + 46, 0);
    tg.addColorStop(0, 'rgba(38,36,34,0)');
    tg.addColorStop(0.5, 'rgba(34,32,30,0.22)');
    tg.addColorStop(1, 'rgba(38,36,34,0)');
    ctx.fillStyle = tg;
    ctx.fillRect(tx - 46, 0, 92, size);
  }
  // Fine weathered asphalt cracks
  ctx.strokeStyle = 'rgba(32,28,24,0.38)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 8; i++) {
    let cx = 75 + rand() * (size - 150);
    let cy = rand() * size;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (rand() - 0.5) * 28;
      cy += 10 + rand() * 24;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }
  // Dusty earthen shoulder tracks on both edges
  const left = ctx.createLinearGradient(0, 0, 78, 0);
  left.addColorStop(0, 'rgba(154,119,78,0.82)');
  left.addColorStop(1, 'rgba(154,119,78,0)');
  ctx.fillStyle = left;
  ctx.fillRect(0, 0, 78, size);

  const right = ctx.createLinearGradient(size - 78, 0, size, 0);
  right.addColorStop(0, 'rgba(154,119,78,0)');
  right.addColorStop(1, 'rgba(154,119,78,0.82)');
  ctx.fillStyle = right;
  ctx.fillRect(size - 78, 0, 78, size);

  // Subtle dashed center mark worn down
  ctx.fillStyle = 'rgba(232,224,200,0.38)';
  for (let y = 20; y < size; y += 128) {
    ctx.fillRect(size / 2 - 4, y, 8, 62);
  }
  return configureTex(c, 1, 12, true);
}

function createGrassTexture(): THREE.CanvasTexture {
  const size = 512;
  const [c, ctx] = makeCanvas(size, size);
  const rand = seededRand(909);
  ctx.fillStyle = '#5c7d38';
  ctx.fillRect(0, 0, size, size);

  // Organic sun-dappled meadow patches + warm Arwal alluvial soil peeks
  for (let i = 0; i < 480; i++) {
    const v = rand();
    ctx.fillStyle =
      v < 0.32
        ? 'rgba(136,144,68,0.24)'
        : v < 0.72
          ? 'rgba(66,104,38,0.26)'
          : v < 0.92
            ? 'rgba(154,122,74,0.18)'
            : 'rgba(108,146,56,0.22)';
    ctx.beginPath();
    ctx.ellipse(rand() * size, rand() * size, 12 + rand() * 36, 8 + rand() * 24, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  // Fine layered grass blades & tiny wild yellow flower flecks
  for (let i = 0; i < 8200; i++) {
    const gx = rand() * size;
    const gy = rand() * size;
    ctx.fillStyle = rand() > 0.45 ? 'rgba(134,168,68,0.26)' : 'rgba(46,74,26,0.26)';
    ctx.fillRect(gx, gy, 1.8, 4.5);
  }
  for (let i = 0; i < 95; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(232,208,92,0.52)' : 'rgba(244,242,226,0.45)';
    ctx.fillRect(rand() * size, rand() * size, 2.5, 2.5);
  }
  return configureTex(c, 32, 32, true);
}

function createSoilTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  const rand = seededRand(1010);
  ctx.fillStyle = '#6c4d33';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 16) {
    ctx.fillStyle = 'rgba(42,26,14,0.34)';
    ctx.fillRect(0, y, size, 5);
    ctx.fillStyle = 'rgba(142,102,68,0.22)';
    ctx.fillRect(0, y + 6, size, 6);
  }
  for (let i = 0; i < 2000; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(92,62,38,0.3)' : 'rgba(155,120,82,0.18)';
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }
  return configureTex(c, 2, 2, true);
}

function createDoorTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 256);
  ctx.fillStyle = '#5a3a24';
  ctx.fillRect(0, 0, 128, 256);
  ctx.strokeStyle = '#332012';
  ctx.lineWidth = 5;
  ctx.strokeRect(4, 4, 120, 248);
  for (let x = 16; x < 120; x += 24) {
    ctx.fillStyle = x % 48 === 16 ? '#6b472d' : '#533520';
    ctx.fillRect(x, 12, 20, 232);
  }
  // Traditional turquoise-blue weathered Bihar door accent panels
  ctx.strokeStyle = '#3b6d75';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 26, 38, 88);
  ctx.strokeRect(72, 26, 38, 88);
  ctx.strokeRect(18, 136, 38, 92);
  ctx.strokeRect(72, 136, 38, 92);
  // Brass knob/latch
  ctx.fillStyle = '#c8a64b';
  ctx.beginPath();
  ctx.arc(58, 128, 5, 0, Math.PI * 2);
  ctx.fill();
  return configureTex(c, 1, 1, true);
}

function createShutterTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#4c6d7a';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 16) {
    const g = ctx.createLinearGradient(0, y, 0, y + 16);
    g.addColorStop(0, '#628594');
    g.addColorStop(0.5, '#3b5661');
    g.addColorStop(1, '#2d414a');
    ctx.fillStyle = g;
    ctx.fillRect(0, y, 256, 16);
  }
  ctx.fillStyle = 'rgba(220,210,190,0.35)';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('DUKAN', 128, 128);
  return configureTex(c, 1, 1, true);
}

function createWindowGlowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 70);
  g.addColorStop(0, '#ffe399');
  g.addColorStop(0.6, '#f4a846');
  g.addColorStop(1, '#b5611a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#3d2817';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 120, 120);
  ctx.beginPath();
  ctx.moveTo(64, 0);
  ctx.lineTo(64, 128);
  ctx.moveTo(0, 64);
  ctx.lineTo(128, 64);
  ctx.stroke();
  return configureTex(c, 1, 1, true);
}

function createSignTexture(bg: string, fg: string, line1: string, line2: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 144);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 144);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 124);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.font = 'bold 42px sans-serif';
  ctx.fillText(line1, 256, 66);
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText(line2, 256, 108);
  return configureTex(c, 1, 1, true);
}

function createBarkTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);
  const rand = seededRand(1212);

  ctx.fillStyle = '#5c4230';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#707070';
  bctx.fillRect(0, 0, size, size);

  // Vertical gnarled furrows authentically matching Banyan/Peepal/Mango/Neem bark
  for (let x = 0; x < size; x += 4) {
    const shade = Math.floor(62 + rand() * 48);
    ctx.fillStyle = `rgb(${shade + 24},${shade + 6},${shade - 10})`;
    ctx.fillRect(x, 0, 2 + rand() * 3, size);
    const bv = Math.floor(85 + rand() * 140);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, 0, 2 + rand() * 3, size);
  }
  for (let i = 0; i < 65; i++) {
    const bx = rand() * size;
    const by = rand() * size;
    const bw = 2 + rand() * 4;
    const bh = 18 + rand() * 42;
    ctx.fillStyle = rand() > 0.35 ? 'rgba(38,26,18,0.42)' : 'rgba(138,118,92,0.22)';
    ctx.fillRect(bx, by, bw, bh);
    bctx.fillStyle = 'rgba(28,28,28,0.55)';
    bctx.fillRect(bx, by, bw, bh);
  }
  // Subtle dry moss patch near base
  for (let i = 0; i < 22; i++) {
    ctx.fillStyle = 'rgba(84,102,54,0.22)';
    ctx.beginPath();
    ctx.ellipse(rand() * size, rand() * size, 8 + rand() * 18, 4 + rand() * 10, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return {
    map: configureTex(c, 1, 2, true),
    bump: configureTex(bc, 1, 2, false),
  };
}

function createHeadlightGlowTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  const g = ctx.createRadialGradient(128, 128, 6, 128, 128, 124);
  g.addColorStop(0, 'rgba(255,246,196,0.92)');
  g.addColorStop(0.35, 'rgba(255,232,148,0.48)');
  g.addColorStop(0.7, 'rgba(255,214,110,0.14)');
  g.addColorStop(1, 'rgba(255,214,110,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createRoadBump(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  const rand = seededRand(1414);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 6500; i++) {
    const v = Math.floor(92 + rand() * 76);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }
  ctx.strokeStyle = '#363636';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 6; i++) {
    let cx = 36 + rand() * (size - 72);
    let cy = rand() * size;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (rand() - 0.5) * 18;
      cy += 8 + rand() * 20;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }
  return configureTex(c, 1, 12, false);
}

function createConcreteBump(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  const rand = seededRand(1515);
  ctx.fillStyle = '#888888';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 3800; i++) {
    const v = Math.floor(105 + rand() * 68);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }
  return configureTex(c, 2, 2, false);
}

function configureCutoutTex(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/**
 * Multi-blade curved Bihar meadow grass tuft (alpha-cutout RGBA) for wind-swaying InstancedMesh.
 */
function createGrassClumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);
  const rand = seededRand(80441);

  for (let i = 0; i < 24; i++) {
    const bx = size * (0.12 + rand() * 0.76);
    const by = size;
    const h = size * (0.44 + rand() * 0.50);
    const lean = (rand() - 0.5) * size * 0.42;
    const w = 7 + rand() * 11;
    const isDry = rand() < 0.14;
    const grad = ctx.createLinearGradient(bx, by, bx + lean, by - h);
    if (isDry) {
      grad.addColorStop(0, '#44461d');
      grad.addColorStop(0.5, '#8d8c37');
      grad.addColorStop(1, '#c8b454');
    } else {
      const darkG = 58 + Math.floor(rand() * 24);
      const midG = 116 + Math.floor(rand() * 34);
      const tipG = 160 + Math.floor(rand() * 38);
      grad.addColorStop(0, `rgb(28,${darkG},18)`);
      grad.addColorStop(0.52, `rgb(68,${midG},32)`);
      grad.addColorStop(1, `rgb(138,${tipG},62)`);
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(bx - w * 0.5, by);
    ctx.quadraticCurveTo(bx + lean * 0.35 - w * 0.25, by - h * 0.56, bx + lean, by - h);
    ctx.quadraticCurveTo(bx + lean * 0.35 + w * 0.25, by - h * 0.56, bx + w * 0.5, by);
    ctx.closePath();
    ctx.fill();

    // Subtle central vein highlight
    ctx.strokeStyle = isDry ? 'rgba(240,225,130,0.35)' : 'rgba(195,232,120,0.28)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(bx + lean * 0.35, by - h * 0.56, bx + lean, by - h);
    ctx.stroke();
  }

  // Tiny Bihar wild grass flower specks near tips
  for (let f = 0; f < 5; f++) {
    const fx = size * (0.2 + rand() * 0.6);
    const fy = size * (0.2 + rand() * 0.35);
    ctx.fillStyle = f % 2 === 0 ? '#fef08a' : '#f8fafc';
    ctx.beginPath();
    ctx.arc(fx, fy, 3 + rand() * 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  return configureCutoutTex(c);
}

/**
 * Branching ovate leaf-cluster texture (alpha-cutout RGBA) for Mango / Neem / Peepal / Banyan canopies & shrubs.
 */
function createLeafClusterTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);
  const rand = seededRand(80442);

  // Subtle inner twig stems
  ctx.strokeStyle = '#3f2e1f';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (let t = 0; t < 4; t++) {
    const a = (t / 4) * Math.PI * 2 + 0.3;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size * 0.56);
    ctx.quadraticCurveTo(size * 0.5 + Math.cos(a) * 34, size * 0.5 + Math.sin(a) * 28, size * 0.5 + Math.cos(a) * 76, size * 0.5 + Math.sin(a) * 70);
    ctx.stroke();
  }

  // Layered ovate leaves with midrib & sunlight gradient
  for (let i = 0; i < 42; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = Math.pow(rand(), 0.72) * 84;
    const lx = size * 0.5 + Math.cos(ang) * rad;
    const ly = size * 0.5 + Math.sin(ang) * rad;
    const lw = 28 + rand() * 24;
    const lh = 13 + rand() * 11;
    const rot = ang + (rand() - 0.5) * 1.1;
    const lit = Math.max(0, Math.min(1, 0.25 + (1 - ly / size) * 0.5 + rand() * 0.28));

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rot);
    const g = ctx.createLinearGradient(-lw * 0.5, 0, lw * 0.5, 0);
    const r0 = Math.round(30 + lit * 44);
    const g0 = Math.round(68 + lit * 78);
    const b0 = Math.round(24 + lit * 26);
    const r1 = Math.min(220, r0 + 38);
    const g1 = Math.min(235, g0 + 42);
    const b1 = Math.min(140, b0 + 22);
    g.addColorStop(0, `rgb(${r0},${g0},${b0})`);
    g.addColorStop(1, `rgb(${r1},${g1},${b1})`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-lw * 0.52, 0);
    ctx.quadraticCurveTo(0, -lh, lw * 0.54, 0);
    ctx.quadraticCurveTo(0, lh, -lw * 0.52, 0);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = `rgba(210,242,140,${(0.2 + lit * 0.25).toFixed(2)})`;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-lw * 0.45, 0);
    ctx.lineTo(lw * 0.44, 0);
    ctx.stroke();
    ctx.restore();
  }
  return configureCutoutTex(c);
}

/**
 * Feathery Indian Taar / Date Palm frond (alpha-cutout RGBA).
 */
function createPalmFrondTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);
  const rand = seededRand(80443);

  // Central spine
  ctx.strokeStyle = '#627d32';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.98);
  ctx.lineTo(size * 0.5, size * 0.04);
  ctx.stroke();

  for (let i = 0; i < 20; i++) {
    const t = i / 19;
    const py = size * (0.92 - t * 0.84);
    const len = size * (0.14 + Math.sin(t * Math.PI) * 0.34);
    for (const side of [-1, 1]) {
      const lit = 0.25 + t * 0.45 + rand() * 0.2;
      ctx.fillStyle = `rgb(${Math.round(38 + lit * 48)},${Math.round(86 + lit * 72)},${Math.round(28 + lit * 22)})`;
      ctx.beginPath();
      ctx.moveTo(size * 0.5, py + 4);
      ctx.quadraticCurveTo(size * 0.5 + side * len * 0.55, py - 12, size * 0.5 + side * len, py - 24 + (rand() - 0.5) * 6);
      ctx.quadraticCurveTo(size * 0.5 + side * len * 0.5, py - 2, size * 0.5, py - 4);
      ctx.closePath();
      ctx.fill();
    }
  }
  return configureCutoutTex(c);
}

/**
 * Slender clustered bamboo leaves (alpha-cutout RGBA).
 */
function createBambooLeafTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);
  const rand = seededRand(80444);

  for (let i = 0; i < 28; i++) {
    const cx = size * (0.28 + rand() * 0.44);
    const cy = size * (0.3 + rand() * 0.44);
    const ang = rand() * Math.PI * 2;
    const len = 54 + rand() * 44;
    const w = 6 + rand() * 4.5;
    const lit = 0.3 + rand() * 0.6;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.fillStyle = `rgb(${Math.round(58 + lit * 44)},${Math.round(112 + lit * 66)},${Math.round(30 + lit * 26)})`;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.45, -w, len, 0);
    ctx.quadraticCurveTo(len * 0.45, w, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  return configureCutoutTex(c);
}

export function createTextureBundle(): TextureBundle {
  const brick = createBrickTextures();
  const khaprail = createKhaprailTextures();
  const kharanja = createKharanjaTextures();
  const bark = createBarkTextures();

  return {
    brickMap: brick.map,
    brickBump: brick.bump,
    plasterBump: createPlasterBump(),
    mudWallMap: createMudWallTexture(),
    khaprailMap: khaprail.map,
    khaprailBump: khaprail.bump,
    tinMap: createTinTexture(),
    concreteMap: createConcreteTexture(),
    concreteBump: createConcreteBump(),
    kharanjaMap: kharanja.map,
    kharanjaBump: kharanja.bump,
    roadMap: createRoadTexture(),
    roadBump: createRoadBump(),
    grassMap: createGrassTexture(),
    grassClumpMap: createGrassClumpTexture(),
    leafClusterMap: createLeafClusterTexture(),
    palmFrondMap: createPalmFrondTexture(),
    bambooLeafMap: createBambooLeafTexture(),
    soilMap: createSoilTexture(),
    doorMap: createDoorTexture(),
    shutterMap: createShutterTexture(),
    windowGlowMap: createWindowGlowTexture(),
    barkMap: bark.map,
    barkBump: bark.bump,
    headlightGlowMap: createHeadlightGlowTexture(),
    signs: {
      vidyalaya: createSignTexture('#f5e5b8', '#1f3f6b', 'PRATHAMIK VIDYALAYA', 'KHALILPURA • ARWAL'),
      samudayik: createSignTexture('#1e4f68', '#fef3c7', 'SAMUDAYIK BHAWAN', 'KHALILPURA (BOOTH 024)'),
      chai: createSignTexture('#7f2314', '#ffe199', 'KHALILPURA CHAI', 'SAMOSA • LITTI • CHAI'),
      kirana: createSignTexture('#1f5a38', '#fef08a', 'KISAN KIRANA', 'RATION • BEEJ • SATTU'),
      mydukan: createSignTexture('#a24b12', '#fff7d6', 'APNI DUKAN', 'CHAI • KIRANA • KHETA'),
      petrol: createSignTexture('#f27413', '#ffffff', 'BHAGWATI PETROLEUM', 'INDIAN OIL • 804426'),
      shauchalaya: createSignTexture('#256377', '#ffffff', 'SHAUCHALAYA', 'SWACHH KHALILPURA'),
      chowk: createSignTexture('#8f331c', '#ffe9b8', 'KHALILPURA CHOWK', 'ARWAL • BIHAR 804426'),
    },
  };
}
