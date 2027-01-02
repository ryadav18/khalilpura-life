import {
  HOUSE_WALL_PALETTE,
  MALE_NAMES,
  FEMALE_NAMES,
  PLAYER_HOME_POS,
  POKHAR_CENTER,
  SURNAMES,
  TOLA_NAMES,
  WORLD_HALF,
} from './constants';
import type {
  BadmashNPC,
  ColliderBox,
  ColliderCircle,
  CropType,
  DogNPC,
  FarmPlotDef,
  GroundSurface,
  HouseDef,
  HouseStyle,
  InteractableDef,
  LandmarkDef,
  VehicleDef,
  VillagerNPC,
} from './types';

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface RoadSegment {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  width: number;
  kind: 'pakki' | 'gali';
  name: string;
}

export interface TreeDef {
  x: number;
  z: number;
  kind: 'banyan' | 'peepal' | 'mango' | 'neem' | 'palm' | 'bamboo';
  scale: number;
}

export interface PoleDef {
  x: number;
  z: number;
  hasBulb: boolean;
}

export interface HandpumpDef {
  x: number;
  z: number;
}

export interface WorldData {
  houses: HouseDef[];
  landmarks: LandmarkDef[];
  roads: RoadSegment[];
  plots: FarmPlotDef[];
  interactables: InteractableDef[];
  vehicles: VehicleDef[];
  trees: TreeDef[];
  poles: PoleDef[];
  handpumps: HandpumpDef[];
  collidersBox: ColliderBox[];
  collidersCircle: ColliderCircle[];
  doorCollider: ColliderBox;
  npcSeeds: VillagerNPC[];
  badmashSeeds: BadmashNPC[];
  dogs: DogNPC[];
  cows: Array<{ x: number; z: number; yaw: number; color: number }>;
  isOnRoad: (x: number, z: number) => 'pakki' | 'gali' | false;
  isInsidePlayerHome: (x: number, z: number) => boolean;
  getSurfaceAt: (x: number, z: number, rainActive: boolean) => GroundSurface;
  getAreaName: (x: number, z: number) => string;
}

