import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { CROP_META, PLAYER_HOME_POS, POKHAR_CENTER } from './constants';
import { applyHeightFog, applySubsurfaceScattering, getGlobalPBR } from './pbrTextures';
import { createPokharWater } from './shaders';
import type { TextureBundle } from './textures';
import type { FarmPlotDef, HouseDef, LandmarkDef, VehicleDef } from './types';
import type { WorldData } from './worldData';

export interface BuiltVillage {
  root: THREE.Group;
  waterUniforms: Record<string, THREE.IUniform>;
  foliageUniforms: { uTime: THREE.IUniform<number>; uWind: THREE.IUniform<number> };
  sssSunDirUniform: THREE.IUniform<THREE.Vector3>;
  volFogUniforms: {
    uVolFogColor: THREE.IUniform<THREE.Color>;
    uVolFogDensity: THREE.IUniform<number>;
    uVolFogHeight: THREE.IUniform<number>;
  };
  pokharReflector: Reflector | null;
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

  const pbr = getGlobalPBR();
  const sssSunDirUniform: THREE.IUniform<THREE.Vector3> = { value: new THREE.Vector3(0.5, 0.7, 0.35).normalize() };
  const volFogUniforms = {
    uVolFogColor: { value: new THREE.Color('#dfe8f0') },
    uVolFogDensity: { value: 0.0022 },
    uVolFogHeight: { value: 11.5 },
  };

  // Full PBR Materials: Albedo (sRGB) + Procedural FBM Normal + Roughness + AO + Height Volumetric Fog!
  const groundMat = new THREE.MeshStandardMaterial({
    map: tex.grassMap,
    normalMap: pbr.grass.normal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: pbr.grass.roughness,
    aoMap: pbr.grass.ao,
    aoMapIntensity: 0.55,
    roughness: 0.94,
    metalness: 0.0,
  });
  applyHeightFog(groundMat, 'ground', volFogUniforms);

  const roadMat = new THREE.MeshStandardMaterial({
    map: tex.roadMap,
    normalMap: pbr.road.normal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: pbr.road.roughness,
    aoMap: pbr.road.ao,
    aoMapIntensity: 0.65,
    roughness: 0.86,
    metalness: 0.08,
    envMapIntensity: 1.25,
  });
  applyHeightFog(roadMat, 'road', volFogUniforms);

  const galiMat = new THREE.MeshStandardMaterial({
    map: tex.kharanjaMap,
    normalMap: pbr.kharanja.normal,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: pbr.kharanja.roughness,
    aoMap: pbr.kharanja.ao,
    aoMapIntensity: 0.72,
    roughness: 0.88,
    metalness: 0.04,
  });
  applyHeightFog(galiMat, 'gali', volFogUniforms);

  const shoulderMat = new THREE.MeshStandardMaterial({
    map: tex.soilMap,
    color: '#c2a47c',
    normalMap: pbr.plaster.normal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 0.97,
    metalness: 0.0,
  });
  applyHeightFog(shoulderMat, 'shoulder', volFogUniforms);

  const brickMat = new THREE.MeshStandardMaterial({
    map: tex.brickMap,
    normalMap: pbr.brick.normal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughnessMap: pbr.brick.roughness,
    aoMap: pbr.brick.ao,
    aoMapIntensity: 0.72,
    roughness: 0.88,
  });
  applyHeightFog(brickMat, 'brick', volFogUniforms);

  const mudMat = new THREE.MeshStandardMaterial({
    map: tex.mudWallMap,
    normalMap: pbr.plaster.normal,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: pbr.plaster.roughness,
    aoMap: pbr.plaster.ao,
    aoMapIntensity: 0.52,
    roughness: 0.94,
  });
  applyHeightFog(mudMat, 'mud', volFogUniforms);

  const khaprailMat = new THREE.MeshStandardMaterial({
    map: tex.khaprailMap,
    normalMap: pbr.khaprail.normal,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughnessMap: pbr.khaprail.roughness,
    aoMap: pbr.khaprail.ao,
    aoMapIntensity: 0.7,
    roughness: 0.8,
  });
  applyHeightFog(khaprailMat, 'khaprail', volFogUniforms);

  const tinMat = new THREE.MeshStandardMaterial({
    map: tex.tinMap,
    normalMap: pbr.metalBrushed.normal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: pbr.metalBrushed.roughness,
    roughness: 0.36,
    metalness: 0.72,
    envMapIntensity: 1.35,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    map: tex.concreteMap,
    normalMap: pbr.concrete.normal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: pbr.concrete.roughness,
    aoMap: pbr.concrete.ao,
    aoMapIntensity: 0.62,
    roughness: 0.88,
  });
  applyHeightFog(concreteMat, 'concrete', volFogUniforms);

