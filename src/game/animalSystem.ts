import * as THREE from 'three';
import { POKHAR_CENTER, WORLD_HALF } from './constants';
import {
  instantiateAnimalModel,
  loadAnimalArchetype,
  type AnimalModelInstance,
  type LoadedAnimalArchetype,
} from './animalModelLoader';
import type {
  AnimalCareAction,
  AnimalSaveEntry,
  AnimalSpecies,
  ColliderBox,
  ColliderCircle,
  NearbyAnimalInfo,
  VehicleDef,
  VillagerNPC,
  WeatherType,
} from './types';
import type { WorldData } from './worldData';

type AnimalState =
  | 'idle'
  | 'wander'
  | 'graze'
  | 'drink'
  | 'rest'
  | 'sleep'
  | 'jump'
  | 'flap'
  | 'crow'
  | 'bark'
  | 'flee';

export interface AnimalEntity {
  id: string;
  name: string;
  species: AnimalSpecies;
  coatTint?: number;
  scale: number;
  radius: number;
  x: number;
  z: number;
  homeX: number;
  homeZ: number;
  homeRadius: number;
  targetX: number;
  targetZ: number;
  yaw: number;
  speed: number;
  state: AnimalState;
  stateTimer: number;
  soundCooldown: number;
  hunger: number; // 0..100 (100 = full)
  thirst: number; // 0..100 (100 = hydrated)
  happiness: number; // 0..100
  lastProductTime: number; // day*24 + timeOfDay
  eggsAvailable: number;
  cowIdx?: number; // synced back to world.cows[idx]
  dogId?: string;  // synced back to world.dogs[id]
  herdLeaderId?: string;
  phase: number;
  lodAccum: number;
  instance: AnimalModelInstance | null;
}

const SPECIES_HINDI: Record<AnimalSpecies, string> = {
  cow: 'Desi Gaay',
  buffalo: 'Bhains (Murrah)',
  goat: 'Bakri',
  sheep: 'Bhed',
  chicken: 'Murgi',
  rooster: 'Murga',
  dog: 'Gaon ka Kutta',
};

const STATE_HINDI: Record<AnimalState, string> = {
  idle: 'Khada hai',
  wander: 'Ghoom raha hai',
  graze: 'Char raha hai',
  drink: 'Paani pi raha hai',
  rest: 'Aaram kar raha hai',
  sleep: 'So raha hai',
  jump: 'Uchhal raha hai',
  flap: 'Pankh fadfada raha',
  crow: 'Kukdoo-koo!',
  bark: 'Bhonk raha hai',
  flee: 'Darr kar bhag raha',
};

function shortAngleDiff(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function clamp(v: number, mn: number, mx: number): number {
  return v < mn ? mn : v > mx ? mx : v;
}

function isBlockedByWorld(
  x: number,
  z: number,
  r: number,
  boxes: ColliderBox[],
  circles: ColliderCircle[],
  allowShore = false,
): boolean {
  const bound = WORLD_HALF - 18;
  if (Math.abs(x) > bound || Math.abs(z) > bound) return true;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (x + r > b.minX && x - r < b.maxX && z + r > b.minZ && z - r < b.maxZ) return true;
  }
  for (let i = 0; i < circles.length; i++) {
    const c = circles[i];
    const dx = x - c.x;
    const dz = z - c.z;
    const minD = r + c.r;
    if (dx * dx + dz * dz < minD * minD) return true;
  }
  // Keep out of deep Pokhar pond water (allowShore permits standing at edge to drink!)
  const rx = POKHAR_CENTER.rx * (allowShore ? 0.94 : 1.04);
  const rz = POKHAR_CENTER.rz * (allowShore ? 0.94 : 1.04);
  const px = (x - POKHAR_CENTER.x) / rx;
  const pz = (z - POKHAR_CENTER.z) / rz;
  if (px * px + pz * pz < 1.0) return true;
  return false;
}

function findSafeOutdoorPos(
  x: number,
  z: number,
  r: number,
  boxes: ColliderBox[],
  circles: ColliderCircle[],
): { x: number; z: number } {
  if (!isBlockedByWorld(x, z, r, boxes, circles, false)) return { x, z };
  for (let ring = 1; ring <= 8; ring++) {
    const dist = ring * 2.2;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const nx = x + Math.cos(a) * dist;
      const nz = z + Math.sin(a) * dist;
      if (!isBlockedByWorld(nx, nz, r, boxes, circles, false)) return { x: nx, z: nz };
    }
  }
  return { x, z };
}

