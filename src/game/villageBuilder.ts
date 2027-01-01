import * as THREE from 'three';
import { CROP_META, PLAYER_HOME_POS, POKHAR_CENTER } from './constants';
import { createPokharWater } from './shaders';
import type { TextureBundle } from './textures';
import type { FarmPlotDef, HouseDef, LandmarkDef } from './types';
import type { WorldData } from './worldData';

export interface BuiltVillage {
  root: THREE.Group;
  waterUniforms: Record<string, THREE.IUniform>;
  windowGlowMat: THREE.MeshStandardMaterial;
  bulbGlowMat: THREE.MeshBasicMaterial;
  groundMat: THREE.MeshStandardMaterial;
  roadMat: THREE.MeshStandardMaterial;
  galiMat: THREE.MeshStandardMaterial;
  nightLights: THREE.PointLight[];
  playerHouseGroup: THREE.Group;
  plotVisuals: Map<string, { group: THREE.Group; soilMat: THREE.MeshStandardMaterial; cropMeshes: THREE.Mesh[]; lastKey: string }>;
  flags: THREE.Mesh[];
  bicycleMesh: THREE.Group;
  dukanOpenSign: THREE.Mesh;
  waypointMarker: THREE.Group;
  smokeSources: THREE.Vector3[];
  updateHouseLevel: (level: number) => void;
  updatePlots: (plots: FarmPlotDef[], time: number) => void;
}