  const doorMat = new THREE.MeshStandardMaterial({
    map: tex.doorMap,
    normalMap: pbr.bark.normal,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughness: 0.74,
  });
  const windowGlowMat = new THREE.MeshStandardMaterial({
    map: tex.windowGlowMap,
    emissive: new THREE.Color('#ffaa3b'),
    emissiveMap: tex.windowGlowMap,
    emissiveIntensity: 0.0,
    roughness: 0.22,
    metalness: 0.2,
    envMapIntensity: 1.2,
  });
  // HDR bright bulb color triggers selective UnrealBloomPass!
  const bulbGlowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.15, 0.68) });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: '#2b2d30',
    normalMap: pbr.metalBrushed.normal,
    normalScale: new THREE.Vector2(0.4, 0.4),
    roughness: 0.32,
    metalness: 0.86,
    envMapIntensity: 1.25,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: '#6b472d',
    normalMap: pbr.bark.normal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.84,
  });
  const tankMat = new THREE.MeshStandardMaterial({
    color: '#1b1d20',
    roughness: 0.36,
    metalness: 0.18,
    envMapIntensity: 1.1,
  });

  // Ground plane preserved for 640m x 640m Khalilpura open world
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

  // Roads, Brick-Paved Galis & Mud/Gravel Shoulders (exact existing coordinates & widths!)
  // Scale UVs directly on top faces so all roads & Chowk share roadMat/galiMat (live rain wetness + zero texture clones!)
  for (const r of world.roads) {
    const dx = r.x2 - r.x1;
    const dz = r.z2 - r.z1;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    const isPakki = r.kind === 'pakki';
    const repX = isPakki ? 1 : Math.round((r.width / 3.4) * 2) / 2;
    const repY = Math.max(1, Math.round(len / (isPakki ? 16 : 3.4)));

    // Soft mud/gravel edge transition beneath road surface
    const shoulder = new THREE.Mesh(
      new THREE.PlaneGeometry(r.width + (isPakki ? 1.9 : 1.0), len + 0.5),
      shoulderMat,
    );
    shoulder.rotation.x = -Math.PI / 2;
    shoulder.rotation.z = -angle;
    shoulder.position.set((r.x1 + r.x2) / 2, 0.018, (r.z1 + r.z2) / 2);
    shoulder.receiveShadow = true;
    root.add(shoulder);

    const roadGeo = new THREE.BoxGeometry(r.width, isPakki ? 0.09 : 0.07, len);
    const ruv = roadGeo.attributes.uv as THREE.BufferAttribute;
    const rnorm = roadGeo.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < ruv.count; i++) {
      if (rnorm.getY(i) > 0.5) {
        ruv.setXY(i, ruv.getX(i) * repX, ruv.getY(i) * repY);
      }
    }
    ruv.needsUpdate = true;
    const roadMesh = new THREE.Mesh(roadGeo, isPakki ? roadMat : galiMat);
    roadMesh.position.set((r.x1 + r.x2) / 2, isPakki ? 0.045 : 0.035, (r.z1 + r.z2) / 2);
    roadMesh.rotation.y = angle;
    roadMesh.receiveShadow = true;
    root.add(roadMesh);
  }

  // Khalilpura Chowk brick circle (properly scaled tiles, sharing galiMat for live rain wetness!)
  const chowkGeo = new THREE.CylinderGeometry(8.5, 9.0, 0.11, 24);
  const cuv = chowkGeo.attributes.uv as THREE.BufferAttribute;
  const cnorm = chowkGeo.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < cuv.count; i++) {
    if (cnorm.getY(i) > 0.5) {
      cuv.setXY(i, (cuv.getX(i) - 0.5) * 5 + 0.5, (cuv.getY(i) - 0.5) * 5 + 0.5);
    }
  }
  cuv.needsUpdate = true;
  const chowkPad = new THREE.Mesh(chowkGeo, galiMat);
  chowkPad.position.set(0, 0.055, 0);
  chowkPad.receiveShadow = true;
  root.add(chowkPad);

  const chowkSign = makeSignBoard(tex.signs.chowk, 3.6, 1.0, woodMat);
  chowkSign.position.set(-7.5, 2.2, -6.5);
  chowkSign.rotation.y = 0.65;
  root.add(chowkSign);

  // Pokhar Pond — exact existing POKHAR_CENTER & dimensions, upgraded natural shoreline, reeds, lotus & ghat lamps!
  const pondGroup = new THREE.Group();
  pondGroup.position.set(POKHAR_CENTER.x, 0, POKHAR_CENTER.z);
  const bankRing = new THREE.Mesh(
    new THREE.RingGeometry(0.92, 1.18, 44),
    new THREE.MeshStandardMaterial({ map: tex.soilMap, color: '#9c835d', roughness: 0.96 }),
  );
  bankRing.scale.set(POKHAR_CENTER.rx, POKHAR_CENTER.rz, 1);
  bankRing.rotation.x = -Math.PI / 2;
  bankRing.position.y = 0.055;
  bankRing.receiveShadow = true;
  const wetMudRing = new THREE.Mesh(
    new THREE.RingGeometry(0.84, 0.97, 44),
    new THREE.MeshStandardMaterial({ color: '#4d4632', roughness: 0.28, metalness: 0.18 }),
  );
  wetMudRing.scale.set(POKHAR_CENTER.rx, POKHAR_CENTER.rz, 1);
  wetMudRing.rotation.x = -Math.PI / 2;
  wetMudRing.position.y = 0.068;
  pondGroup.add(bankRing, wetMudRing);

  // Live PLANAR Reflector mirror right beneath Pokhar water (reflects real temple, trees, sky, clouds, houses & player!)
  let pokharReflector: Reflector | null = null;
  try {
    const reflGeo = new THREE.CircleGeometry(1, 40);
    pokharReflector = new Reflector(reflGeo, {
      clipBias: 0.004,
      textureWidth: 256,
      textureHeight: 256,
      color: 0x8eaeb5,
    });
    pokharReflector.scale.set(POKHAR_CENTER.rx * 0.99, POKHAR_CENTER.rz * 0.99, 1);
    pokharReflector.rotation.x = -Math.PI / 2;
    pokharReflector.position.y = 0.072;
    pondGroup.add(pokharReflector);
  } catch {
    pokharReflector = null;
  }

  const { mesh: waterMesh, uniforms: waterUniforms } = createPokharWater(POKHAR_CENTER.rx, POKHAR_CENTER.rz);
  waterMesh.position.y = 0.095;
  pondGroup.add(waterMesh);

  // Detailed stepped concrete ghat + molded stair nosings + twin diya lamp bollards at west bank!
  const nosingMat = new THREE.MeshStandardMaterial({ color: '#dcd2c0', roughness: 0.68, normalMap: pbr.concrete.normal });
  for (let s = 0; s < 5; s++) {
    const sx = -POKHAR_CENTER.rx + 1.6 + s * 1.15;
    const sy = 0.42 - s * 0.09;
    const step = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.24, 13), concreteMat);
    step.position.set(sx, sy, 0);
    step.receiveShadow = true;
    const nosing = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 13.06), nosingMat);
    nosing.position.set(sx + 1.24, sy + 0.11, 0);
    pondGroup.add(step, nosing);
  }
  for (const lz of [-6.0, 6.0]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 1.75, 8), concreteMat);
    post.position.set(-POKHAR_CENTER.rx + 0.5, 0.9, lz);
    post.castShadow = true;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), bulbGlowMat);
    cap.position.set(-POKHAR_CENTER.rx + 0.5, 1.88, lz);
    pondGroup.add(post, cap);
  }
  const ghatGlow = new THREE.PointLight('#ffab4c', 0, 26, 1.6);
  ghatGlow.position.set(-POKHAR_CENTER.rx + 0.8, 2.2, 0);
  pondGroup.add(ghatGlow);
  nightLights.push(ghatGlow);

  // Aquatic bank reeds & cattails (InstancedMesh, zero draw-call bloat, skipping west ghat steps!)
  const reedGeo = new THREE.CylinderGeometry(0.025, 0.045, 1.45, 4);
  reedGeo.translate(0, 0.72, 0);
  const reedMat = new THREE.MeshStandardMaterial({ color: '#466f2f', roughness: 0.9 });
  const reedInst = new THREE.InstancedMesh(reedGeo, reedMat, 96);
  const rDum = new THREE.Object3D();
  let rCount = 0;
  for (let i = 0; i < 96; i++) {
    const a = (i / 96) * Math.PI * 2;
    const rx = Math.cos(a) * POKHAR_CENTER.rx * (0.94 + (i % 3) * 0.045);
    const rz = Math.sin(a) * POKHAR_CENTER.rz * (0.94 + (i % 3) * 0.045);
    if (rx < -POKHAR_CENTER.rx + 5 && Math.abs(rz) < 8.5) continue; // Keep ghat stairs clear!
    const sc = 0.72 + (i % 5) * 0.14;
    rDum.position.set(rx, 0.04, rz);
    rDum.rotation.set(((i % 7) - 3) * 0.06, i * 0.7, ((i % 5) - 2) * 0.05);
    rDum.scale.set(1, sc, 1);
    rDum.updateMatrix();
    reedInst.setMatrixAt(rCount++, rDum.matrix);
  }
  reedInst.count = rCount;
  reedInst.instanceMatrix.needsUpdate = true;
  pondGroup.add(reedInst);

  // Notched lily pads & multi-petal lotus blossoms
  const padGeo = new THREE.CircleGeometry(0.88, 12, 0.18, Math.PI * 1.88);
  const padMat = new THREE.MeshStandardMaterial({ color: '#336c2e', roughness: 0.68 });
  const lotusMat = new THREE.MeshStandardMaterial({ color: '#f48fb1', emissive: '#59182e', emissiveIntensity: 0.18, roughness: 0.45 });
  const lotusCoreMat = new THREE.MeshStandardMaterial({ color: '#fde047', roughness: 0.6 });
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2 + i * 0.37;
    const rad = 0.3 + ((i * 19) % 48) / 100;
    const px = Math.cos(a) * POKHAR_CENTER.rx * rad;
    const pz = Math.sin(a) * POKHAR_CENTER.rz * rad;
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.rotation.x = -Math.PI / 2;
    pad.rotation.z = i * 1.1;
    pad.position.set(px, 0.135, pz);
    pad.scale.setScalar(0.55 + (i % 4) * 0.18);
    pondGroup.add(pad);
    if (i % 3 === 0) {
      const lGrp = new THREE.Group();
      lGrp.position.set(px, 0.18, pz);
      for (let p = 0; p < 6; p++) {
        const petal = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.28, 4), lotusMat);
        const pa = (p / 6) * Math.PI * 2;
        petal.position.set(Math.cos(pa) * 0.1, 0.08, Math.sin(pa) * 0.1);
        petal.rotation.z = -Math.cos(pa) * 0.95;
        petal.rotation.x = Math.sin(pa) * 0.95;
        lGrp.add(petal);
      }
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 5), lotusCoreMat);
      core.position.y = 0.1;
      lGrp.add(core);
      pondGroup.add(lGrp);
    }
  }
  root.add(pondGroup);
  lodItems.push({ obj: pondGroup, x: POKHAR_CENTER.x, z: POKHAR_CENTER.z, rangeMult: 1.3 });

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
    lodItems.push({ obj: built.group, x: lm.x, z: lm.z, rangeMult: 1.45 });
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
  lodItems.push({ obj: akharaFrame, x: -36, z: -60, rangeMult: 1.05 });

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
  lodItems.push({ obj: homeToilet, x: PLAYER_HOME_POS.x + 12, z: PLAYER_HOME_POS.z + 2, rangeMult: 1.15 });
  lodItems.push({ obj: playerHouseGroup, x: PLAYER_HOME_POS.x, z: PLAYER_HOME_POS.z, rangeMult: 1.3 });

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
  lodItems.push({ obj: khetSign, x: -136, z: 72, rangeMult: 0.9 });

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
    lodItems.push({ obj: hMesh, x: h.x, z: h.z, rangeMult: 1.0 });
    if (h.index % 14 === 0) smokeSources.push(new THREE.Vector3(h.x, h.h + 0.6, h.z));
  }

  // Peepal Chabutra
  const chabutra = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.6, 0.56, 16), brickMat);
  chabutra.position.set(-10, 0.28, 8);
  chabutra.castShadow = true;
  chabutra.receiveShadow = true;
  root.add(chabutra);
  lodItems.push({ obj: chabutra, x: -10, z: 8, rangeMult: 1.0 });

  // Shared GPU Wind Uniforms for realistic swaying grass & tree canopies (zero CPU overhead!)
  const foliageUniforms: { uTime: THREE.IUniform<number>; uWind: THREE.IUniform<number> } = {
    uTime: { value: 0 },
    uWind: { value: 1.0 },
  };

  const applyWindSway = (mat: THREE.MeshStandardMaterial, cacheKey: string, strength: number, heightMode: 'grass' | 'canopy' | 'frond'): void => {
    mat.customProgramCacheKey = () => cacheKey;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = foliageUniforms.uTime;
      shader.uniforms.uWind = foliageUniforms.uWind;
      shader.vertexShader =
        `uniform float uTime;\nuniform float uWind;\n` + shader.vertexShader;
      const hook =
        heightMode === 'grass'
          ? `
          #ifdef USE_INSTANCING
            vec2 wp_w = instanceMatrix[3].xz;
          #else
            vec2 wp_w = modelMatrix[3].xz;
          #endif
          float hMask_w = clamp(transformed.y * 1.45, 0.0, 1.0);
          hMask_w = hMask_w * hMask_w;
          float gust_w = sin(uTime * 2.15 + wp_w.x * 0.24 + wp_w.y * 0.19) + 0.42 * sin(uTime * 3.85 + wp_w.x * 0.52 - wp_w.y * 0.39);
          transformed.x += gust_w * ${strength.toFixed(3)} * uWind * hMask_w;
          transformed.z += cos(uTime * 1.75 + wp_w.x * 0.17 + wp_w.y * 0.31) * ${(strength * 0.58).toFixed(3)} * uWind * hMask_w;
        `
          : heightMode === 'frond'
            ? `
          #ifdef USE_INSTANCING
            vec2 wp_w = instanceMatrix[3].xz;
          #else
            vec2 wp_w = modelMatrix[3].xz;
          #endif
          float tip_w = clamp(transformed.z * 0.32, 0.0, 1.0);
          tip_w = tip_w * tip_w;
          float flutter_w = sin(uTime * 1.85 + wp_w.x * 0.16 + wp_w.y * 0.18 + transformed.x * 0.9);
          transformed.y += flutter_w * ${strength.toFixed(3)} * uWind * tip_w;
          transformed.x += cos(uTime * 1.4 + wp_w.x * 0.2) * ${(strength * 0.45).toFixed(3)} * uWind * tip_w;
        `
            : `
          #ifdef USE_INSTANCING
            vec2 wp_w = instanceMatrix[3].xz;
          #else
            vec2 wp_w = modelMatrix[3].xz;
          #endif
          float sway_w = sin(uTime * 1.55 + wp_w.x * 0.18 + wp_w.y * 0.14 + transformed.y * 0.7) * ${strength.toFixed(3)} * uWind;
          float swayZ_w = cos(uTime * 1.25 + wp_w.x * 0.13 + wp_w.y * 0.21) * ${(strength * 0.65).toFixed(3)} * uWind;
          transformed.x += sway_w * (0.45 + 0.55 * clamp(transformed.y * 0.6 + 0.5, 0.0, 1.0));
          transformed.z += swayZ_w * (0.45 + 0.55 * clamp(transformed.y * 0.6 + 0.5, 0.0, 1.0));
        `;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${hook}`);
    };
  };

  // Merge crossed curved planes helper (for lush grass tufts & 3D botanical leaf clusters)
  const makeCrossedQuads = (planeCount: number, w: number, h: number, baseAtZero: boolean, tilt = 0.0): THREE.BufferGeometry => {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const tmpV = new THREE.Vector3();
    const tmpN = new THREE.Vector3();
    const mat4 = new THREE.Matrix4();
    const qRot = new THREE.Quaternion();
    const eul = new THREE.Euler();

    for (let p = 0; p < planeCount; p++) {
      const angY = (p / planeCount) * Math.PI;
      const tiltX = tilt * (p % 2 === 0 ? 1 : -1);
      eul.set(tiltX, angY, 0);
      qRot.setFromEuler(eul);
      mat4.makeRotationFromQuaternion(qRot);
      const y0 = baseAtZero ? 0 : -h * 0.5;
      const y1 = baseAtZero ? h : h * 0.5;
      const hw = w * 0.5;
      const bend = baseAtZero ? 0.06 * w : 0.0;
      const corners = [
        [-hw, y0, 0],
        [hw, y0, 0],
        [hw, y1, bend],
        [-hw, y1, bend],
      ];
      const baseIdx = positions.length / 3;
      for (const c of corners) {
        tmpV.set(c[0], c[1], c[2]).applyMatrix4(mat4);
        positions.push(tmpV.x, tmpV.y, tmpV.z);
        tmpN.set(0, baseAtZero ? 0.65 : 0.4, baseAtZero ? 0.76 : 0.92).applyQuaternion(qRot).normalize();
        normals.push(tmpN.x, tmpN.y, tmpN.z);
      }
      uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
      indices.push(baseIdx, baseIdx + 1, baseIdx + 2, baseIdx, baseIdx + 2, baseIdx + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  };

  // Make curved arched palm frond blade geometry (pivoting at stem base z = 0)
  const makePalmFrondGeo = (): THREE.BufferGeometry => {
    const geo = new THREE.PlaneGeometry(1.55, 3.85, 2, 5);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, 1.92);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i);
      const t = z / 3.85;
      const arch = Math.sin(t * Math.PI * 0.85) * 0.75 - t * t * 1.45;
      const x = pos.getX(i);
      pos.setY(i, arch - Math.abs(x) * 0.22);
    }
    geo.computeVertexNormals();
    return geo;
  };

  // Shared PBR botanical materials (alpha-cutout leaf clusters + full bark PBR + wind sway + sunlit SSS!)
  const trunkMat = new THREE.MeshStandardMaterial({
    color: '#7a593f',
    map: tex.barkMap,
    normalMap: pbr.bark.normal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughnessMap: pbr.bark.roughness,
    aoMap: pbr.bark.ao,
    aoMapIntensity: 0.65,
    roughness: 0.94,
  });
  const aerialRootMat = new THREE.MeshStandardMaterial({ color: '#5c4634', normalMap: pbr.bark.normal, roughness: 0.96 });
  const bambooMat = new THREE.MeshStandardMaterial({ color: '#698f3a', roughness: 0.56, normalMap: pbr.plaster.normal });
  const bambooNodeMat = new THREE.MeshStandardMaterial({ color: '#425b21', roughness: 0.82 });

  const leafCardMat = new THREE.MeshStandardMaterial({
    map: tex.leafClusterMap,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    roughness: 0.82,
    metalness: 0.0,
  });
  applyWindSway(leafCardMat, 'wind-leaf-v1', 0.095, 'canopy');
  applySubsurfaceScattering(leafCardMat, 'leaf', 0xc8eb4f, 0.55, sssSunDirUniform);

  const palmFrondMat = new THREE.MeshStandardMaterial({
    map: tex.palmFrondMap,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
    roughness: 0.78,
  });
  applyWindSway(palmFrondMat, 'wind-palm-v1', 0.18, 'frond');
  applySubsurfaceScattering(palmFrondMat, 'palm', 0xcbe846, 0.52, sssSunDirUniform);

  const bambooLeafMat = new THREE.MeshStandardMaterial({
    map: tex.bambooLeafMap,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
    roughness: 0.8,
  });
  applyWindSway(bambooLeafMat, 'wind-bamboo-v1', 0.14, 'canopy');
  applySubsurfaceScattering(bambooLeafMat, 'bamboo', 0xd6f065, 0.56, sssSunDirUniform);

  // Collect transforms into GPU-batched InstancedMesh arrays (cuts ~2,400 draw calls down to 12!)
  type MatEntry = { mat: THREE.Matrix4; col?: number };
  const trunks: MatEntry[] = [];
  const branches: MatEntry[] = [];
  const buttresses: MatEntry[] = [];
  const aerialRoots: MatEntry[] = [];
  const leafCards: MatEntry[] = [];
  const palmSegs: MatEntry[] = [];
  const palmFronds: MatEntry[] = [];
  const bambooStalks: MatEntry[] = [];
  const bambooNodes: MatEntry[] = [];
  const bambooLeaves: MatEntry[] = [];

  const dm = new THREE.Object3D();
  const pushMat = (arr: MatEntry[], col?: number) => {
    dm.updateMatrix();
    arr.push({ mat: dm.matrix.clone(), col });
  };

  for (let ti = 0; ti < world.trees.length; ti++) {
    const t = world.trees[ti];
    const s = t.scale;

    if (t.kind === 'palm') {
      const segs = 5;
      const leanX = Math.sin(ti * 1.7) * 0.65 * s;
      const leanZ = Math.cos(ti * 2.3) * 0.45 * s;
      let curX = 0;
      let curZ = 0;
      for (let i = 0; i < segs; i++) {
        const segH = 2.15 * s;
        dm.position.set(t.x + curX, (i + 0.5) * segH, t.z + curZ);
        dm.rotation.set(leanZ * 0.045, ti * 0.4, -leanX * 0.045);
        const taper = 1 - i * 0.08;
        dm.scale.set(0.32 * s * taper, segH, 0.32 * s * taper);
        pushMat(palmSegs);
        curX += leanX / segs;
        curZ += leanZ / segs;
      }
      const crownY = 10.35 * s;
      for (let f = 0; f < 10; f++) {
        const a = (f / 10) * Math.PI * 2 + (ti % 3) * 0.3;
        dm.position.set(t.x + curX, crownY, t.z + curZ);
        dm.rotation.set(f % 3 === 0 ? -0.28 : f % 3 === 1 ? -0.05 : 0.22, a, 0);
        dm.scale.setScalar(s * (0.9 + (f % 3) * 0.14));
        pushMat(palmFronds, f % 2 === 0 ? 0xffffff : 0xd9e8b8);
      }
    } else if (t.kind === 'bamboo') {
      for (let b = 0; b < 6; b++) {
        const ang = b * 1.05 + ti * 0.4;
        const bx = Math.cos(ang) * 0.58 * s;
        const bz = Math.sin(ang) * 0.58 * s;
        const bh = (6.6 + (b % 3) * 1.1) * s;
        dm.position.set(t.x + bx, bh * 0.5, t.z + bz);
        dm.rotation.set(Math.sin(ang) * 0.08, 0, -Math.cos(ang) * 0.08);
        dm.scale.set(0.095 * s, bh, 0.095 * s);
        pushMat(bambooStalks);

        dm.position.set(t.x + bx * 1.55, bh * 0.9, t.z + bz * 1.55);
        dm.rotation.set((b % 2) * 0.15, ang, ((b % 3) - 1) * 0.12);
        dm.scale.setScalar(1.9 * s);
        pushMat(bambooLeaves, b % 2 === 0 ? 0xffffff : 0xcce3a2);

        if (b < 3) {
          for (let n = 1; n <= 3; n++) {
            dm.position.set(t.x + bx, (bh * n) / 4, t.z + bz);
            dm.rotation.set(Math.PI / 2, 0, 0);
            dm.scale.setScalar(0.11 * s);
            pushMat(bambooNodes);
          }
        }
      }
    } else {
      const isGiant = t.kind === 'banyan' || t.kind === 'peepal';
      const th = (isGiant ? 4.5 : 3.7) * s;
      const tr = (isGiant ? 0.68 : 0.38) * s;
      dm.position.set(t.x, th / 2, t.z);
      dm.rotation.set(0, ti * 0.7, 0);
      dm.scale.set(tr, th, tr);
      pushMat(trunks);

      const rootCount = isGiant ? 4 : 3;
      for (let r = 0; r < rootCount; r++) {
        const ra = (r / rootCount) * Math.PI * 2 + ti * 0.6;
        dm.position.set(t.x + Math.cos(ra) * tr * 0.78, 0.42 * s, t.z + Math.sin(ra) * tr * 0.78);
        dm.rotation.set(Math.sin(ra) * 0.52, 0, -Math.cos(ra) * 0.52);
        dm.scale.set(tr * 0.28, 1.25 * s, tr * 0.28);
        pushMat(buttresses);
      }

      const brCount = isGiant ? 4 : 3;
      for (let b = 0; b < brCount; b++) {
        const ba = (b / brCount) * Math.PI * 2 + ti * 0.9;
        const blen = (isGiant ? 2.9 : 2.1) * s;
        dm.position.set(t.x + Math.cos(ba) * blen * 0.34, th * 0.86 + blen * 0.25, t.z + Math.sin(ba) * blen * 0.34);
        dm.rotation.set(Math.sin(ba) * 0.88, 0, -Math.cos(ba) * 0.88);
        dm.scale.set(tr * 0.28, blen, tr * 0.28);
        pushMat(branches);

        if (t.kind === 'banyan') {
          dm.position.set(t.x + Math.cos(ba) * 2.0 * s, th * 0.48, t.z + Math.sin(ba) * 2.0 * s);
          dm.rotation.set(0, 0, 0);
          dm.scale.set(0.05 * s, th * 0.95, 0.05 * s);
          pushMat(aerialRoots);
        }
      }

      // Rich layered alpha-cutout leaf cluster cards (dark interior + sunlit crown!)
      const cardCount = t.kind === 'banyan' ? 11 : isGiant ? 8 : 6;
      for (let c = 0; c < cardCount; c++) {
        const ang = (c / cardCount) * Math.PI * 2 + ti * 0.53;
        const isTop = c === 0 || c === cardCount - 1;
        const rad = isTop ? (c === 0 ? 0.0 : 0.7 * s) : (isGiant ? 2.05 : 1.38) * s * (0.72 + (c % 2) * 0.38);
        const cy = th + (isTop ? 2.35 : 0.65 + (c % 3) * 0.62) * s;
        const cScale = (isTop ? (isGiant ? 5.2 : 3.9) : (isGiant ? 4.2 : 3.2)) * s * (0.86 + (c % 3) * 0.12);
        const shadeCol = isTop
          ? (t.kind === 'mango' ? 0xf3ffb8 : 0xe9f8c8)
          : c % 3 === 1
            ? 0x7ea270
            : c % 3 === 2
              ? 0xb4d692
              : 0xd8eea8;
        dm.position.set(t.x + Math.cos(ang) * rad, cy, t.z + Math.sin(ang) * rad);
        dm.rotation.set(((c % 2) - 0.5) * 0.32, ang, (((c + ti) % 3) - 1) * 0.22);
        dm.scale.setScalar(cScale);
        pushMat(leafCards, shadeCol);
      }
    }
  }

  const buildBatch = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    list: MatEntry[],
    castShadow: boolean,
    receiveShadow: boolean,
  ): THREE.InstancedMesh | null => {
    if (list.length === 0) return null;
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    const cTmp = new THREE.Color();
    let hasColors = false;
    for (let i = 0; i < list.length; i++) {
      inst.setMatrixAt(i, list[i].mat);
      if (list[i].col !== undefined) {
        cTmp.setHex(list[i].col!);
        inst.setColorAt(i, cTmp);
        hasColors = true;
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (hasColors && inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.castShadow = castShadow;
    inst.receiveShadow = receiveShadow;
    inst.frustumCulled = false;
    root.add(inst);
    return inst;
  };

  buildBatch(new THREE.CylinderGeometry(0.62, 1.18, 1, 9), trunkMat, trunks, true, true);
  buildBatch(new THREE.CylinderGeometry(0.18 / 0.28, 0.34 / 0.28, 1, 6), trunkMat, branches, false, true);
  buildBatch(new THREE.CylinderGeometry(0.16 / 0.28, 0.34 / 0.28, 1, 5), trunkMat, buttresses, false, true);
  buildBatch(new THREE.CylinderGeometry(0.9, 1.1, 1, 5), aerialRootMat, aerialRoots, false, false);
  // Skip alphaTest fragment discard in shadow pass (massive Android GPU speedup!) & use soft ground canopy discs instead!
  buildBatch(makeCrossedQuads(3, 1.0, 0.85, false, 0.22), leafCardMat, leafCards, false, true);
  buildBatch(new THREE.CylinderGeometry(0.88, 1.12, 1, 8), trunkMat, palmSegs, true, true);
  buildBatch(makePalmFrondGeo(), palmFrondMat, palmFronds, false, true);
  buildBatch(new THREE.CylinderGeometry(0.7, 1.18, 1, 6), bambooMat, bambooStalks, false, true);
  buildBatch(new THREE.TorusGeometry(0.85, 0.14, 4, 6), bambooNodeMat, bambooNodes, false, false);
  buildBatch(makeCrossedQuads(2, 1.0, 0.85, false, 0.2), bambooLeafMat, bambooLeaves, false, true);

  // Ultra-fast soft dappled canopy shadow discs under every tree (1 draw call, zero shadow-map stall!)
  const discEntries: MatEntry[] = [];
  for (let ti = 0; ti < world.trees.length; ti++) {
    const t = world.trees[ti];
    const r = t.kind === 'banyan' ? 4.4 : t.kind === 'peepal' ? 3.5 : t.kind === 'palm' ? 2.1 : t.kind === 'bamboo' ? 2.0 : 2.9;
    dm.position.set(t.x, 0.03, t.z);
    dm.rotation.set(-Math.PI / 2, 0, 0);
    dm.scale.set(r * t.scale, r * t.scale, 1);
    pushMat(discEntries);
  }
  const treeDiscMat = new THREE.MeshBasicMaterial({
    color: 0x0f1f0c,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  buildBatch(new THREE.CircleGeometry(1, 14), treeDiscMat, discEntries, false, false);

  // Neat Short Cricket-Field Wind-Swaying Alpha-Cutout Turf & Wild Leafy Shrubs (2 draw calls total!)
  const grassTuftGeo = makeCrossedQuads(3, 0.72, 0.25, true, 0.04);
  const grassTuftMat = new THREE.MeshStandardMaterial({
    map: tex.grassClumpMap,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.86,
    metalness: 0.0,
  });
  applyWindSway(grassTuftMat, 'wind-grass-v2', 0.055, 'grass');
  applySubsurfaceScattering(grassTuftMat, 'grass', 0xd8f45a, 0.45, sssSunDirUniform);

  const maxGrass = 3000;
  const grassInst = new THREE.InstancedMesh(grassTuftGeo, grassTuftMat, maxGrass);
  grassInst.receiveShadow = true;
  grassInst.castShadow = false;
  grassInst.frustumCulled = false;

  const shrubGeo = makeCrossedQuads(3, 1.45, 0.95, true, 0.14);
  const shrubMat = new THREE.MeshStandardMaterial({
    map: tex.leafClusterMap,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    roughness: 0.88,
  });
  applyWindSway(shrubMat, 'wind-shrub-v1', 0.055, 'grass');
  applySubsurfaceScattering(shrubMat, 'shrub', 0xc9eb52, 0.42, sssSunDirUniform);
  const maxShrubs = 220;
  const shrubInst = new THREE.InstancedMesh(shrubGeo, shrubMat, maxShrubs);
  shrubInst.receiveShadow = true;
  shrubInst.castShadow = false;
  shrubInst.frustumCulled = false;

  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  let gIdx = 0;
  let sIdx = 0;
  let randSeed = 44261;
  const sRand = () => {
    randSeed = (randSeed * 1664525 + 1013904223) >>> 0;
    return randSeed / 4294967296;
  };
  for (let attempt = 0; attempt < 11000 && gIdx < maxGrass; attempt++) {
    // Concentrate 55% of crisp short turf around the player village heart & roadsides!
    const nearBias = sRand() < 0.55 ? 185 : 460;
    const gx = (sRand() - 0.5) * nearBias;
    const gz = (sRand() - 0.5) * nearBias;
    if (world.isOnRoad(gx, gz)) continue;
    const pdx = (gx - POKHAR_CENTER.x) / (POKHAR_CENTER.rx + 0.4);
    const pdz = (gz - POKHAR_CENTER.z) / (POKHAR_CENTER.rz + 0.4);
    if (pdx * pdx + pdz * pdz < 1.02) continue;
    if (Math.abs(gx - PLAYER_HOME_POS.x) < 6.5 && Math.abs(gz - PLAYER_HOME_POS.z) < 5.5) continue;
    let inHouse = false;
    for (let hi = 0; hi < world.houses.length; hi++) {
      const h = world.houses[hi];
      if (Math.abs(gx - h.x) < h.w * 0.58 && Math.abs(gz - h.z) < h.d * 0.58) {
        inHouse = true;
        break;
      }
    }
    if (inHouse) continue;

    const sc = 0.72 + sRand() * 0.48;
    dummy.position.set(gx, 0, gz);
    dummy.rotation.set(0, sRand() * Math.PI * 2, 0);
    dummy.scale.set(sc * (1.0 + sRand() * 0.3), sc * (0.72 + sRand() * 0.38), sc * (1.0 + sRand() * 0.3));
    dummy.updateMatrix();
    grassInst.setMatrixAt(gIdx, dummy.matrix);
    // Subtle cricket-outfield mowing stripe / moisture hue variation!
    const stripe = Math.floor((gx + 320) / 14) % 2 === 0;
    cTmp.setHex(stripe ? 0xe9fad0 : 0xcce8a8);
    grassInst.setColorAt(gIdx, cTmp);
    gIdx++;

    if (sIdx < maxShrubs && sRand() < 0.14 && Math.hypot(gx, gz) > 15) {
      const ssc = 0.65 + sRand() * 0.72;
      dummy.position.set(gx + 0.5, 0, gz + 0.5);
      dummy.rotation.set(0, sRand() * Math.PI * 2, 0);
      dummy.scale.set(ssc * 1.15, ssc * 0.85, ssc * 1.15);
      dummy.updateMatrix();
      shrubInst.setMatrixAt(sIdx, dummy.matrix);
      cTmp.setHex(sIdx % 3 === 0 ? 0xbad69c : sIdx % 3 === 1 ? 0xd8eead : 0xffffff);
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
    lodItems.push({ obj: g, x: g.position.x, z: g.position.z, rangeMult: 0.78 });
  }

  // Electric Poles + Ceramic Insulators + Streetlight Hoods + Dual Sagging Wires (exact existing coordinates!)
  const poleMat = new THREE.MeshStandardMaterial({ color: '#948f85', bumpMap: tex.concreteBump, bumpScale: 0.04, roughness: 0.9 });
  const insulatorMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.25, metalness: 0.05 });
  const wireMat = new THREE.LineBasicMaterial({ color: '#1b1a18', transparent: true, opacity: 0.7 });
  const xPoles = world.poles.filter((p) => Math.abs(p.z - 6.2) < 0.2).sort((a, b) => a.x - b.x);
  for (const p of world.poles) {
    const pg = new THREE.Group();
    pg.position.set(p.x, 0, p.z);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 7.6, 0.22), poleMat);
    post.position.y = 3.8;
    post.castShadow = true;
    const basePlinth = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.42, 0.4), concreteMat);
    basePlinth.position.y = 0.21;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.1, 0.1), darkMetalMat);
    arm.position.set(0, 7.1, 0);
    // Ceramic insulators on crossarm
    for (const ix of [-0.62, 0.0, 0.62]) {
      const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.16, 6), insulatorMat);
      ins.position.set(ix, 7.22, 0);
      pg.add(ins);
    }
    pg.add(post, basePlinth, arm);
    if (p.hasBulb) {
      const lampArm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.1), darkMetalMat);
      lampArm.position.set(0, 6.26, -0.52);
      lampArm.rotation.x = 0.18;
      const hood = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.18, 8, 1, true), darkMetalMat);
      hood.position.set(0, 6.18, -0.98);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), bulbGlowMat);
      bulb.position.set(0, 6.08, -0.98);
      pg.add(lampArm, hood, bulb);
    }
    root.add(pg);
    lodItems.push({ obj: pg, x: p.x, z: p.z, rangeMult: 0.92 });
  }
  for (let i = 0; i < xPoles.length - 1; i++) {
    const a = xPoles[i];
    const b = xPoles[i + 1];
    for (const zOff of [-0.28, 0.28]) {
      const pts = [];
      for (let s = 0; s <= 10; s++) {
        const t = s / 10;
        const sag = zOff > 0 ? 0.68 : 0.56;
        pts.push(new THREE.Vector3(a.x + (b.x - a.x) * t, 7.22 - Math.sin(t * Math.PI) * sag, a.z + zOff));
      }
      const wire = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat);
      root.add(wire);
      lodItems.push({ obj: wire, x: (a.x + b.x) * 0.5, z: a.z + zOff, rangeMult: 0.95 });
    }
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

  // Phase 4: Realistic rigged GLB cows, buffaloes, goats, sheep, chickens, roosters & dogs are rendered by AnimalSystem
  const dogMeshes = new Map<string, { group: THREE.Group; tail: THREE.Mesh; legMeshes: THREE.Mesh[] }>();

  // 4 Drivable BR-56 Vehicle Meshes!
  const vehicleMeshes = new Map<string, THREE.Group>();
  for (const v of world.vehicles) {
    const vm = buildVehicleMesh(v, tex.headlightGlowMap);
    vm.position.set(v.x, 0, v.z);
    vm.rotation.y = v.yaw;
    root.add(vm);
    vehicleMeshes.set(v.id, vm);
  }

  // Farm Plots (shared sheaf LatheGeometry & bund material across all 14 plots!)
  const sharedBundMat = new THREE.MeshStandardMaterial({ color: '#8f6b43', roughness: 0.96 });
  const sharedCropGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.01, -0.52),
      new THREE.Vector2(0.20, -0.50),
      new THREE.Vector2(0.32, -0.22),
      new THREE.Vector2(0.46, 0.08),
      new THREE.Vector2(0.50, 0.28),
      new THREE.Vector2(0.34, 0.48),
      new THREE.Vector2(0.14, 0.56),
      new THREE.Vector2(0.01, 0.58),
    ],
    7,
  );
  const plotVisuals: BuiltVillage['plotVisuals'] = new Map();
  for (const p of world.plots) {
    const pg = new THREE.Group();
    pg.position.set(p.x, 0, p.z);
    const soilMat = new THREE.MeshStandardMaterial({
      map: tex.soilMap,
      bumpMap: tex.concreteBump,
      bumpScale: 0.04,
      color: p.watered ? '#8c7258' : '#c9ae8c',
      roughness: p.watered ? 0.45 : 0.96,
    });
    const bed = new THREE.Mesh(new THREE.BoxGeometry(p.w, 0.14, p.d), soilMat);
    bed.position.y = 0.07;
    bed.receiveShadow = true;
    pg.add(bed);

    const north = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.6, 0.28, 0.45), sharedBundMat);
    north.position.set(0, 0.14, -p.d / 2);
    north.receiveShadow = true;
    const south = north.clone();
    south.position.z = p.d / 2;
    const west = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.28, p.d + 0.6), sharedBundMat);
    west.position.set(-p.w / 2, 0.14, 0);
    west.receiveShadow = true;
    const east = west.clone();
    east.position.x = p.w / 2;
    pg.add(north, south, west, east);

    const plotCropMat = new THREE.MeshStandardMaterial({ color: '#4f9e38', roughness: 0.84 });
    const cropMeshes: THREE.Mesh[] = [];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 6; c++) {
        const cm = new THREE.Mesh(sharedCropGeo, plotCropMat);
        const jitterX = Math.sin(r * 7.1 + c * 3.7) * 0.18;
        const jitterZ = Math.cos(r * 4.3 + c * 6.9) * 0.16;
        cm.position.set(-p.w * 0.4 + (c / 5) * p.w * 0.8 + jitterX, 0.5, -p.d * 0.36 + (r / 3) * p.d * 0.72 + jitterZ);
        pg.add(cm);
        cropMeshes.push(cm);
      }
    }
    root.add(pg);
    lodItems.push({ obj: pg, x: p.x, z: p.z, rangeMult: 0.96 });
    plotVisuals.set(p.id, { group: pg, soilMat, cropMeshes, lastKey: '' });
  }

  const updatePlots = (plots: FarmPlotDef[], time: number): void => {
    for (const p of plots) {
      const vis = plotVisuals.get(p.id);
      if (!vis || !vis.group.visible) continue;
      const meta = CROP_META[p.crop];
      const key = `${p.crop}_${p.stage}_${Math.round(p.growth * 10)}_${p.watered ? 1 : 0}`;
      if (vis.lastKey !== key) {
        vis.lastKey = key;
        vis.soilMat.color.set(p.stage === 'fallow' ? '#d4bf9d' : p.watered ? '#75573d' : '#b89470');
        vis.soilMat.roughness = p.watered ? 0.38 : 0.94;
        const visible = p.stage === 'sown' || p.stage === 'growing' || p.stage === 'ready';
        const hScale = p.stage === 'sown' ? 0.35 : p.stage === 'growing' ? 0.65 + p.growth * 0.5 : 1.3;
        if (vis.cropMeshes.length > 0) {
          const mat = vis.cropMeshes[0].material as THREE.MeshStandardMaterial;
          mat.color.set(p.stage === 'ready' ? meta.color : meta.stalkColor);
          mat.emissive.set(p.stage === 'ready' && p.owner === 'player' ? meta.color : '#000000');
          mat.emissiveIntensity = p.stage === 'ready' && p.owner === 'player' ? 0.22 : 0;
        }
        vis.cropMeshes.forEach((m, idx) => {
          m.visible = visible;
          const varScale = 0.92 + ((idx * 17) % 5) * 0.05;
          m.scale.set((p.stage === 'ready' ? 1.18 : 0.88) * varScale, hScale * varScale, (p.stage === 'ready' ? 1.18 : 0.88) * varScale);
          m.position.y = 0.14 + 0.5 * hScale * varScale;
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
    foliageUniforms,
    sssSunDirUniform,
    volFogUniforms,
    pokharReflector,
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
  const trimMat = ctx.getPlasterMat(h.trimColor || '#8a4b32');
  const groundH = h.hasUpperFloor ? 3.4 : h.h;
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(h.w + 0.36, 0.32, h.d + 0.36), ctx.concreteMat);
  plinth.position.y = 0.16;
  plinth.receiveShadow = true;
  const plinthCap = new THREE.Mesh(new THREE.BoxGeometry(h.w + 0.46, 0.06, h.d + 0.46), ctx.concreteMat);
  plinthCap.position.y = 0.33;
  g.add(plinth, plinthCap);

  // Detailed front entry step with beveled nosing lip on plinth
  const stepW = h.style === 'dukan_front' ? 2.8 : 1.55;
  const step1 = new THREE.Mesh(new THREE.BoxGeometry(stepW, 0.16, 0.45), ctx.concreteMat);
  step1.position.set(0, 0.08, h.d / 2 + 0.34);
  step1.receiveShadow = true;
  const stepLip = new THREE.Mesh(new THREE.BoxGeometry(stepW + 0.08, 0.04, 0.1), ctx.concreteMat);
  stepLip.position.set(0, 0.16, h.d / 2 + 0.54);
  g.add(step1, stepLip);

  const body = new THREE.Mesh(new THREE.BoxGeometry(h.w, groundH, h.d), wallMat);
  body.position.y = 0.25 + groundH / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  // Architectural roofline cornice molding collar
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(h.w + 0.26, 0.16, h.d + 0.26), ctx.concreteMat);
  cornice.position.y = 0.25 + groundH - 0.06;
  g.add(body, cornice);

  // Painted Bihar lower plinth dado band (protects walls from monsoon splash!)
  const dado = new THREE.Mesh(new THREE.BoxGeometry(h.w + 0.04, 0.54, h.d + 0.04), h.style === 'brick_khaprail' ? ctx.concreteMat : trimMat);
  dado.position.y = 0.58;
  dado.receiveShadow = true;
  g.add(dado);

  if (h.hasUpperFloor) {
    const upMat = h.index % 2 === 0 ? ctx.brickMat : trimMat;
    const upper = new THREE.Mesh(new THREE.BoxGeometry(h.w * 0.88, 3.0, h.d * 0.78), upMat);
    upper.position.set(0, groundH + 1.75, -h.d * 0.08);
    upper.castShadow = true;
    upper.receiveShadow = true;
    g.add(upper);
    // Upper balcony cornice & front window
    const rail = new THREE.Mesh(new THREE.BoxGeometry(h.w + 0.22, 0.78, 0.18), ctx.concreteMat);
    rail.position.set(0, groundH + 0.7, h.d / 2 + 0.05);
    const upWin = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.9), ctx.windowGlowMat);
    upWin.position.set(0, groundH + 1.9, h.d * 0.31 + 0.04);
    g.add(rail, upWin);
  }

  const topY = h.hasUpperFloor ? groundH + 3.25 : groundH + 0.25;
  if (h.roofType === 'khaprail' && !h.hasUpperFloor) {
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(h.w, h.d) * 0.78, 1.85, 4), ctx.khaprailMat);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(h.w / Math.max(h.w, h.d), 1, h.d / Math.max(h.w, h.d));
    roof.position.y = topY + 0.88;
    roof.castShadow = true;
    g.add(roof);
  } else if (h.roofType === 'tin' && !h.hasUpperFloor) {
    const roof = new THREE.Mesh(new THREE.BoxGeometry(h.w + 0.72, 0.12, h.d + 0.8), ctx.tinMat);
    roof.position.y = topY + 0.22;
    roof.rotation.x = 0.1;
    roof.castShadow = true;
    g.add(roof);
  } else {
    // Projecting concrete eaves cornice + slab
    const slab = new THREE.Mesh(new THREE.BoxGeometry(h.w + 0.52, 0.24, h.d + 0.52), ctx.concreteMat);
    slab.position.y = topY + 0.08;
    slab.castShadow = true;
    g.add(slab);
    // Authentic low brick parapet rim common on Arwal / Bihar pukka homes
    const parF = new THREE.Mesh(new THREE.BoxGeometry(h.w + 0.38, 0.56, 0.16), ctx.brickMat);
    parF.position.set(0, topY + 0.46, h.d / 2 + 0.1);
    const parB = parF.clone();
    parB.position.z = -h.d / 2 - 0.1;
    const parL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.56, h.d + 0.22), ctx.brickMat);
    parL.position.set(-h.w / 2 - 0.1, topY + 0.46, 0);
    const parR = parL.clone();
    parR.position.x = h.w / 2 + 0.1;
    g.add(parF, parB, parL, parR);
  }

  // 3D Framed Door / Rolling Shutter + Chhajja Lintel
  if (h.style === 'dukan_front') {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.85, 2.34, 0.12), ctx.concreteMat);
    frame.position.set(0, 1.42, h.d / 2 + 0.02);
    const shutter = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 2.2),
      new THREE.MeshStandardMaterial({ map: ctx.shutterMap, roughness: 0.45, metalness: 0.55 }),
    );
    shutter.position.set(0, 1.4, h.d / 2 + 0.09);
    g.add(frame, shutter);
  } else {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.36, 2.18, 0.12), ctx.woodMat);
    frame.position.set(0, 1.36, h.d / 2 + 0.02);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 2.05), ctx.doorMat);
    door.position.set(0, 1.32, h.d / 2 + 0.09);
    g.add(frame, door);
  }

  // 3D Framed Windows + Projecting Chhajja Sunshades & Sills
  for (const side of [-1, 1]) {
    const wx = side * h.w * 0.3;
    const wFrame = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.98, 0.1), ctx.woodMat);
    wFrame.position.set(wx, 1.85, h.d / 2 + 0.02);
    const wPane = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.8), ctx.windowGlowMat);
    wPane.position.set(wx, 1.85, h.d / 2 + 0.08);
    const chhajja = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.09, 0.36), ctx.concreteMat);
    chhajja.position.set(wx, 2.38, h.d / 2 + 0.16);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.08, 0.22), ctx.concreteMat);
    sill.position.set(wx, 1.35, h.d / 2 + 0.1);
    g.add(wFrame, wPane, chhajja, sill);
  }

  // Low courtyard corner pillar accents flush against plinth (zero path blocking!)
  if (h.index % 3 === 0 && h.style !== 'dukan_front') {
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.92, 0.28), trimMat);
      pillar.position.set(side * (h.w / 2 + 0.02), 0.46, h.d / 2 + 0.14);
      g.add(pillar);
    }
  }

  // Subtle everyday village life props beside select porches (reusing woodMat/concreteMat!)
  if (h.index % 4 === 1) {
    const matka = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), ctx.getPlasterMat('#a8512b'));
    matka.position.set(h.w * 0.34, 0.38, h.d / 2 + 0.38);
    g.add(matka);
  }
  if (h.index % 5 === 2 && h.style !== 'dukan_front') {
    const cot = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.1, 0.85), ctx.woodMat);
    cot.position.set(-h.w * 0.32, 0.42, h.d / 2 + 0.62);
    g.add(cot);
  }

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
    const stepLow = new THREE.Mesh(new THREE.BoxGeometry(lm.w + 0.55, 0.24, lm.d + 0.55), ctx.concreteMat);
    stepLow.position.y = 0.12;
    stepLow.receiveShadow = true;
    const base = new THREE.Mesh(new THREE.BoxGeometry(lm.w, 0.7, lm.d), new THREE.MeshStandardMaterial({ color: '#e6d3b3', roughness: 0.85 }));
    base.position.y = 0.35;
    base.receiveShadow = true;
    const sanctum = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.6, 5.6), new THREE.MeshStandardMaterial({ color: '#dc7332', roughness: 0.76 }));
    sanctum.position.y = 2.5;
    sanctum.castShadow = true;
    sanctum.receiveShadow = true;
    const sanctumTrim = new THREE.Mesh(new THREE.BoxGeometry(5.9, 0.32, 5.9), new THREE.MeshStandardMaterial({ color: '#b4531f', roughness: 0.8 }));
    sanctumTrim.position.y = 4.28;
    const s1 = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.9, 3.6, 8), new THREE.MeshStandardMaterial({ color: '#e68c3e', roughness: 0.68 }));
    s1.position.y = 6.0;
    s1.castShadow = true;
    const s2 = new THREE.Mesh(new THREE.ConeGeometry(1.55, 2.6, 8), new THREE.MeshStandardMaterial({ color: '#f5b700', roughness: 0.45, metalness: 0.35 }));
    s2.position.y = 9.0;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.0, 6), ctx.darkMetalMat);
    pole.position.y = 10.6;
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.85), new THREE.MeshBasicMaterial({ color: '#ff5d00', side: THREE.DoubleSide }));
    flag.position.set(0.75, 11.4, 0);
    flags.push(flag);
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.75, 0.14), ctx.woodMat);
    doorFrame.position.set(0, 1.98, 2.81);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.5), ctx.windowGlowMat);
    door.position.set(0, 1.9, 2.89);
    // Veranda pillars + crossbeam + hanging brass bell (ghanta!) + doorway diyas
    const pillarMat = new THREE.MeshStandardMaterial({ color: '#eadbc1', roughness: 0.78 });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#d4a017', roughness: 0.28, metalness: 0.82 });
    const beam = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.26, 0.46), pillarMat);
    beam.position.set(0, 3.45, 3.62);
    const bellCord = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.55, 6), ctx.darkMetalMat);
    bellCord.position.set(0, 3.08, 3.62);
    const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.24, 0.36, 10), brassMat);
    bell.position.set(0, 2.72, 3.62);
    const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), brassMat);
    clapper.position.set(0, 2.52, 3.62);
    g.add(stepLow, base, sanctum, sanctumTrim, s1, s2, pole, flag, doorFrame, door, beam, bellCord, bell, clapper);
    for (const px of [-1.62, 1.62]) {
      const pCol = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 2.75, 8), pillarMat);
      pCol.position.set(px, 2.05, 3.62);
      pCol.castShadow = true;
      const diya = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 5), ctx.bulbGlowMat);
      diya.position.set(px * 0.72, 0.82, 3.05);
      g.add(pCol, diya);
    }
  } else if (lm.kind === 'masjid') {
    const step = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.2, 0.65), ctx.concreteMat);
    step.position.set(0, 0.1, lm.d / 2 + 0.3);
    step.receiveShadow = true;
    const body = new THREE.Mesh(new THREE.BoxGeometry(lm.w, 4.2, lm.d), new THREE.MeshStandardMaterial({ color: '#f1f5ef', roughness: 0.82 }));
    body.position.y = 2.1;
    body.castShadow = true;
    body.receiveShadow = true;
    const greenMat = new THREE.MeshStandardMaterial({ color: '#1e7e5a', roughness: 0.72 });
    const dado = new THREE.Mesh(new THREE.BoxGeometry(lm.w + 0.08, 0.56, lm.d + 0.08), greenMat);
    dado.position.y = 0.28;
    const trim = new THREE.Mesh(new THREE.BoxGeometry(lm.w + 0.3, 0.55, lm.d + 0.3), greenMat);
    trim.position.y = 4.3;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2.7, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#f7fbf6', roughness: 0.5 }));
    dome.position.y = 4.4;
    const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.08, 0.9, 6), new THREE.MeshStandardMaterial({ color: '#d4a017', roughness: 0.3, metalness: 0.8 }));
    finial.position.y = 7.35;
    g.add(step, body, dado, trim, dome, finial);
    for (const mx of [-lm.w * 0.44, lm.w * 0.44]) {
      const min = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 8.2, 8), new THREE.MeshStandardMaterial({ color: '#f4f8f2', roughness: 0.7 }));
      min.position.set(mx, 4.1, lm.d * 0.38);
      min.castShadow = true;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.58, 1.1, 8), new THREE.MeshStandardMaterial({ color: '#1e7e5a', roughness: 0.5 }));
      cap.position.set(mx, 8.75, lm.d * 0.38);
      const bollard = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.85, 0.32), greenMat);
      bollard.position.set(mx * 0.42, 0.42, lm.d / 2 + 0.25);
      g.add(min, cap, bollard);
    }
    const archFrame = new THREE.Mesh(new THREE.BoxGeometry(2.7, 3.05, 0.14), greenMat);
    archFrame.position.set(0, 1.52, lm.d / 2 + 0.01);
    const arch = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.8), ctx.doorMat);
    arch.position.set(0, 1.4, lm.d / 2 + 0.09);
    g.add(archFrame, arch);
  } else if (lm.kind === 'samudayik') {
    const step = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.18, 0.65), ctx.concreteMat);
    step.position.set(0, 0.09, lm.d / 2 + 0.34);
    step.receiveShadow = true;
    const body = new THREE.Mesh(new THREE.BoxGeometry(lm.w, lm.h, lm.d), new THREE.MeshStandardMaterial({ color: '#ece0c4', roughness: 0.86 }));
    body.position.y = lm.h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    const blueBandMat = new THREE.MeshStandardMaterial({ color: '#1e4f68', roughness: 0.75 });
    const dado = new THREE.Mesh(new THREE.BoxGeometry(lm.w + 0.08, 0.58, lm.d + 0.08), blueBandMat);
    dado.position.y = 0.29;
    const band = new THREE.Mesh(new THREE.BoxGeometry(lm.w + 0.25, 0.55, lm.d + 0.25), blueBandMat);
    band.position.y = lm.h - 0.1;
    const porchSlab = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.18, 1.25), ctx.concreteMat);
    porchSlab.position.set(0, 2.55, lm.d / 2 + 0.55);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 1.6), new THREE.MeshStandardMaterial({ map: tex.signs.samudayik, roughness: 0.5 }));
    sign.position.set(0, 3.3, lm.d / 2 + 0.05);
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.35, 2.48, 0.12), ctx.woodMat);
    doorFrame.position.set(0, 1.24, lm.d / 2 + 0.01);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.3), ctx.doorMat);
    door.position.set(0, 1.15, lm.d / 2 + 0.08);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 5), ctx.bulbGlowMat);
    bulb.position.set(0, 2.4, lm.d / 2 + 0.88);
    g.add(step, body, dado, band, porchSlab, sign, doorFrame, door, bulb);
    for (const sx of [-1.75, 1.75]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.55, 8), ctx.concreteMat);
      col.position.set(sx, 1.27, lm.d / 2 + 0.92);
      g.add(col);
    }
    for (const wx of [-lm.w * 0.34, lm.w * 0.34]) {
      const wf = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.15, 0.1), ctx.woodMat);
      wf.position.set(wx, 1.7, lm.d / 2 + 0.02);
      const wp = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 0.92), ctx.windowGlowMat);
      wp.position.set(wx, 1.7, lm.d / 2 + 0.08);
      g.add(wf, wp);
    }
  } else if (lm.kind === 'vidyalaya') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(lm.w, lm.h, lm.d), new THREE.MeshStandardMaterial({ color: '#f3d99c', roughness: 0.86 }));
    body.position.y = lm.h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    const dado = new THREE.Mesh(new THREE.BoxGeometry(lm.w + 0.08, 0.62, lm.d + 0.08), new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.84 }));
    dado.position.y = 0.31;
    const awning = new THREE.Mesh(new THREE.BoxGeometry(lm.w, 0.2, 2.2), ctx.concreteMat);
    awning.position.set(0, 3.1, lm.d / 2 + 1.0);
    awning.castShadow = true;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(7.8, 1.65), new THREE.MeshStandardMaterial({ map: tex.signs.vidyalaya, roughness: 0.5 }));
    sign.position.set(0, 3.75, lm.d / 2 + 0.06);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 5), ctx.bulbGlowMat);
    bulb.position.set(0, 2.94, lm.d / 2 + 1.45);
    g.add(body, dado, awning, sign, bulb);
    for (const wx of [-5.2, -2.0, 2.0, 5.2]) {
      const wf = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.05, 0.1), ctx.woodMat);
      wf.position.set(wx, 1.8, lm.d / 2 + 0.02);
      const wp = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.84), ctx.windowGlowMat);
      wp.position.set(wx, 1.8, lm.d / 2 + 0.08);
      g.add(wf, wp);
    }
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.25), ctx.doorMat);
    door.position.set(0, 1.13, lm.d / 2 + 0.04);
    g.add(door);
    for (const px of [-6, -2, 2, 6]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 3.1, 8), ctx.concreteMat);
      col.position.set(px, 1.55, lm.d / 2 + 1.85);
      col.castShadow = true;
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
    office.castShadow = true;
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(lm.w, 0.7, lm.d * 0.7), new THREE.MeshStandardMaterial({ color: '#f27413', roughness: 0.45 }));
    canopy.position.set(0, 5.2, lm.d * 0.12);
    canopy.castShadow = true;
    const blueTrim = new THREE.Mesh(new THREE.BoxGeometry(lm.w + 0.12, 0.22, lm.d * 0.7 + 0.12), new THREE.MeshStandardMaterial({ color: '#0f4c81', roughness: 0.45 }));
    blueTrim.position.set(0, 4.82, lm.d * 0.12);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 1.65), new THREE.MeshStandardMaterial({ map: tex.signs.petrol, roughness: 0.4 }));
    sign.position.set(0, 5.35, lm.d * 0.48);
    // Underside canopy LED strip (soft warm glow at night/fog!)
    const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(lm.w * 0.86, 0.08, 0.28), ctx.bulbGlowMat);
    ledStrip.position.set(0, 4.7, lm.d * 0.16);
    // Side price pylon board outside bay lane
    const pylonPole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 5.8, 8), ctx.darkMetalMat);
    pylonPole.position.set(lm.w * 0.49, 2.9, -lm.d * 0.08);
    const pc = document.createElement('canvas');
    pc.width = 128;
    pc.height = 192;
    const pctx = pc.getContext('2d')!;
    pctx.fillStyle = '#0f4c81';
    pctx.fillRect(0, 0, 128, 192);
    pctx.fillStyle = '#f27413';
    pctx.fillRect(6, 6, 116, 40);
    pctx.fillStyle = '#ffffff';
    pctx.font = 'bold 20px sans-serif';
    pctx.textAlign = 'center';
    pctx.fillText('BR-56', 64, 33);
    pctx.fillStyle = '#facc15';
    pctx.font = 'bold 17px sans-serif';
    pctx.fillText('PETROL', 64, 78);
    pctx.fillStyle = '#fff';
    pctx.font = 'bold 26px sans-serif';
    pctx.fillText('₹106', 64, 108);
    pctx.fillStyle = '#86efac';
    pctx.font = 'bold 17px sans-serif';
    pctx.fillText('DIESEL', 64, 144);
    pctx.fillStyle = '#fff';
    pctx.font = 'bold 26px sans-serif';
    pctx.fillText('₹92', 64, 174);
    const pylonTex = new THREE.CanvasTexture(pc);
    pylonTex.colorSpace = THREE.SRGBColorSpace;
    const pylonBoard = new THREE.Mesh(new THREE.BoxGeometry(1.55, 2.35, 0.2), new THREE.MeshStandardMaterial({ map: pylonTex, roughness: 0.4 }));
    pylonBoard.position.set(lm.w * 0.49, 4.95, -lm.d * 0.08);
    g.add(office, canopy, blueTrim, sign, ledStrip, pylonPole, pylonBoard);
    for (const px of [-7.5, 0, 7.5]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 5.0, 8), new THREE.MeshStandardMaterial({ color: '#e5e7eb', roughness: 0.5 }));
      col.position.set(px, 2.5, lm.d * 0.12);
      g.add(col);
      if (px !== 0) {
        const pump = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.7, 0.55), new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.35 }));
        pump.position.set(px, 0.85, lm.d * 0.24);
        const hose = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.15, 6), ctx.darkMetalMat);
        hose.position.set(px + 0.5, 1.05, lm.d * 0.24);
        hose.rotation.z = 0.2;
        g.add(pump, hose);
      }
    }
  } else if (lm.kind === 'shauchalaya') {
    const step = new THREE.Mesh(new THREE.BoxGeometry(lm.w * 0.78, 0.16, 0.55), ctx.concreteMat);
    step.position.set(0, 0.08, lm.d / 2 + 0.26);
    step.receiveShadow = true;
    const body = new THREE.Mesh(new THREE.BoxGeometry(lm.w, lm.h, lm.d), new THREE.MeshStandardMaterial({ color: '#d5eef0', roughness: 0.82 }));
    body.position.y = lm.h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    const band = new THREE.Mesh(new THREE.BoxGeometry(lm.w + 0.16, 0.45, lm.d + 0.16), new THREE.MeshStandardMaterial({ color: '#256377', roughness: 0.65 }));
    band.position.y = lm.h - 0.15;
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.92, 10), new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.42 }));
    tank.position.set(lm.w * 0.28, lm.h + 0.48, -lm.d * 0.18);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.1), new THREE.MeshStandardMaterial({ map: tex.signs.shauchalaya, roughness: 0.5 }));
    sign.position.set(0, 2.55, lm.d / 2 + 0.05);
    g.add(step, body, band, tank, sign);
    for (const dx of [-1.2, 1.2]) {
      const door = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.85), new THREE.MeshStandardMaterial({ color: '#1c5a70', roughness: 0.5 }));
      door.position.set(dx, 0.92, lm.d / 2 + 0.04);
      g.add(door);
    }
  }

  return { group: g, flags, special };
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
  } else if (v.kind === 'car') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.62, 3.86), bodyMat);
    base.position.y = 0.68;
    base.castShadow = true;
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.56, 2.02),
      new THREE.MeshStandardMaterial({ color: 0x9ecde4, transparent: true, opacity: 0.68, roughness: 0.08, metalness: 0.3 }),
    );
    cabin.position.set(0, 1.24, -0.08);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.11, 1.92), bodyMat);
    roof.position.set(0, 1.54, -0.1);
    const fwl = makeWheel(0.34, 0.19, 0xe2e8f0);
    fwl.position.set(-0.84, 0.34, 1.18);
    fwl.name = 'wheel_f';
    const fwr = makeWheel(0.34, 0.19, 0xe2e8f0);
    fwr.position.set(0.84, 0.34, 1.18);
    fwr.name = 'wheel_f';
    const rwl = makeWheel(0.34, 0.19, 0xe2e8f0);
    rwl.position.set(-0.84, 0.34, -1.16);
    rwl.name = 'wheel_r';
    const rwr = makeWheel(0.34, 0.19, 0xe2e8f0);
    rwr.position.set(0.84, 0.34, -1.16);
    rwr.name = 'wheel_r';
    const tL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.06), tailMat);
    tL.position.set(-0.62, 0.76, -1.94);
    tL.name = 'brake_light';
    const tR = tL.clone();
    tR.position.x = 0.62;
    g.add(base, cabin, roof, fwl, fwr, rwl, rwr, tL, tR);
    addHeadlightCone(0.74, 1.95, 2.6, 14.0);
    addPlate(v.plate, 0, 0.48, -2.02, Math.PI, '#f8fafc');
  } else if (v.kind === 'pickup') {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x9e7042, roughness: 0.86 });
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.94, 1.4), bodyMat);
    cab.position.set(0, 1.02, 1.12);
    cab.castShadow = true;
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(1.52, 0.56, 0.88),
      new THREE.MeshStandardMaterial({ color: 0x9ecde4, transparent: true, opacity: 0.68, roughness: 0.08, metalness: 0.3 }),
    );
    glass.position.set(0, 1.56, 1.38);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.12, 1.36), bodyMat);
    roof.position.set(0, 1.88, 1.12);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.14, 2.26), woodMat);
    bed.position.set(0, 0.72, -0.78);
    const fwl = makeWheel(0.34, 0.21, 0x334155);
    fwl.position.set(-0.8, 0.34, 1.18);
    fwl.name = 'wheel_f';
    const fwr = makeWheel(0.34, 0.21, 0x334155);
    fwr.position.set(0.8, 0.34, 1.18);
    fwr.name = 'wheel_f';
    const rwl = makeWheel(0.34, 0.24, 0x334155);
    rwl.position.set(-0.8, 0.34, -1.08);
    rwl.name = 'wheel_r';
    const rwr = makeWheel(0.34, 0.24, 0x334155);
    rwr.position.set(0.8, 0.34, -1.08);
    rwr.name = 'wheel_r';
    const tL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.06), tailMat);
    tL.position.set(-0.64, 0.62, -1.94);
    tL.name = 'brake_light';
    const tR = tL.clone();
    tR.position.x = 0.64;
    g.add(cab, glass, roof, bed, fwl, fwr, rwl, rwr, tL, tR);
    addHeadlightCone(0.88, 1.86, 2.7, 13.5);
    addPlate(v.plate, 0, 0.48, -1.98, Math.PI, '#facc15');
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
