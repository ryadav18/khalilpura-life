export type SkillId = 'stamina' | 'speed' | 'bargain' | 'harvest' | 'combat';

export type EmpireUpgradeId =
  | 'home_tv'
  | 'home_fridge'
  | 'home_solar'
  | 'home_cooler'
  | 'home_balcony'
  | 'dukan_minimart'
  | 'dukan_helper';

export interface V9SaveProgress {
  collectedIds: string[];
  unlockedBadges: string[];
  skills: Record<SkillId, number>; // 0..5 each
  empire: EmpireUpgradeId[];
  loginStreak: number;
  lastLoginDate: string; // YYYY-MM-DD
  cricketWins: number;
  cricketHighScore: number;
  fishCaught: number;
  fishEarned: number;
  racesWon: number;
  bestRaceSec: number | null;
  deliveriesDone: number;
  encountersHelped: number;
  akharaWins: number;
  festivalsPlayed: number;
  hasFishingRod: boolean;
  boatUnlocked: boolean;
  fishInventory: { rohu: number; katla: number; mangur: number; golden: number };
}

export function createDefaultV9Progress(): V9SaveProgress {
  return {
    collectedIds: [],
    unlockedBadges: [],
    skills: { stamina: 0, speed: 0, bargain: 0, harvest: 0, combat: 0 },
    empire: [],
    loginStreak: 0,
    lastLoginDate: '',
    cricketWins: 0,
    cricketHighScore: 0,
    fishCaught: 0,
    fishEarned: 0,
    racesWon: 0,
    bestRaceSec: null,
    deliveriesDone: 0,
    encountersHelped: 0,
    akharaWins: 0,
    festivalsPlayed: 0,
    hasFishingRod: false,
    boatUnlocked: false,
    fishInventory: { rohu: 0, katla: 0, mangur: 0, golden: 0 },
  };
}

export interface SkillMeta {
  id: SkillId;
  label: string;
  desc: string;
  baseCost: number;
  maxLvl: number;
}

export const SKILL_CATALOG: SkillMeta[] = [
  { id: 'stamina', label: 'Dam (Stamina)', desc: '+12% max energy & faster recovery', baseCost: 90, maxLvl: 5 },
  { id: 'speed', label: 'Tezi (Speed)', desc: '+6% run/swim speed per level', baseCost: 110, maxLvl: 5 },
  { id: 'bargain', label: 'Mol-Bhao', desc: '+7% better shop sell prices per level', baseCost: 120, maxLvl: 5 },
  { id: 'harvest', label: 'Kisan Haath', desc: '+14% bonus crop harvest income', baseCost: 100, maxLvl: 5 },
  { id: 'combat', label: 'Akhara Shakti', desc: '+16% Mukka/Laat/Lathi damage', baseCost: 130, maxLvl: 5 },
];

export interface EmpireMeta {
  id: EmpireUpgradeId;
  group: 'home' | 'dukan';
  label: string;
  cost: number;
  perk: string;
}

export const EMPIRE_CATALOG: EmpireMeta[] = [
  { id: 'home_tv', group: 'home', label: 'LED TV', cost: 260, perk: '+Happiness boost at home' },
  { id: 'home_fridge', group: 'home', label: 'Fridge', cost: 340, perk: '+Food freshness & thirst bonus' },
  { id: 'home_cooler', group: 'home', label: 'Desert Cooler', cost: 220, perk: '+Rest energy recovery' },
  { id: 'home_solar', group: 'home', label: 'Solar Panel', cost: 520, perk: '+₹35 passive daily savings' },
  { id: 'home_balcony', group: 'home', label: 'Chhat Balcony', cost: 680, perk: '+50% home status & pride' },
  { id: 'dukan_minimart', group: 'dukan', label: 'Mini-Mart Upgrade', cost: 750, perk: '+60% Apni Dukan sale profit' },
  { id: 'dukan_helper', group: 'dukan', label: 'Helper NPC (Chhotu)', cost: 480, perk: 'Auto sells stock faster (+₹ passive)' },
];

export interface BadgeDef {
  id: string;
  label: string;
  desc: string;
  check: (p: V9SaveProgress, extra: { harvests: number; badmash: number; level: number }) => boolean;
}

export const BADGE_CATALOG: BadgeDef[] = [
  { id: 'b_swim', label: 'Pokhar Tairak', desc: 'Collect Pokhar Ghat Moti or fish', check: (p) => p.collectedIds.includes('c06') || p.fishCaught >= 1 },
  { id: 'b_fish', label: 'Machhli Shikari', desc: 'Catch 5 fish from Pokhar', check: (p) => p.fishCaught >= 5 },
  { id: 'b_cricket', label: 'Cricket Champion', desc: 'Win a Gali Cricket match', check: (p) => p.cricketWins >= 1 },
  { id: 'b_race', label: 'Speed Raja', desc: 'Complete a village Road Race', check: (p) => p.racesWon >= 1 },
  { id: 'b_delivery', label: 'Express Bhaiya', desc: 'Finish 2 delivery contracts', check: (p) => p.deliveriesDone >= 2 },
  { id: 'b_treasure', label: 'Treasure Hunter', desc: 'Find 10 hidden Purani Yaadein', check: (p) => p.collectedIds.length >= 10 },
  { id: 'b_seth', label: 'Dukan Seth', desc: 'Own 3 Ghar/Dukan upgrades', check: (p) => p.empire.length >= 3 },
  { id: 'b_akhara', label: 'Akhara King', desc: 'Win an Akhara Championship round', check: (p) => p.akharaWins >= 1 },
  { id: 'b_festival', label: 'Utsav Hero', desc: 'Join Chhath, Holi, Diwali, or Mela', check: (p) => p.festivalsPlayed >= 1 },
  { id: 'b_kisan', label: 'Legend of Khalilpura', desc: 'Level 5+ & 5 badmash defeated', check: (_, e) => e.level >= 5 && e.badmash >= 5 },
];