export function buildKhalilpuraScene(world: WorldData, tex: TextureBundle): BuiltVillage {
  const root = new THREE.Group();
  const nightLights: THREE.PointLight[] = [];
  const flags: THREE.Mesh[] = [];
  const smokeSources: THREE.Vector3[] = [];

  // Shared materials for blazing mobile GPU performance
  const groundMat = new THREE.MeshStandardMaterial({
    map: tex.grassMap,
    roughness: 0.94,
    metalness: 0.0,
  });
  const roadMat = new THREE.MeshStandardMaterial({
    map: tex.roadMap,
    roughness: 0.88,
    metalness: 0.04,
  });
  const galiMat = new THREE.MeshStandardMaterial({
    map: tex.kharanjaMap,
    bumpMap: tex.kharanjaBump,
    bumpScale: 0.14,
    roughness: 0.9,
    metalness: 0.03,
  });
  const brickMat = new THREE.MeshStandardMaterial({
    map: tex.brickMap,
    bumpMap: tex.brickBump,
    bumpScale: 0.09,
    roughness: 0.86,
  });
  const mudMat = new THREE.MeshStandardMaterial({
    map: tex.mudWallMap,
    bumpMap: tex.plasterBump,
    bumpScale: 0.07,
    roughness: 0.95,
  });
  const khaprailMat = new THREE.MeshStandardMaterial({
    map: tex.khaprailMap,
    bumpMap: tex.khaprailBump,
    bumpScale: 0.12,
    roughness: 0.82,
  });
  const tinMat = new THREE.MeshStandardMaterial({
    map: tex.tinMap,
    roughness: 0.45,
    metalness: 0.55,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    map: tex.concreteMap,
    roughness: 0.92,
  });
  const doorMat = new THREE.MeshStandardMaterial({
    map: tex.doorMap,
    roughness: 0.78,
  });
  const windowGlowMat = new THREE.MeshStandardMaterial({
    map: tex.windowGlowMap,
    emissive: new THREE.Color('#ffaa3b'),
    emissiveMap: tex.windowGlowMap,
    emissiveIntensity: 0.0,
    roughness: 0.3,
  });
  const bulbGlowMat = new THREE.MeshBasicMaterial({ color: '#ffe5a3' });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: '#2b2d30', roughness: 0.5, metalness: 0.7 });
  const woodMat = new THREE.MeshStandardMaterial({ color: '#6b472d', roughness: 0.88 });
  const tankMat = new THREE.MeshStandardMaterial({ color: '#1b1d20', roughness: 0.42, metalness: 0.1 });

  // Ground plane
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);

  // Subtle distant green horizon mound rim (keeps world grounded cleanly)
  const rimGeo = new THREE.RingGeometry(218, 260, 48);
  const rimMat = new THREE.MeshStandardMaterial({ color: '#567536', roughness: 0.95 });
  const rim = new THREE.Mesh(rimGeo, rimMat);
  rim.rotation.x = -Math.PI / 2;
  rim.position.y = 0.02;
  root.add(rim);

  // Roads & Brick-Paved Galis
  for (const r of world.roads) {
    const dx = r.x2 - r.x1;
    const dz = r.z2 - r.z1;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    const isPakki = r.kind === 'pakki';
    const mat = isPakki ? roadMat.clone() : galiMat.clone();
    const m = mat.map!.clone();
    m.needsUpdate = true;
    m.wrapS = THREE.RepeatWrapping;
    m.wrapT = THREE.RepeatWrapping;
    m.repeat.set(isPakki ? 1 : r.width / 3.4, len / (isPakki ? 16 : 3.4));
    mat.map = m;
    if (!isPakki && mat.bumpMap) {
      const bm = mat.bumpMap.clone();
      bm.needsUpdate = true;
      bm.repeat.copy(m.repeat);
      mat.bumpMap = bm;
    }

    const roadMesh = new THREE.Mesh(new THREE.BoxGeometry(r.width, isPakki ? 0.09 : 0.07, len), mat);
    roadMesh.position.set((r.x1 + r.x2) / 2, isPakki ? 0.045 : 0.035, (r.z1 + r.z2) / 2);
    roadMesh.rotation.y = angle;
    roadMesh.receiveShadow = true;
    root.add(roadMesh);
  }

  // Khalilpura Chowk brick circle & painted signboard
  const chowkMat = galiMat.clone();
  const cm = chowkMat.map!.clone();
  cm.needsUpdate = true;
  cm.repeat.set(5, 5);
  chowkMat.map = cm;
  if (chowkMat.bumpMap) {
    const cbm = chowkMat.bumpMap.clone();
    cbm.needsUpdate = true;
    cbm.repeat.set(5, 5);
    chowkMat.bumpMap = cbm;
  }
  const chowkPad = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 9.0, 0.11, 24), chowkMat);
  chowkPad.position.set(0, 0.055, 0);
  chowkPad.receiveShadow = true;
  root.add(chowkPad);

  const chowkSign = makeSignBoard(tex.signs.chowk, 3.6, 1.0, woodMat);
  chowkSign.position.set(-7.5, 2.2, -6.5);
  chowkSign.rotation.y = 0.65;
  root.add(chowkSign);

  // Build Khalilpura Pokhar (Village Pond) with reflective GLSL water, Ghat steps & lotus pads
  const pondGroup = new THREE.Group();
  pondGroup.position.set(POKHAR_CENTER.x, 0, POKHAR_CENTER.z);
  const bankRing = new THREE.Mesh(
    new THREE.RingGeometry(0.84, 1.12, 40),
    new THREE.MeshStandardMaterial({ color: '#7d6949', roughness: 0.96 }),
  );
  bankRing.scale.set(POKHAR_CENTER.rx, POKHAR_CENTER.rz, 1);
  bankRing.rotation.x = -Math.PI / 2;
  bankRing.position.y = 0.06;
  pondGroup.add(bankRing);

  const { mesh: waterMesh, uniforms: waterUniforms } = createPokharWater(POKHAR_CENTER.rx, POKHAR_CENTER.rz);
  pondGroup.add(waterMesh);

  // Concrete stepped Ghat on west side facing Devi Mandir
  for (let s = 0; s < 5; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.24, 13), concreteMat);
    step.position.set(-POKHAR_CENTER.rx + 1.6 + s * 1.15, 0.42 - s * 0.09, 0);
    step.receiveShadow = true;
    pondGroup.add(step);
  }
  // Lotus pads & subtle pink lotus blossoms
  const padGeo = new THREE.CircleGeometry(0.85, 10);
  const padMat = new THREE.MeshStandardMaterial({ color: '#397334', roughness: 0.72 });
  const lotusMat = new THREE.MeshStandardMaterial({ color: '#f28cab', emissive: '#59182e', emissiveIntensity: 0.2, roughness: 0.5 });
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + i * 0.37;
    const rad = 0.32 + ((i * 19) % 45) / 100;
    const px = Math.cos(a) * POKHAR_CENTER.rx * rad;
    const pz = Math.sin(a) * POKHAR_CENTER.rz * rad;
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(px, 0.14, pz);
    pad.scale.setScalar(0.55 + (i % 4) * 0.18);
    pondGroup.add(pad);
    if (i % 3 === 0) {
      const flower = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.24, 6), lotusMat);
      flower.position.set(px, 0.26, pz);
      flower.rotation.x = Math.PI;
      pondGroup.add(flower);
    }
  }
  root.add(pondGroup);

  // Landmarks
  let dukanOpenSign: THREE.Mesh = new THREE.Mesh();
  for (const lm of world.landmarks) {
    if (lm.kind === 'chowk' || lm.kind === 'pokhar') continue;
    const built = buildLandmark(lm, tex, {
      brickMat,
      concreteMat,
      tinMat,
      khaprailMat,
      woodMat,
      darkMetalMat,
      doorMat,
      windowGlowMat,
      bulbGlowMat,
    });
    if (lm.kind === 'mandir') {
      flags.push(...built.flags);
      const l = new THREE.PointLight('#ff9d42', 0, 22, 1.8);
      l.position.set(lm.x, 4.2, lm.z + 4.8);
      root.add(l);
      nightLights.push(l);
    }
    if (lm.kind === 'vidyalaya') {
      flags.push(...built.flags);
    }
    if (lm.kind === 'bazar') {
      smokeSources.push(new THREE.Vector3(lm.x - 4, 2.4, lm.z - 3.6));
      const l = new THREE.PointLight('#ffb75c', 0, 26, 1.6);
      l.position.set(lm.x, 3.6, lm.z - 4.4);
      root.add(l);
      nightLights.push(l);
    }
    if (lm.kind === 'my_dukan') {
      dukanOpenSign = built.special!;
      const l = new THREE.PointLight('#ffca6e', 0, 20, 1.8);
      l.position.set(lm.x, 3.2, lm.z + 4.0);
      root.add(l);
      nightLights.push(l);
    }
    if (lm.kind === 'petrol') {
      const l = new THREE.PointLight('#ffecc4', 0, 34, 1.4);
      l.position.set(lm.x, 5.1, lm.z + 2.0);
      root.add(l);
      nightLights.push(l);
    }
    root.add(built.group);
  }

  // Player's home ("Apna Ghar") — dynamic upgradeable group!
  const playerHouseGroup = new THREE.Group();
  playerHouseGroup.position.set(PLAYER_HOME_POS.x, 0, PLAYER_HOME_POS.z);
  root.add(playerHouseGroup);

  // Home backyard toilet (Swachh Shauchalaya brick cabin + blue door)
  const homeToilet = new THREE.Group();
  homeToilet.position.set(PLAYER_HOME_POS.x - 3.5, 0, PLAYER_HOME_POS.z + 8.5);
  const tWalls = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.4, 2.2), brickMat);
  tWalls.position.y = 1.2;
  tWalls.castShadow = true;
  tWalls.receiveShadow = true;
  homeToilet.add(tWalls);
  const tRoof = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.16, 2.5), concreteMat);
  tRoof.position.y = 2.48;
  homeToilet.add(tRoof);
  const tDoor = new THREE.Mesh(
    new THREE.PlaneGeometry(0.85, 1.8),
    new THREE.MeshStandardMaterial({ color: '#2b7088', roughness: 0.65 }),
  );
  tDoor.position.set(0, 0.9, -1.12);
  tDoor.rotation.y = Math.PI;
  homeToilet.add(tDoor);
  const tPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.0, 6), darkMetalMat);
  tPipe.position.set(1.0, 2.95, 0.7);
  homeToilet.add(tPipe);
  const tBucket = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.19, 0.38, 10),
    new THREE.MeshStandardMaterial({ color: '#2980b9', roughness: 0.4 }),
  );
  tBucket.position.set(-0.85, 0.19, -1.45);
  homeToilet.add(tBucket);
  root.add(homeToilet);

  // Home courtyard charpai (sleeping cot) & chulha (cooking stove)
  const charpai = new THREE.Group();
  charpai.position.set(PLAYER_HOME_POS.x + 2.2, 0, PLAYER_HOME_POS.z - 5.2);
  const cotFrame = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 1.15), woodMat);
  cotFrame.position.y = 0.56;
  cotFrame.castShadow = true;
  charpai.add(cotFrame);
  const cotWeave = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 0.06, 0.98),
    new THREE.MeshStandardMaterial({ color: '#d2b47c', roughness: 0.95 }),
  );
  cotWeave.position.y = 0.62;
  charpai.add(cotWeave);
  for (const lx of [-0.92, 0.92]) {
    for (const lz of [-0.46, 0.46]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.58, 0.09), woodMat);
      leg.position.set(lx, 0.29, lz);
      charpai.add(leg);
    }
  }
  root.add(charpai);

  // Clay Chulha (kitchen hearth) + pot with gentle smoke plume!
  const chulha = new THREE.Group();
  chulha.position.set(PLAYER_HOME_POS.x - 2.6, 0, PLAYER_HOME_POS.z - 5.1);
  const hearth = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.7), mudMat);
  hearth.position.y = 0.25;
  chulha.add(hearth);
  const pot = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 10, 8),
    new THREE.MeshStandardMaterial({ color: '#423934', roughness: 0.5, metalness: 0.4 }),
  );
  pot.position.y = 0.65;
  chulha.add(pot);
  const ember = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.16, 0.2),
    new THREE.MeshBasicMaterial({ color: '#ff731d' }),
  );
  ember.position.set(0, 0.18, -0.34);
  chulha.add(ember);
  root.add(chulha);
  smokeSources.push(new THREE.Vector3(PLAYER_HOME_POS.x - 2.6, 1.0, PLAYER_HOME_POS.z - 5.1));

  // Warm porch light at Apna Ghar
  const homeLight = new THREE.PointLight('#ffbd61', 0, 22, 1.8);
  homeLight.position.set(PLAYER_HOME_POS.x, 3.2, PLAYER_HOME_POS.z - 5.5);
  root.add(homeLight);
  nightLights.push(homeLight);

  // Khet Kinara rustic bamboo privacy screen sign (open field corner)
  const khetSign = new THREE.Group();
  khetSign.position.set(-136, 0, 72);
  for (let i = -2; i <= 2; i++) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 1.8, 6), new THREE.MeshStandardMaterial({ color: '#b59d59', roughness: 0.9 }));
    pole.position.set(i * 0.45, 0.9, 0);
    khetSign.add(pole);
  }
  const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1, 0), new THREE.MeshStandardMaterial({ color: '#4a702d', roughness: 0.9 }));
  bush.position.set(-1.3, 0.9, 0.6);
  khetSign.add(bush);
  root.add(khetSign);

  // Build all 107 other village houses (108 total including Apna Ghar!)
  const plasterCache = new Map<string, THREE.MeshStandardMaterial>();
  const getPlasterMat = (hex: string): THREE.MeshStandardMaterial => {
    let m = plasterCache.get(hex);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color: hex,
        bumpMap: tex.plasterBump,
        bumpScale: 0.04,
        roughness: 0.9,
      });
      plasterCache.set(hex, m);
    }
    return m;
  };

  for (const h of world.houses) {
    if (h.isPlayerHome) continue;
    const hMesh = buildHouseMesh(h, {
      brickMat,
      mudMat,
      getPlasterMat,
      khaprailMat,
      tinMat,
      concreteMat,
      doorMat,
      windowGlowMat,
      bulbGlowMat,
      tankMat,
      darkMetalMat,
      woodMat,
      shutterMap: tex.shutterMap,
    });
    root.add(hMesh);
    if (h.index % 14 === 0) {
      smokeSources.push(new THREE.Vector3(h.x, h.h + 0.6, h.z));
    }
  }

  // Dynamic Apna Ghar builder
  const updateHouseLevel = (level: number): void => {
    while (playerHouseGroup.children.length > 0) {
      playerHouseGroup.remove(playerHouseGroup.children[0]);
    }
    const def: HouseDef = {
      id: 'house_player',
      index: 0,
      x: 0,
      z: 0,
      w: level >= 3 ? 10.6 : 10,
      d: level >= 3 ? 8.4 : 8,
      h: level === 1 ? 3.8 : level === 2 ? 4.3 : 7.0,
      rotation: Math.PI,
      style: level === 1 ? 'brick_khaprail' : level === 2 ? 'plaster_pakka' : 'two_story',
      wallColor: level === 1 ? '#c97d5a' : level === 2 ? '#e6c8a0' : '#f2dfc0',
      trimColor: '#e8e0cf',
      roofType: level === 1 ? 'khaprail' : 'dhalai',
      hasTank: level >= 2,
      hasDish: level >= 2,
      hasAwning: true,
      hasUpperFloor: level >= 3,
      hasLight: true,
      tola: 'Purab Tola',
      ownerName: 'Apna Parivar',
      galiName: 'Main Pakki Sadak',
    };
    const m = buildHouseMesh(def, {
      brickMat,
      mudMat,
      getPlasterMat,
      khaprailMat,
      tinMat,
      concreteMat,
      doorMat,
      windowGlowMat,
      bulbGlowMat,
      tankMat,
      darkMetalMat,
      woodMat,
      shutterMap: tex.shutterMap,
    });
    playerHouseGroup.add(m);
    if (level >= 3) {
      // Rooftop solar panel
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 0.08, 1.4),
        new THREE.MeshStandardMaterial({ color: '#1b355c', metalness: 0.7, roughness: 0.25 }),
      );
      panel.position.set(1.8, 7.6, -1.0);
      panel.rotation.x = 0.25;
      playerHouseGroup.add(panel);
    }
    // Name plate "APNA GHAR"
    const plate = makeSignBoard(
      tex.signs.mydukan.clone(),
      2.2,
      0.55,
      woodMat,
    );
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#8b2f1b';
    ctx.fillRect(0, 0, 256, 64);
    ctx.strokeStyle = '#ffd98a';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 248, 56);
    ctx.fillStyle = '#fff3cf';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`APNA GHAR (L${level})`, 128, 41);
    const ptex = new THREE.CanvasTexture(c);
    ptex.colorSpace = THREE.SRGBColorSpace;
    (plate.children[0] as THREE.Mesh).material = new THREE.MeshStandardMaterial({ map: ptex, roughness: 0.5 });
    plate.position.set(0, 2.35, -4.15);
    plate.rotation.y = Math.PI;
    playerHouseGroup.add(plate);
  };
  updateHouseLevel(1);

  // Peepal Chabutra right at Khalilpura Chowk tree
  const chabutra = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.6, 0.62, 16), brickMat);
  chabutra.position.set(-10, 0.31, 8);
  chabutra.castShadow = true;
  chabutra.receiveShadow = true;
  root.add(chabutra);

  // Build Lush Authentic Trees
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c412e', roughness: 0.96 });
  const leafDark = new THREE.MeshStandardMaterial({ color: '#2d5a27', roughness: 0.88 });
  const leafMid = new THREE.MeshStandardMaterial({ color: '#3f7531', roughness: 0.86 });
  const leafBright = new THREE.MeshStandardMaterial({ color: '#578c38', roughness: 0.84 });
  const bambooMat = new THREE.MeshStandardMaterial({ color: '#6b8e3d', roughness: 0.72 });

  for (const t of world.trees) {
    const tg = new THREE.Group();
    tg.position.set(t.x, 0, t.z);
    const s = t.scale;

    if (t.kind === 'palm') {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * s, 0.3 * s, 10 * s, 7), trunkMat);
      trunk.position.y = 5 * s;
      trunk.rotation.z = ((t.x * 7) % 10 - 5) * 0.018;
      trunk.castShadow = true;
      tg.add(trunk);
      for (let f = 0; f < 7; f++) {
        const a = (f / 7) * Math.PI * 2;
        const frond = new THREE.Mesh(new THREE.ConeGeometry(0.55 * s, 3.6 * s, 4), leafMid);
        frond.position.set(Math.cos(a) * 1.3 * s, 9.7 * s, Math.sin(a) * 1.3 * s);
        frond.rotation.z = -Math.cos(a) * 1.15;
        frond.rotation.x = Math.sin(a) * 1.15;
        frond.castShadow = true;
        tg.add(frond);
      }
    } else if (t.kind === 'bamboo') {
      for (let b = 0; b < 5; b++) {
        const bx = Math.cos(b * 1.3) * 0.55 * s;
        const bz = Math.sin(b * 1.3) * 0.55 * s;
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * s, 0.12 * s, (6.5 + (b % 2) * 1.4) * s, 5), bambooMat);
        stalk.position.set(bx, 3.5 * s, bz);
        stalk.rotation.z = (b - 2) * 0.06;
        stalk.castShadow = true;
        tg.add(stalk);
        const tuft = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1 * s, 0), leafBright);
        tuft.position.set(bx * 1.4, 7.1 * s, bz * 1.4);
        tg.add(tuft);
      }
    } else {
      const th = (t.kind === 'banyan' || t.kind === 'peepal' ? 4.4 : 3.6) * s;
      const tr = (t.kind === 'banyan' || t.kind === 'peepal' ? 0.65 : 0.36) * s;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(tr * 0.72, tr, th, 8), trunkMat);
      trunk.position.y = th / 2;
      trunk.castShadow = true;
      tg.add(trunk);

      const canopyCount = t.kind === 'banyan' ? 5 : 3;
      for (let c = 0; c < canopyCount; c++) {
        const ang = (c / canopyCount) * Math.PI * 2;
        const rad = c === 0 ? 0 : (1.5 + (t.kind === 'banyan' ? 0.8 : 0.2)) * s;
        const cr = (c === 0 ? 3.2 : 2.3) * s * (t.kind === 'banyan' || t.kind === 'peepal' ? 1.15 : 0.9);
        const puff = new THREE.Mesh(
          new THREE.DodecahedronGeometry(cr, 1),
          c % 3 === 0 ? leafDark : c % 3 === 1 ? leafMid : leafBright,
        );
        puff.position.set(Math.cos(ang) * rad, th + (c === 0 ? 1.7 : 0.9) * s, Math.sin(ang) * rad);
        puff.scale.y = 0.72;
        puff.castShadow = true;
        puff.receiveShadow = true;
        tg.add(puff);
      }
      if (t.kind === 'banyan') {
        for (let r = 0; r < 4; r++) {
          const ra = (r / 4) * Math.PI * 2 + 0.4;
          const rootLine = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * s, 0.06 * s, th * 0.95, 5), trunkMat);
          rootLine.position.set(Math.cos(ra) * 2.0 * s, th * 0.5, Math.sin(ra) * 2.0 * s);
          tg.add(rootLine);
        }
      }
    }
    root.add(tg);
  }

  // Handpumps (Chapa-kal)
  const ironGreenMat = new THREE.MeshStandardMaterial({ color: '#27664c', roughness: 0.45, metalness: 0.65 });
  for (const hp of world.handpumps) {
    const g = new THREE.Group();
    g.position.set(hp.x, 0, hp.z);
    const slab = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 0.14, 12), concreteMat);
    slab.position.y = 0.07;
    slab.receiveShadow = true;
    g.add(slab);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 1.25, 8), ironGreenMat);
    body.position.y = 0.7;
    body.castShadow = true;
    g.add(body);
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.25, 8), ironGreenMat);
    head.position.y = 1.38;
    g.add(head);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.07, 0.07), darkMetalMat);
    handle.position.set(-0.42, 1.35, 0);
    handle.rotation.z = -0.35;
    g.add(handle);
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.42, 6), darkMetalMat);
    spout.position.set(0.22, 0.92, 0);
    spout.rotation.z = Math.PI / 2 - 0.25;
    g.add(spout);
    const puddle = new THREE.Mesh(
      new THREE.CircleGeometry(0.55, 10),
      new THREE.MeshStandardMaterial({ color: '#3b6a7c', roughness: 0.08, metalness: 0.6, transparent: true, opacity: 0.65 }),
    );
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.set(0.45, 0.15, 0);
    g.add(puddle);
    root.add(g);
  }

  // Electric Poles + Glowing Bulbs + Sagging Wires
  const poleMat = new THREE.MeshStandardMaterial({ color: '#8f8b82', roughness: 0.9 });
  const wireMat = new THREE.LineBasicMaterial({ color: '#1e1d1c', transparent: true, opacity: 0.65 });
  const xPoles = world.poles.filter((p) => Math.abs(p.z - 6.2) < 0.2).sort((a, b) => a.x - b.x);
  for (const p of world.poles) {
    const pg = new THREE.Group();
    pg.position.set(p.x, 0, p.z);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 7.6, 0.22), poleMat);
    post.position.y = 3.8;
    post.castShadow = true;
    pg.add(post);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 0.1), darkMetalMat);
    arm.position.set(0, 7.1, 0);
    pg.add(arm);
    if (p.hasBulb) {
      const lampArm = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.0, 5), darkMetalMat);
      lampArm.position.set(0, 6.2, -0.45);
      lampArm.rotation.x = Math.PI / 2 - 0.25;
      pg.add(lampArm);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), bulbGlowMat);
      bulb.position.set(0, 6.08, -0.95);
      pg.add(bulb);
    }
    root.add(pg);
  }
  // Connect power wires along Main Pakki Sadak poles
  for (let i = 0; i < xPoles.length - 1; i++) {
    const a = xPoles[i];
    const b = xPoles[i + 1];
    const pts = [];
    for (let s = 0; s <= 8; s++) {
      const t = s / 8;
      pts.push(new THREE.Vector3(a.x + (b.x - a.x) * t, 7.15 - Math.sin(t * Math.PI) * 0.65, a.z));
    }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat);
    root.add(line);
  }
  // Local street night lights near Chowk & Ghat
  for (const [lx, lz] of [
    [0, 0],
    [-28, 6],
    [28, 6],
    [54, -32],
    [-62, 6],
    [0, -44],
    [0, 42],
  ]) {
    const nl = new THREE.PointLight('#ffbf69', 0, 32, 1.5);
    nl.position.set(lx, 5.8, lz);
    root.add(nl);
    nightLights.push(nl);
  }

  // Cows & buffaloes scattered in village
  for (const c of world.cows) {
    const cow = buildCowMesh(c.color);
    cow.position.set(c.x, 0, c.z);
    cow.rotation.y = c.yaw;
    root.add(cow);
  }

  // Classic Hero Bicycle mesh parked at Apna Ghar
  const bicycleMesh = buildBicycleMesh();
  bicycleMesh.position.set(PLAYER_HOME_POS.x + 6.4, 0, PLAYER_HOME_POS.z - 6.8);
  bicycleMesh.rotation.y = 0.65;
  root.add(bicycleMesh);

  // Build 12 Farm Plots (Khet) with dynamic crop visuals
  const plotVisuals: BuiltVillage['plotVisuals'] = new Map();
  for (const p of world.plots) {
    const pg = new THREE.Group();
    pg.position.set(p.x, 0, p.z);
    const soilMat = new THREE.MeshStandardMaterial({
      map: tex.soilMap,
      color: p.watered ? '#8c7258' : '#c9ae8c',
      roughness: p.watered ? 0.45 : 0.96,
    });
    const bed = new THREE.Mesh(new THREE.BoxGeometry(p.w, 0.14, p.d), soilMat);
    bed.position.y = 0.07;
    bed.receiveShadow = true;
    pg.add(bed);

    // Raised mud bund (medh)
    const bundMat = new THREE.MeshStandardMaterial({ color: '#8f6b43', roughness: 0.96 });
    const north = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.6, 0.28, 0.45), bundMat);
    north.position.set(0, 0.14, -p.d / 2);
    const south = north.clone();
    south.position.z = p.d / 2;
    const west = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.28, p.d + 0.6), bundMat);
    west.position.set(-p.w / 2, 0.14, 0);
    const east = west.clone();
    east.position.x = p.w / 2;
    pg.add(north, south, west, east);

    const cropMeshes: THREE.Mesh[] = [];
    const cols = 6;
    const rows = 4;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cm = new THREE.Mesh(
          new THREE.ConeGeometry(0.48, 1.1, 5),
          new THREE.MeshStandardMaterial({ color: '#4f9e38', roughness: 0.85 }),
        );
        cm.position.set(
          -p.w * 0.4 + (c / (cols - 1)) * p.w * 0.8,
          0.5,
          -p.d * 0.36 + (r / (rows - 1)) * p.d * 0.72,
        );
        cm.castShadow = false;
        pg.add(cm);
        cropMeshes.push(cm);
      }
    }
    root.add(pg);
    plotVisuals.set(p.id, { group: pg, soilMat, cropMeshes, lastKey: '' });
  }

  const updatePlots = (plots: FarmPlotDef[], time: number): void => {
    for (const p of plots) {
      const vis = plotVisuals.get(p.id);
      if (!vis) continue;
      const meta = CROP_META[p.crop];
      const key = `${p.crop}_${p.stage}_${Math.round(p.growth * 10)}_${p.watered ? 1 : 0}`;
      if (vis.lastKey !== key) {
        vis.lastKey = key;
        vis.soilMat.color.set(p.stage === 'fallow' ? '#d4bf9d' : p.watered ? '#75573d' : '#b89470');
        vis.soilMat.roughness = p.watered ? 0.38 : 0.94;
        const visible = p.stage === 'sown' || p.stage === 'growing' || p.stage === 'ready';
        const hScale = p.stage === 'sown' ? 0.35 : p.stage === 'growing' ? 0.65 + p.growth * 0.5 : 1.3;
        vis.cropMeshes.forEach((m, idx) => {
          m.visible = visible;
          m.scale.set(p.stage === 'ready' ? 1.2 : 0.85, hScale, p.stage === 'ready' ? 1.2 : 0.85);
          m.position.y = 0.14 + 0.5 * hScale;
          const mat = m.material as THREE.MeshStandardMaterial;
          mat.color.set(p.stage === 'ready' ? meta.color : meta.stalkColor);
          mat.emissive.set(p.stage === 'ready' && p.owner === 'player' ? meta.color : '#000000');
          mat.emissiveIntensity = p.stage === 'ready' && p.owner === 'player' ? 0.22 : 0;
          m.rotation.y = idx * 0.5;
        });
      }
      if (p.stage === 'growing' || p.stage === 'ready') {
        const sway = Math.sin(time * 2.2 + p.x * 0.1) * 0.08;
        vis.cropMeshes.forEach((m, i) => {
          m.rotation.z = sway + Math.sin(time * 1.7 + i) * 0.03;
        });
      }
    }
  };

  // Waypoint GPS glowing beacon marker
  const waypointMarker = new THREE.Group();
  waypointMarker.visible = false;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.1, 1.65, 24),
    new THREE.MeshBasicMaterial({ color: '#f5b700', side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.2;
  waypointMarker.add(ring);
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.7, 28, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }),
  );
  beam.position.y = 14;
  waypointMarker.add(beam);
  root.add(waypointMarker);

  return {
    root,
    waterUniforms,
    windowGlowMat,
    bulbGlowMat,
    groundMat,
    roadMat,
    galiMat,
    nightLights,
    playerHouseGroup,
    plotVisuals,
    flags,
    bicycleMesh,
    dukanOpenSign,
    waypointMarker,
    smokeSources,
    updateHouseLevel,
    updatePlots,
  };
}