export function generateKhalilpuraWorld(): WorldData {
  const rand = rng(804426); // Khalilpura PIN code seed

  const roads: RoadSegment[] = [
    { x1: -295, z1: 0, x2: 295, z2: 0, width: 10.0, kind: 'pakki', name: 'Main Pakki Sadak' },
    { x1: 0, z1: -275, x2: 0, z2: 275, width: 8.2, kind: 'pakki', name: 'Vidyalaya Marg' },
    { x1: -185, z1: -48, x2: 46, z2: -48, width: 5.0, kind: 'gali', name: 'Mandir Gali' },
    { x1: -195, z1: 48, x2: 195, z2: 48, width: 5.0, kind: 'gali', name: 'Purab Tola Gali' },
    { x1: -195, z1: 104, x2: 195, z2: 104, width: 5.0, kind: 'gali', name: 'Paschim Tola Gali' },
    { x1: -120, z1: -102, x2: 58, z2: -102, width: 4.8, kind: 'gali', name: 'Masjid Gali' },
    { x1: -76, z1: -165, x2: -76, z2: 165, width: 4.8, kind: 'gali', name: 'Kisan Gali' },
    { x1: 54, z1: 0, x2: 54, z2: 165, width: 4.8, kind: 'gali', name: 'Pokhar Gali' },
    { x1: 128, z1: 0, x2: 128, z2: 155, width: 4.6, kind: 'gali', name: 'Dakshin Tola Gali' },
    { x1: -136, z1: -98, x2: -136, z2: 148, width: 4.8, kind: 'gali', name: 'Pachhim Kinara Gali' },
    // Outer open bypass rings for smooth Bike / Auto / Tractor touring!
    { x1: -210, z1: -158, x2: 210, z2: -158, width: 5.6, kind: 'pakki', name: 'Uttar Bypass Road' },
    { x1: -210, z1: 158, x2: 210, z2: 158, width: 5.6, kind: 'pakki', name: 'Dakshin Bypass Road' },
  ];

  const landmarks: LandmarkDef[] = [
    { id: 'lm_chowk', name: 'Khalilpura Chowk', hindiName: 'खलीलपुरा चौक', x: 0, z: 0, w: 14, d: 14, h: 0.4, kind: 'chowk', color: '#c48f5a' },
    { id: 'lm_samudayik', name: 'Samudayik Bhawan', hindiName: 'सामुदायिक भवन (बूथ 024)', x: -18, z: -20, w: 14, d: 10, h: 4.6, kind: 'samudayik', color: '#e8dcc0' },
    { id: 'lm_vidyalaya', name: 'Prathamik Vidyalaya', hindiName: 'प्राथमिक विद्यालय', x: -24, z: -70, w: 18, d: 10, h: 4.4, kind: 'vidyalaya', color: '#f2dba0' },
    { id: 'lm_mandir', name: 'Devi Asthan Mandir', hindiName: 'देवी स्थान मंदिर', x: 46, z: -32, w: 9, d: 9, h: 9.2, kind: 'mandir', color: '#d97834' },
    { id: 'lm_masjid', name: 'Khalilpura Masjid', hindiName: 'खलीलपुरा मस्जिद', x: 24, z: -70, w: 12, d: 10, h: 8.6, kind: 'masjid', color: '#eef3ea' },
    { id: 'lm_bazar', name: 'Chai & Kirana Bazar', hindiName: 'चाय और किराना बाजार', x: 20, z: 16, w: 16, d: 8, h: 4.0, kind: 'bazar', color: '#c97b52' },
    { id: 'lm_mydukan', name: 'Apni Dukan', hindiName: 'अपनी दुकान', x: 20, z: -15, w: 9, d: 7, h: 3.8, kind: 'my_dukan', color: '#d6a063' },
    { id: 'lm_petrol', name: 'Bhagwati Petroleum', hindiName: 'भगवती पेट्रोलियम (804426)', x: -148, z: -19, w: 22, d: 14, h: 5.8, kind: 'petrol', color: '#f27413' },
    { id: 'lm_shauchalaya', name: 'Swachh Shauchalaya', hindiName: 'सामुदायिक शौचालय', x: -34, z: -18, w: 6, d: 5, h: 3.1, kind: 'shauchalaya', color: '#9ad0d8' },
    { id: 'lm_pokhar', name: 'Khalilpura Pokhar', hindiName: 'खलीलपुरा पोखर घाट', x: POKHAR_CENTER.x, z: POKHAR_CENTER.z, w: POKHAR_CENTER.rx * 2, d: POKHAR_CENTER.rz * 2, h: 0.1, kind: 'pokhar', color: '#2b7a78' },
  ];

  const collidersBox: ColliderBox[] = [];
  const collidersCircle: ColliderCircle[] = [];

  for (const lm of landmarks) {
    if (lm.kind === 'chowk' || lm.kind === 'pokhar') continue;
    if (lm.kind === 'petrol') {
      collidersBox.push({
        id: `${lm.id}_office`,
        minX: lm.x - lm.w * 0.48,
        maxX: lm.x + lm.w * 0.48,
        minZ: lm.z - lm.d * 0.48,
        maxZ: lm.z - lm.d * 0.12,
        height: 4.0,
        kind: 'landmark',
      });
      continue;
    }
    collidersBox.push({
      id: lm.id,
      minX: lm.x - lm.w / 2,
      maxX: lm.x + lm.w / 2,
      minZ: lm.z - lm.d / 2,
      maxZ: lm.z + lm.d / 2,
      height: lm.h,
      kind: lm.kind === 'bazar' || lm.kind === 'my_dukan' ? 'shop' : 'landmark',
    });
  }

  // Hollow walkable walls for Apna Ghar (PLAYER_HOME_POS = -24, 24, size 10x8)
  const hx = PLAYER_HOME_POS.x;
  const hz = PLAYER_HOME_POS.z;
  const hwHome = 5.0;
  const hdHome = 4.0;
  const wt = 0.36; // wall thickness
  // Back (South) wall
  collidersBox.push({ id: 'home_wall_s', minX: hx - hwHome, maxX: hx + hwHome, minZ: hz + hdHome - wt, maxZ: hz + hdHome, height: 4.2, kind: 'wall' });
  // West wall
  collidersBox.push({ id: 'home_wall_w', minX: hx - hwHome, maxX: hx - hwHome + wt, minZ: hz - hdHome, maxZ: hz + hdHome, height: 4.2, kind: 'wall' });
  // East wall
  collidersBox.push({ id: 'home_wall_e', minX: hx + hwHome - wt, maxX: hx + hwHome, minZ: hz - hdHome, maxZ: hz + hdHome, height: 4.2, kind: 'wall' });
  // Front (North) wall SPLIT around central doorway (width 2.4m: -1.2 to +1.2)
  collidersBox.push({ id: 'home_wall_nl', minX: hx - hwHome, maxX: hx - 1.25, minZ: hz - hdHome, maxZ: hz - hdHome + wt, height: 4.2, kind: 'wall' });
  collidersBox.push({ id: 'home_wall_nr', minX: hx + 1.25, maxX: hx + hwHome, minZ: hz - hdHome, maxZ: hz - hdHome + wt, height: 4.2, kind: 'wall' });

  // Dynamic Door collider (blocked when doorOpen=false, passable when open!)
  const doorCollider: ColliderBox = {
    id: 'home_door',
    minX: hx - 1.25,
    maxX: hx + 1.25,
    minZ: hz - hdHome,
    maxZ: hz - hdHome + wt,
    height: 2.5,
    kind: 'door',
  };
  collidersBox.push(doorCollider);

  const isSpotClear = (cx: number, cz: number, w: number, d: number, pad = 2.0): boolean => {
    const hw = w / 2 + pad;
    const hd = d / 2 + pad;
    if (Math.abs(cx) > WORLD_HALF - 18 || Math.abs(cz) > WORLD_HALF - 18) return false;
    // Keep Apna Ghar plot clear
    if (cx + hw > hx - 8 && cx - hw < hx + 8 && cz + hd > hz - 8 && cz - hd < hz + 10) return false;

    const pdx = (cx - POKHAR_CENTER.x) / (POKHAR_CENTER.rx + hw + 4);
    const pdz = (cz - POKHAR_CENTER.z) / (POKHAR_CENTER.rz + hd + 4);
    if (pdx * pdx + pdz * pdz < 1.0) return false;
    if (Math.abs(cx) < 12 + hw && Math.abs(cz) < 12 + hd) return false;

    for (const r of roads) {
      const rw = r.width / 2 + 1.0;
      if (Math.abs(r.z1 - r.z2) < 0.1) {
        const minX = Math.min(r.x1, r.x2);
        const maxX = Math.max(r.x1, r.x2);
        if (cx + hw > minX && cx - hw < maxX && cz + hd > r.z1 - rw && cz - hd < r.z1 + rw) return false;
      } else {
        const minZ = Math.min(r.z1, r.z2);
        const maxZ = Math.max(r.z1, r.z2);
        if (cz + hd > minZ && cz - hd < maxZ && cx + hw > r.x1 - rw && cx - hw < r.x1 + rw) return false;
      }
    }

    for (const b of collidersBox) {
      if (cx + hw > b.minX && cx - hw < b.maxX && cz + hd > b.minZ && cz - hd < b.maxZ) return false;
    }
    return true;
  };

  const houses: HouseDef[] = [];
  const addHouse = (h: HouseDef, skipBox = false): void => {
    houses.push(h);
    if (skipBox) return;
    const isRot = Math.abs(Math.sin(h.rotation)) > 0.5;
    const hw = (isRot ? h.d : h.w) / 2;
    const hd = (isRot ? h.w : h.d) / 2;
    collidersBox.push({
      id: h.id,
      minX: h.x - hw,
      maxX: h.x + hw,
      minZ: h.z - hd,
      maxZ: h.z + hd,
      height: h.h,
      kind: 'house',
    });
  };

  // Player's home (hollow walls added separately above so player can walk inside!)
  addHouse(
    {
      id: 'house_player',
      index: 0,
      x: PLAYER_HOME_POS.x,
      z: PLAYER_HOME_POS.z,
      w: 10,
      d: 8,
      h: 4.1,
      rotation: Math.PI,
      style: 'brick_khaprail',
      wallColor: '#c97d5a',
      trimColor: '#e6d6b5',
      roofType: 'khaprail',
      hasTank: true,
      hasDish: true,
      hasAwning: true,
      hasUpperFloor: false,
      hasLight: true,
      tola: 'Purab Tola',
      ownerName: 'Apna Parivar',
      isPlayerHome: true,
      galiName: 'Main Pakki Sadak',
    },
    true,
  );

  const candidateRows: Array<{ x1: number; x2: number; z: number; face: number; gali: string; tola: string; step: number }> = [
    { x1: -118, x2: -46, z: 18, face: Math.PI, gali: 'Main Pakki Sadak', tola: 'Paschim Tola', step: 17.5 },
    { x1: 68, x2: 182, z: 18, face: Math.PI, gali: 'Main Pakki Sadak', tola: 'Pokhar Kinara', step: 18.0 },
    { x1: -120, x2: -78, z: -18, face: 0, gali: 'Main Pakki Sadak', tola: 'Paschim Tola', step: 17.5 },
    { x1: -56, x2: -44, z: -18, face: 0, gali: 'Main Pakki Sadak', tola: 'Bazar Patti', step: 16.5 },
    { x1: -175, x2: 34, z: -34, face: 0, gali: 'Mandir Gali', tola: 'Mandir Gali', step: 18.0 },
    { x1: -175, x2: 36, z: -62, face: Math.PI, gali: 'Mandir Gali', tola: 'Mandir Gali', step: 18.0 },
    { x1: -175, x2: 44, z: -88, face: 0, gali: 'Masjid Gali', tola: 'Vidyalaya Marg', step: 18.0 },
    { x1: -175, x2: 52, z: -116, face: Math.PI, gali: 'Masjid Gali', tola: 'Vidyalaya Marg', step: 18.5 },
    { x1: -180, x2: 185, z: 34, face: 0, gali: 'Purab Tola Gali', tola: 'Purab Tola', step: 18.0 },
    { x1: -180, x2: 185, z: 62, face: Math.PI, gali: 'Purab Tola Gali', tola: 'Purab Tola', step: 18.0 },
    { x1: -180, x2: 185, z: 88, face: 0, gali: 'Paschim Tola Gali', tola: 'Paschim Tola', step: 18.5 },
    { x1: -180, x2: 185, z: 120, face: Math.PI, gali: 'Paschim Tola Gali', tola: 'Paschim Tola', step: 18.5 },
    { x1: -180, x2: 180, z: 144, face: 0, gali: 'Dakshin Bypass Road', tola: 'Bajitpur Mod', step: 19.5 },
    { x1: -180, x2: 180, z: -144, face: Math.PI, gali: 'Uttar Bypass Road', tola: 'Imamganj Link Road', step: 19.5 },
    { x1: -185, x2: 185, z: 174, face: Math.PI, gali: 'Dakshin Bypass Road', tola: 'Bajitpur Mod', step: 20.0 },
    { x1: -185, x2: 185, z: -174, face: 0, gali: 'Uttar Bypass Road', tola: 'Imamganj Link Road', step: 20.0 },
  ];

  const styles: HouseStyle[] = ['brick_khaprail', 'plaster_pakka', 'mud_kachcha', 'two_story', 'dukan_front'];
  const TARGET_HOUSES = 108;

  for (const row of candidateRows) {
    for (let x = row.x1; x <= row.x2 && houses.length < TARGET_HOUSES; x += row.step) {
      const jitterX = (rand() - 0.5) * 1.8;
      const jitterZ = (rand() - 0.5) * 1.6;
      const w = 6.8 + rand() * 3.2;
      const d = 6.2 + rand() * 2.4;
      const cx = x + jitterX;
      const cz = row.z + jitterZ;

      if (cx > -38 && cx < -10 && cz > 28 && cz < 42) continue;
      if (!isSpotClear(cx, cz, w, d, 2.6)) continue;

      const sRoll = rand();
      const style: HouseStyle =
        sRoll < 0.34
          ? 'brick_khaprail'
          : sRoll < 0.62
            ? 'plaster_pakka'
            : sRoll < 0.78
              ? 'mud_kachcha'
              : sRoll < 0.9
                ? 'two_story'
                : 'dukan_front';

      const hasUpper = style === 'two_story';
      const roofType: 'khaprail' | 'dhalai' | 'tin' =
        style === 'mud_kachcha'
          ? rand() < 0.65
            ? 'khaprail'
            : 'tin'
          : style === 'brick_khaprail'
            ? rand() < 0.72
              ? 'khaprail'
              : 'dhalai'
            : 'dhalai';

      const h = hasUpper ? 6.4 + rand() * 0.7 : 3.4 + rand() * 0.8;
      const isMale = rand() < 0.7;
      const fname = isMale
        ? MALE_NAMES[Math.floor(rand() * MALE_NAMES.length)]
        : FEMALE_NAMES[Math.floor(rand() * FEMALE_NAMES.length)];
      const sname = SURNAMES[Math.floor(rand() * SURNAMES.length)];

      addHouse({
        id: `house_${houses.length}`,
        index: houses.length,
        x: cx,
        z: cz,
        w,
        d,
        h,
        rotation: row.face,
        style,
        wallColor: HOUSE_WALL_PALETTE[Math.floor(rand() * HOUSE_WALL_PALETTE.length)],
        trimColor: rand() < 0.5 ? '#ece3ce' : '#d8b792',
        roofType,
        hasTank: roofType === 'dhalai' && rand() < 0.65,
        hasDish: rand() < 0.35,
        hasAwning: style === 'dukan_front' || rand() < 0.42,
        hasUpperFloor: hasUpper,
        hasLight: rand() < 0.68,
        tola: row.tola || TOLA_NAMES[Math.floor(rand() * TOLA_NAMES.length)],
        ownerName: `${fname} ${sname}`,
        galiName: row.gali,
      });
    }
  }

  let tries = 0;
  while (houses.length < TARGET_HOUSES && tries < 2400) {
    tries++;
    const cx = -215 + rand() * 430;
    const cz = -215 + rand() * 430;
    const w = 6.6 + rand() * 2.8;
    const d = 6.0 + rand() * 2.2;
    if (cx > -38 && cx < -10 && cz > 20 && cz < 40) continue;
    if (!isSpotClear(cx, cz, w, d, 2.8)) continue;
    const s = styles[Math.floor(rand() * styles.length)];
    addHouse({
      id: `house_${houses.length}`,
      index: houses.length,
      x: cx,
      z: cz,
      w,
      d,
      h: s === 'two_story' ? 6.5 : 3.7,
      rotation: rand() < 0.5 ? 0 : Math.PI,
      style: s,
      wallColor: HOUSE_WALL_PALETTE[Math.floor(rand() * HOUSE_WALL_PALETTE.length)],
      trimColor: '#efe6d2',
      roofType: s === 'mud_kachcha' ? 'khaprail' : rand() < 0.45 ? 'khaprail' : 'dhalai',
      hasTank: rand() < 0.4,
      hasDish: rand() < 0.3,
      hasAwning: rand() < 0.4,
      hasUpperFloor: s === 'two_story',
      hasLight: rand() < 0.65,
      tola: TOLA_NAMES[Math.floor(rand() * TOLA_NAMES.length)],
      ownerName: `${MALE_NAMES[Math.floor(rand() * MALE_NAMES.length)]} ${SURNAMES[Math.floor(rand() * SURNAMES.length)]}`,
      galiName: 'Gram Gali',
    });
  }

  const plots: FarmPlotDef[] = [
    { id: 'plot_p1', label: 'Apna Khet 1', x: -148, z: 26, w: 18, d: 14, owner: 'player', crop: 'dhaan', stage: 'ready', growth: 1, watered: true },
    { id: 'plot_p2', label: 'Apna Khet 2', x: -148, z: 46, w: 18, d: 14, owner: 'player', crop: 'gehun', stage: 'growing', growth: 0.62, watered: false },
    { id: 'plot_p3', label: 'Apna Khet 3', x: -148, z: 66, w: 18, d: 14, owner: 'player', crop: 'sarson', stage: 'fallow', growth: 0, watered: false },
    { id: 'plot_p4', label: 'Apna Khet 4', x: -172, z: 26, w: 18, d: 14, owner: 'player', crop: 'makka', stage: 'sown', growth: 0.25, watered: true },
    { id: 'plot_p5', label: 'Apna Khet 5', x: -172, z: 46, w: 18, d: 14, owner: 'player', crop: 'sarson', stage: 'ready', growth: 1, watered: true },
    { id: 'plot_p6', label: 'Apna Khet 6', x: -172, z: 66, w: 18, d: 14, owner: 'player', crop: 'dhaan', stage: 'plowed', growth: 0, watered: false },
    { id: 'plot_v1', label: 'Sarson Khet', x: 182, z: -42, w: 38, d: 28, owner: 'village', crop: 'sarson', stage: 'ready', growth: 1, watered: true },
    { id: 'plot_v2', label: 'Dhaan Khet', x: 182, z: 32, w: 40, d: 30, owner: 'village', crop: 'dhaan', stage: 'ready', growth: 1, watered: true },
    { id: 'plot_v3', label: 'Gehun Khet', x: 182, z: 78, w: 38, d: 28, owner: 'village', crop: 'gehun', stage: 'ready', growth: 1, watered: true },
    { id: 'plot_v4', label: 'Makka Khet', x: -42, z: 215, w: 46, d: 28, owner: 'village', crop: 'makka', stage: 'growing', growth: 0.85, watered: true },
    { id: 'plot_v5', label: 'Sarson Khet', x: 56, z: 215, w: 46, d: 28, owner: 'village', crop: 'sarson', stage: 'ready', growth: 1, watered: true },
    { id: 'plot_v6', label: 'Dhaan Khet', x: 122, z: -128, w: 42, d: 30, owner: 'village', crop: 'dhaan', stage: 'ready', growth: 1, watered: true },
    { id: 'plot_v7', label: 'Gehun Khet', x: -235, z: -85, w: 42, d: 34, owner: 'village', crop: 'gehun', stage: 'ready', growth: 1, watered: true },
    { id: 'plot_v8', label: 'Sarson Khet', x: 245, z: 120, w: 42, d: 34, owner: 'village', crop: 'sarson', stage: 'ready', growth: 1, watered: true },
  ];

  // 4 Authentic Drivable BR-56 Vehicles!
  const vehicles: VehicleDef[] = [
    {
      id: 'veh_cycle',
      kind: 'cycle',
      name: 'Hero Cycle',
      plate: 'CYCLE',
      x: PLAYER_HOME_POS.x + 6.4,
      z: PLAYER_HOME_POS.z - 6.8,
      yaw: 0.65,
      speed: 0,
      maxSpeed: 14,
      accel: 13,
      turnRate: 2.8,
      color: 0x1e2421,
    },
    {
      id: 'veh_bike',
      kind: 'bike',
      name: 'Splendor Bike',
      plate: 'BR-56 D 4426',
      x: -16.5,
      z: 6.2,
      yaw: Math.PI / 2,
      speed: 0,
      maxSpeed: 26,
      accel: 19,
      turnRate: 2.5,
      color: 0xb91c1c,
    },
    {
      id: 'veh_auto',
      kind: 'auto',
      name: 'Auto-Rickshaw',
      plate: 'BR-56 PA 0248',
      x: 11,
      z: 3.5,
      yaw: Math.PI / 2,
      speed: 0,
      maxSpeed: 21,
      accel: 13,
      turnRate: 2.1,
      color: 0x1b6b3a,
    },
    {
      id: 'veh_tractor',
      kind: 'tractor',
      name: 'Kisan Tractor',
      plate: 'BR-56 T 8044',
      x: -134,
      z: 16,
      yaw: Math.PI,
      speed: 0,
      maxSpeed: 15,
      accel: 10,
      turnRate: 1.5,
      color: 0xc92a2a,
    },
  ];

  const handpumps: HandpumpDef[] = [
    { x: -16, z: 15 },
    { x: 10, z: 9 },
    { x: -24, z: -11 },
    { x: -14, z: -58 },
    { x: 35, z: -26 },
    { x: -64, z: 48 },
    { x: 64, z: 48 },
    { x: 18, z: 104 },
    { x: 150, z: 14 },
  ];
  handpumps.forEach((hp, i) => {
    collidersCircle.push({ id: `hp_${i}`, x: hp.x, z: hp.z, r: 0.65, kind: 'handpump' });
  });

  const poles: PoleDef[] = [];
  for (let x = -230; x <= 230; x += 32) {
    if (Math.abs(x) < 12) continue;
    poles.push({ x, z: 6.4, hasBulb: true });
    collidersCircle.push({ id: `pole_x_${x}`, x, z: 6.4, r: 0.28, kind: 'pole' });
  }
  for (let z = -165; z <= 165; z += 34) {
    if (Math.abs(z) < 14) continue;
    poles.push({ x: -5.6, z, hasBulb: true });
    collidersCircle.push({ id: `pole_z_${z}`, x: -5.6, z, r: 0.28, kind: 'pole' });
  }
  poles.push({ x: 8, z: -6, hasBulb: true });
  poles.push({ x: 54, z: -24, hasBulb: true });

  const trees: TreeDef[] = [
    { x: -10, z: 8, kind: 'peepal', scale: 1.25 },
    { x: 56, z: -18, kind: 'banyan', scale: 1.35 },
    { x: 140, z: -56, kind: 'mango', scale: 1.15 },
    { x: 142, z: -14, kind: 'palm', scale: 1.25 },
    { x: 148, z: -26, kind: 'palm', scale: 1.1 },
    { x: 88, z: -74, kind: 'neem', scale: 1.1 },
    { x: 42, z: -58, kind: 'mango', scale: 1.0 },
    { x: -42, z: -68, kind: 'neem', scale: 1.15 },
    { x: -136, z: 10, kind: 'banyan', scale: 1.2 },
    { x: -192, z: 42, kind: 'palm', scale: 1.3 },
    { x: -196, z: 72, kind: 'mango', scale: 1.1 },
    { x: 146, z: 16, kind: 'bamboo', scale: 1.0 },
    { x: 158, z: -6, kind: 'palm', scale: 1.2 },
    { x: -84, z: 175, kind: 'bamboo', scale: 1.1 },
    { x: -34, z: 22, kind: 'neem', scale: 0.9 },
  ];

  for (let i = 0; i < 145; i++) {
    const tx = -285 + rand() * 570;
    const tz = -275 + rand() * 550;
    if (!isSpotClear(tx, tz, 3.2, 3.2, 2.4)) continue;
    let inPlot = false;
    for (const p of plots) {
      if (Math.abs(tx - p.x) < p.w / 2 + 2.8 && Math.abs(tz - p.z) < p.d / 2 + 2.8) {
        inPlot = true;
        break;
      }
    }
    if (inPlot) continue;
    const kRoll = rand();
    const kind: TreeDef['kind'] =
      kRoll < 0.28 ? 'mango' : kRoll < 0.5 ? 'neem' : kRoll < 0.68 ? 'palm' : kRoll < 0.8 ? 'bamboo' : kRoll < 0.92 ? 'peepal' : 'banyan';
    trees.push({ x: tx, z: tz, kind, scale: 0.85 + rand() * 0.6 });
  }

  trees.forEach((t, idx) => {
    collidersCircle.push({ id: `tree_${idx}`, x: t.x, z: t.z, r: t.kind === 'banyan' || t.kind === 'peepal' ? 1.1 : 0.62, kind: 'tree' });
  });

  const cows = [
    { x: -34, z: 24, yaw: 0.8, color: 0xf2ece1 },
    { x: 54, z: -12, yaw: -1.2, color: 0xc27b48 },
    { x: -130, z: 36, yaw: 1.5, color: 0x3a3430 },
    { x: 138, z: 26, yaw: 2.3, color: 0xe6dac3 },
    { x: -94, z: 76, yaw: 0.4, color: 0x9c6239 },
    { x: 32, z: 168, yaw: -0.7, color: 0x3b3836 },
  ];

  const dogs: DogNPC[] = [
    { id: 'dog_1', name: 'Moti', x: -14, z: 20, homeX: -14, homeZ: 20, targetX: -10, targetZ: 18, yaw: 0, phase: 0.2, color: 0xc9965c, waitTimer: 1 },
    { id: 'dog_2', name: 'Shiro', x: 14, z: -4, homeX: 14, homeZ: -4, targetX: 6, targetZ: 4, yaw: 1.2, phase: 1.1, color: 0xe6dfd3, waitTimer: 2 },
    { id: 'dog_3', name: 'Kali', x: -68, z: 22, homeX: -68, homeZ: 22, targetX: -58, targetZ: 14, yaw: 2.1, phase: 2.3, color: 0x36312d, waitTimer: 1.5 },
    { id: 'dog_4', name: 'Sheru', x: 48, z: -10, homeX: 48, homeZ: -10, targetX: 44, targetZ: -20, yaw: -0.6, phase: 0.7, color: 0x9e6334, waitTimer: 0.8 },
  ];

  // Solid furniture colliders inside Apna Ghar!
  collidersBox.push({ id: 'furn_charpai', minX: hx + 1.0, maxX: hx + 3.4, minZ: hz + 0.65, maxZ: hz + 2.15, height: 0.7, kind: 'wall' });
  collidersBox.push({ id: 'furn_kitchen', minX: hx - 3.65, maxX: hx - 0.95, minZ: hz + 2.35, maxZ: hz + 3.45, height: 0.9, kind: 'wall' });
  collidersBox.push({ id: 'furn_table', minX: hx - 0.75, maxX: hx + 0.75, minZ: hz + 1.65, maxZ: hz + 2.75, height: 0.85, kind: 'wall' });
  collidersBox.push({ id: 'furn_trunk', minX: hx + 3.2, maxX: hx + 4.4, minZ: hz - 0.9, maxZ: hz - 0.1, height: 0.6, kind: 'wall' });

  // 5 Active Badmash Fighters (they chase, lunge, taunt, harass villagers & HIT BACK!) + Boss Sheru Pehalwan!
  const badmashSeeds: BadmashNPC[] = [
    { id: 'bm_1', name: 'Kallu Badmash', x: -46, z: 2.0, homeX: -46, homeZ: 2.0, yaw: 0.4, hp: 70, maxHp: 70, damage: 10, staggerTimer: 0, attackCooldown: 1.0, windupTimer: 0, defeated: false, koTimer: 0, respawnTimer: 0, phase: 0, hitFlash: 0, tauntCooldown: 4 },
    { id: 'bm_2', name: 'Bittu Dada', x: -84, z: -2.0, homeX: -84, homeZ: -2.0, yaw: -0.5, hp: 85, maxHp: 85, damage: 12, staggerTimer: 0, attackCooldown: 1.1, windupTimer: 0, defeated: false, koTimer: 0, respawnTimer: 0, phase: 1.8, hitFlash: 0, tauntCooldown: 6 },
    { id: 'bm_3', name: 'Munna Rangbaaz', x: 74, z: 2.0, homeX: 74, homeZ: 2.0, yaw: 2.4, hp: 80, maxHp: 80, damage: 11, staggerTimer: 0, attackCooldown: 1.15, windupTimer: 0, defeated: false, koTimer: 0, respawnTimer: 0, phase: 3.1, hitFlash: 0, tauntCooldown: 5 },
    { id: 'bm_4', name: 'Tinku Chhapra', x: -16, z: -46, homeX: -16, homeZ: -46, yaw: 0.9, hp: 75, maxHp: 75, damage: 10, staggerTimer: 0, attackCooldown: 1.2, windupTimer: 0, defeated: false, koTimer: 0, respawnTimer: 0, phase: 4.1, hitFlash: 0, tauntCooldown: 7 },
    { id: 'bm_boss', name: 'Sheru Pehalwan (BOSS)', x: 28, z: 2.0, homeX: 28, homeZ: 2.0, yaw: -1.5, hp: 165, maxHp: 165, damage: 16, isBoss: true, staggerTimer: 0, attackCooldown: 0.95, windupTimer: 0, defeated: false, koTimer: 0, respawnTimer: 0, phase: 2.2, hitFlash: 0, tauntCooldown: 3.5 },
  ];

  const interactables: InteractableDef[] = [
    // Inside Apna Ghar!
    { id: 'act_sleep', label: 'So Jao (Charpai)', sublabel: 'Ghar ke andar • Energy & Agla Din', icon: 'bed', kind: 'sleep', x: hx + 2.2, z: hz + 1.4, radius: 3.0 },
    { id: 'act_eat_home', label: 'Ghar Ka Khana', sublabel: 'Chulha • Litti / Dal-Bhaat', icon: 'food', kind: 'eat_home', x: hx - 2.3, z: hz + 1.4, radius: 3.0 },
    // Hinged Front Door & Windows of Apna Ghar!
    { id: 'act_home_door', label: 'Darwaza Kholo/Band', sublabel: 'Apna Ghar entrance', icon: 'home', kind: 'door_toggle', x: hx, z: hz - 4.0, radius: 3.3 },
    { id: 'act_home_win', label: 'Khidki Kholo/Band', sublabel: 'Hawa & roshni andar lao', icon: 'home', kind: 'window_toggle', x: hx - 3.2, z: hz - 4.3, radius: 2.6 },
    { id: 'act_upgrade', label: 'Ghar Upgrade', sublabel: 'Kachcha → Pakka → 2-Story', icon: 'home', kind: 'upgrade_home', x: hx + 5.6, z: hz - 1.8, radius: 3.2 },
    { id: 'act_cow', label: 'Gaay (Cow) Care', sublabel: 'Fresh Milk (+₹30 & Khana)', icon: 'cow', kind: 'cow', x: hx - 9.2, z: hz + 1.0, radius: 4.0 },
    // Toilets / Shauch
    { id: 'act_home_toilet', label: 'Shauchalaya (Toilet)', sublabel: 'Ghar ke peeche • Swachh & Fresh', icon: 'toilet', kind: 'shauchalaya', x: hx - 3.5, z: hz + 7.2, radius: 3.8 },
    { id: 'act_pub_toilet', label: 'Samudayik Shauchalaya', sublabel: 'Booth 024 ke paas • Clean', icon: 'toilet', kind: 'shauchalaya', x: -34, z: -13.5, radius: 4.2 },
    { id: 'act_khet_shauch', label: 'Khet Kinara (Shauch)', sublabel: 'Open field corner • Wash hands after!', icon: 'leaf', kind: 'khet_shauch', x: -136, z: 72, radius: 5.5 },
    // Shops & Bazar
    { id: 'act_chai', label: 'Chai & Samosa Stall', sublabel: 'Kulhad chai, Litti-Chokha, Sattu', icon: 'chai', kind: 'chai_stall', x: 16, z: 10.5, radius: 4.6 },
    { id: 'act_kirana', label: 'Kisan Kirana Dukan', sublabel: 'Ration, Beej, Gaay, Danda', icon: 'shop', kind: 'kirana_shop', x: 25, z: 10.5, radius: 4.6 },
    { id: 'act_my_dukan', label: 'Apni Dukan', sublabel: 'Sell Chai & Kirana to villagers', icon: 'store', kind: 'my_dukan', x: 20, z: -9.8, radius: 4.8 },
    // Landmarks & Akhara Training
    { id: 'act_school', label: 'Prathamik Vidyalaya', sublabel: 'Padhai karo (+Education)', icon: 'school', kind: 'school', x: -24, z: -63, radius: 5.4 },
    { id: 'act_cricket', label: 'Gully Cricket Maidan', sublabel: 'Play with village friends!', icon: 'cricket', kind: 'play_cricket', x: -6, z: -62, radius: 5.4 },
    { id: 'act_sparring', label: 'Akhara Training', sublabel: 'Mukka/Danda/Laat practice (+XP)', icon: 'fist', kind: 'sparring', x: -36, z: -60, radius: 3.8 },
    { id: 'act_mandir', label: 'Devi Asthan Mandir', sublabel: 'Pranam & Aarti (+Karma & Peace)', icon: 'temple', kind: 'mandir', x: 46, z: -24.5, radius: 5.0 },
    { id: 'act_masjid', label: 'Khalilpura Masjid', sublabel: 'Dua & Shanti (+Karma & Peace)', icon: 'mosque', kind: 'masjid', x: 24, z: -63, radius: 5.2 },
    { id: 'act_samudayik', label: 'Samudayik Bhawan', sublabel: 'Village Panchayat & Meetings', icon: 'community', kind: 'samudayik', x: -18, z: -13.5, radius: 4.6 },
    { id: 'act_chabutra', label: 'Peepal Chabutra', sublabel: 'Rest & share wisdom (Budhapa)', icon: 'tree', kind: 'chabutra', x: -10, z: 8, radius: 4.4 },
    { id: 'act_pokhar', label: 'Pokhar Ghat (Snan)', sublabel: 'Cool bath & watch reflections', icon: 'water', kind: 'pokhar_bath', x: 60, z: -38, radius: 5.8 },
    { id: 'act_petrol', label: 'Bhagwati Petroleum', sublabel: 'NH Link • Delivery Job (+₹95)', icon: 'fuel', kind: 'petrol', x: -148, z: -12, radius: 5.8 },
  ];

  handpumps.forEach((hp, i) => {
    interactables.push({
      id: `act_hp_${i}`,
      label: 'Chapa-kal (Handpump)',
      sublabel: 'Drink water & wash hands/face',
      icon: 'water',
      kind: 'handpump',
      x: hp.x,
      z: hp.z,
      radius: 3.2,
    });
  });

  plots.forEach((p) => {
    if (p.owner === 'player') {
      interactables.push({
        id: `act_${p.id}`,
        label: p.label,
        sublabel: 'Kheti: Plow / Sow / Water / Harvest',
        icon: 'crop',
        kind: 'farm',
        x: p.x,
        z: p.z,
        radius: 9.8,
        plotId: p.id,
      });
    }
  });

  const npcSeeds: VillagerNPC[] = [];
  const TARGET_NPCS = 340;
  for (let i = 0; i < TARGET_NPCS; i++) {
    const home = houses[i % houses.length];
    const gender: 'M' | 'F' = rand() < 0.52 ? 'M' : 'F';
    const fname =
      gender === 'M'
        ? MALE_NAMES[Math.floor(rand() * MALE_NAMES.length)]
        : FEMALE_NAMES[Math.floor(rand() * FEMALE_NAMES.length)];
    const sname = SURNAMES[Math.floor(rand() * SURNAMES.length)];
    const rRoll = rand();
    const role: VillagerNPC['role'] =
      rRoll < 0.28
        ? 'farmer'
        : rRoll < 0.5
          ? 'homemaker'
          : rRoll < 0.7
            ? 'student'
            : rRoll < 0.84
              ? 'worker'
              : rRoll < 0.94
                ? 'elder'
                : 'shopkeeper';
    const age =
      role === 'student'
        ? 7 + Math.floor(rand() * 10)
        : role === 'elder'
          ? 56 + Math.floor(rand() * 22)
          : 18 + Math.floor(rand() * 34);
    const scale = role === 'student' ? 0.68 + rand() * 0.16 : role === 'elder' ? 0.9 + rand() * 0.08 : 0.95 + rand() * 0.12;
    const spawnAngle = rand() * Math.PI * 2;
    const dist = 5.5 + rand() * 4;
    const sx = Math.max(-WORLD_HALF + 20, Math.min(WORLD_HALF - 20, home.x + Math.cos(spawnAngle) * dist));
    const sz = Math.max(-WORLD_HALF + 20, Math.min(WORLD_HALF - 20, home.z + Math.sin(spawnAngle) * dist));

    npcSeeds.push({
      id: i,
      name: `${fname} ${sname}`,
      age,
      gender,
      role,
      homeIndex: home.index,
      homeX: home.x,
      homeZ: home.z + (home.rotation === 0 ? home.d / 2 + 2.4 : -home.d / 2 - 2.4),
      x: sx,
      z: sz,
      targetX: sx,
      targetZ: sz,
      speed: role === 'student' ? 2.8 + rand() * 0.8 : role === 'elder' ? 1.1 + rand() * 0.4 : 1.7 + rand() * 0.8,
      yaw: rand() * Math.PI * 2,
      phase: rand() * Math.PI * 2,
      scale,
      skinColor: [0x8d5a3b, 0x9c6644, 0x7a4a2e, 0xad7551, 0x6e4228, 0xb57f59][Math.floor(rand() * 6)],
      topColor: [0xd9483b, 0x2e86ab, 0xf2a900, 0x4ca36d, 0x8f3f71, 0xe87a24, 0xf5f0e1, 0x1d4e89, 0xb8336a, 0x2a9d8f][
        Math.floor(rand() * 10)
      ],
      bottomColor: [0xf2eadc, 0x3b4d63, 0x544032, 0x6b705c, 0x264653, 0xd8d0c0][Math.floor(rand() * 6)],
      hasHeadgear: gender === 'F' ? rand() < 0.72 : role === 'elder' || role === 'farmer' ? rand() < 0.52 : rand() < 0.16,
      waitTimer: rand() * 3,
      activity: 'Tahal rahe hain',
      greeting: 'Pranam!',
      friendship: Math.floor(rand() * 25),
    });
  }

  const isOnRoad = (x: number, z: number): 'pakki' | 'gali' | false => {
    for (const r of roads) {
      const rw = r.width / 2 + 0.5;
      if (Math.abs(r.z1 - r.z2) < 0.1) {
        if (x >= Math.min(r.x1, r.x2) && x <= Math.max(r.x1, r.x2) && Math.abs(z - r.z1) <= rw) return r.kind;
      } else {
        if (z >= Math.min(r.z1, r.z2) && z <= Math.max(r.z1, r.z2) && Math.abs(x - r.x1) <= rw) return r.kind;
      }
    }
    return false;
  };

  const isInsidePlayerHome = (x: number, z: number): boolean => {
    return x > hx - hwHome + 0.25 && x < hx + hwHome - 0.25 && z > hz - hdHome + 0.25 && z < hz + hdHome - 0.25;
  };

  const getSurfaceAt = (x: number, z: number, rainActive: boolean): GroundSurface => {
    if (isInsidePlayerHome(x, z)) return 'interior';
    const pdx = (x - POKHAR_CENTER.x) / (POKHAR_CENTER.rx + 1.2);
    const pdz = (z - POKHAR_CENTER.z) / (POKHAR_CENTER.rz + 1.2);
    if (pdx * pdx + pdz * pdz < 1.05) return 'water';
    for (const p of plots) {
      if (Math.abs(x - p.x) < p.w / 2 && Math.abs(z - p.z) < p.d / 2) {
        return p.watered || rainActive ? 'water' : 'soil';
      }
    }
    const r = isOnRoad(x, z);
    if (rainActive && r && Math.sin(x * 0.45) * Math.cos(z * 0.45) > 0.35) return 'water';
    if (r === 'pakki') return 'pakki';
    if (r === 'gali') return 'gali';
    if (Math.hypot(x, z) < 9.0) return 'gali';
    return 'grass';
  };

  const getAreaName = (x: number, z: number): string => {
    if (isInsidePlayerHome(x, z)) return 'Apna Ghar (Andar)';
    if (Math.hypot(x, z) < 16) return 'Khalilpura Chowk';
    if (Math.hypot(x - hx, z - hz) < 14) return 'Apna Ghar (Aangan)';
    if (Math.hypot(x - POKHAR_CENTER.x, z - POKHAR_CENTER.z) < 42) return 'Khalilpura Pokhar Ghat';
    if (x < -125 && z > 10 && z < 85) return 'Kisan Khet (Farm Plots)';
    if (x < -120 && z <= 10) return 'Bhagwati Petroleum (NH Link)';
    if (z < -56 && x < 0) return 'Prathamik Vidyalaya Marg';
    if (z < -56 && x >= 0) return 'Masjid Gali';
    if (x > 10 && z > 0 && z < 28) return 'Chai & Kirana Bazar';
    if (x > 10 && z < 0 && z > -28) return 'Apni Dukan';
    if (z < -16 && x > -45 && x < 0) return 'Samudayik Bhawan (Booth 024)';
    if (z < -18 && x > 32 && x < 62) return 'Devi Asthan Mandir';
    if (z > 64) return 'Paschim Tola Gali';
    if (z > 28) return 'Purab Tola Gali';
    return 'Khalilpura • Arwal, Bihar';
  };

  return {
    houses,
    landmarks,
    roads,
    plots,
    interactables,
    vehicles,
    trees,
    poles,
    handpumps,
    collidersBox,
    collidersCircle,
    doorCollider,
    npcSeeds,
    badmashSeeds,
    dogs,
    cows,
    isOnRoad,
    isInsidePlayerHome,
    getSurfaceAt,
    getAreaName,
  };
}
