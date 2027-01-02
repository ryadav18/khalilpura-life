import * as THREE from 'three';
import { DIALOGUES, POKHAR_CENTER, WORLD_HALF } from './constants';
import { animateBlink, createHumanoidRig, type HumanoidRig } from './humanoidRig';
import {
  buildSculptedCrowdGeometries,
  getNpcArchetype,
  instantiateNpcFromGLTF,
  loadArchetypeGLTF,
  pickContextualDialogue,
  pickFarewellDialogue,
  preloadVillagerArchetypes,
  type NpcAnimName,
  type NpcArchetype,
  type PooledNpcGLB,
} from './npcModelLoader';
import type { BadmashNPC, VehicleDef, VillagerNPC, WeatherType } from './types';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

interface NpcAIMeta {
  archetype: NpcArchetype;
  propScale: number; // subtle ±5% body variation per villager
  state: 'idle' | 'walk' | 'run' | 'talk' | 'greet' | 'farewell' | 'sit' | 'work' | 'eat';
  midWaypoint: { x: number; z: number } | null;
  lastCheckX: number;
  lastCheckZ: number;
  stuckTimer: number;
  greetCooldown: number;
  farewellTimer: number;
  chatTimer: number;
  chatTargetYaw: number | null;
  smoothYaw: number;
}

// Existing Khalilpura village road hubs used for natural path following (never alters map coords!)
const ROAD_HUBS: Array<{ x: number; z: number }> = [
  { x: 0, z: 0 },
  { x: -32, z: 0 },
  { x: 32, z: 0 },
  { x: -64, z: 0 },
  { x: 0, z: -42 },
  { x: 0, z: 38 },
  { x: 56, z: -36 },
  { x: 18, z: 10 },
];

/**
 * Phase 2 Upgraded NPC Crowd, GLB Villager Pool, Smart AI & Action Fighters:
 * - Preserves all 340 villagers, daily schedules, locations, horn scatter, rescue messenger & Badmash fighters!
 * - Distant crowd (LOD Tier 1/2): smooth sculpted anatomical LatheGeometry InstancedMesh (no boxes/spheres!).
 * - Close-up villagers (LOD Tier 0): pooled SkeletonUtils GLB SkinnedMesh rigs with 18 animations
 *   (Idle, Walk, Run, Talk, Greet/Namaste, Farewell/Wave, Sit, Work, Eat) & smooth crossFadeTo blending!
 * - Smart AI: road-hub routing, stuck recovery, vehicle/wall/NPC avoidance, social villager chats,
 *   natural player greeting, Hindi personalities & farewell wave before resuming schedule!
 */
export class NPCSystem {
  public readonly npcs: VillagerNPC[];
  public readonly badmashList: BadmashNPC[];
  public readonly group = new THREE.Group();

  private headMesh: THREE.InstancedMesh;
  private torsoMesh: THREE.InstancedMesh;
  private armLMesh: THREE.InstancedMesh;
  private armRMesh: THREE.InstancedMesh;
  private legLMesh: THREE.InstancedMesh;
  private legRMesh: THREE.InstancedMesh;
  private hatMesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();

  private aiMeta: NpcAIMeta[] = [];
  private gltfReady = new Map<NpcArchetype, GLTF>();
  private activeGlb = new Map<number, PooledNpcGLB>();
  private freeGlbPool = new Map<NpcArchetype, PooledNpcGLB[]>();
  private glbRootGroup = new THREE.Group();

  private maxHeroRigs = 6;
  private talkingNpcId: number | null = null;
  private talkingUntil = 0;
  private lastTalkedNpcId: number | null = null;
  private farTickCounter = 0;
  private animThrottleFlip = false;
  private disposed = false;

  private badmashRigs = new Map<string, { rig: HumanoidRig; hpBg: THREE.Mesh; hpFill: THREE.Mesh; root: THREE.Group }>();

  public setHeroRigCap(cap: number): void {
    this.maxHeroRigs = Math.max(1, Math.min(8, cap));
  }

  public getNPCById(id: number): VillagerNPC | null {
    return this.npcs.find((n) => n.id === id) || null;
  }

  public getActiveGLBCount(): number {
    return this.activeGlb.size;
  }