function makeSignBoard(map: THREE.Texture, w: number, h: number, postMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const face = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.1), new THREE.MeshStandardMaterial({ map, roughness: 0.5 }));
  g.add(face);
  const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6), postMat);
  p1.position.set(-w * 0.4, -1.1, 0);
  const p2 = p1.clone();
  p2.position.x = w * 0.4;
  g.add(p1, p2);
  return g;
}

interface HouseBuildCtx {
  brickMat: THREE.MeshStandardMaterial;
  mudMat: THREE.MeshStandardMaterial;
  getPlasterMat: (hex: string) => THREE.MeshStandardMaterial;
  khaprailMat: THREE.MeshStandardMaterial;
  tinMat: THREE.MeshStandardMaterial;
  concreteMat: THREE.MeshStandardMaterial;
  doorMat: THREE.MeshStandardMaterial;
  windowGlowMat: THREE.MeshStandardMaterial;
  bulbGlowMat: THREE.MeshBasicMaterial;
  tankMat: THREE.MeshStandardMaterial;
  darkMetalMat: THREE.MeshStandardMaterial;
  woodMat: THREE.MeshStandardMaterial;
  shutterMap: THREE.Texture;
}

function buildHouseMesh(h: HouseDef, ctx: HouseBuildCtx): THREE.Group {
  const g = new THREE.Group();
  g.position.set(h.x, 0, h.z);
  g.rotation.y = h.rotation;

  const wallMat =
    h.style === 'brick_khaprail'
      ? ctx.brickMat
      : h.style === 'mud_kachcha'
        ? ctx.mudMat
        : ctx.getPlasterMat(h.wallColor);

  const groundH = h.hasUpperFloor ? 3.4 : h.h;
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(h.w + 0.3, 0.32, h.d + 0.3), ctx.concreteMat);
  plinth.position.y = 0.16;
  plinth.receiveShadow = true;
  g.add(plinth);

  const body = new THREE.Mesh(new THREE.BoxGeometry(h.w, groundH, h.d), wallMat);
  body.position.y = 0.25 + groundH / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Upper floor for 2-story terrace houses
  if (h.hasUpperFloor) {
    const upMat = h.index % 2 === 0 ? ctx.brickMat : ctx.getPlasterMat(h.trimColor);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(h.w * 0.88, 3.0, h.d * 0.78), upMat);
    upper.position.set(0, groundH + 1.75, -h.d * 0.08);
    upper.castShadow = true;
    upper.receiveShadow = true;
    g.add(upper);

    // Front balcony slab & railing
    const rail = new THREE.Mesh(new THREE.BoxGeometry(h.w + 0.2, 0.78, 0.18), ctx.concreteMat);
    rail.position.set(0, groundH + 0.7, h.d / 2 + 0.05);
    g.add(rail);

    const upWin = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.95), ctx.windowGlowMat);
    upWin.position.set(-h.w * 0.22, groundH + 1.85, h.d * 0.32);
    g.add(upWin);
    const upWin2 = upWin.clone();
    upWin2.position.x = h.w * 0.22;
    g.add(upWin2);
  }

  // Roof types: Khaprail pitched clay tiles, flat Dhalai terrace with parapet, or Tin sheet
  const topY = h.hasUpperFloor ? groundH + 3.25 : groundH + 0.25;
  if (h.roofType === 'khaprail' && !h.hasUpperFloor) {
    const roofGeo = new THREE.ConeGeometry(Math.max(h.w, h.d) * 0.76, 1.85, 4);
    const roof = new THREE.Mesh(roofGeo, ctx.khaprailMat);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(h.w / Math.max(h.w, h.d), 1, h.d / Math.max(h.w, h.d));
    roof.position.y = topY + 0.88;
    roof.castShadow = true;
    roof.receiveShadow = true;
    g.add(roof);
  } else if (h.roofType === 'tin' && !h.hasUpperFloor) {
    const roof = new THREE.Mesh(new THREE.BoxGeometry(h.w + 0.6, 0.12, h.d + 0.7), ctx.tinMat);
    roof.position.y = topY + 0.22;
    roof.rotation.x = 0.1;
    roof.castShadow = true;
    g.add(roof);
  } else {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(h.w + 0.35, 0.22, h.d + 0.35), ctx.concreteMat);
    slab.position.y = topY + 0.08;
    slab.castShadow = true;
    slab.receiveShadow = true;
    g.add(slab);
    // Low brick parapet wall
    const pm = ctx.getPlasterMat(h.trimColor);
    const pw = h.hasUpperFloor ? h.w * 0.88 : h.w;
    const pd = h.hasUpperFloor ? h.d * 0.78 : h.d;
    const pz = h.hasUpperFloor ? -h.d * 0.08 : 0;
    const pFront = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.1, 0.52, 0.18), pm);
    pFront.position.set(0, topY + 0.42, pz + pd / 2);
    const pBack = pFront.clone();
    pBack.position.z = pz - pd / 2;
    g.add(pFront, pBack);
  }

  // Front door or rolling iron shop shutter
  if (h.style === 'dukan_front') {
    const shutter = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 2.2),
      new THREE.MeshStandardMaterial({ map: ctx.shutterMap, roughness: 0.45, metalness: 0.55 }),
    );
    shutter.position.set(0, 1.4, h.d / 2 + 0.03);
    g.add(shutter);
  } else {
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 2.05), ctx.doorMat);
    door.position.set(0, 1.32, h.d / 2 + 0.03);
    g.add(door);
  }

  // Windows (glowing at night!)
  const w1 = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.85), ctx.windowGlowMat);
  w1.position.set(-h.w * 0.3, 1.85, h.d / 2 + 0.03);
  const w2 = w1.clone();
  w2.position.x = h.w * 0.3;
  g.add(w1, w2);

  // Veranda awning (tin/khaprail chhajja)
  if (h.hasAwning) {
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(h.w * 0.92, 0.08, 1.65),
      h.roofType === 'khaprail' ? ctx.khaprailMat : ctx.tinMat,
    );
    awning.position.set(0, 2.68, h.d / 2 + 0.72);
    awning.rotation.x = 0.22;
    awning.castShadow = true;
    g.add(awning);
    for (const px of [-h.w * 0.38, h.w * 0.38]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 2.55, 6), ctx.woodMat);
      pole.position.set(px, 1.28, h.d / 2 + 1.32);
      g.add(pole);
    }
  }

  // Black Sintex water tank on flat dhalai roof
  if (h.hasTank) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.15, 10), ctx.tankMat);
    tank.position.set(h.w * 0.22, topY + 0.72, -h.d * 0.2);
    tank.castShadow = true;
    g.add(tank);
  }

  // DTH TV dish on rooftop
  if (h.hasDish) {
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6, 0, Math.PI * 2, 0, 1.1), ctx.darkMetalMat);
    dish.position.set(-h.w * 0.24, topY + 0.62, h.d * 0.12);
    dish.rotation.set(0.8, 0.4, 0);
    g.add(dish);
  }

  // Tiny warm porch bulb
  if (h.hasLight) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 5), ctx.bulbGlowMat);
    bulb.position.set(0, 2.65, h.d / 2 + 0.28);
    g.add(bulb);
  }

  return g;
}