export interface AnimalCareResult {
  ok: boolean;
  message: string;
  tone: 'good' | 'info' | 'warn';
  milkGain?: number;
  eggGain?: number;
  rupeesGain?: number;
  xpGain?: number;
  karmaGain?: number;
  happinessGain?: number;
}

/**
 * Unified Phase 4 Village Animal System:
 * - Loads & pools all 7 rigged GLB animal species (cow, buffalo, goat, sheep, chicken, rooster, dog)
 * - Syncs existing world.cows (4 cows + 2 buffaloes) & world.dogs (4 named dogs) in-place (zero duplicates!)
 * - Adds safe outdoor goats, sheep, chickens, roosters, and 1 village dog near real Khalilpura yards
 * - Runs day/night & weather-aware AI, Pokhar drinking, herd grouping, collision avoidance, and villager reactions
 * - Supports distance-based animation LOD, care stats, rewards & backward-compatible save/load
 */
export class AnimalSystem {
  public readonly group = new THREE.Group();
  public readonly animals: AnimalEntity[] = [];
  private archetypes = new Map<AnimalSpecies, LoadedAnimalArchetype | null>();
  private world: WorldData;
  private maxAnisotropy: number;
  private disposed = false;
  private frameCounter = 0;
  private lastGameDay = 1;
  private spawnInit = false;

  constructor(world: WorldData, maxAnisotropy = 4) {
    this.world = world;
    this.maxAnisotropy = maxAnisotropy;
    this.seedAnimals();
    void this.loadAllModels();
  }

  private addAnimal(cfg: Omit<AnimalEntity, 'targetX' | 'targetZ' | 'speed' | 'state' | 'stateTimer' | 'soundCooldown' | 'hunger' | 'thirst' | 'happiness' | 'lastProductTime' | 'eggsAvailable' | 'phase' | 'lodAccum' | 'instance'>): void {
    const safe = findSafeOutdoorPos(cfg.x, cfg.z, cfg.radius + 0.35, this.world.collidersBox, this.world.collidersCircle);
    const ent: AnimalEntity = {
      ...cfg,
      x: safe.x,
      z: safe.z,
      homeX: safe.x,
      homeZ: safe.z,
      targetX: safe.x,
      targetZ: safe.z,
      speed:
        cfg.species === 'dog' ? 2.4 :
        cfg.species === 'goat' || cfg.species === 'sheep' ? 1.55 :
        cfg.species === 'chicken' || cfg.species === 'rooster' ? 1.05 :
        0.92,
      state: 'idle',
      stateTimer: 1.5 + Math.random() * 3.5,
      soundCooldown: 6 + Math.random() * 14,
      hunger: 72 + Math.floor(Math.random() * 20),
      thirst: 70 + Math.floor(Math.random() * 22),
      happiness: 74 + Math.floor(Math.random() * 18),
      lastProductTime: -24, // ready right away so player can test milking/care immediately!
      eggsAvailable: cfg.species === 'chicken' ? 1 : 0,
      phase: Math.random() * Math.PI * 2,
      lodAccum: 0,
      instance: null,
    };
    this.animals.push(ent);
    // Keep world arrays synchronized right from frame 0
    if (ent.cowIdx !== undefined && this.world.cows[ent.cowIdx]) {
      this.world.cows[ent.cowIdx].x = ent.x;
      this.world.cows[ent.cowIdx].z = ent.z;
    }
    if (ent.dogId) {
      const d = this.world.dogs.find((dd) => dd.id === ent.dogId);
      if (d) { d.x = ent.x; d.z = ent.z; }
    }
  }