  constructor(seeds: VillagerNPC[], badmashSeeds: BadmashNPC[]) {
    this.npcs = seeds;
    this.badmashList = badmashSeeds;
    const count = seeds.length;

    // Sculpted anatomical geometries for the 340-NPC GPU InstancedMesh LOD crowd (zero boxes/cylinders!)
    const g = buildSculptedCrowdGeometries();
    this.headMesh = new THREE.InstancedMesh(g.headGeo, new THREE.MeshStandardMaterial({ roughness: 0.72 }), count);
    this.torsoMesh = new THREE.InstancedMesh(g.torsoGeo, new THREE.MeshStandardMaterial({ roughness: 0.85 }), count);
    this.armLMesh = new THREE.InstancedMesh(g.armGeo, new THREE.MeshStandardMaterial({ roughness: 0.82 }), count);
    this.armRMesh = new THREE.InstancedMesh(g.armGeo, new THREE.MeshStandardMaterial({ roughness: 0.82 }), count);
    this.legLMesh = new THREE.InstancedMesh(g.legGeo, new THREE.MeshStandardMaterial({ roughness: 0.88 }), count);
    this.legRMesh = new THREE.InstancedMesh(g.legGeo, new THREE.MeshStandardMaterial({ roughness: 0.88 }), count);
    this.hatMesh = new THREE.InstancedMesh(g.hatGeo, new THREE.MeshStandardMaterial({ roughness: 0.86 }), count);

    for (let i = 0; i < count; i++) {
      const n = seeds[i];
      const arch = getNpcArchetype(n);
      this.aiMeta.push({
        archetype: arch,
        propScale: 0.95 + ((n.id * 37) % 11) * 0.01,
        state: 'idle',
        midWaypoint: null,
        lastCheckX: n.x,
        lastCheckZ: n.z,
        stuckTimer: 0,
        greetCooldown: 4 + (n.id % 7),
        farewellTimer: 0,
        chatTimer: 0,
        chatTargetYaw: null,
        smoothYaw: n.yaw,
      });

      this.headMesh.setColorAt(i, this.tmpColor.setHex(n.skinColor));
      this.torsoMesh.setColorAt(i, this.tmpColor.setHex(n.topColor));
      this.armLMesh.setColorAt(i, this.tmpColor.setHex(n.topColor));
      this.armRMesh.setColorAt(i, this.tmpColor.setHex(n.topColor));
      this.legLMesh.setColorAt(i, this.tmpColor.setHex(n.gender === 'F' ? n.topColor : n.bottomColor));
      this.legRMesh.setColorAt(i, this.tmpColor.setHex(n.gender === 'F' ? n.topColor : n.bottomColor));
      const hairHex =
        arch === 'elder_man' || arch === 'elder_woman'
          ? 0xd2d6dc
          : arch === 'farmer'
            ? 0xc93b28
            : n.gender === 'F'
              ? n.topColor
              : 0x1e1917;
      this.hatMesh.setColorAt(i, this.tmpColor.setHex(hairHex));
      this.pickNewTarget(n, this.aiMeta[i], 8, 'dhoop');
    }

    [this.headMesh, this.torsoMesh, this.armLMesh, this.armRMesh, this.legLMesh, this.legRMesh, this.hatMesh].forEach((m) => {
      m.instanceColor!.needsUpdate = true;
      this.group.add(m);
    });

    this.group.add(this.glbRootGroup);

    // Preload all 8 cached villager GLB templates asynchronously
    preloadVillagerArchetypes();
    (['child', 'young_man', 'adult_man', 'elder_man', 'woman', 'elder_woman', 'farmer', 'worker'] as NpcArchetype[]).forEach(
      (arch) => {
        void loadArchetypeGLTF(arch)
          .then((gltf) => {
            if (!this.disposed) this.gltfReady.set(arch, gltf);
          })
          .catch(() => {
            // Instanced sculpted LOD continues safely if any GLB fails
          });
      },
    );

    // Build Badmash fighters (+ bigger crimson-vest Boss Sheru Pehalwan!)
    for (const bm of this.badmashList) {
      const bRoot = new THREE.Group();
      const rig = createHumanoidRig({
        skin: bm.isBoss ? 0x7a4424 : 0x8a5332,
        top: bm.isBoss ? 0x7f1d1d : 0x262626,
        bottom: bm.isBoss ? 0x1e293b : 0x3b4d63,
        gamcha: bm.isBoss ? 0xfacc15 : 0xb91c1c,
        bandana: true,
      });
      rig.root.scale.setScalar(bm.isBoss ? 1.22 : 1.02);
      rig.dandaMesh.visible = true;
      if (bm.isBoss) rig.dandaMesh.scale.set(1.3, 1.2, 1.3);
      bRoot.add(rig.root);

      const hpW = bm.isBoss ? 1.25 : 0.96;
      const hpBg = new THREE.Mesh(
        new THREE.PlaneGeometry(hpW, 0.16),
        new THREE.MeshBasicMaterial({ color: 0x1a120d, side: THREE.DoubleSide }),
      );
      hpBg.position.set(0, bm.isBoss ? 2.95 : 2.35, 0);
      const hpFill = new THREE.Mesh(
        new THREE.PlaneGeometry(hpW - 0.06, 0.1),
        new THREE.MeshBasicMaterial({ color: bm.isBoss ? 0xf59e0b : 0xef4444, side: THREE.DoubleSide }),
      );
      hpFill.position.set(0, 0, 0.02);
      hpBg.add(hpFill);
      bRoot.add(hpBg);

      bRoot.position.set(bm.x, 0, bm.z);
      this.group.add(bRoot);
      this.badmashRigs.set(bm.id, { rig, hpBg, hpFill, root: bRoot });
    }
  }

  public setTalking(npcId: number | null, durationSec = 4.2, nowSec = 0): void {
    this.talkingNpcId = npcId;
    this.talkingUntil = nowSec + durationSec;
    if (npcId !== null) {
      this.lastTalkedNpcId = npcId;
    }
  }

  /** Trigger friendly farewell wave animation when player closes dialogue before NPC resumes schedule! */
  public endConversation(): void {
    const id = this.lastTalkedNpcId ?? this.talkingNpcId;
    this.talkingNpcId = null;
    this.lastTalkedNpcId = null;
    if (id === null) return;
    const idx = this.npcs.findIndex((n) => n.id === id);
    if (idx >= 0) {
      const meta = this.aiMeta[idx];
      meta.farewellTimer = 1.4;
      meta.state = 'farewell';
      this.npcs[idx].waitTimer = 1.5;
    }
  }

