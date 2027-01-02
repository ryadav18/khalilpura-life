import * as THREE from 'three';
import { CROP_META, PLAYER_HOME_POS, POKHAR_CENTER } from './constants';
import { createPokharWater } from './shaders';
import type { TextureBundle } from './textures';
import type { DogNPC, FarmPlotDef, HouseDef, LandmarkDef, VehicleDef } from './types';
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
  homeRoofGroup: THREE.Group;
  homeDoorPivot: THREE.Group;
  homeWinPivotL: THREE.Group;
  homeWinPivotR: THREE.Group;
  ceilingFan: THREE.Group;
  homeInteriorLight: THREE.PointLight;
  plotVisuals: Map<string, { group: THREE.Group; soilMat: THREE.MeshStandardMaterial; cropMeshes: THREE.Mesh[]; lastKey: string }>;
  flags: THREE.Mesh[];
  vehicleMeshes: Map<string, THREE.Group>;
  dogMeshes: Map<string, { group: THREE.Group; tail: THREE.Mesh; legMeshes: THREE.Mesh[] }>;
  sparringBag: THREE.Mesh;
  dukanOpenSign: THREE.Mesh;
  waypointMarker: THREE.Group;
  alertBeacon: THREE.Group;
  messengerBeacon: THREE.Group;
  smokeSources: THREE.Vector3[];
  impactRing: THREE.Mesh;
  updateHouseLevel: (level: number) => void;
  updatePlots: (plots: FarmPlotDef[], time: number) => void;
  updateLOD: (px: number, pz: number, maxDist: number, showGrass: boolean) => void;
}

