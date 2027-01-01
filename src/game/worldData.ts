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
  ColliderBox,
  ColliderCircle,
  CropType,
  FarmPlotDef,
  HouseDef,
  HouseStyle,
  InteractableDef,
  LandmarkDef,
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
  trees: TreeDef[];
  poles: PoleDef[];
  handpumps: HandpumpDef[];
  collidersBox: ColliderBox[];
  collidersCircle: ColliderCircle[];
  npcSeeds: VillagerNPC[];
  cows: Array<{ x: number; z: number; yaw: number; color: number }>;
  isOnRoad: (x: number, z: number) => 'pakki' | 'gali' | false;
  getAreaName: (x: number, z: number) => string;
}

export function generateKhalilpuraWorld(): WorldData {
  const rand = rng(804426); // Khalilpura PIN code seed!

  const roads: RoadSegment[] = [
    // Main concrete road (Pakki Sadak): Bajitpur Mod (West) <-> Khalilpura Chowk <-> Aiyara/Kinjar Road (East)
    { x1: -215, z1: 0, x2: 215, z2: 0, width: 9.5, kind: 'pakki', name: 'Main Pakki Sadak' },
    // North-South Vidyalaya / Samudayik Marg
    { x1: 0, z1: -185, x2: 0, z2: 185, width: 7.5, kind: 'pakki', name: 'Vidyalaya Marg' },
    // 6 brick-paved Kharanja Galis serving the 108 houses
    { x1: -125, z1: -44, x2: 32, z2: -44, width: 4.8, kind: 'gali', name: 'Mandir Gali' },
    { x1: -125, z1: 42, x2: 120, z2: 42, width: 4.8, kind: 'gali', name: 'Purab Tola Gali' },
    { x1: -125, z1: 86, x2: 120, z2: 86, width: 4.8, kind: 'gali', name: 'Paschim Tola Gali' },
    { x1: -62, z1: -90, x2: 32, z2: -90, width: 4.6, kind: 'gali', name: 'Masjid Gali' },
    { x1: -62, z1: -95, x2: -62, z2: 100, width: 4.6, kind: 'gali', name: 'Kisan Gali' },
    { x1: 42, z1: 0, x2: 42, z2: 96, width: 4.6, kind: 'gali', name: 'Pokhar Gali' },
    { x1: 92, z1: 0, x2: 92, z2: 92, width: 4.4, kind: 'gali', name: 'Dakshin Tola Gali' },
    { x1: -118, z1: -50, x2: -118, z2: 94, width: 4.6, kind: 'gali', name: 'Pachhim Kinara Gali' },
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
      // Back office room only so player can walk under canopy!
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

  // Helper to check overlap against existing boxes, roads, pokhar
  const isSpotClear = (cx: number, cz: number, w: number, d: number, pad = 2.0): boolean => {
    const hw = w / 2 + pad;
    const hd = d / 2 + pad;
    if (Math.abs(cx) > WORLD_HALF - 18 || Math.abs(cz) > WORLD_HALF - 18) return false;

    // Pokhar exclusion
    const pdx = (cx - POKHAR_CENTER.x) / (POKHAR_CENTER.rx + hw + 4);
    const pdz = (cz - POKHAR_CENTER.z) / (POKHAR_CENTER.rz + hd + 4);
    if (pdx * pdx + pdz * pdz < 1.0) return false;

    // Chowk clearance
    if (Math.abs(cx) < 12 + hw && Math.abs(cz) < 12 + hd) return false;

    // Roads clearance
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

    // Landmarks & placed boxes clearance
    for (const b of collidersBox) {
      if (cx + hw > b.minX && cx - hw < b.maxX && cz + hd > b.minZ && cz - hd < b.maxZ) return false;
    }
    return true;
  };

  // Player's own home ("Apna Ghar") at (-24, 24) facing north towards Main Pakki Sadak
  const houses: HouseDef[] = [];
  const addHouse = (h: HouseDef): void => {
    houses.push(h);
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

  addHouse({
    id: 'house_player',
    index: 0,
    x: PLAYER_HOME_POS.x,
    z: PLAYER_HOME_POS.z,
    w: 10,
    d: 8,
    h: 4.1,
    rotation: Math.PI, // door faces north towards Pakki Sadak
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
  });

  // Candidate rows along every gali and sadak to reach EXACTLY 108 authentic Khalilpura houses!
  const candidateRows: Array<{ x1: number; x2: number; z: number; face: number; gali: string; tola: string; step: number }> = [
    // South side of Main Pakki Sadak
    { x1: -110, x2: -40, z: 16, face: Math.PI, gali: 'Main Pakki Sadak', tola: 'Paschim Tola', step: 11.5 },
    { x1: 54, x2: 116, z: 16, face: Math.PI, gali: 'Main Pakki Sadak', tola: 'Pokhar Kinara', step: 11.5 },
    // North side of Main Pakki Sadak
    { x1: -110, x2: -72, z: -15, face: 0, gali: 'Main Pakki Sadak', tola: 'Paschim Tola', step: 11.5 },
    { x1: -50, x2: -42, z: -15, face: 0, gali: 'Main Pakki Sadak', tola: 'Bazar Patti', step: 11 },
    // Mandir Gali (both sides)
    { x1: -110, x2: 26, z: -34, face: 0, gali: 'Mandir Gali', tola: 'Mandir Gali', step: 10.5 },
    { x1: -110, x2: 26, z: -55, face: Math.PI, gali: 'Mandir Gali', tola: 'Mandir Gali', step: 10.5 },
    // Masjid Gali
    { x1: -110, x2: 26, z: -80, face: 0, gali: 'Masjid Gali', tola: 'Vidyalaya Marg', step: 11 },
    { x1: -110, x2: 36, z: -101, face: Math.PI, gali: 'Masjid Gali', tola: 'Vidyalaya Marg', step: 11 },
    // Purab Tola Gali (both sides)
    { x1: -110, x2: 112, z: 32, face: 0, gali: 'Purab Tola Gali', tola: 'Purab Tola', step: 10.5 },
    { x1: -110, x2: 112, z: 53, face: Math.PI, gali: 'Purab Tola Gali', tola: 'Purab Tola', step: 10.5 },
    // Paschim Tola Gali (both sides)
    { x1: -110, x2: 112, z: 75, face: 0, gali: 'Paschim Tola Gali', tola: 'Paschim Tola', step: 10.5 },
    { x1: -110, x2: 112, z: 97, face: Math.PI, gali: 'Paschim Tola Gali', tola: 'Paschim Tola', step: 10.5 },
    // Outer cluster rows (north-east & south-west infill)
    { x1: -98, x2: 102, z: 115, face: 0, gali: 'Dakshin Tola Gali', tola: 'Bajitpur Mod', step: 12 },
    { x1: -98, x2: 102, z: -118, face: Math.PI, gali: 'Vidyalaya Marg', tola: 'Imamganj Link Road', step: 12 },
  ];

  const styles: HouseStyle[] = ['brick_khaprail', 'plaster_pakka', 'mud_kachcha', 'two_story', 'dukan_front'];
  const TARGET_HOUSES = 108;

  for (const row of candidateRows) {
    for (let x = row.x1; x <= row.x2 && houses.length < TARGET_HOUSES; x += row.step) {
      const jitterX = (rand() - 0.5) * 1.4;
      const jitterZ = (rand() - 0.5) * 1.4;
      const w = 6.8 + rand() * 3.2;
      const d = 6.2 + rand() * 2.4;
      const cx = x + jitterX;
      const cz = row.z + jitterZ;

      // Avoid blocking player's shauchalaya / backyard area behind Apna Ghar
      if (cx > -36 && cx < -10 && cz > 28 && cz < 40) continue;

      if (!isSpotClear(cx, cz, w, d, 1.3)) continue;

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

  // Fallback fill ring just in case candidate rows produce < 108 houses
  let tries = 0;
  while (houses.length < TARGET_HOUSES && tries < 1800) {
    tries++;
    const cx = -132 + rand() * 264;
    const cz = -132 + rand() * 264;
    const w = 6.6 + rand() * 2.8;
    const d = 6.0 + rand() * 2.2;
    if (cx > -38 && cx < -10 && cz > 20 && cz < 40) continue;
    if (!isSpotClear(cx, cz, w, d, 1.5)) continue;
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

  // 12 authentic Arwal agricultural fields (khet) surrounding the village
  const cropsCycle: CropType[] = ['dhaan', 'gehun', 'sarson', 'makka'];
  const plots: FarmPlotDef[] = [
    // 6 Player Plots (west & south edges — quick access from Apna Ghar!)
    { id: 'plot_p1', label: 'Apna Khet 1', x: -148, z: 26, w: 18, d: 14, owner: 'player', crop: 'dhaan', stage: 'ready', growth: 1, watered: true },
    { id: 'plot_p2', label: 'Apna Khet 2', x: -148, z: 46, w: 18, d: 14, owner: 'player', crop: 'gehun', stage: 'growing', growth: 0.62, watered: false },
    { id: 'plot_p3', label: 'Apna Khet 3', x: -148, z: 66, w: 18, d: 14, owner: 'player', crop: 'sarson', stage: 'fallow', growth: 0, watered: false },
    { id: 'plot_p4', label: 'Apna Khet 4', x: -172, z: 26, w: 18, d: 14, owner: 'player', crop: 'makka', stage: 'sown', growth: 0.25, watered: true },
    { id: 'plot_p5', label: 'Apna Khet 5', x: -172, z: 46, w: 18, d: 14, owner: 'player', crop: 'sarson', stage: 'ready', growth: 1, watered: true },
    { id: 'plot_p6', label: 'Apna Khet 6', x: -172, z: 66, w: 18, d: 14, owner: 'player', crop: 'dhaan', stage: 'plowed', growth: 0, watered: false },
    // 6 Lush Scenic Village Plots around east, south & north-east rim
    { id: 'plot_v1', label: 'Sarson Khet', x: 148, z: -36, w: 32, d: 24, owner: 'village', crop: 'sarson', stage: 'ready', growth: 1, watered: true },
    { id: 'plot_v2', label: 'Dhaan Khet', x: 148, z: 28, w: 34, d: 26, owner: 'village', crop: 'dhaan', stage: 'ready', growth: 1, watered: true },
    { id: 'plot_v3', label: 'Gehun Khet', x: 148, z: 68, w: 32, d: 24, owner: 'village', crop: 'gehun', stage: 'ready', growth: 1, watered: true },
    { id: 'plot_v4', label: 'Makka Khet', x: -32, z: 146, w: 36, d: 24, owner: 'village', crop: 'makka', stage: 'growing', growth: 0.85, watered: true },
    { id: 'plot_v5', label: 'Sarson Khet', x: 46, z: 146, w: 34, d: 24, owner: 'village', crop: 'sarson', stage: 'ready', growth: 1, watered: true },
    { id: 'plot_v6', label: 'Dhaan Khet', x: 100, z: -90, w: 36, d: 26, owner: 'village', crop: 'dhaan', stage: 'ready', growth: 1, watered: true },
  ];

  // Handpumps (chapa-kal) scattered authentically across Khalilpura
  const handpumps: HandpumpDef[] = [
    { x: -16, z: 15 },  // outside player's home!
    { x: 10, z: 9 },    // chowk side
    { x: -24, z: -11 }, // Samudayik Bhawan
    { x: -14, z: -58 }, // Vidyalaya
    { x: 35, z: -26 },  // Mandir path
    { x: -56, z: 42 },  // Kisan Gali
    { x: 52, z: 44 },   // Pokhar Gali
    { x: 16, z: 82 },   // Paschim Tola
  ];
  handpumps.forEach((hp, i) => {
    collidersCircle.push({ id: `hp_${i}`, x: hp.x, z: hp.z, r: 0.65, kind: 'handpump' });
  });

  // Electric poles + glowing halogen bulbs along main roads & chowk
  const poles: PoleDef[] = [];
  for (let x = -165; x <= 145; x += 28) {
    if (Math.abs(x) < 10) continue;
    poles.push({ x, z: 6.2, hasBulb: true });
    collidersCircle.push({ id: `pole_x_${x}`, x, z: 6.2, r: 0.28, kind: 'pole' });
  }
  for (let z = -105; z <= 105; z += 30) {
    if (Math.abs(z) < 12) continue;
    poles.push({ x: -5.2, z, hasBulb: true });
    collidersCircle.push({ id: `pole_z_${z}`, x: -5.2, z, r: 0.28, kind: 'pole' });
  }
  poles.push({ x: 8, z: -6, hasBulb: true });
  poles.push({ x: 54, z: -24, hasBulb: true }); // Pokhar ghat lamp flanking stairs

  // Lush authentic Bihar trees: Banyan (bargad), Peepal, Mango (aam), Neem, Palm (taad), Bamboo
  const trees: TreeDef[] = [
    { x: -10, z: 8, kind: 'peepal', scale: 1.25 }, // iconic Chowk Peepal chabutra tree!
    { x: 52, z: -18, kind: 'banyan', scale: 1.35 },
    { x: 108, z: -56, kind: 'mango', scale: 1.15 },
    { x: 112, z: -12, kind: 'palm', scale: 1.25 },
    { x: 118, z: -24, kind: 'palm', scale: 1.1 },
    { x: 76, z: -60, kind: 'neem', scale: 1.1 },
    { x: 42, z: -52, kind: 'mango', scale: 1.0 },
    { x: -42, z: -68, kind: 'neem', scale: 1.15 },
    { x: -136, z: 10, kind: 'banyan', scale: 1.2 },
    { x: -182, z: 42, kind: 'palm', scale: 1.3 },
    { x: -186, z: 68, kind: 'mango', scale: 1.1 },
    { x: 124, z: 16, kind: 'bamboo', scale: 1.0 },
    { x: 132, z: -6, kind: 'palm', scale: 1.2 },
    { x: -74, z: 128, kind: 'bamboo', scale: 1.1 },
    { x: -30, z: 22, kind: 'neem', scale: 0.9 },
  ];

  // Add scattered scenic trees around edges & open gaps
  for (let i = 0; i < 95; i++) {
    const tx = -205 + rand() * 410;
    const tz = -195 + rand() * 390;
    // Keep clear of houses/roads/plots/pokhar
    if (!isSpotClear(tx, tz, 3.2, 3.2, 2.2)) continue;
    let inPlot = false;
    for (const p of plots) {
      if (Math.abs(tx - p.x) < p.w / 2 + 2.5 && Math.abs(tz - p.z) < p.d / 2 + 2.5) {
        inPlot = true;
        break;
      }
    }
    if (inPlot) continue;
    const kRoll = rand();
    const kind: TreeDef['kind'] =
      kRoll < 0.28 ? 'mango' : kRoll < 0.5 ? 'neem' : kRoll < 0.68 ? 'palm' : kRoll < 0.8 ? 'bamboo' : kRoll < 0.92 ? 'peepal' : 'banyan';
    trees.push({ x: tx, z: tz, kind, scale: 0.85 + rand() * 0.55 });
  }

  trees.forEach((t, idx) => {
    collidersCircle.push({ id: `tree_${idx}`, x: t.x, z: t.z, r: t.kind === 'banyan' || t.kind === 'peepal' ? 1.1 : 0.62, kind: 'tree' });
  });

  // Village cows/buffaloes near homes & pokhar
  const cows = [
    { x: -34, z: 24, yaw: 0.8, color: 0xf2ece1 },
    { x: 54, z: -12, yaw: -1.2, color: 0xc27b48 },
    { x: -130, z: 36, yaw: 1.5, color: 0x3a3430 },
    { x: 108, z: 26, yaw: 2.3, color: 0xe6dac3 },
    { x: -78, z: 62, yaw: 0.4, color: 0x9c6239 },
    { x: 26, z: 112, yaw: -0.7, color: 0x3b3836 },
  ];

  // Interactive spots across Khalilpura
  const interactables: InteractableDef[] = [
    { id: 'act_sleep', label: 'So Jao (Sleep)', sublabel: 'Charpai • Energy & Agla Din', icon: 'bed', kind: 'sleep', x: PLAYER_HOME_POS.x + 2.2, z: PLAYER_HOME_POS.z - 5.2, radius: 3.6 },
    { id: 'act_eat_home', label: 'Ghar Ka Khana', sublabel: 'Chulha • Litti / Dal-Bhaat', icon: 'food', kind: 'eat_home', x: PLAYER_HOME_POS.x - 2.6, z: PLAYER_HOME_POS.z - 5.2, radius: 3.4 },
    { id: 'act_upgrade', label: 'Ghar Upgrade', sublabel: 'Kachcha → Pakka → 2-Story', icon: 'home', kind: 'upgrade_home', x: PLAYER_HOME_POS.x + 5.6, z: PLAYER_HOME_POS.z - 2.0, radius: 3.4 },
    { id: 'act_cow', label: 'Gaay (Cow) Care', sublabel: 'Fresh Milk (+₹25 & Khana)', icon: 'cow', kind: 'cow', x: PLAYER_HOME_POS.x - 9.2, z: PLAYER_HOME_POS.z + 1.0, radius: 4.0 },
    { id: 'act_cycle', label: 'Hero Cycle', sublabel: 'Ride fast across Khalilpura', icon: 'bike', kind: 'cycle', x: PLAYER_HOME_POS.x + 6.4, z: PLAYER_HOME_POS.z - 6.8, radius: 3.8 },
    // Toilets / Shauch (bathroom + community + authentic rural khet kinara)
    { id: 'act_home_toilet', label: 'Shauchalaya (Toilet)', sublabel: 'Ghar ke peeche • Swachh & Fresh', icon: 'toilet', kind: 'shauchalaya', x: PLAYER_HOME_POS.x - 3.5, z: PLAYER_HOME_POS.z + 7.2, radius: 3.8 },
    { id: 'act_pub_toilet', label: 'Samudayik Shauchalaya', sublabel: 'Booth 024 ke paas • Clean', icon: 'toilet', kind: 'shauchalaya', x: -34, z: -13.5, radius: 4.2 },
    { id: 'act_khet_shauch', label: 'Khet Kinara (Shauch)', sublabel: 'Open field corner • Wash hands after!', icon: 'leaf', kind: 'khet_shauch', x: -136, z: 72, radius: 5.5 },
    // Shops & Bazar
    { id: 'act_chai', label: 'Chai & Samosa Stall', sublabel: 'Kulhad chai, Litti-Chokha, Sattu', icon: 'chai', kind: 'chai_stall', x: 16, z: 10.5, radius: 4.6 },
    { id: 'act_kirana', label: 'Kisan Kirana Dukan', sublabel: 'Ration, Beej, Gaay, Cycle', icon: 'shop', kind: 'kirana_shop', x: 25, z: 10.5, radius: 4.6 },
    { id: 'act_my_dukan', label: 'Apni Dukan', sublabel: 'Sell Chai & Kirana to villagers', icon: 'store', kind: 'my_dukan', x: 20, z: -9.8, radius: 4.8 },
    // Landmarks & life journey stations
    { id: 'act_school', label: 'Prathamik Vidyalaya', sublabel: 'Padhai karo (+Education)', icon: 'school', kind: 'school', x: -24, z: -63, radius: 5.4 },
    { id: 'act_cricket', label: 'Gully Cricket Maidan', sublabel: 'Play with village friends!', icon: 'cricket', kind: 'play_cricket', x: -6, z: -62, radius: 5.4 },
    { id: 'act_mandir', label: 'Devi Asthan Mandir', sublabel: 'Pranam & Aarti (+Karma & Peace)', icon: 'temple', kind: 'mandir', x: 46, z: -24.5, radius: 5.0 },
    { id: 'act_masjid', label: 'Khalilpura Masjid', sublabel: 'Dua & Shanti (+Karma & Peace)', icon: 'mosque', kind: 'masjid', x: 24, z: -63, radius: 5.2 },
    { id: 'act_samudayik', label: 'Samudayik Bhawan', sublabel: 'Village Panchayat & Meetings', icon: 'community', kind: 'samudayik', x: -18, z: -13.5, radius: 4.6 },
    { id: 'act_chabutra', label: 'Peepal Chabutra', sublabel: 'Rest & share wisdom (Budhapa)', icon: 'tree', kind: 'chabutra', x: -10, z: 8, radius: 4.4 },
    { id: 'act_pokhar', label: 'Pokhar Ghat (Snan)', sublabel: 'Cool bath & watch reflections', icon: 'water', kind: 'pokhar_bath', x: 52, z: -32, radius: 5.4 },
    { id: 'act_petrol', label: 'Bhagwati Petroleum', sublabel: 'NH Link • Delivery Job (+₹85)', icon: 'fuel', kind: 'petrol', x: -148, z: -12, radius: 5.8 },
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

  // 340 living villagers (NPCs) across all 108 houses!
  const npcSeeds: VillagerNPC[] = [];
  const roles: VillagerNPC['role'][] = ['farmer', 'homemaker', 'student', 'worker', 'elder', 'shopkeeper'];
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
    const dist = 5 + rand() * 4;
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
      hasHeadgear: gender === 'F' ? rand() < 0.7 : role === 'elder' || role === 'farmer' ? rand() < 0.5 : rand() < 0.15,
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

  const getAreaName = (x: number, z: number): string => {
    if (Math.hypot(x, z) < 16) return 'Khalilpura Chowk';
    if (Math.hypot(x - PLAYER_HOME_POS.x, z - PLAYER_HOME_POS.z) < 14) return 'Apna Ghar (Purab Tola)';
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
    trees,
    poles,
    handpumps,
    collidersBox,
    collidersCircle,
    npcSeeds,
    cows,
    isOnRoad,
    getAreaName,
  };
}