  private pickNewTarget(n: VillagerNPC, meta: NpcAIMeta, timeOfDay: number, weather: WeatherType): void {
    if (timeOfDay >= 20.5 || timeOfDay < 5.3 || weather === 'barish') {
      n.targetX = n.homeX + (Math.random() - 0.5) * 6;
      n.targetZ = n.homeZ + (Math.random() - 0.5) * 6;
      n.activity = weather === 'barish' ? 'Barish se bach rahe hain' : 'Ghar pe aaram';
    } else if (n.role === 'student' && timeOfDay >= 7 && timeOfDay < 13.5) {
      n.targetX = -24 + (Math.random() - 0.5) * 34;
      n.targetZ = -62 + (Math.random() - 0.5) * 18;
      n.activity = 'School ja rahe hain';
    } else if (n.role === 'farmer' && timeOfDay >= 6 && timeOfDay < 16.5) {
      const east = n.id % 2 === 0;
      n.targetX = (east ? 182 : -158) + (Math.random() - 0.5) * 44;
      n.targetZ = (Math.random() - 0.5) * 140;
      n.activity = 'Kheti mein kaam';
    } else if (n.role === 'shopkeeper') {
      n.targetX = 18 + (Math.random() - 0.5) * 24;
      n.targetZ = 10 + (Math.random() - 0.5) * 18;
      n.activity = 'Dukan / Bazar';
    } else if (n.role === 'elder' && timeOfDay >= 9 && timeOfDay < 18) {
      // Elders gather & sit peacefully around Peepal Chabutra (-10, 8) or Chowk!
      const ang = (n.id * 1.7) % (Math.PI * 2);
      n.targetX = -10 + Math.cos(ang) * 4.8;
      n.targetZ = 8 + Math.sin(ang) * 4.8;
      n.activity = 'Peepal chhaon me baithe hain';
    } else if (timeOfDay >= 16.5 && timeOfDay < 19.8) {
      const spot = n.id % 4;
      if (spot === 0) {
        n.targetX = (Math.random() - 0.5) * 32;
        n.targetZ = (Math.random() - 0.5) * 24;
        n.activity = 'Chowk par chai-charcha';
      } else if (spot === 1) {
        n.targetX = 58 + (Math.random() - 0.5) * 14;
        n.targetZ = -38 + (Math.random() - 0.5) * 22;
        n.activity = 'Pokhar ghat par shaam';
      } else if (spot === 2) {
        n.targetX = 46 + (Math.random() - 0.5) * 18;
        n.targetZ = -22 + (Math.random() - 0.5) * 14;
        n.activity = 'Mandir darshan';
      } else {
        n.targetX = 24 + (Math.random() - 0.5) * 18;
        n.targetZ = -60 + (Math.random() - 0.5) * 14;
        n.activity = 'Masjid / gali mein mulakat';
      }
    } else if (Math.random() < 0.25) {
      // Visit Bazar/Chai stall naturally
      n.targetX = 16 + (Math.random() - 0.5) * 20;
      n.targetZ = 8 + (Math.random() - 0.5) * 16;
      n.activity = 'Bazar me chai-samosa';
    } else {
      if (Math.random() < 0.5) {
        n.targetX = -195 + Math.random() * 390;
        n.targetZ = (Math.random() - 0.5) * 7;
      } else {
        n.targetX = n.homeX + (Math.random() - 0.5) * 52;
        n.targetZ = n.homeZ + (Math.random() - 0.5) * 52;
      }
      n.activity = 'Gali mein tahal rahe hain';
    }

    n.targetX = Math.max(-WORLD_HALF + 28, Math.min(WORLD_HALF - 28, n.targetX));
    n.targetZ = Math.max(-WORLD_HALF + 28, Math.min(WORLD_HALF - 28, n.targetZ));
    const dx = (n.targetX - POKHAR_CENTER.x) / (POKHAR_CENTER.rx + 4);
    const dz = (n.targetZ - POKHAR_CENTER.z) / (POKHAR_CENTER.rz + 4);
    if (dx * dx + dz * dz < 1.0) {
      n.targetX = POKHAR_CENTER.x - POKHAR_CENTER.rx - 6;
    }

    // Route long cross-village walks via nearest existing road hub so villagers follow village paths!
    const dist = Math.hypot(n.targetX - n.x, n.targetZ - n.z);
    if (dist > 48) {
      let bestHub: { x: number; z: number } | null = null;
      let bestScore = dist;
      for (const hub of ROAD_HUBS) {
        const d1 = Math.hypot(hub.x - n.x, hub.z - n.z);
        const d2 = Math.hypot(n.targetX - hub.x, n.targetZ - hub.z);
        if (d1 > 8 && d2 > 8 && d1 < dist * 0.72 && d1 + d2 < bestScore + 18) {
          bestScore = d1 + d2;
          bestHub = hub;
        }
      }
      meta.midWaypoint = bestHub;
    } else {
      meta.midWaypoint = null;
    }
    meta.stuckTimer = 0;
  }

  private acquireGlbForNpc(npc: VillagerNPC, meta: NpcAIMeta): PooledNpcGLB | null {
    const existing = this.activeGlb.get(npc.id);
    if (existing) return existing;
    const gltf = this.gltfReady.get(meta.archetype);
    if (!gltf) return null;

    let pool = this.freeGlbPool.get(meta.archetype);
    if (!pool) {
      pool = [];
      this.freeGlbPool.set(meta.archetype, pool);
    }
    const inst = pool.pop() ?? instantiateNpcFromGLTF(meta.archetype, gltf);
    inst.applyNpcTint(npc);
    inst.root.visible = true;
    inst.root.scale.setScalar(meta.propScale);
    this.glbRootGroup.add(inst.root);
    this.activeGlb.set(npc.id, inst);
    return inst;
  }

  private releaseGlbForNpc(npcId: number): void {
    const inst = this.activeGlb.get(npcId);
    if (!inst) return;
    inst.root.visible = false;
    this.glbRootGroup.remove(inst.root);
    this.activeGlb.delete(npcId);
    let pool = this.freeGlbPool.get(inst.archetype);
    if (!pool) {
      pool = [];
      this.freeGlbPool.set(inst.archetype, pool);
    }
    pool.push(inst);
  }