  private seedAnimals(): void {
    if (this.spawnInit) return;
    this.spawnInit = true;
    const boxes = this.world.collidersBox;
    const circles = this.world.collidersCircle;

    // 1) Existing 6 cattle entries in world.cows -> 4 Zebu Cows + 2 Murrah Water Buffaloes!
    const cowNames = ['Gauri', 'Kamdhenu', 'Kaali (Bhains)', 'Sona', 'Lali', 'Bhuri (Bhains)'];
    this.world.cows.forEach((c, idx) => {
      const isBuffalo = idx === 2 || idx === 5;
      const tint =
        idx === 0 ? 0xffffff : // white-brown spotted Sahiwal/Desi
        idx === 1 ? 0xd9a06c : // warm fawn-saffron
        idx === 2 ? 0x454240 : // charcoal Murrah buffalo
        idx === 3 ? 0xf5ebd8 : // cream Zebu
        idx === 4 ? 0xb87648 : // russet Sahiwal
        0x524c48;              // dark slate buffalo
      this.addAnimal({
        id: isBuffalo ? `buffalo_${idx}` : `cow_${idx}`,
        name: cowNames[idx] || (isBuffalo ? 'Bhains' : 'Gaay'),
        species: isBuffalo ? 'buffalo' : 'cow',
        coatTint: tint,
        scale: isBuffalo ? 1.05 : 1.0,
        radius: isBuffalo ? 0.96 : 0.88,
        x: c.x,
        z: c.z,
        homeX: c.x,
        homeZ: c.z,
        homeRadius: idx === 0 ? 7.5 : 14,
        yaw: c.yaw,
        cowIdx: idx,
      });
    });

    // 2) Existing 4 named village dogs in world.dogs + 1 friendly Chowk/Bazar dog
    this.world.dogs.forEach((d) => {
      this.addAnimal({
        id: d.id,
        name: d.name,
        species: 'dog',
        coatTint: d.color,
        scale: 1.0,
        radius: 0.42,
        x: d.x,
        z: d.z,
        homeX: d.homeX,
        homeZ: d.homeZ,
        homeRadius: 16,
        yaw: d.yaw,
        dogId: d.id,
      });
    });
    this.addAnimal({
      id: 'dog_5',
      name: 'Bhoora',
      species: 'dog',
      coatTint: 0xa67449,
      scale: 0.96,
      radius: 0.42,
      x: 24,
      z: 17,
      homeX: 24,
      homeZ: 17,
      homeRadius: 14,
      yaw: 0.9,
    });

    // 3) 5 Goats in two small natural herds (near Peepal Chabutra & West residential yard)
    const goatSpots: Array<[string, number, number, number, string?]> = [
      ['Chhoti', -14, 12, 0xe8dcc8, undefined],
      ['Bholi', -12.2, 13.4, 0x3b332d, 'goat_0'],
      ['Kalu', -15.4, 13.8, 0x8f5b38, 'goat_0'],
      ['Lali', -54, 18, 0xcab49a, undefined],
      ['Rani', -52.2, 19.6, 0x4b4039, 'goat_3'],
    ];
    goatSpots.forEach(([name, gx, gz, tint, leader], i) => {
      this.addAnimal({
        id: `goat_${i}`,
        name,
        species: 'goat',
        coatTint: tint,
        scale: 0.94 + (i % 2) * 0.1,
        radius: 0.45,
        x: gx,
        z: gz,
        homeX: gx,
        homeZ: gz,
        homeRadius: 11,
        yaw: i * 1.1,
        herdLeaderId: leader,
      });
    });

    // 4) 4 Sheep grazing together on open west/north-west meadow outside roads
    const sheepSpots: Array<[string, number, number, number, string?]> = [
      ['Safedi', -82, 42, 0xf7f2e8, undefined],
      ['Unni', -80, 43.8, 0xede3d2, 'sheep_0'],
      ['Golu', -84, 43.5, 0xe6d8c3, 'sheep_0'],
      ['Bhedi', -81.8, 40.2, 0xf2ece1, 'sheep_0'],
    ];
    sheepSpots.forEach(([name, sx, sz, tint, leader], i) => {
      this.addAnimal({
        id: `sheep_${i}`,
        name,
        species: 'sheep',
        coatTint: tint,
        scale: 0.96 + (i % 2) * 0.08,
        radius: 0.48,
        x: sx,
        z: sz,
        homeX: sx,
        homeZ: sz,
        homeRadius: 12,
        yaw: i * 0.85,
        herdLeaderId: leader,
      });
    });

    // 5) 6 Deshi Chickens in village courtyards (safe outdoor edges!)
    const chickSpots: Array<[string, number, number, number]> = [
      ['Chidiya', -29, 24.5, 0xffffff],
      ['Kukri', -27.2, 26.2, 0xc78952],
      ['Bundi', 12, 17, 0xe3d5bc],
      ['Tuni', 13.8, 18.2, 0x995838],
      ['Phulki', 46, -15, 0xdfd3be],
      ['Rani Murgi', -62, 26, 0xb87644],
    ];
    chickSpots.forEach(([name, cx, cz, tint], i) => {
      const safe = findSafeOutdoorPos(cx, cz, 0.45, boxes, circles);
      this.addAnimal({
        id: `chicken_${i}`,
        name,
        species: 'chicken',
        coatTint: tint,
        scale: 0.96 + (i % 3) * 0.06,
        radius: 0.25,
        x: safe.x,
        z: safe.z,
        homeX: safe.x,
        homeZ: safe.z,
        homeRadius: 7,
        yaw: i * 1.4,
      });
    });

    // 6) 2 Roosters (Murga) — crow at dawn & morning!
    const roosterSpots: Array<[string, number, number, number]> = [
      ['Lal Murga', -30.5, 22.8, 0xc85a26],
      ['Raja Murga', 44, -17.5, 0xa8431e],
    ];
    roosterSpots.forEach(([name, rx, rz, tint], i) => {
      this.addAnimal({
        id: `rooster_${i}`,
        name,
        species: 'rooster',
        coatTint: tint,
        scale: 1.02,
        radius: 0.28,
        x: rx,
        z: rz,
        homeX: rx,
        homeZ: rz,
        homeRadius: 7.5,
        yaw: i * 2.1,
      });
    });
  }

