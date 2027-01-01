export type LifeStage = 'bachpan' | 'jawani' | 'grihastha' | 'budhapa';

export type WeatherType = 'dhoop' | 'badal' | 'barish' | 'kohra' | 'aandhi';

export type HouseStyle = 'brick_khaprail' | 'plaster_pakka' | 'mud_kachcha' | 'dukan_front' | 'two_story';

export type CropType = 'dhaan' | 'gehun' | 'sarson' | 'makka';

export type CropStage = 'fallow' | 'plowed' | 'sown' | 'growing' | 'ready';

export interface ColliderBox {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  kind: 'house' | 'wall' | 'landmark' | 'fence' | 'shop';
}

export interface ColliderCircle {
  id: string;
  x: number;
  z: number;
  r: number;
  kind: 'tree' | 'pole' | 'handpump' | 'animal' | 'prop';
}

export interface HouseDef {
  id: string;
  index: number;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  rotation: number; // 0, Math.PI/2, Math.PI, -Math.PI/2
  style: HouseStyle;
  wallColor: string;
  trimColor: string;
  roofType: 'khaprail' | 'dhalai' | 'tin';
  hasTank: boolean;
  hasDish: boolean;
  hasAwning: boolean;
  hasUpperFloor: boolean;
  hasLight: boolean;
  tola: string;
  ownerName: string;
  isPlayerHome?: boolean;
  galiName: string;
}

export interface LandmarkDef {
  id: string;
  name: string;
  hindiName: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  kind: 'mandir' | 'masjid' | 'vidyalaya' | 'samudayik' | 'petrol' | 'bazar' | 'pokhar' | 'chowk' | 'shauchalaya' | 'my_dukan';
  color: string;
}

export interface FarmPlotDef {
  id: string;
  label: string;
  x: number;
  z: number;
  w: number;
  d: number;
  owner: 'player' | 'village';
  crop: CropType;
  stage: CropStage;
  growth: number; // 0..1
  watered: boolean;
}

export interface InteractableDef {
  id: string;
  label: string;
  sublabel: string;
  icon: string;
  kind:
    | 'sleep'
    | 'eat_home'
    | 'chai_stall'
    | 'kirana_shop'
    | 'shauchalaya'
    | 'khet_shauch'
    | 'handpump'
    | 'pokhar_bath'
    | 'farm'
    | 'school'
    | 'play_cricket'
    | 'mandir'
    | 'masjid'
    | 'samudayik'
    | 'my_dukan'
    | 'petrol'
    | 'chabutra'
    | 'cycle'
    | 'cow'
    | 'upgrade_home';
  x: number;
  z: number;
  radius: number;
  plotId?: string;
}

export interface VillagerNPC {
  id: number;
  name: string;
  age: number;
  gender: 'M' | 'F';
  role: 'farmer' | 'shopkeeper' | 'student' | 'homemaker' | 'elder' | 'worker';
  homeIndex: number;
  homeX: number;
  homeZ: number;
  x: number;
  z: number;
  targetX: number;
  targetZ: number;
  speed: number;
  yaw: number;
  phase: number;
  scale: number;
  skinColor: number;
  topColor: number;
  bottomColor: number;
  hasHeadgear: boolean;
  waitTimer: number;
  activity: string;
  greeting: string;
  friendship: number;
}

export interface GameStats {
  hunger: number;    // 0..100 (100 = full)
  energy: number;    // 0..100 (100 = rested)
  thirst: number;    // 0..100 (100 = hydrated)
  hygiene: number;   // 0..100 (100 = clean)
  bladder: number;   // 0..100 (100 = comfortable, 0 = urgent shauch!)
  happiness: number; // 0..100
  health: number;    // 0..100
  education: number; // 0..100
}

export interface Inventory {
  dhaan: number;
  gehun: number;
  sarson: number;
  makka: number;
  milk: number;
  litti: number;
  sattu: number;
  chaiPackets: number;
  seeds: number;
}

export interface SaveData {
  version: number;
  playerName: string;
  generation: number;
  ageYears: number;
  ageFraction: number;
  day: number;
  timeOfDay: number; // 0..24
  weather: WeatherType;
  rupees: number;
  houseLevel: number; // 1 = kachcha-brick, 2 = pakka, 3 = 2-story terrace
  hasBicycle: boolean;
  hasCow: boolean;
  married: boolean;
  spouseName: string;
  childrenCount: number;
  dukanOpen: boolean;
  dukanStock: number;
  dukanEarned: number;
  karma: number;
  friendsMade: number;
  totalHarvests: number;
  stats: GameStats;
  inventory: Inventory;
  plots: Array<{ id: string; crop: CropType; stage: CropStage; growth: number; watered: boolean }>;
  playerPos: { x: number; z: number; yaw: number };
  memories: string[];
  autoWeather: boolean;
  muted: boolean;
}

export interface HudSnapshot {
  started: boolean;
  paused: boolean;
  lifeComplete: boolean;
  playerName: string;
  generation: number;
  ageYears: number;
  lifeStage: LifeStage;
  lifeStageLabel: string;
  day: number;
  timeOfDay: number;
  timeFormatted: string;
  timePhase: string;
  weather: WeatherType;
  weatherLabel: string;
  rupees: number;
  houseLevel: number;
  married: boolean;
  spouseName: string;
  childrenCount: number;
  hasCow: boolean;
  onBicycle: boolean;
  hasBicycle: boolean;
  dukanOpen: boolean;
  dukanStock: number;
  dukanEarned: number;
  karma: number;
  friendsMade: number;
  totalHarvests: number;
  houseCount: number;
  npcCount: number;
  currentArea: string;
  stats: GameStats;
  inventory: Inventory;
  nearbyInteract: InteractableDef | null;
  nearbyNpc: VillagerNPC | null;
  busyAction: { label: string; progress: number } | null;
  toast: { id: number; text: string; tone: 'info' | 'good' | 'warn' | 'funny' } | null;
  memories: string[];
  waypoint: { x: number; z: number; label: string } | null;
  timeSpeed: number;
  autoWeather: boolean;
  muted: boolean;
  fps: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  activeDialogue: { npcName: string; role: string; text: string; friendship: number } | null;
  shopMode: 'chai' | 'kirana' | 'dukan_manage' | 'farm_seed' | 'life_panel' | 'map' | 'mausam' | null;
  plots: FarmPlotDef[];
}