  private resolveIdleActivityState(n: VillagerNPC, timeOfDay: number): NpcAIMeta['state'] {
    // Schedule-appropriate contextual animations!
    const isMealTime = (timeOfDay >= 7.0 && timeOfDay < 8.5) || (timeOfDay >= 12.6 && timeOfDay < 14.0) || (timeOfDay >= 19.5 && timeOfDay < 21.0);
    if (n.role === 'elder' && Math.hypot(n.x + 10, n.z - 8) < 7.5) return 'sit';
    if (isMealTime && (Math.hypot(n.x - 16, n.z - 8) < 18 || Math.hypot(n.x - n.homeX, n.z - n.homeZ) < 12)) return 'eat';
    if ((n.role === 'farmer' || n.role === 'worker') && timeOfDay >= 6.0 && timeOfDay < 17.0 && Math.abs(n.x) > 85) return 'work';
    return 'idle';
  }

  public update(
    dt: number,
    elapsed: number,
    timeOfDay: number,
    weather: WeatherType,
    playerX: number,
    playerZ: number,
    camX: number,
    camZ: number,
    collidersBox: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }>,
    onBadmashAttack?: (dmg: number, name: string, dirX: number, dirZ: number) => void,
    onBadmashTaunt?: (name: string, text: string) => void,
    messengerNpcId: number | null = null,
    vehicles: VehicleDef[] = [],
  ): void {
    const dummy = this.dummy;
    const closeCandidates: Array<{ idx: number; dist: number; moving: boolean; running: boolean; swing: number }> = [];
    this.farTickCounter++;
    this.animThrottleFlip = !this.animThrottleFlip;
    const updateFarMatrices = this.farTickCounter % 4 === 0;

    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      const meta = this.aiMeta[i];
      let moving = false;
      let running = false;

      meta.greetCooldown = Math.max(0, meta.greetCooldown - dt);
      if (meta.farewellTimer > 0) meta.farewellTimer = Math.max(0, meta.farewellTimer - dt);
      if (meta.chatTimer > 0) meta.chatTimer = Math.max(0, meta.chatTimer - dt);

      const dPlayer = Math.hypot(n.x - playerX, n.z - playerZ);
      const isTalkingToPlayer = this.talkingNpcId === n.id && elapsed < this.talkingUntil;
      const isMessenger = messengerNpcId !== null && n.id === messengerNpcId;

      if (isMessenger) {
        const dx = playerX - n.x;
        const dz = playerZ - n.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 3.2) {
          moving = true;
          running = true;
          const spd = 6.2;
          n.x += (dx / dist) * spd * dt;
          n.z += (dz / dist) * spd * dt;
          n.yaw = Math.atan2(dx, dz);
          n.waitTimer = 0;
          meta.state = 'run';
        } else {
          n.yaw = Math.atan2(dx, dz);
          n.waitTimer = 0.5;
          meta.state = 'greet';
        }
      } else if (isTalkingToPlayer) {
        n.yaw = Math.atan2(playerX - n.x, playerZ - n.z);
        meta.state = 'talk';
      } else if (meta.farewellTimer > 0) {
        n.yaw = Math.atan2(playerX - n.x, playerZ - n.z);
        meta.state = 'farewell';
      } else if (dPlayer < 4.0 && dPlayer > 0.6 && n.waitTimer > 0) {
        // React naturally when player approaches nearby standing villager
        n.yaw = Math.atan2(playerX - n.x, playerZ - n.z);
        if (meta.greetCooldown <= 0) {
          meta.state = 'greet';
          meta.greetCooldown = 12;
          n.waitTimer = Math.max(n.waitTimer, 2.0);
        } else if (meta.state !== 'greet') {
          meta.state = 'idle';
        }
      } else if (n.waitTimer > 0) {
        n.waitTimer -= dt;
        if (meta.chatTimer > 0 && meta.chatTargetYaw !== null) {
          n.yaw = meta.chatTargetYaw;
          meta.state = 'talk';
        } else {
          // Occasional friendly villager-to-villager social chat!
          if (dPlayer < 35 && meta.chatTimer <= 0 && n.waitTimer > 1.8) {
            const mateIdx = (i + 1) % this.npcs.length;
            const mate = this.npcs[mateIdx];
            const dm = Math.hypot(mate.x - n.x, mate.z - n.z);
            if (dm < 3.2 && dm > 0.6 && mate.waitTimer > 0) {
              meta.chatTimer = 3.2;
              meta.chatTargetYaw = Math.atan2(mate.x - n.x, mate.z - n.z);
              meta.state = 'talk';
            } else {
              meta.state = this.resolveIdleActivityState(n, timeOfDay);
            }
          } else {
            meta.state = this.resolveIdleActivityState(n, timeOfDay);
          }
        }
        if (n.waitTimer <= 0) this.pickNewTarget(n, meta, timeOfDay, weather);
      } else {
        const goal = meta.midWaypoint ?? { x: n.targetX, z: n.targetZ };
        const dx = goal.x - n.x;
        const dz = goal.z - n.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 2.2) {
          if (meta.midWaypoint) {
            meta.midWaypoint = null;
          } else {
            n.waitTimer = 2.6 + Math.random() * 5.2;
            meta.state = this.resolveIdleActivityState(n, timeOfDay);
          }
        } else {
          moving = true;
          const dashForRain = weather === 'barish';
          const lateStudent = n.role === 'student' && timeOfDay >= 8.2 && timeOfDay < 9.2;
          running = dashForRain || lateStudent;
          const spd = running ? n.speed * 1.48 : n.speed;
          let dirX = dx / dist;
          let dirZ = dz / dist;

          // Vehicle avoidance steering (steer gently around parked/moving BR-56 vehicles!)
          for (let vi = 0; vi < vehicles.length; vi++) {
            const v = vehicles[vi];
            const vr = v.kind === 'tractor' ? 2.6 : v.kind === 'auto' ? 2.1 : 1.5;
            const vdx = n.x - v.x;
            const vdz = n.z - v.z;
            const vd = Math.hypot(vdx, vdz);
            if (vd < vr + 1.2 && vd > 0.05) {
              const push = (vr + 1.2 - vd) / (vr + 1.2);
              dirX += (vdx / vd) * push * 1.4;
              dirZ += (vdz / vd) * push * 1.4;
            }
          }
          const dn = Math.hypot(dirX, dirZ) || 1;
          n.x += (dirX / dn) * spd * dt;
          n.z += (dirZ / dn) * spd * dt;
          n.yaw = Math.atan2(dirX, dirZ);
          meta.state = running ? 'run' : 'walk';

          // Anti-stuck watchdog: re-route cleanly if blocked > 2.4s!
          meta.stuckTimer += dt;
          if (meta.stuckTimer >= 2.4) {
            if (Math.hypot(n.x - meta.lastCheckX, n.z - meta.lastCheckZ) < 0.3) {
              meta.midWaypoint = null;
              this.pickNewTarget(n, meta, timeOfDay, weather);
            }
            meta.lastCheckX = n.x;
            meta.lastCheckZ = n.z;
            meta.stuckTimer = 0;
          }
        }
      }

      // Smooth yaw turning interpolation (prevents abrupt facing snaps!)
      let yDiff = n.yaw - meta.smoothYaw;
      while (yDiff > Math.PI) yDiff -= Math.PI * 2;
      while (yDiff < -Math.PI) yDiff += Math.PI * 2;
      meta.smoothYaw += yDiff * Math.min(1, dt * 8.5);

      // Gentle personal-space NPC-to-NPC separation (checked cheaply against neighbors near index)
      for (let k = 1; k <= 3; k++) {
        const nb = this.npcs[(i + k) % this.npcs.length];
        const ndx = n.x - nb.x;
        const ndz = n.z - nb.z;
        const nd2 = ndx * ndx + ndz * ndz;
        if (nd2 < 0.64 && nd2 > 0.0004) {
          const nd = Math.sqrt(nd2);
          const sep = (0.8 - nd) * 0.28;
          n.x += (ndx / nd) * sep;
          n.z += (ndz / nd) * sep;
        }
      }

      // Steer outside raised Peepal Chabutra
      const cdx = n.x + 10;
      const cdz = n.z - 8;
      const cDist = Math.hypot(cdx, cdz);
      if (cDist < 4.3 && cDist > 0.01) {
        n.x = -10 + (cdx / cDist) * 4.3;
        n.z = 8 + (cdz / cDist) * 4.3;
      }

      // Solid NPC ↔ house/landmark wall collision push-out!
      const nr = 0.42;
      for (let bi = 0; bi < collidersBox.length; bi++) {
        const b = collidersBox[bi];
        if (n.x + nr > b.minX && n.x - nr < b.maxX && n.z + nr > b.minZ && n.z - nr < b.maxZ) {
          const dl = Math.abs(n.x - b.minX);
          const dr = Math.abs(b.maxX - n.x);
          const dtb = Math.abs(n.z - b.minZ);
          const db = Math.abs(b.maxZ - n.z);
          const m = Math.min(dl, dr, dtb, db);
          if (m === dl) n.x = b.minX - nr;
          else if (m === dr) n.x = b.maxX + nr;
          else if (m === dtb) n.z = b.minZ - nr;
          else n.z = b.maxZ + nr;
          if (!isMessenger) {
            meta.midWaypoint = null;
            n.waitTimer = 0.25;
          }
        }
      }

      const swing = moving ? Math.sin(elapsed * (running ? 10.5 : 7.2) * (n.speed / 1.8) + n.phase) * (running ? 0.65 : 0.45) : 0;
      if (dPlayer < 26 || isMessenger || isTalkingToPlayer) {
        closeCandidates.push({
          idx: i,
          dist: isMessenger || isTalkingToPlayer ? -1 : dPlayer,
          moving,
          running,
          swing,
        });
      }
    }

    // Select closest villagers for Tier 0 GLB SkinnedMesh rigs (capped strictly by graphics preset!)
    closeCandidates.sort((a, b) => a.dist - b.dist);
    const chosenHeroes = closeCandidates.slice(0, this.maxHeroRigs);
    const activeHeroIds = new Set<number>();
    const heroIndexSet = new Set<number>();

    for (const ch of chosenHeroes) {
      const n = this.npcs[ch.idx];
      const meta = this.aiMeta[ch.idx];
      const glb = this.acquireGlbForNpc(n, meta);
      if (glb) {
        activeHeroIds.add(n.id);
        heroIndexSet.add(ch.idx);
        glb.root.position.set(n.x, 0, n.z);
        glb.root.rotation.y = meta.smoothYaw;

        const isTalk = (this.talkingNpcId === n.id && elapsed < this.talkingUntil) || meta.state === 'talk';
        let anim: NpcAnimName = 'Idle';
        let ts = 1.0;
        let once = false;
        if (meta.state === 'farewell') {
          anim = 'Farewell';
          once = true;
        } else if (meta.state === 'greet') {
          anim = 'Greet';
          once = true;
        } else if (isTalk) {
          anim = 'Talk';
        } else if (meta.state === 'run') {
          anim = 'Run';
          ts = Math.max(0.85, n.speed / 2.6);
        } else if (meta.state === 'walk') {
          anim = 'Walk';
          ts = Math.max(0.75, n.speed / 2.2);
        } else if (meta.state === 'sit') {
          anim = 'Sit';
        } else if (meta.state === 'work') {
          anim = 'Work';
        } else if (meta.state === 'eat') {
          anim = 'Eat';
        }
        glb.playAnim(anim, 0.22, ts, once);
        // Throttle mid-range animation mixers to alternate frames for Android battery/FPS!
        const shouldTick = ch.dist < 14 || this.animThrottleFlip || ch.dist < 0;
        if (shouldTick) {
          glb.mixer.update(ch.dist < 14 || ch.dist < 0 ? dt : dt * 2);
        }
        glb.setTalkingPulse(this.talkingNpcId === n.id && elapsed < this.talkingUntil, elapsed);
      }
    }

    // Return out-of-range GLB clones back to the reusable pool
    for (const id of Array.from(this.activeGlb.keys())) {
      if (!activeHeroIds.has(id)) {
        this.releaseGlbForNpc(id);
      }
    }

    // Update sculpted anatomical GPU InstancedMesh LOD crowd (Tier 1 near/mid + Tier 2 far throttled!)
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      if (heroIndexSet.has(i)) {
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        this.headMesh.setMatrixAt(i, dummy.matrix);
        this.torsoMesh.setMatrixAt(i, dummy.matrix);
        this.armLMesh.setMatrixAt(i, dummy.matrix);
        this.armRMesh.setMatrixAt(i, dummy.matrix);
        this.legLMesh.setMatrixAt(i, dummy.matrix);
        this.legRMesh.setMatrixAt(i, dummy.matrix);
        this.hatMesh.setMatrixAt(i, dummy.matrix);
        continue;
      }

      const dCam = Math.hypot(n.x - camX, n.z - camZ);
      if (dCam > 155 && !updateFarMatrices) continue;

      const meta = this.aiMeta[i];
      const s = n.scale;
      const moving = meta.state === 'walk' || meta.state === 'run';
      const sitDrop = meta.state === 'sit' ? -0.28 : 0;
      const workLean = meta.state === 'work' ? 0.32 + Math.sin(elapsed * 4.5 + n.phase) * 0.2 : 0;
      const swing = moving ? Math.sin(elapsed * (meta.state === 'run' ? 10.5 : 7.2) * (n.speed / 1.8) + n.phase) * 0.48 : 0;
      const bob = moving ? Math.abs(Math.sin(elapsed * 7.2 * (n.speed / 1.8) + n.phase)) * 0.04 : 0;
      const perpX = Math.cos(meta.smoothYaw) * s;
      const perpZ = -Math.sin(meta.smoothYaw) * s;

      dummy.position.set(n.x, (1.06 + bob + sitDrop) * s, n.z);
      dummy.rotation.set(workLean, meta.smoothYaw, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      this.torsoMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(n.x, (1.58 + bob + sitDrop) * s, n.z);
      dummy.rotation.set(workLean * 0.4, meta.smoothYaw, 0);
      dummy.updateMatrix();
      this.headMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(n.x, (1.62 + bob + sitDrop) * s, n.z);
      dummy.updateMatrix();
      this.hatMesh.setMatrixAt(i, dummy.matrix);

      const talkWave = meta.state === 'talk' ? Math.sin(elapsed * 6 + n.phase) * 0.4 - 0.5 : 0;
      dummy.position.set(n.x + perpX * 0.25, (1.06 + bob + sitDrop) * s, n.z + perpZ * 0.25);
      dummy.rotation.set(workLean - swing * 0.8 + talkWave, meta.smoothYaw, 0);
      dummy.updateMatrix();
      this.armLMesh.setMatrixAt(i, dummy.matrix);

      const waveR = meta.state === 'farewell' ? -2.1 : meta.state === 'greet' ? -1.0 : meta.state === 'eat' ? -1.1 : swing * 0.8;
      dummy.position.set(n.x - perpX * 0.25, (1.06 + bob + sitDrop) * s, n.z - perpZ * 0.25);
      dummy.rotation.set(workLean + waveR, meta.smoothYaw, 0);
      dummy.updateMatrix();
      this.armRMesh.setMatrixAt(i, dummy.matrix);

      const legBend = meta.state === 'sit' ? -1.1 : swing;
      dummy.position.set(n.x + perpX * 0.105, (0.42 + sitDrop * 0.5) * s, n.z + perpZ * 0.105);
      dummy.rotation.set(legBend, meta.smoothYaw, 0);
      dummy.updateMatrix();
      this.legLMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(n.x - perpX * 0.105, (0.42 + sitDrop * 0.5) * s, n.z - perpZ * 0.105);
      dummy.rotation.set(meta.state === 'sit' ? -1.1 : -swing, meta.smoothYaw, 0);
      dummy.updateMatrix();
      this.legRMesh.setMatrixAt(i, dummy.matrix);
    }

    this.headMesh.instanceMatrix.needsUpdate = true;
    this.torsoMesh.instanceMatrix.needsUpdate = true;
    this.armLMesh.instanceMatrix.needsUpdate = true;
    this.armRMesh.instanceMatrix.needsUpdate = true;
    this.legLMesh.instanceMatrix.needsUpdate = true;
    this.legRMesh.instanceMatrix.needsUpdate = true;
    this.hatMesh.instanceMatrix.needsUpdate = true;

    // AGGRESSIVE Badmash & Boss AI (preserved identically!)
    const taunts = [
      'Oye hero! Ruk ja, aaj nahi bachega!',
      'Khalilpura mein hamara raaj chalta hai!',
      'Aa ja, danda dekh mera!',
      'Bhaag mat, muqabla kar!',
    ];
    for (const bm of this.badmashList) {
      const vis = this.badmashRigs.get(bm.id);
      if (!vis) continue;

      if (bm.defeated) {
        const ko = bm.koTimer ?? 0;
        if (ko > 0) {
          bm.koTimer = Math.max(0, ko - dt);
          vis.root.visible = true;
          const fallP = Math.min(1, (1.35 - bm.koTimer) * 2.2);
          vis.rig.root.rotation.x = -fallP * (Math.PI * 0.48);
          vis.root.position.set(bm.x, fallP * 0.16, bm.z);
          vis.hpBg.visible = false;
        } else {
          vis.root.visible = false;
        }
        bm.respawnTimer -= dt;
        if (bm.respawnTimer <= 0) {
          bm.defeated = false;
          bm.koTimer = 0;
          bm.hp = bm.maxHp;
          bm.x = bm.homeX;
          bm.z = bm.homeZ;
          vis.rig.root.rotation.x = 0;
          vis.hpBg.visible = true;
          vis.root.visible = true;
        }
        continue;
      }

      vis.rig.root.rotation.x = 0;
      vis.hpBg.visible = true;
      vis.root.visible = true;
      bm.hitFlash = Math.max(0, bm.hitFlash - dt * 5);
      vis.rig.topMat.color.setHex(bm.hitFlash > 0.1 ? 0xff4444 : bm.isBoss ? 0x7f1d1d : 0x262626);
      bm.tauntCooldown = Math.max(0, bm.tauntCooldown - dt);

      if (bm.staggerTimer > 0) {
        bm.staggerTimer -= dt;
        bm.windupTimer = 0;
        vis.rig.bodyGroup.rotation.x = -0.32;
        vis.rig.armRPivot.rotation.x = -0.2;
      } else {
        vis.rig.bodyGroup.rotation.x = 0;
        const dx = playerX - bm.x;
        const dz = playerZ - bm.z;
        const d = Math.hypot(dx, dz);

        if (d < 15 && bm.tauntCooldown <= 0) {
          bm.tauntCooldown = 9 + Math.random() * 6;
          onBadmashTaunt?.(bm.name, taunts[Math.floor(Math.random() * taunts.length)]);
        }

        if (bm.windupTimer > 0) {
          bm.windupTimer -= dt;
          bm.yaw = Math.atan2(dx, dz);
          vis.rig.armRPivot.rotation.x = -2.75;
          vis.rig.armRPivot.rotation.z = -0.35;
          if (bm.windupTimer <= 0) {
            vis.rig.armRPivot.rotation.x = -0.45;
            vis.rig.bodyGroup.rotation.x = 0.25;
            if (d < 3.4) {
              const ndx = dx / (d || 1);
              const ndz = dz / (d || 1);
              onBadmashAttack?.(bm.damage, bm.name, ndx, ndz);
            }
          }
        } else if (d < 15 && d > 2.3) {
          const chaseSpd = bm.isBoss ? 4.1 : 3.6;
          bm.x += (dx / d) * chaseSpd * dt;
          bm.z += (dz / d) * chaseSpd * dt;
          bm.yaw = Math.atan2(dx, dz);
          const sw = Math.sin(elapsed * 9.5 + bm.phase) * 0.6;
          vis.rig.legLPivot.rotation.x = sw;
          vis.rig.legRPivot.rotation.x = -sw;
          vis.rig.armLPivot.rotation.x = -1.0;
          vis.rig.armRPivot.rotation.x = -1.1;
          vis.rig.armRPivot.rotation.z = 0;
        } else if (d <= 2.55) {
          bm.yaw = Math.atan2(dx, dz);
          bm.attackCooldown -= dt;
          vis.rig.armLPivot.rotation.x = -1.2;
          vis.rig.armRPivot.rotation.x = -1.3;
          if (bm.attackCooldown <= 0) {
            bm.attackCooldown = bm.isBoss ? 1.15 : 1.35;
            bm.windupTimer = 0.34;
          }
        } else {
          const px = bm.homeX + Math.sin(elapsed * 0.8 + bm.phase) * 4.5;
          const pz = bm.homeZ + Math.cos(elapsed * 0.6 + bm.phase) * 3.0;
          const pdx = px - bm.x;
          const pdz = pz - bm.z;
          bm.x += pdx * dt * 1.4;
          bm.z += pdz * dt * 1.4;
          bm.yaw = Math.atan2(pdx, pdz);
          vis.rig.armLPivot.rotation.x = 0;
          vis.rig.armRPivot.rotation.x = -0.35;
        }
      }

      const br = bm.isBoss ? 0.56 : 0.45;
      for (let bi = 0; bi < collidersBox.length; bi++) {
        const b = collidersBox[bi];
        if (bm.x + br > b.minX && bm.x - br < b.maxX && bm.z + br > b.minZ && bm.z - br < b.maxZ) {
          const dl = Math.abs(bm.x - b.minX);
          const dr = Math.abs(b.maxX - bm.x);
          const dtb = Math.abs(bm.z - b.minZ);
          const db = Math.abs(b.maxZ - bm.z);
          const m = Math.min(dl, dr, dtb, db);
          if (m === dl) bm.x = b.minX - br;
          else if (m === dr) bm.x = b.maxX + br;
          else if (m === dtb) bm.z = b.minZ - br;
          else bm.z = b.maxZ + br;
        }
      }

      vis.root.position.set(bm.x, 0, bm.z);
      vis.rig.root.rotation.y = bm.yaw;
      const hpW = bm.isBoss ? 1.19 : 0.9;
      const hpFrac = Math.max(0.01, bm.hp / bm.maxHp);
      vis.hpFill.scale.x = hpFrac;
      vis.hpFill.position.x = -(1 - hpFrac) * (hpW / 2);
      vis.hpBg.lookAt(camX, bm.isBoss ? 2.95 : 2.35, camZ);
      animateBlink(vis.rig, elapsed, bm.phase);
    }
  }

  public hitBadmashInRange(px: number, pz: number, yaw: number, range: number, damage: number, knock: number): { hit: BadmashNPC | null; defeated: boolean } {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    let best: BadmashNPC | null = null;
    let bestD = range;

    for (const bm of this.badmashList) {
      if (bm.defeated) continue;
      const dx = bm.x - px;
      const dz = bm.z - pz;
      const d = Math.hypot(dx, dz);
      if (d <= bestD) {
        const dot = d > 0.1 ? (dx * fx + dz * fz) / d : 1;
        if (dot > -0.25) {
          bestD = d;
          best = bm;
        }
      }
    }

    if (!best) return { hit: null, defeated: false };
    best.hp = Math.max(0, best.hp - damage);
    best.staggerTimer = 0.42;
    best.windupTimer = 0;
    best.hitFlash = 1.0;
    const dx = best.x - px;
    const dz = best.z - pz;
    const d = Math.hypot(dx, dz) || 1;
    best.x += (dx / d) * knock;
    best.z += (dz / d) * knock;

    if (best.hp <= 0) {
      best.defeated = true;
      best.koTimer = 1.35;
      best.respawnTimer = 45;
      return { hit: best, defeated: true };
    }
    return { hit: best, defeated: false };
  }

  public damageBadmashByName(name: string, fromX: number, fromZ: number, damage: number, knock: number): { hit: BadmashNPC | null; defeated: boolean } {
    const bm = this.badmashList.find((b) => !b.defeated && b.name === name);
    if (!bm) return { hit: null, defeated: false };
    bm.hp = Math.max(0, bm.hp - damage);
    bm.staggerTimer = 0.6;
    bm.windupTimer = 0;
    bm.hitFlash = 1.0;
    const dx = bm.x - fromX;
    const dz = bm.z - fromZ;
    const d = Math.hypot(dx, dz) || 1;
    bm.x += (dx / d) * knock;
    bm.z += (dz / d) * knock;
    if (bm.hp <= 0) {
      bm.defeated = true;
      bm.koTimer = 1.35;
      bm.respawnTimer = 45;
      return { hit: bm, defeated: true };
    }
    return { hit: bm, defeated: false };
  }

  public scatterNPCsOnHorn(hx: number, hz: number, radius = 9.0): number {
    let count = 0;
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      const dx = n.x - hx;
      const dz = n.z - hz;
      const d = Math.hypot(dx, dz);
      if (d < radius && d > 0.05) {
        n.targetX = n.x + (dx / d) * 6.5;
        n.targetZ = n.z + (dz / d) * 6.5;
        n.waitTimer = 0;
        this.aiMeta[i].midWaypoint = null;
        count++;
      }
    }
    return count;
  }

  public dodgeNPCNear(px: number, pz: number, radius = 3.2): VillagerNPC | null {
    let panicked: VillagerNPC | null = null;
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      const dx = n.x - px;
      const dz = n.z - pz;
      const d = Math.hypot(dx, dz);
      if (d < radius && d > 0.05) {
        n.targetX = n.x + (dx / d) * 5.2;
        n.targetZ = n.z + (dz / d) * 5.2;
        n.waitTimer = 0;
        this.aiMeta[i].midWaypoint = null;
        if (!panicked) panicked = n;
      }
    }
    return panicked;
  }

  public getNearestNPC(px: number, pz: number, maxDist = 4.6): VillagerNPC | null {
    let best: VillagerNPC | null = null;
    let bestD = maxDist;
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      const d = Math.hypot(n.x - px, n.z - pz);
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    return best;
  }

  public getNearestBadmash(px: number, pz: number, maxDist = 11): { name: string; hp: number; maxHp: number; isBoss?: boolean } | null {
    let best: BadmashNPC | null = null;
    let bestD = maxDist;
    for (const bm of this.badmashList) {
      if (bm.defeated) continue;
      const d = Math.hypot(bm.x - px, bm.z - pz);
      if (d < bestD) {
        bestD = d;
        best = bm;
      }
    }
    return best ? { name: best.name, hp: best.hp, maxHp: best.maxHp, isBoss: best.isBoss } : null;
  }

  public talkTo(npc: VillagerNPC, timeOfDay = 8, weather: WeatherType = 'dhoop'): string {
    const text = pickContextualDialogue(npc, timeOfDay, weather) || (DIALOGUES[npc.role] || DIALOGUES.farmer)[0];
    npc.greeting = text;
    npc.friendship = Math.min(100, npc.friendship + 12);
    npc.waitTimer = 7.0;
    const idx = this.npcs.findIndex((x) => x.id === npc.id);
    if (idx >= 0) this.aiMeta[idx].state = 'talk';
    return text;
  }

  public getFarewellLine(npc: VillagerNPC): string {
    return pickFarewellDialogue(npc);
  }

  public dispose(): void {
    this.disposed = true;
    for (const inst of this.activeGlb.values()) inst.dispose();
    this.activeGlb.clear();
    for (const list of this.freeGlbPool.values()) list.forEach((inst) => inst.dispose());
    this.freeGlbPool.clear();
    [this.headMesh, this.torsoMesh, this.armLMesh, this.armRMesh, this.legLMesh, this.legRMesh, this.hatMesh].forEach((m) => {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    });
    for (const vis of this.badmashRigs.values()) {
      vis.hpBg.geometry.dispose();
      (vis.hpBg.material as THREE.Material).dispose();
      vis.hpFill.geometry.dispose();
      (vis.hpFill.material as THREE.Material).dispose();
    }
  }
}