  private async loadAllModels(): Promise<void> {
    const speciesList: AnimalSpecies[] = ['cow', 'buffalo', 'goat', 'sheep', 'chicken', 'rooster', 'dog'];
    await Promise.all(
      speciesList.map(async (sp) => {
        const arch = await loadAnimalArchetype(sp, this.maxAnisotropy);
        if (this.disposed) return;
        this.archetypes.set(sp, arch);
        // Attach pooled instances for every animal of this species (even null -> safe fallback!)
        for (const a of this.animals) {
          if (a.species !== sp || a.instance) continue;
          const inst = instantiateAnimalModel(arch, sp, a.coatTint, a.scale);
          inst.group.position.set(a.x, 0, a.z);
          inst.group.rotation.y = a.yaw;
          this.group.add(inst.group);
          a.instance = inst;
          this.applyClipForState(a);
        }
      }),
    );
  }

  private applyClipForState(a: AnimalEntity): void {
    const inst = a.instance;
    if (!inst) return;
    switch (a.state) {
      case 'wander':
        inst.play('Walk', 0.22, a.species === 'chicken' || a.species === 'rooster' ? 1.1 : 1.0);
        break;
      case 'flee':
        inst.play(a.species === 'dog' ? 'Run' : 'Walk', 0.14, a.species === 'dog' ? 1.25 : 1.8);
        break;
      case 'graze':
        if (a.species === 'cow' || a.species === 'buffalo') inst.play('Eat', 0.28, 1.0);
        else if (a.species === 'goat' || a.species === 'sheep') inst.play('Graze', 0.24, 1.0);
        else if (a.species === 'chicken' || a.species === 'rooster') inst.play('Peck', 0.18, 1.0);
        else inst.play('Idle', 0.22, 1.0);
        break;
      case 'drink':
        if (a.species === 'cow' || a.species === 'buffalo') inst.play('Drink', 0.28, 1.0);
        else if (a.species === 'goat' || a.species === 'sheep') inst.play('Graze', 0.24, 0.75);
        else if (a.species === 'chicken' || a.species === 'rooster') inst.play('Peck', 0.2, 0.85);
        else inst.play('Idle', 0.22, 1.0);
        break;
      case 'rest':
        if (a.species === 'chicken' || a.species === 'rooster') inst.play('Rest', 0.3, 1.0);
        else inst.play('Sit', 0.32, 1.0);
        break;
      case 'sleep':
        inst.play(a.species === 'dog' ? 'Sleep' : a.species === 'chicken' || a.species === 'rooster' ? 'Rest' : 'Sit', 0.35, 1.0);
        break;
      case 'jump':
        inst.play('Jump', 0.14, 1.0, true);
        break;
      case 'flap':
        inst.play('Flap', 0.12, 1.0, true);
        break;
      case 'crow':
        inst.play('Crow', 0.15, 1.0, true);
        break;
      case 'bark':
        inst.play('Bark', 0.14, 1.0, true);
        break;
      default:
        inst.play('Idle', 0.28, 1.0);
        break;
    }
  }

  public scatterFromHorn(px: number, pz: number, radius = 14): void {
    for (const a of this.animals) {
      const dx = a.x - px;
      const dz = a.z - pz;
      const d = Math.hypot(dx, dz);
      if (d < radius && d > 0.1) {
        a.state = 'flee';
        a.stateTimer = 2.2 + Math.random() * 1.2;
        a.targetX = clamp(a.x + (dx / d) * 8, a.homeX - a.homeRadius, a.homeX + a.homeRadius);
        a.targetZ = clamp(a.z + (dz / d) * 8, a.homeZ - a.homeRadius, a.homeZ + a.homeRadius);
        this.applyClipForState(a);
      }
    }
  }