export function buildKhalilpuraScene(world: WorldData, tex: TextureBundle): BuiltVillage {
  const root = new THREE.Group();
  const nightLights: THREE.PointLight[] = [];
  const flags: THREE.Mesh[] = [];
  const smokeSources: THREE.Vector3[] = [];
  const lodItems: Array<{ obj: THREE.Object3D; x: number; z: number; rangeMult: number }> = [];

  const groundMat = new THREE.MeshStandardMaterial({ map: tex.grassMap, roughness: 0.94, metalness: 0.0 });
  const roadMat = new THREE.MeshStandardMaterial({ map: tex.roadMap, roughness: 0.88, metalness: 0.04 });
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
  const tinMat = new THREE.MeshStandardMaterial({ map: tex.tinMap, roughness: 0.45, metalness: 0.55 });
  const concreteMat = new THREE.MeshStandardMaterial({ map: tex.concreteMap, roughness: 0.92 });
  const doorMat = new THREE.MeshStandardMaterial({ map: tex.doorMap, roughness: 0.78 });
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

  // Ground plane expanded for 640m x 640m Khalilpura open world!
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(760, 760), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);

  const rim = new THREE.Mesh(
    new THREE.RingGeometry(305, 385, 56),
    new THREE.MeshStandardMaterial({ color: '#567536', roughness: 0.95 }),
  );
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

  // Khalilpura Chowk brick circle (properly scaled tiles!)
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

  // Pokhar Pond with reflective GLSL water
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

  for (let s = 0; s < 5; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.24, 13), concreteMat);
    step.position.set(-POKHAR_CENTER.rx + 1.6 + s * 1.15, 0.42 - s * 0.09, 0);
    step.receiveShadow = true;
    pondGroup.add(step);
  }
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
    if (lm.kind === 'vidyalaya') flags.push(...built.flags);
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

  // Akhara Punching Sack near Prathamik Vidyalaya (-36, -60)
  const akharaFrame = new THREE.Group();
  akharaFrame.position.set(-36, 0, -60);
  const pLeft = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 3.2, 7), woodMat);
  pLeft.position.set(-1.1, 1.6, 0);
  const pRight = pLeft.clone();
  pRight.position.x = 1.1;
  const pTop = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.16, 0.18), woodMat);
  pTop.position.set(0, 3.15, 0);
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 6), new THREE.MeshStandardMaterial({ color: '#c4a46b' }));
  rope.position.set(0, 2.75, 0);
  const sparringBag = new THREE.Mesh(
    new THREE.CylinderGeometry(0.36, 0.34, 1.35, 10),
    new THREE.MeshStandardMaterial({ color: '#b88c5a', roughness: 0.92 }),
  );
  sparringBag.position.set(0, 1.75, 0);
  sparringBag.castShadow = true;
  akharaFrame.add(pLeft, pRight, pTop, rope, sparringBag);
  root.add(akharaFrame);

  // WALKABLE FURNISHED "APNA GHAR" WITH HINGED DOOR, HINGED WINDOWS, CUTAWAY ROOF & CEILING FAN!
  const playerHouseGroup = new THREE.Group();
  playerHouseGroup.position.set(PLAYER_HOME_POS.x, 0, PLAYER_HOME_POS.z);
  root.add(playerHouseGroup);

  const homeRoofGroup = new THREE.Group();
  const homeDoorPivot = new THREE.Group();
  const homeWinPivotL = new THREE.Group();
  const homeWinPivotR = new THREE.Group();
  const ceilingFan = new THREE.Group();
  const homeInteriorLight = new THREE.PointLight('#ffce73', 2.2, 16, 1.4);
  homeInteriorLight.position.set(0, 3.1, 0);

  const plasterCache = new Map<string, THREE.MeshStandardMaterial>();
  const getPlasterMat = (hex: string): THREE.MeshStandardMaterial => {
    let m = plasterCache.get(hex);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color: hex, bumpMap: tex.plasterBump, bumpScale: 0.04, roughness: 0.9 });
      plasterCache.set(hex, m);
    }
    return m;
  };

  const updateHouseLevel = (level: number): void => {
    while (playerHouseGroup.children.length > 0) playerHouseGroup.remove(playerHouseGroup.children[0]);
    while (homeRoofGroup.children.length > 0) homeRoofGroup.remove(homeRoofGroup.children[0]);
    while (homeDoorPivot.children.length > 0) homeDoorPivot.remove(homeDoorPivot.children[0]);
    while (homeWinPivotL.children.length > 0) homeWinPivotL.remove(homeWinPivotL.children[0]);
    while (homeWinPivotR.children.length > 0) homeWinPivotR.remove(homeWinPivotR.children[0]);
    while (ceilingFan.children.length > 0) ceilingFan.remove(ceilingFan.children[0]);

    const hw = 5.0;
    const hd = 4.0;
    const wt = 0.32;
    const wallH = level >= 3 ? 3.8 : 3.4;
    const wMat = level === 1 ? brickMat : level === 2 ? getPlasterMat('#ebd2ae') : getPlasterMat('#f4e6cc');
    const inWallMat = new THREE.MeshStandardMaterial({ color: '#f3e7ce', roughness: 0.9 });

    // Tiled terracotta interior floor
    const floorMat = new THREE.MeshStandardMaterial({ color: '#c48358', bumpMap: tex.kharanjaBump, bumpScale: 0.03, roughness: 0.72 });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 0.3, 0.18, hd * 2 + 0.3), floorMat);
    floor.position.y = 0.09;
    floor.receiveShadow = true;
    playerHouseGroup.add(floor);

    // Back (South) wall
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, wallH, wt), wMat);
    backWall.position.set(0, wallH / 2, hd - wt / 2);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    playerHouseGroup.add(backWall);

    // West & East side walls
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(wt, wallH, hd * 2), wMat);
    leftWall.position.set(-hw + wt / 2, wallH / 2, 0);
    leftWall.castShadow = true;
    const rightWall = leftWall.clone();
    rightWall.position.x = hw - wt / 2;
    playerHouseGroup.add(leftWall, rightWall);

    // Front (North) wall SPLIT around Doorway (-1.2 to +1.2) AND Window cutouts!
    const buildFrontPanel = (x1: number, x2: number, y1: number, y2: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(x2 - x1, y2 - y1, wt), wMat);
      m.position.set((x1 + x2) / 2, (y1 + y2) / 2, -hd + wt / 2);
      m.castShadow = true;
      m.receiveShadow = true;
      playerHouseGroup.add(m);
    };
    // Center lintel above door (door height 2.35m)
    buildFrontPanel(-1.2, 1.2, 2.35, wallH);
    // Flanking pillars beside door
    buildFrontPanel(-2.2, -1.2, 0, wallH);
    buildFrontPanel(1.2, 2.2, 0, wallH);
    // Outer corners beside windows (-3.9..-2.2 and +2.2..+3.9 are open window bays between y=1.1..2.35!)
    buildFrontPanel(-hw, -3.9, 0, wallH);
    buildFrontPanel(3.9, hw, 0, wallH);
    buildFrontPanel(-3.9, -2.2, 0, 1.1);
    buildFrontPanel(-3.9, -2.2, 2.35, wallH);
    buildFrontPanel(2.2, 3.9, 0, 1.1);
    buildFrontPanel(2.2, 3.9, 2.35, wallH);

    // REAL HINGED FRONT DOOR (pivots at x=-1.2!)
    homeDoorPivot.position.set(-1.18, 0.16, -hd + wt / 2);
    const doorSlab = new THREE.Mesh(new THREE.BoxGeometry(2.34, 2.2, 0.12), doorMat);
    doorSlab.position.set(1.17, 1.1, 0);
    doorSlab.castShadow = true;
    homeDoorPivot.add(doorSlab);
    playerHouseGroup.add(homeDoorPivot);

    // REAL HINGED WINDOW SHUTTERS (swing open for air & sunlight!)
    const shutterMat = new THREE.MeshStandardMaterial({ color: '#3b7080', roughness: 0.7 });
    homeWinPivotL.position.set(-3.9, 1.72, -hd + 0.04);
    const wSlabL = new THREE.Mesh(new THREE.BoxGeometry(1.66, 1.22, 0.09), shutterMat);
    wSlabL.position.set(0.83, 0, 0);
    homeWinPivotL.add(wSlabL);
    homeWinPivotR.position.set(3.9, 1.72, -hd + 0.04);
    const wSlabR = new THREE.Mesh(new THREE.BoxGeometry(1.66, 1.22, 0.09), shutterMat);
    wSlabR.position.set(-0.83, 0, 0);
    homeWinPivotR.add(wSlabR);
    playerHouseGroup.add(homeWinPivotL, homeWinPivotR);

    // Subtle window grille bars (looks authentically Bihar!)
    for (const wx of [-3.55, -3.05, -2.55, 2.55, 3.05, 3.55]) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.22, 5), darkMetalMat);
      bar.position.set(wx, 1.72, -hd + 0.22);
      playerHouseGroup.add(bar);
    }

    // FURNISHED INTERIOR (visible when door opens or player steps inside!)
    // Inner Charpai bed with quilt (+2.2, +1.4)
    const cotFrame = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.14, 1.4), woodMat);
    cotFrame.position.set(2.2, 0.56, 1.4);
    const quilt = new THREE.Mesh(
      new THREE.BoxGeometry(2.08, 0.1, 1.25),
      new THREE.MeshStandardMaterial({ color: '#c0392b', roughness: 0.9 }),
    );
    quilt.position.set(2.2, 0.66, 1.4);
    const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.85), new THREE.MeshStandardMaterial({ color: '#f5efe6', roughness: 0.95 }));
    pillow.position.set(2.9, 0.75, 1.4);
    playerHouseGroup.add(cotFrame, quilt, pillow);

    // Inner kitchen chulha & brass matka pots (-2.3, +1.4)
    const counter = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.78, 0.95), inWallMat);
    counter.position.set(-2.3, 0.45, 2.9);
    const pot = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), new THREE.MeshStandardMaterial({ color: '#423934', roughness: 0.45, metalness: 0.45 }));
    pot.position.set(-2.6, 1.02, 2.8);
    const matka = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), new THREE.MeshStandardMaterial({ color: '#a84f2b', roughness: 0.8 }));
    matka.position.set(-1.6, 1.08, 2.85);
    playerHouseGroup.add(counter, pot, matka);

    // Wooden table + steel trunk + wall frame
    const table = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 1.0), woodMat);
    table.position.set(0, 0.82, 2.2);
    const trunk = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.58, 0.65), new THREE.MeshStandardMaterial({ color: '#3b6d4f', roughness: 0.5, metalness: 0.4 }));
    trunk.position.set(3.8, 0.42, -0.5);
    playerHouseGroup.add(table, trunk);

    // Spinning Ceiling Fan + Warm hanging bulb
    ceilingFan.position.set(0, wallH - 0.4, 0);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.45, 6), darkMetalMat);
    rod.position.y = 0.22;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.12, 10), new THREE.MeshStandardMaterial({ color: '#6b472d' }));
    ceilingFan.add(rod, hub);
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.04, 0.22), new THREE.MeshStandardMaterial({ color: '#d8c7a3' }));
      const ang = (b / 3) * Math.PI * 2;
      blade.position.set(Math.cos(ang) * 0.72, 0, Math.sin(ang) * 0.72);
      blade.rotation.y = -ang;
      ceilingFan.add(blade);
    }
    const iBulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), bulbGlowMat);
    iBulb.position.set(0, -0.18, 0);
    ceilingFan.add(iBulb);
    playerHouseGroup.add(ceilingFan, homeInteriorLight);

    // Porch awning & Nameplate
    const awning = new THREE.Mesh(new THREE.BoxGeometry(hw * 1.9, 0.1, 1.8), level === 1 ? khaprailMat : tinMat);
    awning.position.set(0, 2.75, -hd - 0.75);
    awning.rotation.x = -0.18;
    playerHouseGroup.add(awning);

    const plateCanvas = document.createElement('canvas');
    plateCanvas.width = 256;
    plateCanvas.height = 64;
    const pctx = plateCanvas.getContext('2d')!;
    pctx.fillStyle = '#8b2f1b';
    pctx.fillRect(0, 0, 256, 64);
    pctx.strokeStyle = '#ffd98a';
    pctx.lineWidth = 4;
    pctx.strokeRect(4, 4, 248, 56);
    pctx.fillStyle = '#fff3cf';
    pctx.font = 'bold 28px sans-serif';
    pctx.textAlign = 'center';
    pctx.fillText(`APNA GHAR (L${level})`, 128, 41);
    const ptex = new THREE.CanvasTexture(plateCanvas);
    ptex.colorSpace = THREE.SRGBColorSpace;
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.56), new THREE.MeshStandardMaterial({ map: ptex, roughness: 0.5 }));
    plate.position.set(0, 3.0, -hd - 0.06);
    plate.rotation.y = Math.PI;
    playerHouseGroup.add(plate);

    // Removable / Cutaway ROOF Group (hides cleanly when player steps inside!)
    if (level === 1) {
      const roof = new THREE.Mesh(new THREE.ConeGeometry(7.2, 2.0, 4), khaprailMat);
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(1.05, 1, 0.85);
      roof.position.y = wallH + 0.95;
      roof.castShadow = true;
      homeRoofGroup.add(roof);
    } else {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 0.5, 0.25, hd * 2 + 0.5), concreteMat);
      slab.position.y = wallH + 0.12;
      slab.castShadow = true;
      homeRoofGroup.add(slab);
      if (level >= 3) {
        const up = new THREE.Mesh(new THREE.BoxGeometry(hw * 1.65, 2.9, hd * 1.45), wMat);
        up.position.set(0, wallH + 1.65, 0.6);
        up.castShadow = true;
        homeRoofGroup.add(up);
        const solar = new THREE.Mesh(
          new THREE.BoxGeometry(2.8, 0.08, 1.5),
          new THREE.MeshStandardMaterial({ color: '#1b355c', metalness: 0.72, roughness: 0.24 }),
        );
        solar.position.set(1.8, wallH + 3.25, 0.6);
        solar.rotation.x = 0.25;
        homeRoofGroup.add(solar);
      }
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.15, 10), tankMat);
      tank.position.set(3.2, wallH + 0.75, 2.2);
      homeRoofGroup.add(tank);
    }
    playerHouseGroup.add(homeRoofGroup);
  };
  updateHouseLevel(1);

  // Home backyard Swachh Shauchalaya
  const homeToilet = new THREE.Group();
  homeToilet.position.set(PLAYER_HOME_POS.x - 3.5, 0, PLAYER_HOME_POS.z + 8.5);
  const tWalls = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.4, 2.2), brickMat);
  tWalls.position.y = 1.2;
  tWalls.castShadow = true;
  homeToilet.add(tWalls);
  const tRoof = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.16, 2.5), concreteMat);
  tRoof.position.y = 2.48;
  homeToilet.add(tRoof);
  const tDoor = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 1.8), new THREE.MeshStandardMaterial({ color: '#2b7088', roughness: 0.65 }));
  tDoor.position.set(0, 0.9, -1.12);
  tDoor.rotation.y = Math.PI;
  homeToilet.add(tDoor);
  root.add(homeToilet);

  smokeSources.push(new THREE.Vector3(PLAYER_HOME_POS.x - 2.3, 3.6, PLAYER_HOME_POS.z + 2.8));

  const homeLight = new THREE.PointLight('#ffbd61', 0, 22, 1.8);
  homeLight.position.set(PLAYER_HOME_POS.x, 3.2, PLAYER_HOME_POS.z - 5.5);
  root.add(homeLight);
  nightLights.push(homeLight);

  // Khet Kinara rustic bamboo screen
  const khetSign = new THREE.Group();
  khetSign.position.set(-136, 0, 72);
  for (let i = -2; i <= 2; i++) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 1.8, 6), new THREE.MeshStandardMaterial({ color: '#b59d59', roughness: 0.9 }));
    pole.position.set(i * 0.45, 0.9, 0);
    khetSign.add(pole);
  }
  root.add(khetSign);

  // Build all 107 other village houses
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
    if (h.index % 14 === 0) smokeSources.push(new THREE.Vector3(h.x, h.h + 0.6, h.z));
  }

  // Peepal Chabutra
  const chabutra = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.6, 0.56, 16), brickMat);
  chabutra.position.set(-10, 0.28, 8);
  chabutra.castShadow = true;
  chabutra.receiveShadow = true;
  root.add(chabutra);

  // Realistic Bihar Village Trees (Bark Texture, Branching Limbs, Layered Canopies, Curved Palms & Bamboo!)
  const trunkMat = new THREE.MeshStandardMaterial({
    color: '#6b4e38',
    map: tex.barkMap,
    bumpMap: tex.barkBump,
    bumpScale: 0.08,
    roughness: 0.94,
  });
  const aerialRootMat = new THREE.MeshStandardMaterial({ color: '#5c4634', roughness: 0.96 });
  const leafDark = new THREE.MeshStandardMaterial({ color: '#265022', roughness: 0.9 });
  const leafMid = new THREE.MeshStandardMaterial({ color: '#386f2d', roughness: 0.87 });
  const leafBright = new THREE.MeshStandardMaterial({ color: '#518834', roughness: 0.85 });
  const leafWarm = new THREE.MeshStandardMaterial({ color: '#619639', roughness: 0.84 });
  const bambooMat = new THREE.MeshStandardMaterial({ color: '#698f3a', roughness: 0.68 });
  const bambooNodeMat = new THREE.MeshStandardMaterial({ color: '#455e24', roughness: 0.82 });

  for (let ti = 0; ti < world.trees.length; ti++) {
    const t = world.trees[ti];
    const tg = new THREE.Group();
    tg.position.set(t.x, 0, t.z);
    const s = t.scale;
    const fineGroup = new THREE.Group();
    tg.add(fineGroup);

    if (t.kind === 'palm') {
      // Slightly curved Bihar Taar / Date Palm with ringed bark segments
      const segs = 5;
      const leanX = Math.sin(ti * 1.7) * 0.65 * s;
      const leanZ = Math.cos(ti * 2.3) * 0.45 * s;
      let curX = 0;
      let curZ = 0;
      const hSeg = (10.4 * s) / segs;
      for (let i = 0; i < segs; i++) {
        const f = i / segs;
        const rBot = (0.34 - f * 0.14) * s;
        const rTop = (0.34 - ((i + 1) / segs) * 0.14) * s;
        const segMesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, hSeg + 0.15 * s, 8), trunkMat);
        segMesh.position.set(curX + (leanX / segs) * 0.5, (i + 0.5) * hSeg, curZ + (leanZ / segs) * 0.5);
        segMesh.rotation.z = -(leanX / (10.4 * s)) * 0.8;
        segMesh.rotation.x = (leanZ / (10.4 * s)) * 0.8;
        segMesh.castShadow = i < 3;
        tg.add(segMesh);
        curX += leanX / segs;
        curZ += leanZ / segs;
      }
      // Crown radiating drooping fronds
      const crownY = 10.2 * s;
      for (let f = 0; f < 9; f++) {
        const a = (f / 9) * Math.PI * 2 + (ti % 3) * 0.3;
        const frondPivot = new THREE.Group();
        frondPivot.position.set(curX, crownY, curZ);
        frondPivot.rotation.y = a;
        const blade = new THREE.Mesh(new THREE.ConeGeometry(0.48 * s, 3.8 * s, 4), f % 2 === 0 ? leafMid : leafDark);
        blade.position.set(0, 0.3 * s, 1.75 * s);
        blade.rotation.x = 1.24 + (f % 3) * 0.14;
        blade.scale.set(1.0, 1.0, 0.28);
        frondPivot.add(blade);
        if (f < 5) {
          tg.add(frondPivot);
        } else {
          fineGroup.add(frondPivot);
        }
      }
    } else if (t.kind === 'bamboo') {
      // Leaning clustered Bamboo grove with node rings
      for (let b = 0; b < 6; b++) {
        const ang = b * 1.05 + ti * 0.4;
        const bx = Math.cos(ang) * 0.58 * s;
        const bz = Math.sin(ang) * 0.58 * s;
        const bh = (6.6 + (b % 3) * 1.1) * s;
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.065 * s, 0.115 * s, bh, 6), bambooMat);
        stalk.position.set(bx, bh * 0.5, bz);
        stalk.rotation.z = -Math.cos(ang) * 0.08;
        stalk.rotation.x = Math.sin(ang) * 0.08;
        tg.add(stalk);
        const tuft = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05 * s, 0), b % 2 === 0 ? leafBright : leafMid);
        tuft.position.set(bx * 1.6, bh * 0.96, bz * 1.6);
        tuft.scale.set(1.2, 0.72, 1.2);
        tg.add(tuft);
        if (b < 3) {
          for (let n = 1; n <= 3; n++) {
            const ring = new THREE.Mesh(new THREE.TorusGeometry(0.095 * s, 0.015 * s, 4, 6), bambooNodeMat);
            ring.rotation.x = Math.PI / 2;
            ring.position.set(bx, (bh * n) / 4, bz);
            fineGroup.add(ring);
          }
        }
      }
    } else {
      const isGiant = t.kind === 'banyan' || t.kind === 'peepal';
      const th = (isGiant ? 4.5 : 3.7) * s;
      const tr = (isGiant ? 0.68 : 0.38) * s;
      // Gnarled tapered trunk
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(tr * 0.62, tr * 1.18, th, 9), trunkMat);
      trunk.position.y = th / 2;
      trunk.castShadow = true;
      trunk.receiveShadow = true;
      tg.add(trunk);

      // Flared base root buttresses (LOD fine detail)
      const rootCount = isGiant ? 4 : 3;
      for (let r = 0; r < rootCount; r++) {
        const ra = (r / rootCount) * Math.PI * 2 + ti * 0.6;
        const buttress = new THREE.Mesh(new THREE.CylinderGeometry(tr * 0.16, tr * 0.34, 1.25 * s, 5), trunkMat);
        buttress.position.set(Math.cos(ra) * tr * 0.78, 0.42 * s, Math.sin(ra) * tr * 0.78);
        buttress.rotation.z = -Math.cos(ra) * 0.52;
        buttress.rotation.x = Math.sin(ra) * 0.52;
        fineGroup.add(buttress);
      }

      // Spreading angled primary branches
      const brCount = isGiant ? 4 : 3;
      for (let b = 0; b < brCount; b++) {
        const ba = (b / brCount) * Math.PI * 2 + ti * 0.9;
        const blen = (isGiant ? 2.9 : 2.1) * s;
        const br = new THREE.Mesh(new THREE.CylinderGeometry(tr * 0.18, tr * 0.34, blen, 6), trunkMat);
        br.position.set(Math.cos(ba) * blen * 0.34, th * 0.86 + blen * 0.25, Math.sin(ba) * blen * 0.34);
        br.rotation.z = -Math.cos(ba) * 0.88;
        br.rotation.x = Math.sin(ba) * 0.88;
        fineGroup.add(br);

        // Banyan hanging aerial roots (iconic rural Bihar landmark touch!)
        if (t.kind === 'banyan') {
          const ar = new THREE.Mesh(new THREE.CylinderGeometry(0.045 * s, 0.055 * s, th * 0.95, 5), aerialRootMat);
          ar.position.set(Math.cos(ba) * 2.0 * s, th * 0.48, Math.sin(ba) * 2.0 * s);
          fineGroup.add(ar);
        }
      }

      // Rich irregular multi-layer foliage crown (dark underside + mid core + sunlit bright tops!)
      const canopyCount = t.kind === 'banyan' ? 7 : isGiant ? 5 : 4;
      for (let c = 0; c < canopyCount; c++) {
        const ang = (c / canopyCount) * Math.PI * 2 + ti * 0.5;
        const rad = c === 0 ? 0 : (isGiant ? 2.05 : 1.38) * s;
        const cr = (c === 0 ? (isGiant ? 3.2 : 2.45) : (isGiant ? 2.3 : 1.75)) * s;
        const mat = c === 0 ? leafBright : c % 3 === 1 ? leafDark : c % 3 === 2 ? leafMid : leafWarm;
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(cr, 1), mat);
        puff.position.set(
          Math.cos(ang) * rad,
          th + (c === 0 ? 2.05 : 0.72 + (c % 2) * 0.55) * s,
          Math.sin(ang) * rad,
        );
        puff.scale.set(1.0 + (c % 2) * 0.14, 0.66 + (c % 3) * 0.06, 1.0);
        puff.rotation.y = ang;
        puff.castShadow = c < 2;
        puff.receiveShadow = true;
        tg.add(puff);
      }
    }
    lodItems.push({ obj: fineGroup, x: t.x, z: t.z, rangeMult: 1.0 });
    root.add(tg);
  }

  // Lush Instanced Swaying Grass Tufts & Roadside Wild Shrubs (distance-culled via LOD!)
  const grassTuftGeo = new THREE.ConeGeometry(0.14, 0.52, 4);
  grassTuftGeo.translate(0, 0.24, 0);
  const grassTuftMat = new THREE.MeshStandardMaterial({ color: '#4d7c2b', roughness: 0.92 });
  const maxGrass = 1350;
  const grassInst = new THREE.InstancedMesh(grassTuftGeo, grassTuftMat, maxGrass);
  const shrubGeo = new THREE.DodecahedronGeometry(0.75, 0);
  const shrubMat = new THREE.MeshStandardMaterial({ color: '#3b6a2c', roughness: 0.9 });
  const maxShrubs = 160;
  const shrubInst = new THREE.InstancedMesh(shrubGeo, shrubMat, maxShrubs);
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  let gIdx = 0;
  let sIdx = 0;
  let randSeed = 44261;
  const sRand = () => {
    randSeed = (randSeed * 1664525 + 1013904223) >>> 0;
    return randSeed / 4294967296;
  };
  for (let attempt = 0; attempt < 4200 && gIdx < maxGrass; attempt++) {
    const gx = (sRand() - 0.5) * 440;
    const gz = (sRand() - 0.5) * 440;
    if (world.isOnRoad(gx, gz)) continue;
    // Skip Pokhar water oval & player home pad
    const pdx = (gx - POKHAR_CENTER.x) / (POKHAR_CENTER.rx + 0.5);
    const pdz = (gz - POKHAR_CENTER.z) / (POKHAR_CENTER.rz + 0.5);
    if (pdx * pdx + pdz * pdz < 1.02) continue;
    if (Math.abs(gx - PLAYER_HOME_POS.x) < 6.5 && Math.abs(gz - PLAYER_HOME_POS.z) < 5.5) continue;
    let inHouse = false;
    for (let hi = 0; hi < world.houses.length; hi++) {
      const h = world.houses[hi];
      if (Math.abs(gx - h.x) < h.w * 0.6 && Math.abs(gz - h.z) < h.d * 0.6) {
        inHouse = true;
        break;
      }
    }
    if (inHouse) continue;

    const sc = 0.72 + sRand() * 0.95;
    dummy.position.set(gx, 0, gz);
    dummy.rotation.set((sRand() - 0.5) * 0.25, sRand() * Math.PI * 2, (sRand() - 0.5) * 0.25);
    dummy.scale.set(sc * 1.1, sc, sc * 1.1);
    dummy.updateMatrix();
    grassInst.setMatrixAt(gIdx, dummy.matrix);
    // Natural tint mix: fresh green, sun-kissed lime, tiny hint of Bihar dry gold grass
    cTmp.setHex(gIdx % 7 === 0 ? 0x7c8e38 : gIdx % 3 === 0 ? 0x5d8d31 : 0x3f6e27);
    grassInst.setColorAt(gIdx, cTmp);
    gIdx++;

    if (sIdx < maxShrubs && sRand() < 0.14 && Math.hypot(gx, gz) > 16) {
      const ssc = 0.65 + sRand() * 0.75;
      dummy.position.set(gx + 0.5, 0.35 * ssc, gz + 0.5);
      dummy.rotation.set(0, sRand() * Math.PI * 2, 0);
      dummy.scale.set(ssc * 1.25, ssc * 0.75, ssc);
      dummy.updateMatrix();
      shrubInst.setMatrixAt(sIdx, dummy.matrix);
      cTmp.setHex(sIdx % 3 === 0 ? 0x315c26 : sIdx % 3 === 1 ? 0x457532 : 0x538438);
      shrubInst.setColorAt(sIdx, cTmp);
      sIdx++;
    }
  }
  grassInst.count = gIdx;
  grassInst.instanceMatrix.needsUpdate = true;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  shrubInst.count = sIdx;
  shrubInst.instanceMatrix.needsUpdate = true;
  if (shrubInst.instanceColor) shrubInst.instanceColor.needsUpdate = true;
  root.add(grassInst, shrubInst);

  // Golden Bhusa (haystack) mounds near khet field edges — classic Arwal Bihar village sight!
  const hayMat = new THREE.MeshStandardMaterial({ color: '#c9a64c', roughness: 0.96 });
  for (const [hx, hz, hs] of [
    [-112, 34, 1.3],
    [-132, 92, 1.6],
    [142, 46, 1.4],
    [164, -22, 1.2],
  ]) {
    const mound = new THREE.Mesh(new THREE.ConeGeometry(2.6 * hs, 2.8 * hs, 10), hayMat);
    mound.position.set(hx, 1.3 * hs, hz);
    mound.castShadow = true;
    mound.receiveShadow = true;
    root.add(mound);
    lodItems.push({ obj: mound, x: hx, z: hz, rangeMult: 1.5 });
  }

  // Handpumps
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

  // Electric Poles + Wires
  const poleMat = new THREE.MeshStandardMaterial({ color: '#8f8b82', roughness: 0.9 });
  const wireMat = new THREE.LineBasicMaterial({ color: '#1e1d1c', transparent: true, opacity: 0.65 });
  const xPoles = world.poles.filter((p) => Math.abs(p.z - 6.2) < 0.2).sort((a, b) => a.x - b.x);
  for (const p of world.poles) {
    const pg = new THREE.Group();
    pg.position.set(p.x, 0, p.z);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 7.6, 0.22), poleMat);
    post.position.y = 3.8;
    pg.add(post);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 0.1), darkMetalMat);
    arm.position.set(0, 7.1, 0);
    pg.add(arm);
    if (p.hasBulb) {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), bulbGlowMat);
      bulb.position.set(0, 6.08, -0.95);
      pg.add(bulb);
    }
    root.add(pg);
  }
  for (let i = 0; i < xPoles.length - 1; i++) {
    const a = xPoles[i];
    const b = xPoles[i + 1];
    const pts = [];
    for (let s = 0; s <= 8; s++) {
      const t = s / 8;
      pts.push(new THREE.Vector3(a.x + (b.x - a.x) * t, 7.15 - Math.sin(t * Math.PI) * 0.65, a.z));
    }
    root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat));
  }
  for (const [lx, lz] of [
    [0, 0],
    [-28, 6],
    [28, 6],
    [54, -24],
    [-62, 6],
    [0, -44],
    [0, 42],
  ]) {
    const nl = new THREE.PointLight('#ffbf69', 0, 32, 1.5);
    nl.position.set(lx, 5.8, lz);
    root.add(nl);
    nightLights.push(nl);
  }

  // Cows
  for (const c of world.cows) {
    const cow = buildCowMesh(c.color);
    cow.position.set(c.x, 0, c.z);
    cow.rotation.y = c.yaw;
    root.add(cow);
  }

  // 4 Animated Roaming Village Dogs (Moti, Shiro, Kali, Sheru!)
  const dogMeshes = new Map<string, { group: THREE.Group; tail: THREE.Mesh; legMeshes: THREE.Mesh[] }>();
  for (const d of world.dogs) {
    const dm = buildDogMesh(d);
    dm.group.position.set(d.x, 0, d.z);
    root.add(dm.group);
    dogMeshes.set(d.id, dm);
  }

  // 4 Drivable BR-56 Vehicle Meshes!
  const vehicleMeshes = new Map<string, THREE.Group>();
  for (const v of world.vehicles) {
    const vm = buildVehicleMesh(v, tex.headlightGlowMap);
    vm.position.set(v.x, 0, v.z);
    vm.rotation.y = v.yaw;
    root.add(vm);
    vehicleMeshes.set(v.id, vm);
  }

  // Farm Plots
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
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 6; c++) {
        const cm = new THREE.Mesh(
          new THREE.ConeGeometry(0.48, 1.1, 5),
          new THREE.MeshStandardMaterial({ color: '#4f9e38', roughness: 0.85 }),
        );
        cm.position.set(-p.w * 0.4 + (c / 5) * p.w * 0.8, 0.5, -p.d * 0.36 + (r / 3) * p.d * 0.72);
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

  // Waypoint GPS glowing beacon
  const waypointMarker = new THREE.Group();
  waypointMarker.visible = false;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.1, 1.65, 24),
    new THREE.MeshBasicMaterial({ color: '#f5b700', side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.2;
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.7, 28, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }),
  );
  beam.position.y = 14;
  waypointMarker.add(ring, beam);
  root.add(waypointMarker);

  // Distress Alert Beacon (pulsing red ring above harassing Badmash!)
  const alertBeacon = new THREE.Group();
  alertBeacon.visible = false;
  const aRing = new THREE.Mesh(
    new THREE.RingGeometry(1.1, 1.55, 24),
    new THREE.MeshBasicMaterial({ color: '#ef4444', side: THREE.DoubleSide, transparent: true, opacity: 0.92 }),
  );
  aRing.rotation.x = -Math.PI / 2;
  aRing.position.y = 0.24;
  const aBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.55, 22, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false }),
  );
  aBeam.position.y = 11;
  alertBeacon.add(aRing, aBeam);
  root.add(alertBeacon);

  // Messenger Beacon (spinning golden exclamation above villager running to alert you!)
  const messengerBeacon = new THREE.Group();
  messengerBeacon.visible = false;
  const mDot = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.24, 0),
    new THREE.MeshBasicMaterial({ color: '#facc15' }),
  );
  mDot.position.y = 2.7;
  const mBar = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.55, 0.14),
    new THREE.MeshBasicMaterial({ color: '#ef4444' }),
  );
  mBar.position.y = 3.25;
  messengerBeacon.add(mDot, mBar);
  root.add(messengerBeacon);

  // Combat / Water splash expanding ring FX
  const impactRing = new THREE.Mesh(
    new THREE.RingGeometry(0.3, 0.75, 20),
    new THREE.MeshBasicMaterial({ color: '#ffd166', side: THREE.DoubleSide, transparent: true, opacity: 0 }),
  );
  impactRing.rotation.x = -Math.PI / 2;
  impactRing.position.y = 0.15;
  root.add(impactRing);

  const updateLOD = (px: number, pz: number, maxDist: number, showGrass: boolean): void => {
    grassInst.visible = showGrass;
    shrubInst.visible = showGrass;
    for (let i = 0; i < lodItems.length; i++) {
      const it = lodItems[i];
      const limit = maxDist * it.rangeMult;
      const dx = it.x - px;
      const dz = it.z - pz;
      it.obj.visible = dx * dx + dz * dz <= limit * limit;
    }
  };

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
    homeRoofGroup,
    homeDoorPivot,
    homeWinPivotL,
    homeWinPivotR,
    ceilingFan,
    homeInteriorLight,
    plotVisuals,
    flags,
    vehicleMeshes,
    dogMeshes,
    sparringBag,
    dukanOpenSign,
    waypointMarker,
    alertBeacon,
    messengerBeacon,
    smokeSources,
    impactRing,
    updateHouseLevel,
    updatePlots,
    updateLOD,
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

  const wallMat = h.style === 'brick_khaprail' ? ctx.brickMat : h.style === 'mud_kachcha' ? ctx.mudMat : ctx.getPlasterMat(h.wallColor);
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

  if (h.hasUpperFloor) {
    const upMat = h.index % 2 === 0 ? ctx.brickMat : ctx.getPlasterMat(h.trimColor);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(h.w * 0.88, 3.0, h.d * 0.78), upMat);
    upper.position.set(0, groundH + 1.75, -h.d * 0.08);
    upper.castShadow = true;
    g.add(upper);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(h.w + 0.2, 0.78, 0.18), ctx.concreteMat);
    rail.position.set(0, groundH + 0.7, h.d / 2 + 0.05);
    g.add(rail);
  }

  const topY = h.hasUpperFloor ? groundH + 3.25 : groundH + 0.25;
  if (h.roofType === 'khaprail' && !h.hasUpperFloor) {
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(h.w, h.d) * 0.76, 1.85, 4), ctx.khaprailMat);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(h.w / Math.max(h.w, h.d), 1, h.d / Math.max(h.w, h.d));
    roof.position.y = topY + 0.88;
    roof.castShadow = true;
    g.add(roof);
  } else if (h.roofType === 'tin' && !h.hasUpperFloor) {
    const roof = new THREE.Mesh(new THREE.BoxGeometry(h.w + 0.6, 0.12, h.d + 0.7), ctx.tinMat);
    roof.position.y = topY + 0.22;
    roof.rotation.x = 0.1;
    g.add(roof);
  } else {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(h.w + 0.35, 0.22, h.d + 0.35), ctx.concreteMat);
    slab.position.y = topY + 0.08;
    g.add(slab);
    // Authentic low brick parapet rim common on Arwal / Bihar pukka homes
    const parF = new THREE.Mesh(new THREE.BoxGeometry(h.w + 0.35, 0.55, 0.16), ctx.brickMat);
    parF.position.set(0, topY + 0.45, h.d / 2 + 0.08);
    const parB = parF.clone();
    parB.position.z = -h.d / 2 - 0.08;
    const parL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.55, h.d + 0.18), ctx.brickMat);
    parL.position.set(-h.w / 2 - 0.08, topY + 0.45, 0);
    const parR = parL.clone();
    parR.position.x = h.w / 2 + 0.08;
    g.add(parF, parB, parL, parR);
  }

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

  const w1 = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.85), ctx.windowGlowMat);
  w1.position.set(-h.w * 0.3, 1.85, h.d / 2 + 0.03);
  const w2 = w1.clone();
  w2.position.x = h.w * 0.3;
  g.add(w1, w2);

  if (h.hasAwning) {
    const awning = new THREE.Mesh(new THREE.BoxGeometry(h.w * 0.92, 0.08, 1.65), h.roofType === 'khaprail' ? ctx.khaprailMat : ctx.tinMat);
    awning.position.set(0, 2.68, h.d / 2 + 0.72);
    awning.rotation.x = 0.22;
    g.add(awning);
  }
  if (h.hasTank) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.15, 10), ctx.tankMat);
    tank.position.set(h.w * 0.22, topY + 0.72, -h.d * 0.2);
    g.add(tank);
  }
  if (h.hasDish) {
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6, 0, Math.PI * 2, 0, 1.1), ctx.darkMetalMat);
    dish.position.set(-h.w * 0.24, topY + 0.62, h.d * 0.12);
    dish.rotation.set(0.8, 0.4, 0);
    g.add(dish);
  }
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