export const LOGIN_STREAK_REWARDS = [
  { day: 1, rs: 60, note: 'Day 1 Bonus: ₹60' },
  { day: 2, rs: 90, note: 'Day 2 Bonus: ₹90' },
  { day: 3, rs: 120, note: 'Day 3 Bonus: ₹120' },
  { day: 4, rs: 160, note: 'Day 4 Bonus: ₹160' },
  { day: 5, rs: 210, note: 'Day 5 Bonus: ₹210' },
  { day: 6, rs: 280, note: 'Day 6 Bonus: ₹280' },
  { day: 7, rs: 500, note: 'Day 7 Mega Bonus: ₹500!' },
];

export interface RouteContract {
  id: string;
  kind: 'race' | 'delivery';
  title: string;
  desc: string;
  rewardRs: number;
  timeLimitSec: number;
  checkpoints: Array<{ x: number; z: number; label: string }>;
}

const PLAYER_HOME_POS_SAFE = { x: -24, z: 16 };

/**
 * Checkpoints stay STRICTLY along existing Pakki Sadak, Vidyalaya Marg & Bypass Roads!
 */
export const ROUTE_CONTRACTS: RouteContract[] = [
  {
    id: 'race_pakki',
    kind: 'race',
    title: 'Main Pakki Sadak Sprint',
    desc: 'Chowk se Petrol Pump, wapas Mandir & Pokhar Mor!',
    rewardRs: 180,
    timeLimitSec: 75,
    checkpoints: [
      { x: -75, z: -2.0, label: 'Paschim Mor' },
      { x: -145, z: -2.0, label: 'Petrol Pump' },
      { x: 0, z: 2.0, label: 'Chowk Return' },
      { x: 92, z: -2.0, label: 'Pokhar Mor' },
      { x: 165, z: 0, label: 'Purab Finish' },
    ],
  },
  {
    id: 'race_bypass',
    kind: 'race',
    title: 'Bypass Champion Loop',
    desc: 'Uttar Bypass aur Dakshin Bypass speed loop!',
    rewardRs: 260,
    timeLimitSec: 110,
    checkpoints: [
      { x: 0, z: -156, label: 'Uttar Bypass' },
      { x: 140, z: -156, label: 'NE Corner' },
      { x: 140, z: 156, label: 'SE Corner' },
      { x: -120, z: 156, label: 'Dakshin Mor' },
      { x: 0, z: 0, label: 'Chowk Finish' },
    ],
  },
  {
    id: 'del_ration',
    kind: 'delivery',
    title: 'Ration & Chai Express',
    desc: 'Chai Stall se School, Masjid & Samudayik Bhawan!',
    rewardRs: 145,
    timeLimitSec: 85,
    checkpoints: [
      { x: 14, z: 11, label: 'Chai Pickup' },
      { x: -18, z: -12, label: 'Samudayik Booth' },
      { x: -24, z: -59, label: 'Vidyalaya Drop' },
      { x: 24, z: -59, label: 'Masjid Drop' },
    ],
  },
  {
    id: 'del_milk',
    kind: 'delivery',
    title: 'Subah Doodh Delivery',
    desc: 'Ghar se Kirana, Mandir & Purab Tola tak doodh pahunchao!',
    rewardRs: 120,
    timeLimitSec: 70,
    checkpoints: [
      { x: PLAYER_HOME_POS_SAFE.x, z: PLAYER_HOME_POS_SAFE.z, label: 'Milk Cans' },
      { x: 27, z: 11, label: 'Kirana Dukan' },
      { x: 46, z: -22, label: 'Mandir Gate' },
      { x: 60, z: -38, label: 'Pokhar Ghat' },
    ],
  },
];

export interface RandomEncounter {
  id: 'powercut' | 'cow_block' | 'puncture' | 'baraat';
  title: string;
  desc: string;
  rewardRs: number;
  x: number;
  z: number;
  timer: number;
}

export const ENCOUNTER_TEMPLATES: Omit<RandomEncounter, 'timer'>[] = [
  {
    id: 'powercut',
    title: 'Bijli Chali Gayi (Power Cut)!',
    desc: 'Chowk ke paas laaltain jalane mein madad karo.',
    rewardRs: 75,
    x: 0,
    z: 6,
  },
  {
    id: 'cow_block',
    title: 'Sadak par Gaayon ki Bheed!',
    desc: 'Pakki Sadak par gaay ko side kar ke traffic kholo.',
    rewardRs: 65,
    x: 34,
    z: 0,
  },
  {
    id: 'puncture',
    title: 'Cycle Puncture Help!',
    desc: 'Bazar ke paas ek kisan ki cycle sudharne mein madad karo.',
    rewardRs: 85,
    x: -34,
    z: 4,
  },
  {
    id: 'baraat',
    title: 'Dhol-Baja Baraat Nikli!',
    desc: 'Mandir road par baraat mein shamil hokar shagun lo!',
    rewardRs: 110,
    x: 32,
    z: -16,
  },
];

export const FISH_PRICES = {
  rohu: 45,
  katla: 65,
  mangur: 55,
  golden: 150,
} as const;

export function getTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