interface LmCtx {
  brickMat: THREE.MeshStandardMaterial;
  concreteMat: THREE.MeshStandardMaterial;
  tinMat: THREE.MeshStandardMaterial;
  khaprailMat: THREE.MeshStandardMaterial;
  woodMat: THREE.MeshStandardMaterial;
  darkMetalMat: THREE.MeshStandardMaterial;
  doorMat: THREE.MeshStandardMaterial;
  windowGlowMat: THREE.MeshStandardMaterial;
  bulbGlowMat: THREE.MeshBasicMaterial;
}

function buildLandmark(
  lm: LandmarkDef,
  tex: TextureBundle,
  ctx: LmCtx,
): { group: THREE.Group; flags: THREE.Mesh[]; special?: THREE.Mesh } {
  const g = new THREE.Group();
  g.position.set(lm.x, 0, lm.z);
  const flags: THREE.Mesh[] = [];
  let special: THREE.Mesh | undefined;

  if (lm.kind === 'mandir') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(lm.w, 0.7, lm.d), new THREE.MeshStandardMaterial({ color: '#e6d3b3', roughness: 0.85 }));
    base.position.y = 0.35;
    base.receiveShadow = true;
    g.add(base);
    const sanctum = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.6, 5.6), new THREE.MeshStandardMaterial({ color: '#dc7332', roughness: 0.76 }));
    sanctum.position.y = 2.5;
    sanctum.castShadow = true;
    g.add(sanctum);
    const shikhara1 = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.9, 3.6, 8), new THREE.MeshStandardMaterial({ color: '#e68c3e', roughness: 0.68 }));
    shikhara1.position.y = 6.0;
    shikhara1.castShadow = true;
    g.add(shikhara1);
    const shikhara2 = new THREE.Mesh(new THREE.ConeGeometry(1.55, 2.6, 8), new THREE.MeshStandardMaterial({ color: '#f5b700', roughness: 0.45, metalness: 0.35 }));
    shikhara2.position.y = 9.0;
    g.add(shikhara2);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.0, 6), ctx.darkMetalMat);
    pole.position.set(0.0, 10.6, 0.0);
    g.add(pole);
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.85),
      new THREE.MeshBasicMaterial({ color: '#ff5d00', side: THREE.DoubleSide }),
    );
    flag.position.set(0.75, 11.4, 0);
    g.add(flag);
    flags.push(flag);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.5), ctx.windowGlowMat);
    door.position.set(0, 1.9, 2.84);
    g.add(door);
  } else if (lm.kind === 'masjid') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(lm.w, 4.2, lm.d), new THREE.MeshStandardMaterial({ color: '#f1f5ef', roughness: 0.82 }));
    body.position.y = 2.1;
    body.castShadow = true;
    g.add(body);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(lm.w + 0.3, 0.55, lm.d + 0.3), new THREE.MeshStandardMaterial({ color: '#1e7e5a', roughness: 0.72 }));
    trim.position.y = 4.3;
    g.add(trim);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2.7, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#f7fbf6', roughness: 0.5 }));
    dome.position.y = 4.4;
    dome.castShadow = true;
    g.add(dome);
    for (const mx of [-lm.w * 0.44, lm.w * 0.44]) {
      const min = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 8.2, 8), new THREE.MeshStandardMaterial({ color: '#f4f8f2', roughness: 0.7 }));
      min.position.set(mx, 4.1, lm.d * 0.38);
      min.castShadow = true;
      g.add(min);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.58, 1.1, 8), new THREE.MeshStandardMaterial({ color: '#1e7e5a', roughness: 0.5 }));
      cap.position.set(mx, 8.75, lm.d * 0.38);
      g.add(cap);
    }
    const arch = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.8), ctx.doorMat);
    arch.position.set(0, 1.4, lm.d / 2 + 0.04);
    g.add(arch);
  } else if (lm.kind === 'samudayik') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(lm.w, lm.h, lm.d), new THREE.MeshStandardMaterial({ color: '#ece0c4', roughness: 0.86 }));
    body.position.y = lm.h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    const band = new THREE.Mesh(new THREE.BoxGeometry(lm.w + 0.25, 0.55, lm.d + 0.25), new THREE.MeshStandardMaterial({ color: '#1e4f68', roughness: 0.75 }));
    band.position.y = lm.h - 0.1;
    g.add(band);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 1.6), new THREE.MeshStandardMaterial({ map: tex.signs.samudayik, roughness: 0.5 }));
    sign.position.set(0, 3.3, lm.d / 2 + 0.05);
    g.add(sign);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.3), ctx.doorMat);
    door.position.set(0, 1.15, lm.d / 2 + 0.04);
    g.add(door);
  } else if (lm.kind === 'vidyalaya') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(lm.w, lm.h, lm.d), new THREE.MeshStandardMaterial({ color: '#f3d99c', roughness: 0.86 }));
    body.position.y = lm.h / 2;
    body.castShadow = true;
    g.add(body);
    const awning = new THREE.Mesh(new THREE.BoxGeometry(lm.w, 0.2, 2.2), ctx.concreteMat);
    awning.position.set(0, 3.1, lm.d / 2 + 1.0);
    g.add(awning);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(7.8, 1.65), new THREE.MeshStandardMaterial({ map: tex.signs.vidyalaya, roughness: 0.5 }));
    sign.position.set(0, 3.75, lm.d / 2 + 0.06);
    g.add(sign);
    for (const px of [-6, -2, 2, 6]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 3.1, 8), ctx.concreteMat);
      col.position.set(px, 1.55, lm.d / 2 + 1.85);
      g.add(col);
    }
    // School courtyard Tricolor flagpole
    const fpole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 6.2, 6), ctx.darkMetalMat);
    fpole.position.set(11.5, 3.1, 6.0);
    g.add(fpole);
    const triCanvas = document.createElement('canvas');
    triCanvas.width = 64;
    triCanvas.height = 42;
    const tctx = triCanvas.getContext('2d')!;
    tctx.fillStyle = '#ff9933';
    tctx.fillRect(0, 0, 64, 14);
    tctx.fillStyle = '#ffffff';
    tctx.fillRect(0, 14, 64, 14);
    tctx.fillStyle = '#138808';
    tctx.fillRect(0, 28, 64, 14);
    tctx.strokeStyle = '#000080';
    tctx.beginPath();
    tctx.arc(32, 21, 5, 0, Math.PI * 2);
    tctx.stroke();
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 1.05),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(triCanvas), side: THREE.DoubleSide }),
    );
    flag.position.set(12.35, 5.55, 6.0);
    g.add(flag);
    flags.push(flag);
    // Gully Cricket pitch & wickets next to Vidyalaya!
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 11.5), new THREE.MeshStandardMaterial({ color: '#c8a97a', roughness: 0.96 }));
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.set(18, 0.06, 9);
    g.add(pitch);
    for (const sx of [-0.25, 0, 0.25]) {
      const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.9, 5), ctx.woodMat);
      stump.position.set(18 + sx, 0.45, 4.0);
      g.add(stump);
    }
  } else if (lm.kind === 'bazar') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(lm.w, lm.h, lm.d), ctx.brickMat);
    body.position.y = lm.h / 2;
    body.castShadow = true;
    g.add(body);
    const shed = new THREE.Mesh(new THREE.BoxGeometry(lm.w + 1.0, 0.14, 3.8), ctx.tinMat);
    shed.position.set(0, 3.1, -lm.d / 2 - 1.5);
    shed.rotation.x = -0.18;
    shed.castShadow = true;
    g.add(shed);
    // Chai Stall Sign & Kirana Sign facing Main Pakki Sadak (North: -Z)
    const s1 = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.25), new THREE.MeshStandardMaterial({ map: tex.signs.chai, roughness: 0.5 }));
    s1.position.set(-4.0, 3.55, -lm.d / 2 - 0.06);
    s1.rotation.y = Math.PI;
    const s2 = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.25), new THREE.MeshStandardMaterial({ map: tex.signs.kirana, roughness: 0.5 }));
    s2.position.set(4.0, 3.55, -lm.d / 2 - 0.06);
    s2.rotation.y = Math.PI;
    g.add(s1, s2);
    // Wooden chai counter & clay kulhads
    const counter = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.95, 1.1), ctx.woodMat);
    counter.position.set(-4.0, 0.48, -lm.d / 2 - 0.9);
    g.add(counter);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), ctx.bulbGlowMat);
    bulb.position.set(-4.0, 2.7, -lm.d / 2 - 2.0);
    g.add(bulb);
    const bulb2 = bulb.clone();
    bulb2.position.x = 4.0;
    g.add(bulb2);
  } else if (lm.kind === 'my_dukan') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(lm.w, lm.h, lm.d), new THREE.MeshStandardMaterial({ color: '#e3bb88', roughness: 0.85 }));
    body.position.y = lm.h / 2;
    body.castShadow = true;
    g.add(body);
    const shutter = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 2.4), new THREE.MeshStandardMaterial({ map: tex.shutterMap, roughness: 0.45, metalness: 0.5 }));
    shutter.position.set(0, 1.25, lm.d / 2 + 0.04);
    g.add(shutter);
    const awning = new THREE.Mesh(new THREE.BoxGeometry(lm.w + 0.6, 0.14, 2.6), ctx.tinMat);
    awning.position.set(0, 3.0, lm.d / 2 + 1.0);
    awning.rotation.x = 0.2;
    g.add(awning);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 1.3), new THREE.MeshStandardMaterial({ map: tex.signs.mydukan, roughness: 0.5 }));
    sign.position.set(0, 3.55, lm.d / 2 + 0.08);
    g.add(sign);
    special = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.45, 0.16),
      new THREE.MeshBasicMaterial({ color: '#e03e2d' }),
    );
    special.position.set(3.1, 2.5, lm.d / 2 + 0.2);
    g.add(special);
  } else if (lm.kind === 'petrol') {
    const office = new THREE.Mesh(new THREE.BoxGeometry(lm.w * 0.96, 3.6, lm.d * 0.36), new THREE.MeshStandardMaterial({ color: '#f3f4f6', roughness: 0.72 }));
    office.position.set(0, 1.8, -lm.d * 0.3);
    office.castShadow = true;
    g.add(office);
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(lm.w, 0.7, lm.d * 0.7), new THREE.MeshStandardMaterial({ color: '#f27413', roughness: 0.45 }));
    canopy.position.set(0, 5.2, lm.d * 0.12);
    canopy.castShadow = true;
    g.add(canopy);
    const blueTrim = new THREE.Mesh(new THREE.BoxGeometry(lm.w + 0.12, 0.22, lm.d * 0.7 + 0.12), new THREE.MeshStandardMaterial({ color: '#0f4c81', roughness: 0.45 }));
    blueTrim.position.set(0, 4.82, lm.d * 0.12);
    g.add(blueTrim);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 1.65), new THREE.MeshStandardMaterial({ map: tex.signs.petrol, roughness: 0.4 }));
    sign.position.set(0, 5.35, lm.d * 0.48);
    g.add(sign);
    for (const px of [-7.5, 0, 7.5]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 5.0, 8), new THREE.MeshStandardMaterial({ color: '#e5e7eb', roughness: 0.5 }));
      col.position.set(px, 2.5, lm.d * 0.12);
      g.add(col);
      if (px !== 0) {
        const pump = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.7, 0.55), new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.35 }));
        pump.position.set(px, 0.85, lm.d * 0.24);
        g.add(pump);
      }
    }
    // Iconic BR-56 village auto/tempo parked near pump
    const auto = new THREE.Group();
    auto.position.set(6.8, 0, 5.6);
    const aBody = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.9, 2.8), new THREE.MeshStandardMaterial({ color: '#1b6b3a', roughness: 0.5 }));
    aBody.position.y = 0.72;
    const aTop = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.75, 2.4), new THREE.MeshStandardMaterial({ color: '#f2c200', roughness: 0.55 }));
    aTop.position.y = 1.48;
    auto.add(aBody, aTop);
    g.add(auto);
  } else if (lm.kind === 'shauchalaya') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(lm.w, lm.h, lm.d), new THREE.MeshStandardMaterial({ color: '#d5eef0', roughness: 0.82 }));
    body.position.y = lm.h / 2;
    body.castShadow = true;
    g.add(body);
    const band = new THREE.Mesh(new THREE.BoxGeometry(lm.w + 0.16, 0.45, lm.d + 0.16), new THREE.MeshStandardMaterial({ color: '#256377', roughness: 0.65 }));
    band.position.y = lm.h - 0.15;
    g.add(band);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.1), new THREE.MeshStandardMaterial({ map: tex.signs.shauchalaya, roughness: 0.5 }));
    sign.position.set(0, 2.55, lm.d / 2 + 0.05);
    g.add(sign);
    for (const dx of [-1.2, 1.2]) {
      const door = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.85), new THREE.MeshStandardMaterial({ color: '#1c5a70', roughness: 0.5 }));
      door.position.set(dx, 0.92, lm.d / 2 + 0.04);
      g.add(door);
    }
  }

  return { group: g, flags, special };
}