  public update(
    dt: number,
    _elapsed: number,
    day: number,
    timeOfDay: number,
    weather: WeatherType,
    playerX: number,
    playerZ: number,
    inInterior: boolean,
    villagers: VillagerNPC[],
    vehicles: VehicleDef[],
    onSound: (species: AnimalSpecies, dist: number) => void,
  ): void {
    this.frameCounter++;
    const isNight = timeOfDay >= 20 || timeOfDay < 5.2;
    const isDawn = timeOfDay >= 5.2 && timeOfDay < 9.2;
    const isEvening = timeOfDay >= 17.5 && timeOfDay < 20;
    const isStorm = weather === 'barish' || weather === 'aandhi';
    const dayTick = day > this.lastGameDay;
    if (dayTick) {
      this.lastGameDay = day;
      for (const a of this.animals) {
        if (a.species === 'chicken' && a.happiness >= 45) {
          a.eggsAvailable = Math.min(3, a.eggsAvailable + 1);
        }
      }
    }

    const boxes = this.world.collidersBox;
    const circles = this.world.collidersCircle;

    for (let i = 0; i < this.animals.length; i++) {
      const a = this.animals[i];
      const dPlayer = Math.hypot(a.x - playerX, a.z - playerZ);

      // Slowly drift hunger & thirst downward (gentler at night)
      const drain = (isNight ? 0.08 : 0.16) * dt;
      a.hunger = Math.max(15, a.hunger - drain);
      a.thirst = Math.max(15, a.thirst - drain * 1.15);
      if (a.hunger < 30 || a.thirst < 30) {
        a.happiness = Math.max(20, a.happiness - 0.12 * dt);
      }

      // Distance LOD: hide beyond 110m (or inside Apna Ghar), skip full AI when very far
      if (a.instance) {
        a.instance.group.visible = !inInterior && dPlayer <= 112;
      }
      if (dPlayer > 112) continue;

      if (dPlayer > 55) {
        a.lodAccum += dt;
        if (a.lodAccum < 0.45) continue;
        a.lodAccum = 0;
      }

      // Sound cooldown (ambient animal calls with distance-based volume!)
      a.soundCooldown -= dt;
      if (a.soundCooldown <= 0 && dPlayer < (a.species === 'rooster' ? 42 : 30) && !inInterior) {
        if (a.species === 'rooster' && isDawn) {
          a.state = 'crow';
          a.stateTimer = 1.6;
          this.applyClipForState(a);
          onSound('rooster', dPlayer);
          a.soundCooldown = 22 + Math.random() * 18;
        } else if (a.species === 'dog' && (dPlayer < 14 || Math.random() < 0.35)) {
          if (a.state !== 'sleep' || dPlayer < 6.5) {
            a.state = 'bark';
            a.stateTimer = 0.85;
            this.applyClipForState(a);
            onSound('dog', dPlayer);
            a.soundCooldown = 14 + Math.random() * 18;
          } else {
            a.soundCooldown = 10;
          }
        } else if (a.state !== 'sleep') {
          onSound(a.species, dPlayer);
          a.soundCooldown = 16 + Math.random() * 24;
        } else {
          a.soundCooldown = 10;
        }
      }

      // Villager passing near friendly animal triggers subtle TailWag reaction!
      if (dPlayer < 35 && a.state === 'idle' && (this.frameCounter + i) % 18 === 0) {
        for (let vIdx = 0; vIdx < villagers.length; vIdx += 4) {
          const v = villagers[vIdx];
          if (Math.abs(v.x - a.x) < 4.2 && Math.abs(v.z - a.z) < 4.2) {
            a.yaw = Math.atan2(v.x - a.x, v.z - a.z);
            a.instance?.play('TailWag', 0.2, 1.0, true);
            break;
          }
        }
      }

      // State Machine Transitions
      a.stateTimer -= dt;
      if (a.stateTimer <= 0) {
        const homeDist = Math.hypot(a.x - a.homeX, a.z - a.homeZ);
        if (isNight || isStorm) {
          if (homeDist > 4.5 && !isStorm) {
            a.state = 'wander';
            a.targetX = a.homeX + (Math.random() - 0.5) * 4;
            a.targetZ = a.homeZ + (Math.random() - 0.5) * 4;
            a.stateTimer = 4 + Math.random() * 3;
          } else {
            a.state = a.species === 'dog' ? 'sleep' : 'rest';
            a.stateTimer = 5 + Math.random() * 6;
          }
        } else if (isEvening && homeDist > 6) {
          a.state = 'wander';
          a.targetX = a.homeX + (Math.random() - 0.5) * 5;
          a.targetZ = a.homeZ + (Math.random() - 0.5) * 5;
          a.stateTimer = 4 + Math.random() * 3;
        } else {
          const roll = Math.random();
          if (a.herdLeaderId && roll < 0.45) {
            const lead = this.animals.find((o) => o.id === a.herdLeaderId);
            if (lead) {
              a.state = 'wander';
              a.targetX = lead.x + (Math.random() - 0.5) * 4.5;
              a.targetZ = lead.z + (Math.random() - 0.5) * 4.5;
              a.stateTimer = 3.5 + Math.random() * 2.5;
            }
          } else if (a.thirst < 55 && (a.species === 'cow' || a.species === 'buffalo') && Math.hypot(a.homeX - POKHAR_CENTER.x, a.homeZ - POKHAR_CENTER.z) < 62) {
            // Walk gently toward Pokhar west ghat edge to drink!
            a.state = 'wander';
            a.targetX = POKHAR_CENTER.x - POKHAR_CENTER.rx - 2.2;
            a.targetZ = POKHAR_CENTER.z + (Math.random() - 0.5) * 10;
            a.stateTimer = 6.5;
          } else if ((a.species === 'cow' || a.species === 'buffalo') && Math.hypot(a.x - (POKHAR_CENTER.x - POKHAR_CENTER.rx), a.z - POKHAR_CENTER.z) < 7 && roll < 0.55) {
            a.state = 'drink';
            a.thirst = Math.min(100, a.thirst + 28);
            a.stateTimer = 4.2 + Math.random() * 2;
          } else if (roll < 0.34) {
            a.state = 'wander';
            const ang = Math.random() * Math.PI * 2;
            const dist = 2 + Math.random() * Math.max(2.5, a.homeRadius - 2);
            a.targetX = a.homeX + Math.cos(ang) * dist;
            a.targetZ = a.homeZ + Math.sin(ang) * dist;
            a.stateTimer = 3.2 + Math.random() * 3.5;
          } else if (roll < 0.62 && a.species !== 'dog') {
            a.state = 'graze';
            a.hunger = Math.min(100, a.hunger + (a.species === 'chicken' || a.species === 'rooster' ? 6 : 12));
            a.stateTimer = 3.5 + Math.random() * 3.5;
          } else if (roll < 0.72 && (a.species === 'goat' || a.species === 'sheep')) {
            a.state = 'jump';
            a.stateTimer = 0.85;
          } else if (roll < 0.75 && (a.species === 'chicken' || a.species === 'rooster')) {
            a.state = 'flap';
            a.stateTimer = 0.7;
          } else if (roll < 0.84) {
            a.state = 'rest';
            a.stateTimer = 4.0 + Math.random() * 4;
          } else {
            a.state = 'idle';
            a.stateTimer = 2.0 + Math.random() * 2.5;
          }
        }
        this.applyClipForState(a);
      }

      // Movement & Collision Avoidance
      if (a.state === 'wander' || a.state === 'flee') {
        const dx = a.targetX - a.x;
        const dz = a.targetZ - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.85) {
          a.state = a.species === 'dog' ? 'idle' : 'graze';
          a.stateTimer = 2.5 + Math.random() * 2.5;
          this.applyClipForState(a);
        } else {
          const sp = a.speed * (a.state === 'flee' ? 1.85 : 1.0);
          let vx = (dx / dist) * sp;
          let vz = (dz / dist) * sp;

          // Separate from player gently
          if (dPlayer < a.radius + 1.1 && dPlayer > 0.05) {
            const push = (a.radius + 1.1 - dPlayer) * 1.4;
            vx += ((a.x - playerX) / dPlayer) * push;
            vz += ((a.z - playerZ) / dPlayer) * push;
          }
          // Avoid nearby vehicles
          for (let vIdx = 0; vIdx < vehicles.length; vIdx++) {
            const veh = vehicles[vIdx];
            const vdx = a.x - veh.x;
            const vdz = a.z - veh.z;
            const vd = Math.hypot(vdx, vdz);
            if (vd < 3.2 && vd > 0.05) {
              vx += (vdx / vd) * 2.2;
              vz += (vdz / vd) * 2.2;
            }
          }
          // Animal-to-animal separation
          for (let j = 0; j < this.animals.length; j++) {
            if (i === j) continue;
            const other = this.animals[j];
            const odx = a.x - other.x;
            const odz = a.z - other.z;
            const minSep = a.radius + other.radius + 0.35;
            const od2 = odx * odx + odz * odz;
            if (od2 < minSep * minSep && od2 > 0.001) {
              const od = Math.sqrt(od2);
              const f = (minSep - od) * 1.8;
              vx += (odx / od) * f;
              vz += (odz / od) * f;
            }
          }

          const nx = a.x + vx * dt;
          const nz = a.z + vz * dt;
          if (!isBlockedByWorld(nx, nz, a.radius, boxes, circles, false)) {
            a.x = nx;
            a.z = nz;
            const targetYaw = Math.atan2(vx, vz);
            a.yaw += shortAngleDiff(a.yaw, targetYaw) * Math.min(1, dt * 6);
          } else {
            // Try slide X / Z or bounce back home
            if (!isBlockedByWorld(nx, a.z, a.radius, boxes, circles, false)) a.x = nx;
            else if (!isBlockedByWorld(a.x, nz, a.radius, boxes, circles, false)) a.z = nz;
            else {
              a.targetX = a.homeX + (Math.random() - 0.5) * 4;
              a.targetZ = a.homeZ + (Math.random() - 0.5) * 4;
            }
          }
        }
      } else if (dPlayer < 4.5 && a.state === 'idle') {
        const lookYaw = Math.atan2(playerX - a.x, playerZ - a.z);
        a.yaw += shortAngleDiff(a.yaw, lookYaw) * Math.min(1, dt * 2.5);
      }

      // Clamp strictly within world boundary
      const bnd = WORLD_HALF - 18;
      a.x = clamp(a.x, -bnd, bnd);
      a.z = clamp(a.z, -bnd, bnd);

      // Sync back into world.cows and world.dogs for seamless existing collision compatibility
      if (a.cowIdx !== undefined && this.world.cows[a.cowIdx]) {
        this.world.cows[a.cowIdx].x = a.x;
        this.world.cows[a.cowIdx].z = a.z;
        this.world.cows[a.cowIdx].yaw = a.yaw;
      }
      if (a.dogId) {
        const d = this.world.dogs.find((dd) => dd.id === a.dogId);
        if (d) { d.x = a.x; d.z = a.z; d.yaw = a.yaw; }
      }

      // Sync 3D model + Animation LOD mixer throttle
      if (a.instance) {
        a.instance.group.position.set(a.x, 0, a.z);
        a.instance.group.rotation.y = a.yaw;
        if (dPlayer < 26) {
          a.instance.updateMixer(dt);
        } else if (dPlayer < 55) {
          if ((this.frameCounter + i) % 2 === 0) a.instance.updateMixer(dt * 2);
        }
      }
    }
  }

  public getNearbyAnimal(px: number, pz: number, day: number, timeOfDay: number): NearbyAnimalInfo | null {
    const nowHrs = day * 24 + timeOfDay;
    let best: AnimalEntity | null = null;
    let bestD = Infinity;
    for (const a of this.animals) {
      const reach = a.species === 'cow' || a.species === 'buffalo' ? 4.2 : 3.2;
      const d = Math.hypot(a.x - px, a.z - pz);
      if (d < reach && d < bestD) {
        best = a;
        bestD = d;
      }
    }
    if (!best) return null;
    const actions: AnimalCareAction[] = ['feed', 'water'];
    if (best.species !== 'chicken' && best.species !== 'rooster') actions.push('pet');
    const canMilk = (best.species === 'cow' || best.species === 'buffalo') && nowHrs - best.lastProductTime >= 2.0;
    if (best.species === 'cow' || best.species === 'buffalo') actions.push('milk');
    if (best.species === 'chicken') actions.push('egg');

    return {
      id: best.id,
      name: best.name,
      species: best.species,
      hindiSpecies: SPECIES_HINDI[best.species],
      hunger: Math.round(best.hunger),
      thirst: Math.round(best.thirst),
      happiness: Math.round(best.happiness),
      stateLabel: STATE_HINDI[best.state],
      canMilk,
      eggsAvailable: best.eggsAvailable,
      actions,
    };
  }

  public performCare(
    animalId: string,
    action: AnimalCareAction,
    day: number,
    timeOfDay: number,
  ): AnimalCareResult {
    const a = this.animals.find((o) => o.id === animalId);
    if (!a) return { ok: false, message: 'Janwar door chala gaya!', tone: 'warn' };
    const nowHrs = day * 24 + timeOfDay;

    if (action === 'feed') {
      a.hunger = Math.min(100, a.hunger + 35);
      a.happiness = Math.min(100, a.happiness + 14);
      a.state = a.species === 'dog' ? 'idle' : 'graze';
      a.stateTimer = 3.0;
      this.applyClipForState(a);
      if (a.species === 'chicken' && a.eggsAvailable < 3 && Math.random() < 0.5) {
        a.eggsAvailable += 1;
      }
      return {
        ok: true,
        message: `${a.name} ko ${a.species === 'chicken' || a.species === 'rooster' ? 'daana' : 'chara'} khilaya! (+Khushi)`,
        tone: 'good',
        xpGain: 3,
        karmaGain: 2,
        happinessGain: 3,
      };
    }
    if (action === 'water') {
      a.thirst = Math.min(100, a.thirst + 45);
      a.happiness = Math.min(100, a.happiness + 12);
      a.state = 'drink';
      a.stateTimer = 2.8;
      this.applyClipForState(a);
      return {
        ok: true,
        message: `${a.name} ko taaza paani pilaya!`,
        tone: 'good',
        xpGain: 3,
        karmaGain: 2,
        happinessGain: 3,
      };
    }
    if (action === 'pet') {
      a.happiness = Math.min(100, a.happiness + 20);
      a.instance?.play('TailWag', 0.16, 1.25, true);
      return {
        ok: true,
        message: `${a.name} khush ho gaya! (+Pyar)`,
        tone: 'good',
        xpGain: 2,
        karmaGain: 2,
        happinessGain: 6,
      };
    }
    if (action === 'milk') {
      if (a.species !== 'cow' && a.species !== 'buffalo') {
        return { ok: false, message: 'Is janwar se doodh nahi milta!', tone: 'warn' };
      }
      if (nowHrs - a.lastProductTime < 2.0) {
        return { ok: false, message: `${a.name} se abhi doodh doh chuke ho — thodi der baad aana!`, tone: 'info' };
      }
      if (a.hunger < 30 || a.thirst < 30) {
        return { ok: false, message: `Pehle ${a.name} ko chara aur paani do!`, tone: 'warn' };
      }
      a.lastProductTime = nowHrs;
      a.hunger = Math.max(15, a.hunger - 10);
      const isBuf = a.species === 'buffalo';
      const rupees = isBuf ? 45 : 35;
      return {
        ok: true,
        message: `${a.name} se taaza doodh! +2 Milk, +₹${rupees}`,
        tone: 'good',
        milkGain: 2,
        rupeesGain: rupees,
        xpGain: 8,
        karmaGain: 4,
      };
    }
    // Collect eggs
    if (a.species !== 'chicken' || a.eggsAvailable <= 0) {
      return { ok: false, message: `${a.name} ke paas abhi anda nahi hai — daana dekar dekho!`, tone: 'info' };
    }
    const got = a.eggsAvailable;
    a.eggsAvailable = 0;
    const rs = got * 15;
    return {
      ok: true,
      message: `${a.name} se ${got} taaza anda mila! (+₹${rs})`,
      tone: 'good',
      eggGain: got,
      rupeesGain: rs,
      xpGain: 6,
      karmaGain: 2,
    };
  }

  public exportSave(): AnimalSaveEntry[] {
    return this.animals.map((a) => ({
      id: a.id,
      hunger: Math.round(a.hunger),
      thirst: Math.round(a.thirst),
      happiness: Math.round(a.happiness),
      lastProductTime: a.lastProductTime,
      eggsAvailable: a.eggsAvailable,
    }));
  }

  public importSave(entries?: AnimalSaveEntry[]): void {
    if (!entries || !Array.isArray(entries)) return;
    const byId = new Map(entries.map((e) => [e.id, e]));
    for (const a of this.animals) {
      const e = byId.get(a.id);
      if (!e) continue;
      if (Number.isFinite(e.hunger)) a.hunger = clamp(e.hunger, 15, 100);
      if (Number.isFinite(e.thirst)) a.thirst = clamp(e.thirst, 15, 100);
      if (Number.isFinite(e.happiness)) a.happiness = clamp(e.happiness, 15, 100);
      if (Number.isFinite(e.lastProductTime)) a.lastProductTime = e.lastProductTime;
      if (Number.isFinite(e.eggsAvailable)) a.eggsAvailable = clamp(Math.floor(e.eggsAvailable), 0, 5);
    }
  }

  public dispose(): void {
    this.disposed = true;
    for (const a of this.animals) {
      a.instance?.dispose();
      a.instance = null;
    }
    this.archetypes.clear();
  }
}