function buildLandmark(lm: LandmarkDef, tex: TextureBundle, ctx: LmCtx): { group: THREE.Group; flags: THREE.Mesh[]; special?: THREE.Mesh } {
  const g = new THREE.Group();
  g.position.set(lm.x, 0, lm.z);
  const flags: THREE.Mesh[] = [];
  let special: THREE.Mesh | undefined;

  if (lm.kind === 'mandir') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(lm.w, 0.7, lm.d), new THREE.MeshStandardMaterial({ color: '#e6d3b3', roughness: 0.85 }));
    base.position.y = 0.35;
    const sanctum = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.6, 5.6), new THREE.MeshStandardMaterial({ color: '#dc7332', roughness: 0.76 }));
    sanctum.position.y = 2.5;
    sanctum.castShadow = true;
    const s1 = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.9, 3.6, 8), new THREE.MeshStandardMaterial({ color: '#e68c3e', roughness: 0.68 }));
    s1.position.y = 6.0;
    const s2 = new THREE.Mesh(new THREE.ConeGeometry(1.55, 2.6, 8), new THREE.MeshStandardMaterial({ color: '#f5b700', roughness: 0.45, metalness: 0.35 }));
    s2.position.y = 9.0;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.0, 6), ctx.darkMetalMat);
    pole.position.y = 10.6;
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.85), new THREE.MeshBasicMaterial({ color: '#ff5d00', side: THREE.DoubleSide }));
    flag.position.set(0.75, 11.4, 0);
    flags.push(flag);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.5), ctx.windowGlowMat);
    door.position.set(0, 1.9, 2.84);
    g.add(base, sanctum, s1, s2, pole, flag, door);
  } else if (lm.kind === 'masjid') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(lm.w, 4.2, lm.d), new THREE.MeshStandardMaterial({ color: '#f1f5ef', roughness: 0.82 }));
    body.position.y = 2.1;
    body.castShadow = true;
    const trim = new THREE.Mesh(new THREE.BoxGeometry(lm.w + 0.3, 0.55, lm.d + 0.3), new THREE.MeshStandardMaterial({ color: '#1e7e5a', roughness: 0.72 }));
    trim.position.y = 4.3;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2.7, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#f7fbf6', roughness: 0.5 }));
    dome.position.y = 4.4;
    g.add(body, trim, dome);
    for (const mx of [-lm.w * 0.44, lm.w * 0.44]) {
      const min = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 8.2, 8), new THREE.MeshStandardMaterial({ color: '#f4f8f2', roughness: 0.7 }));
      min.position.set(mx, 4.1, lm.d * 0.38);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.58, 1.1, 8), new THREE.MeshStandardMaterial({ color: '#1e7e5a', roughness: 0.5 }));
      cap.position.set(mx, 8.75, lm.d * 0.38);
      g.add(min, cap);
    }
    const arch = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.8), ctx.doorMat);
    arch.position.set(0, 1.4, lm.d / 2 + 0.04);
    g.add(arch);
  } else if (lm.kind === 'samudayik') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(lm.w, lm.h, lm.d), new THREE.MeshStandardMaterial({ color: '#ece0c4', roughness: 0.86 }));
    body.position.y = lm.h / 2;
    body.castShadow = true;
    const band = new THREE.Mesh(new THREE.BoxGeometry(lm.w + 0.25, 0.55, lm.d + 0.25), new THREE.MeshStandardMaterial({ color: '#1e4f68', roughness: 0.75 }));
    band.position.y = lm.h - 0.1;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 1.6), new THREE.MeshStandardMaterial({ map: tex.signs.samudayik, roughness: 0.5 }));
    sign.position.set(0, 3.3, lm.d / 2 + 0.05);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.3), ctx.doorMat);
    door.position.set(0, 1.15, lm.d / 2 + 0.04);
    g.add(body, band, sign, door);
  } else if (lm.kind === 'vidyalaya') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(lm.w, lm.h, lm.d), new THREE.MeshStandardMaterial({ color: '#f3d99c', roughness: 0.86 }));
    body.position.y = lm.h / 2;
    body.castShadow = true;
    const awning = new THREE.Mesh(new THREE.BoxGeometry(lm.w, 0.2, 2.2), ctx.concreteMat);
    awning.position.set(0, 3.1, lm.d / 2 + 1.0);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(7.8, 1.65), new THREE.MeshStandardMaterial({ map: tex.signs.vidyalaya, roughness: 0.5 }));
    sign.position.set(0, 3.75, lm.d / 2 + 0.06);
    g.add(body, awning, sign);
    for (const px of [-6, -2, 2, 6]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 3.1, 8), ctx.concreteMat);
      col.position.set(px, 1.55, lm.d / 2 + 1.85);
      g.add(col);
    }
    const fpole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 6.2, 6), ctx.darkMetalMat);
    fpole.position.set(11.5, 3.1, 6.0);
    const tc = document.createElement('canvas');
    tc.width = 64;
    tc.height = 42;
    const tctx = tc.getContext('2d')!;
    tctx.fillStyle = '#ff9933';
    tctx.fillRect(0, 0, 64, 14);
    tctx.fillStyle = '#fff';
    tctx.fillRect(0, 14, 64, 14);
    tctx.fillStyle = '#138808';
    tctx.fillRect(0, 28, 64, 14);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.05), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(tc), side: THREE.DoubleSide }));
    flag.position.set(12.35, 5.55, 6.0);
    flags.push(flag);
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 11.5), new THREE.MeshStandardMaterial({ color: '#c8a97a', roughness: 0.96 }));
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.set(18, 0.06, 9);
    g.add(fpole, flag, pitch);
    for (const sx of [-0.25, 0, 0.25]) {
      const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.9, 5), ctx.woodMat);
      stump.position.set(18 + sx, 0.45, 4.0);
      g.add(stump);
    }
  } else if (lm.kind === 'bazar') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(lm.w, lm.h, lm.d), ctx.brickMat);
    body.position.y = lm.h / 2;
    body.castShadow = true;
    const shed = new THREE.Mesh(new THREE.BoxGeometry(lm.w + 1.0, 0.14, 3.8), ctx.tinMat);
    shed.position.set(0, 3.1, -lm.d / 2 - 1.5);
    shed.rotation.x = -0.18;
    // Bamboo awning support posts
    for (const px of [-lm.w * 0.48, -lm.w * 0.12, lm.w * 0.12, lm.w * 0.48]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 2.85, 6), ctx.woodMat);
      post.position.set(px, 1.42, -lm.d / 2 - 3.1);
      g.add(post);
    }
    const s1 = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.25), new THREE.MeshStandardMaterial({ map: tex.signs.chai, roughness: 0.5 }));
    s1.position.set(-4.0, 3.55, -lm.d / 2 - 0.06);
    s1.rotation.y = Math.PI;
    const s2 = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.25), new THREE.MeshStandardMaterial({ map: tex.signs.kirana, roughness: 0.5 }));
    s2.position.set(4.0, 3.55, -lm.d / 2 - 0.06);
    s2.rotation.y = Math.PI;
    const counter = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.95, 1.1), ctx.woodMat);
    counter.position.set(-4.0, 0.48, -lm.d / 2 - 0.9);
    // Steel chai kettle + glass biscuit jars + wooden customer bench!
    const steelMat = new THREE.MeshStandardMaterial({ color: '#cfd8dc', roughness: 0.25, metalness: 0.85 });
    const kettle = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), steelMat);
    kettle.position.set(-4.6, 1.18, -lm.d / 2 - 0.85);
    const jarMat = new THREE.MeshStandardMaterial({ color: '#f5deb3', transparent: true, opacity: 0.8, roughness: 0.2 });
    const jar1 = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.34, 8), jarMat);
    jar1.position.set(-2.9, 1.12, -lm.d / 2 - 0.85);
    const jar2 = jar1.clone();
    jar2.position.x = -2.45;
    const benchSeat = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.09, 0.45), ctx.woodMat);
    benchSeat.position.set(-4.0, 0.48, -lm.d / 2 - 2.65);
    const bLeg1 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.46, 0.42), ctx.woodMat);
    bLeg1.position.set(-5.0, 0.23, -lm.d / 2 - 2.65);
    const bLeg2 = bLeg1.clone();
    bLeg2.position.x = -3.0;
    // Burlap ration sacks outside Kirana side!
    const sackMat = new THREE.MeshStandardMaterial({ color: '#a8895c', roughness: 0.95 });
    for (const [sx, sz, sh] of [[3.2, -lm.d / 2 - 1.2, 0.72], [4.1, -lm.d / 2 - 1.15, 0.65], [3.65, -lm.d / 2 - 1.85, 0.58]]) {
      const sack = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, sh, 8), sackMat);
      sack.position.set(sx, sh / 2, sz);
      g.add(sack);
    }
    g.add(body, shed, s1, s2, counter, kettle, jar1, jar2, benchSeat, bLeg1, bLeg2);
  } else if (lm.kind === 'my_dukan') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(lm.w, lm.h, lm.d), new THREE.MeshStandardMaterial({ color: '#e3bb88', roughness: 0.85 }));
    body.position.y = lm.h / 2;
    body.castShadow = true;
    const shutter = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 2.4), new THREE.MeshStandardMaterial({ map: tex.shutterMap, roughness: 0.45, metalness: 0.5 }));
    shutter.position.set(0, 1.25, lm.d / 2 + 0.04);
    const awning = new THREE.Mesh(new THREE.BoxGeometry(lm.w + 0.6, 0.14, 2.6), ctx.tinMat);
    awning.position.set(0, 3.0, lm.d / 2 + 1.0);
    awning.rotation.x = 0.2;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 1.3), new THREE.MeshStandardMaterial({ map: tex.signs.mydukan, roughness: 0.5 }));
    sign.position.set(0, 3.55, lm.d / 2 + 0.08);
    special = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.45, 0.16), new THREE.MeshBasicMaterial({ color: '#e03e2d' }));
    special.position.set(3.1, 2.5, lm.d / 2 + 0.2);
    // Wooden crate + terracotta matka beside Apni Dukan entrance
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.58, 0.65), ctx.woodMat);
    crate.position.set(-2.9, 0.29, lm.d / 2 + 0.72);
    const matka = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), new THREE.MeshStandardMaterial({ color: '#a84f2b', roughness: 0.82 }));
    matka.position.set(2.9, 0.28, lm.d / 2 + 0.78);
    g.add(body, shutter, awning, sign, special, crate, matka);
  } else if (lm.kind === 'petrol') {
    const office = new THREE.Mesh(new THREE.BoxGeometry(lm.w * 0.96, 3.6, lm.d * 0.36), new THREE.MeshStandardMaterial({ color: '#f3f4f6', roughness: 0.72 }));
    office.position.set(0, 1.8, -lm.d * 0.3);
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(lm.w, 0.7, lm.d * 0.7), new THREE.MeshStandardMaterial({ color: '#f27413', roughness: 0.45 }));
    canopy.position.set(0, 5.2, lm.d * 0.12);
    const blueTrim = new THREE.Mesh(new THREE.BoxGeometry(lm.w + 0.12, 0.22, lm.d * 0.7 + 0.12), new THREE.MeshStandardMaterial({ color: '#0f4c81', roughness: 0.45 }));
    blueTrim.position.set(0, 4.82, lm.d * 0.12);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 1.65), new THREE.MeshStandardMaterial({ map: tex.signs.petrol, roughness: 0.4 }));
    sign.position.set(0, 5.35, lm.d * 0.48);
    g.add(office, canopy, blueTrim, sign);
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
  } else if (lm.kind === 'shauchalaya') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(lm.w, lm.h, lm.d), new THREE.MeshStandardMaterial({ color: '#d5eef0', roughness: 0.82 }));
    body.position.y = lm.h / 2;
    const band = new THREE.Mesh(new THREE.BoxGeometry(lm.w + 0.16, 0.45, lm.d + 0.16), new THREE.MeshStandardMaterial({ color: '#256377', roughness: 0.65 }));
    band.position.y = lm.h - 0.15;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.1), new THREE.MeshStandardMaterial({ map: tex.signs.shauchalaya, roughness: 0.5 }));
    sign.position.set(0, 2.55, lm.d / 2 + 0.05);
    g.add(body, band, sign);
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
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.42, 0.55), mat);
  head.position.set(0, 1.18, 0.95);
  g.add(body, head);
  for (const lx of [-0.25, 0.25]) {
    for (const lz of [-0.55, 0.55]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.65, 6), mat);
      leg.position.set(lx, 0.32, lz);
      g.add(leg);
    }
  }
  return g;
}

