import type { GameSettings, HeadlightMode } from './settings';

export type LifeStage = 'bachpan' | 'jawani' | 'grihastha' | 'budhapa';

export type WeatherType = 'dhoop' | 'badal' | 'barish' | 'kohra' | 'aandhi';

export type HouseStyle = 'brick_khaprail' | 'plaster_pakka' | 'mud_kachcha' | 'dukan_front' | 'two_story';

export type CropType = 'dhaan' | 'gehun' | 'sarson' | 'makka';

export type CropStage = 'fallow' | 'plowed' | 'sown' | 'growing' | 'ready';

export type VehicleKind = 'cycle' | 'bike' | 'auto' | 'tractor';

export type GroundSurface = 'pakki' | 'gali' | 'soil' | 'grass' | 'water' | 'interior';

export interface ColliderBox {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  kind: 'house' | 'wall' | 'landmark' | 'fence' | 'shop' | 'door';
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
  rotation: number;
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
  growth: number;
  watered: boolean;
}

export interface VehicleDef {
  id: string;
  kind: VehicleKind;
  name: string;
  plate: string;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  maxSpeed: number;
  accel: number;
  turnRate: number;
  color: number;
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
    | 'vehicle'
    | 'cow'
    | 'upgrade_home'
    | 'door_toggle'
    | 'window_toggle'
    | 'sparring';
  x: number;
  z: number;
  radius: number;
  plotId?: string;
  vehicleId?: string;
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

export interface BadmashNPC {
  id: string;
  name: string;
  x: number;
  z: number;
  homeX: number;
  homeZ: number;
  yaw: number;
  hp: number;
  maxHp: number;
  damage: number;
  isBoss?: boolean;
  staggerTimer: number;
  attackCooldown: number;
  windupTimer: number;
  defeated: boolean;
  koTimer?: number;
  respawnTimer: number;
  phase: number;
  hitFlash: number;
  tauntCooldown: number;
}

export interface DogNPC {
  id: string;
  name: string;
  x: number;
  z: number;
  homeX: number;
  homeZ: number;
  targetX: number;
  targetZ: number;
  yaw: number;
  phase: number;
  color: number;
  waitTimer: number;
}

export interface MissionDef {
  id: string;
  level: number;
  title: string;
  story: string;
  objective: string;
  eventKey: string;
  goal: number;
  rewardRs: number;
  rewardXp: number;
  waypoint: { x: number; z: number; label: string };
}

export interface FloatingPopup {
  id: number;
  text: string;
  color: string;
  sx: number; // screen % 0..100
  sy: number; // screen % 0..100
  life: number;
}

export interface GameStats {
  hunger: number;
  energy: number;
  thirst: number;
  hygiene: number;
  bladder: number;
  happiness: number;
  health: number;
  education: number;
  stamina: number;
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
  timeOfDay: number;
  weather: WeatherType;
  rupees: number;
  xp: number;
  level: number;
  houseLevel: number;
  hasBicycle: boolean;
  hasCow: boolean;
  hasDanda: boolean;
  married: boolean;
  spouseName: string;
  childrenCount: number;
  dukanOpen: boolean;
  dukanStock: number;
  dukanEarned: number;
  karma: number;
  friendsMade: number;
  totalHarvests: number;
  badmashDefeated: number;
  doorOpen: boolean;
  windowOpen: boolean;
  speechEnabled: boolean;
  currentMissionIdx: number;
  missionProgress: number;
  completedMissions: string[];
  stats: GameStats;
  inventory: Inventory;
  plots: Array<{ id: string; crop: CropType; stage: CropStage; growth: number; watered: boolean }>;
  playerPos: { x: number; z: number; yaw: number };
  memories: string[];
  autoWeather: boolean;
  muted: boolean;
  settings?: GameSettings;
}

export interface DistressEvent {
  id: string;
  badmashId: string;
  badmashName: string;
  messengerId: number;
  messengerName: string;
  locationName: string;
  x: number;
  z: number;
  phase: 'running' | 'reported' | 'resolved';
  rewardRs: number;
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
  xp: number;
  level: number;
  houseLevel: number;
  married: boolean;
  spouseName: string;
  childrenCount: number;
  hasCow: boolean;
  hasDanda: boolean;
  dandaEquipped: boolean;
  onBicycle: boolean;
  hasBicycle: boolean;
  activeVehicle: { id: string; kind: VehicleKind; name: string; plate: string; speedKmh: number } | null;
  boostFuel: number;
  boosting: boolean;
  headlightMode: HeadlightMode;
  inInterior: boolean;
  doorOpen: boolean;
  windowOpen: boolean;
  dukanOpen: boolean;
  dukanStock: number;
  dukanEarned: number;
  karma: number;
  friendsMade: number;
  totalHarvests: number;
  badmashDefeated: number;
  houseCount: number;
  npcCount: number;
  currentArea: string;
  currentSurface: GroundSurface;
  stats: GameStats;
  inventory: Inventory;
  nearbyInteract: InteractableDef | null;
  nearbyNpc: VillagerNPC | null;
  nearbyBadmash: { name: string; hp: number; maxHp: number; isBoss?: boolean } | null;
  damageFlash: number;
  blocking: boolean;
  storyCutIn: { level: number; title: string; story: string } | null;
  activeDistress: DistressEvent | null;
  busyAction: { label: string; progress: number } | null;
  toast: { id: number; text: string; tone: 'info' | 'good' | 'warn' | 'funny' } | null;
  memories: string[];
  waypoint: { x: number; z: number; label: string } | null;
  activeMission: {
    level: number;
    title: string;
    story: string;
    objective: string;
    progress: number;
    goal: number;
    rewardRs: number;
    waypoint: { x: number; z: number; label: string };
  } | null;
  missionsDone: number;
  totalMissions: number;
  timeSpeed: number;
  autoWeather: boolean;
  muted: boolean;
  speechEnabled: boolean;
  fps: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  activeDialogue: { npcName: string; role: string; text: string; friendship: number; seq: number } | null;
  floatingPopups: FloatingPopup[];
  settings: GameSettings;
  shopMode: 'chai' | 'kirana' | 'dukan_manage' | 'farm_seed' | 'life_panel' | 'map' | 'mausam' | 'missions' | 'settings' | null;
  plots: FarmPlotDef[];
}