function buildCowMesh(color: number): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.86 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.72, 1.55), mat);
  body.position.y = 0.88;
  body.castShadow = true;
  g.add(body);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.42, 0.55), mat);
  head.position.set(0, 1.18, 0.95);
  g.add(head);
  for (const lx of [-0.25, 0.25]) {
    for (const lz of [-0.55, 0.55]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.65, 6), mat);
      leg.position.set(lx, 0.32, lz);
      g.add(leg);
    }
  }
  return g;
}

export function buildBicycleMesh(): THREE.Group {
  const g = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: '#1e2421', roughness: 0.4, metalness: 0.7 });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#1a1a1a', roughness: 0.8 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: '#c4cdd1', roughness: 0.25, metalness: 0.9 });

  const fWheel = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.04, 6, 16), tireMat);
  fWheel.position.set(0, 0.4, 0.62);
  fWheel.rotation.y = Math.PI / 2;
  const rWheel = fWheel.clone();
  rWheel.position.z = -0.62;
  g.add(fWheel, rWheel);

  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 1.12), frameMat);
  bar.position.set(0, 0.88, 0);
  g.add(bar);
  const seatPost = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.62, 6), frameMat);
  seatPost.position.set(0, 0.78, -0.35);
  g.add(seatPost);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.3), tireMat);
  seat.position.set(0, 1.08, -0.35);
  g.add(seat);
  const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.82, 6), frameMat);
  fork.position.set(0, 0.78, 0.56);
  fork.rotation.x = -0.15;
  g.add(fork);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.65, 6), chromeMat);
  handle.rotation.z = Math.PI / 2;
  handle.position.set(0, 1.18, 0.48);
  g.add(handle);
  return g;
}