function buildDogMesh(d: DogNPC): { group: THREE.Group; tail: THREE.Mesh; legMeshes: THREE.Mesh[] } {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: d.color, roughness: 0.9 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.68), mat);
  body.position.y = 0.42;
  body.castShadow = true;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.28), mat);
  head.position.set(0, 0.56, 0.38);
  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.14), mat);
  snout.position.set(0, 0.52, 0.54);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.26, 0.06), mat);
  tail.position.set(0, 0.58, -0.34);
  tail.rotation.x = -0.5;
  g.add(body, head, snout, tail);
  const legMeshes: THREE.Mesh[] = [];
  for (const lx of [-0.11, 0.11]) {
    for (const lz of [-0.24, 0.24]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.3, 5), mat);
      leg.position.set(lx, 0.15, lz);
      g.add(leg);
      legMeshes.push(leg);
    }
  }
  return { group: g, tail, legMeshes };
}

function createPlateTexture(text: string, bg = '#facc15', fg = '#111827'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = '#1f2937';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 56);
  ctx.fillStyle = fg;
  ctx.font = 'bold 30px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(text, 128, 43);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildVehicleMesh(v: VehicleDef, headlightGlowMap?: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x161618, roughness: 0.92, metalness: 0.05 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.88 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.16, metalness: 0.95 });
  const bodyMat = new THREE.MeshStandardMaterial({ color: v.color, roughness: 0.26, metalness: 0.45 });
  const blackGlossMat = new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.35, metalness: 0.55 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x26201c, roughness: 0.78 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff7cc, emissive: 0xffe48a, emissiveIntensity: 0.9, roughness: 0.15 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0x991b1b, emissiveIntensity: 0.6, roughness: 0.2 });

  const makeWheel = (radius: number, width: number, hubColor = 0xcbd5e1, spoked = false): THREE.Group => {
    const wg = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.TorusGeometry(radius - width * 0.35, width * 0.36, 10, 22), tireMat);
    tire.rotation.y = Math.PI / 2;
    tire.castShadow = true;
    wg.add(tire);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.52, radius * 0.52, width * 0.65, 12), new THREE.MeshStandardMaterial({ color: hubColor, metalness: 0.8, roughness: 0.25 }));
    hub.rotation.z = Math.PI / 2;
    wg.add(hub);
    const spokes = spoked ? 6 : 5;
    for (let i = 0; i < spokes; i++) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(width * 0.22, radius * 1.35, 0.03), rimMat);
      sp.rotation.x = (i / spokes) * Math.PI;
      wg.add(sp);
    }
    return wg;
  };

  const addHeadlightCone = (y: number, z: number, wide = 1.9, len = 10.5) => {
    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.13, 0.12, 12), chromeMat);
    bezel.rotation.x = Math.PI / 2;
    bezel.position.set(0, y, z - 0.03);
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), headMat);
    lens.position.set(0, y, z + 0.02);
    lens.name = 'headlight_lens';
    // Soft feathered headlight cone (gradient fades cleanly to 0 at far edge so zero hard diagonal cutoff!)
    const beamCanvas = document.createElement('canvas');
    beamCanvas.width = 16;
    beamCanvas.height = 128;
    const bctx = beamCanvas.getContext('2d')!;
    const bg = bctx.createLinearGradient(0, 0, 0, 128);
    bg.addColorStop(0, 'rgba(255,255,255,0.95)');
    bg.addColorStop(0.35, 'rgba(255,255,255,0.42)');
    bg.addColorStop(0.8, 'rgba(255,255,255,0.08)');
    bg.addColorStop(1, 'rgba(255,255,255,0)');
    bctx.fillStyle = bg;
    bctx.fillRect(0, 0, 16, 128);
    const beamAlpha = new THREE.CanvasTexture(beamCanvas);

    // Tilted gently downward so beam touches the pakki road ahead instead of floating flat in mid-air!
    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(wide, len, 18, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffeeb3,
        alphaMap: beamAlpha,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    beam.rotation.x = -Math.PI / 2 + 0.13;
    beam.position.set(0, y - 0.42, z + len * 0.48);
    beam.name = 'headlight_beam';
    // Soft feathered warm light splash right on the road surface ahead
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(wide * 2.8, len * 1.15),
      new THREE.MeshBasicMaterial({
        map: headlightGlowMap,
        color: 0xfff3b8,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(0, 0.09, z + len * 0.56);
    glow.name = 'headlight_glow';
    g.add(bezel, lens, beam, glow);
  };

  const addPlate = (text: string, x: number, y: number, z: number, rotY = Math.PI, bg = '#facc15') => {
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.12),
      new THREE.MeshStandardMaterial({ map: createPlateTexture(text, bg), roughness: 0.4 }),
    );
    plate.position.set(x, y, z);
    plate.rotation.y = rotY;
    g.add(plate);
  };

  if (v.kind === 'cycle') {
    const fw = makeWheel(0.39, 0.09, 0xd4d4d8, true);
    fw.position.set(0, 0.39, 0.62);
    fw.name = 'wheel_f';
    const rw = makeWheel(0.39, 0.09, 0xd4d4d8, true);
    rw.position.set(0, 0.39, -0.62);
    rw.name = 'wheel_r';
    // Classic diamond steel frame tubes
    const topTube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.9, 6), bodyMat);
    topTube.rotation.x = Math.PI / 2;
    topTube.position.set(0, 0.88, 0.04);
    const downTube = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.88, 6), bodyMat);
    downTube.rotation.x = -0.82;
    downTube.position.set(0, 0.66, 0.16);
    const seatTube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.72, 6), bodyMat);
    seatTube.rotation.x = 0.25;
    seatTube.position.set(0, 0.72, -0.26);
    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.02, 0.78, 6), bodyMat);
    fork.rotation.x = -0.18;
    fork.position.set(0, 0.74, 0.56);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.07, 0.28), seatMat);
    seat.position.set(0, 1.07, -0.34);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.68, 8), chromeMat);
    handle.rotation.z = Math.PI / 2;
    handle.position.set(0, 1.15, 0.48);
    // Front basket + rear steel carrier rack
    const basket = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.24), chromeMat);
    basket.position.set(0, 1.02, 0.68);
    const carrier = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.5), chromeMat);
    carrier.position.set(0, 0.82, -0.62);
    // Curved mudguards
    const mgF = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.03, 5, 10, Math.PI * 0.75), blackGlossMat);
    mgF.rotation.y = Math.PI / 2;
    mgF.rotation.z = 0.4;
    mgF.position.set(0, 0.39, 0.62);
    const mgR = mgF.clone();
    mgR.position.z = -0.62;
    g.add(fw, rw, topTube, downTube, seatTube, fork, seat, handle, basket, carrier, mgF, mgR);
    addHeadlightCone(0.95, 0.78, 1.2, 6.5);
  } else if (v.kind === 'bike') {
    // Sleek Realistic Red-Black Splendor Commuter Motorcycle!
    const fw = makeWheel(0.37, 0.16, 0x94a3b8);
    fw.position.set(0, 0.37, 0.76);
    fw.name = 'wheel_f';
    const rw = makeWheel(0.37, 0.18, 0x94a3b8);
    rw.position.set(0, 0.37, -0.72);
    rw.name = 'wheel_r';
    // Dual front chrome forks & rear shocks
    for (const side of [-0.11, 0.11]) {
      const fFork = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 0.76, 8), chromeMat);
      fFork.position.set(side, 0.68, 0.68);
      fFork.rotation.x = -0.22;
      const shock = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.46, 6), chromeMat);
      shock.position.set(side * 1.1, 0.56, -0.66);
      shock.rotation.x = 0.32;
      g.add(fFork, shock);
    }
    // Sculpted glossy fuel tank + side cowls
    const tank = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 10), bodyMat);
    tank.scale.set(0.88, 0.72, 1.55);
    tank.position.set(0, 0.94, 0.22);
    tank.castShadow = true;
    const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.56), blackGlossMat);
    cowl.position.set(0, 0.72, -0.05);
    const engine = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.36, 0.48), chromeMat);
    engine.position.set(0, 0.5, 0.05);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.13, 0.86), seatMat);
    seat.position.set(0, 0.82, -0.44);
    const rearGrab = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.02, 5, 10, Math.PI), chromeMat);
    rearGrab.position.set(0, 0.9, -0.88);
    rearGrab.rotation.x = Math.PI / 2;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.26), bodyMat);
    visor.position.set(0, 1.1, 0.58);
    visor.rotation.x = -0.25;
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.8, 8), chromeMat);
    handle.rotation.z = Math.PI / 2;
    handle.position.set(0, 1.18, 0.48);
    // Dual chrome side mirrors
    for (const mx of [-0.36, 0.36]) {
      const mStem = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.2, 5), chromeMat);
      mStem.position.set(mx, 1.28, 0.48);
      mStem.rotation.z = mx < 0 ? 0.35 : -0.35;
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.02), chromeMat);
      mirror.position.set(mx * 1.12, 1.38, 0.48);
      g.add(mStem, mirror);
    }
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 1.05, 10), chromeMat);
    exhaust.rotation.x = Math.PI / 2 - 0.06;
    exhaust.position.set(0.22, 0.38, -0.44);
    const mudF = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.44), bodyMat);
    mudF.position.set(0, 0.72, 0.72);
    const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.08), tailMat);
    tailLight.position.set(0, 0.83, -0.94);
    tailLight.name = 'brake_light';
    g.add(fw, rw, tank, cowl, engine, seat, rearGrab, visor, handle, exhaust, mudF, tailLight);
    addHeadlightCone(1.06, 0.76, 1.85, 11.5);
    addPlate('BR-56 D 4426', 0, 0.65, -0.98, Math.PI, '#f8fafc');
    addPlate('BR-56 D 4426', 0, 0.88, 0.74, 0, '#f8fafc');
  } else if (v.kind === 'auto') {
    // Detailed Green-Yellow Bihar BR-56 Auto-Rickshaw (Tempo) with proper driver seat & taller roof!
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xf4c400, roughness: 0.38, metalness: 0.15 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.78 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.76, 2.75), bodyMat);
    base.position.y = 0.68;
    base.castShadow = true;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.14, 2.77), yellowMat);
    stripe.position.y = 0.86;
    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.72, 0.56), bodyMat);
    nose.position.set(0, 0.72, 1.28);
    // Front driver seat + handlebar steering column!
    const driverSeat = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 0.44), seatMat);
    driverSeat.position.set(0, 0.88, 0.34);
    const driverBack = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.42, 0.08), seatMat);
    driverBack.position.set(0, 1.12, 0.14);
    const autoCol = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.56, 6), blackGlossMat);
    autoCol.position.set(0, 1.04, 0.96);
    autoCol.rotation.x = 0.2;
    const autoHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.68, 8), chromeMat);
    autoHandle.rotation.z = Math.PI / 2;
    autoHandle.position.set(0, 1.32, 0.9);
    // Windshield frame + tinted glass
    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(1.38, 0.76),
      new THREE.MeshStandardMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.52, roughness: 0.08, metalness: 0.3 }),
    );
    glass.position.set(0, 1.56, 1.08);
    glass.rotation.x = -0.15;
    // Taller arched roof canopy + vertical pillars so driver's head sits cleanly inside!
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.84, 2.38, 12, 1, false, 0, Math.PI), canopyMat);
    roof.rotation.z = Math.PI / 2;
    roof.rotation.y = Math.PI / 2;
    roof.scale.set(1, 0.52, 1);
    roof.position.set(0, 2.08, -0.14);
    roof.castShadow = true;
    for (const px of [-0.72, 0.72]) {
      for (const pz of [0.92, -0.15, -1.25]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.18, 6), blackGlossMat);
        post.position.set(px, 1.6, pz);
        g.add(post);
      }
    }
    // Passenger bench & spare tire on rear!
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.22, 0.58), seatMat);
    bench.position.set(0, 0.95, -0.82);
    const spare = makeWheel(0.28, 0.14, 0x334155);
    spare.rotation.y = Math.PI / 2;
    spare.position.set(0, 0.78, -1.46);
    const fw = makeWheel(0.3, 0.16, 0xe2e8f0);
    fw.position.set(0, 0.3, 1.18);
    fw.name = 'wheel_f';
    const rwl = makeWheel(0.3, 0.18, 0xe2e8f0);
    rwl.position.set(-0.78, 0.3, -0.92);
    rwl.name = 'wheel_r';
    const rwr = makeWheel(0.3, 0.18, 0xe2e8f0);
    rwr.position.set(0.78, 0.3, -0.92);
    rwr.name = 'wheel_r';
    const tL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.08), tailMat);
    tL.position.set(-0.56, 0.65, -1.42);
    tL.name = 'brake_light';
    const tR = tL.clone();
    tR.position.x = 0.56;
    g.add(base, stripe, nose, driverSeat, driverBack, autoCol, autoHandle, glass, roof, bench, spare, fw, rwl, rwr, tL, tR);
    addHeadlightCone(0.84, 1.58, 2.2, 12.0);
    addPlate('BR-56 PA 0248', 0, 0.48, -1.42, Math.PI, '#facc15');
    addPlate('BR-56 PA 0248', 0, 0.46, 1.58, 0, '#facc15');
  } else {
    // Detailed Red BR-56 Kisan Tractor with grille, fenders, muffler & steering wheel!
    const bonnet = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.86, 2.02), bodyMat);
    bonnet.position.set(0, 1.15, 0.58);
    bonnet.castShadow = true;
    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.64, 0.12), chromeMat);
    grille.position.set(0, 1.12, 1.58);
    const engineBlock = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.62, 1.45), blackGlossMat);
    engineBlock.position.set(0, 0.72, 0.4);
    const cabBase = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.56, 1.15), bodyMat);
    cabBase.position.set(0, 1.14, -0.82);
    // Heavy rear mudguard fenders
    for (const fx of [-0.94, 0.94]) {
      const fender = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 1.35), bodyMat);
      fender.position.set(fx, 1.58, -0.78);
      g.add(fender);
    }
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 1.35, 8), blackGlossMat);
    exhaust.position.set(0.46, 2.02, 1.0);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.16), chromeMat);
    cap.position.set(0.46, 2.7, 1.0);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.2, 0.56), seatMat);
    seat.position.set(0, 1.62, -0.76);
    const steerCol = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.78, 8), blackGlossMat);
    steerCol.position.set(0, 1.75, -0.18);
    steerCol.rotation.x = 0.5;
    const steerWheel = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.032, 6, 14), blackGlossMat);
    steerWheel.position.set(0, 2.05, -0.36);
    steerWheel.rotation.x = 0.95;
    // Huge rear lug tires + front steer tires
    const rwl = makeWheel(0.78, 0.44, 0xfacc15);
    rwl.position.set(-0.98, 0.78, -0.78);
    rwl.name = 'wheel_r';
    const rwr = makeWheel(0.78, 0.44, 0xfacc15);
    rwr.position.set(0.98, 0.78, -0.78);
    rwr.name = 'wheel_r';
    const fwl = makeWheel(0.44, 0.26, 0xfacc15);
    fwl.position.set(-0.76, 0.44, 1.28);
    fwl.name = 'wheel_f';
    const fwr = makeWheel(0.44, 0.26, 0xfacc15);
    fwr.position.set(0.76, 0.44, 1.28);
    fwr.name = 'wheel_f';
    const tL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.08), tailMat);
    tL.position.set(-0.92, 1.58, -1.46);
    tL.name = 'brake_light';
    const tR = tL.clone();
    tR.position.x = 0.92;
    g.add(bonnet, grille, engineBlock, cabBase, exhaust, cap, seat, steerCol, steerWheel, rwl, rwr, fwl, fwr, tL, tR);
    addHeadlightCone(1.22, 1.66, 2.4, 13.0);
    addPlate('BR-56 T 8044', 0, 1.0, -1.44, Math.PI, '#facc15');
  }
  return g;
}
