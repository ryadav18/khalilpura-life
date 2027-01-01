import * as THREE from 'three';
import { DIALOGUES, POKHAR_CENTER, WORLD_HALF } from './constants';
import { animateBlink, animateMouthTalk, createHumanoidRig, type HumanoidRig } from './humanoidRig';
import type { BadmashNPC, VillagerNPC, WeatherType } from './types';

/**
 * Upgraded v2.0.0 NPC Crowd & Action Fighters:
 * - 340 villagers rendered via articulated InstancedMesh (head, torso, arms, legs, headgear)
 * - 6 closest villagers upgraded LIVE to sculpted HumanoidRig (blinking eyes, talking mouth, wave!)
 * - 3 Badmash fighters with bandana, HP bar, knockback, and defeat drops!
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

  private heroRigs: HumanoidRig[] = [];
  private heroNpcId: number[] = [];
  private talkingNpcId: number | null = null;
  private talkingUntil = 0;

  private badmashRigs = new Map<string, { rig: HumanoidRig; hpBg: THREE.Mesh; hpFill: THREE.Mesh; root: THREE.Group }>();

  constructor(seeds: VillagerNPC[], badmashSeeds: BadmashNPC[]) {
    this.npcs = seeds;
    this.badmashList = badmashSeeds;
    const count = seeds.length;

    const headGeo = new THREE.SphereGeometry(0.2, 8, 6);
    this.headMesh = new THREE.InstancedMesh(headGeo, new THREE.MeshStandardMaterial({ roughness: 0.78 }), count);

    const torsoGeo = new THREE.CylinderGeometry(0.23, 0.2, 0.64, 8);
    this.torsoMesh = new THREE.InstancedMesh(torsoGeo, new THREE.MeshStandardMaterial({ roughness: 0.85 }), count);

    const armGeo = new THREE.CylinderGeometry(0.06, 0.05, 0.56, 6);
    this.armLMesh = new THREE.InstancedMesh(armGeo, new THREE.MeshStandardMaterial({ roughness: 0.82 }), count);
    this.armRMesh = new THREE.InstancedMesh(armGeo, new THREE.MeshStandardMaterial({ roughness: 0.82 }), count);

    const legGeo = new THREE.CylinderGeometry(0.08, 0.065, 0.66, 6);
    this.legLMesh = new THREE.InstancedMesh(legGeo, new THREE.MeshStandardMaterial({ roughness: 0.9 }), count);
    this.legRMesh = new THREE.InstancedMesh(legGeo, new THREE.MeshStandardMaterial({ roughness: 0.9 }), count);

    const hatGeo = new THREE.SphereGeometry(0.22, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
    this.hatMesh = new THREE.InstancedMesh(hatGeo, new THREE.MeshStandardMaterial({ roughness: 0.88 }), count);

    for (let i = 0; i < count; i++) {
      const n = seeds[i];
      this.headMesh.setColorAt(i, this.tmpColor.setHex(n.skinColor));
      this.torsoMesh.setColorAt(i, this.tmpColor.setHex(n.topColor));
      this.armLMesh.setColorAt(i, this.tmpColor.setHex(n.topColor));
      this.armRMesh.setColorAt(i, this.tmpColor.setHex(n.topColor));
      this.legLMesh.setColorAt(i, this.tmpColor.setHex(n.bottomColor));
      this.legRMesh.setColorAt(i, this.tmpColor.setHex(n.bottomColor));
      this.hatMesh.setColorAt(i, this.tmpColor.setHex(n.gender === 'F' ? n.topColor : 0x1e1917));
      this.pickNewTarget(n, 8, 'dhoop');
    }

    [this.headMesh, this.torsoMesh, this.armLMesh, this.armRMesh, this.legLMesh, this.legRMesh, this.hatMesh].forEach((m) => {
      m.instanceColor!.needsUpdate = true;
      this.group.add(m);
    });

    // Pool of 6 sculpted close-up HumanoidRigs!
    for (let i = 0; i < 6; i++) {
      const r = createHumanoidRig();
      r.root.visible = false;
      this.heroRigs.push(r);
      this.heroNpcId.push(-1);
      this.group.add(r.root);
    }

    // Build Badmash fighters
    for (const bm of this.badmashList) {
      const bRoot = new THREE.Group();
      const rig = createHumanoidRig({
        skin: 0x8a5332,
        top: 0x262626,
        bottom: 0x3b4d63,
        gamcha: 0xb91c1c,
        bandana: true,
      });
      rig.dandaMesh.visible = true;
      bRoot.add(rig.root);

      // Overhead HP bar
      const hpBg = new THREE.Mesh(
        new THREE.PlaneGeometry(0.96, 0.14),
        new THREE.MeshBasicMaterial({ color: 0x1a120d, side: THREE.DoubleSide }),
      );
      hpBg.position.set(0, 2.28, 0);
      const hpFill = new THREE.Mesh(
        new THREE.PlaneGeometry(0.9, 0.09),
        new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide }),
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
  }

  private pickNewTarget(n: VillagerNPC, timeOfDay: number, weather: WeatherType): void {
    if (timeOfDay >= 20.5 || timeOfDay < 5.3 || weather === 'barish') {
      n.targetX = n.homeX + (Math.random() - 0.5) * 4;
      n.targetZ = n.homeZ + (Math.random() - 0.5) * 4;
      n.activity = weather === 'barish' ? 'Barish se bach rahe hain' : 'Ghar pe aaram';
      return;
    }

    if (n.role === 'student' && timeOfDay >= 7 && timeOfDay < 13.5) {
      n.targetX = -24 + (Math.random() - 0.5) * 26;
      n.targetZ = -58 + (Math.random() - 0.5) * 14;
      n.activity = 'School ja rahe hain';
    } else if (n.role === 'farmer' && timeOfDay >= 6 && timeOfDay < 16.5) {
      const east = n.id % 2 === 0;
      n.targetX = (east ? 136 : -148) + (Math.random() - 0.5) * 28;
      n.targetZ = (Math.random() - 0.5) * 90;
      n.activity = 'Kheti mein kaam';
    } else if (n.role === 'shopkeeper') {
      n.targetX = 18 + (Math.random() - 0.5) * 16;
      n.targetZ = 10 + (Math.random() - 0.5) * 12;
      n.activity = 'Dukan / Bazar';
    } else if (timeOfDay >= 16.5 && timeOfDay < 19.8) {
      const spot = n.id % 4;
      if (spot === 0) {
        n.targetX = (Math.random() - 0.5) * 22;
        n.targetZ = (Math.random() - 0.5) * 18;
        n.activity = 'Chowk par chai-charcha';
      } else if (spot === 1) {
        n.targetX = 50 + (Math.random() - 0.5) * 14;
        n.targetZ = -32 + (Math.random() - 0.5) * 18;
        n.activity = 'Pokhar ghat par shaam';
      } else if (spot === 2) {
        n.targetX = 44 + (Math.random() - 0.5) * 12;
        n.targetZ = -22 + (Math.random() - 0.5) * 10;
        n.activity = 'Mandir darshan';
      } else {
        n.targetX = 24 + (Math.random() - 0.5) * 12;
        n.targetZ = -60 + (Math.random() - 0.5) * 10;
        n.activity = 'Masjid / gali mein mulakat';
      }
    } else {
      if (Math.random() < 0.55) {
        n.targetX = -115 + Math.random() * 230;
        n.targetZ = (Math.random() - 0.5) * 6;
      } else {
        n.targetX = n.homeX + (Math.random() - 0.5) * 32;
        n.targetZ = n.homeZ + (Math.random() - 0.5) * 32;
      }
      n.activity = 'Gali mein tahal rahe hain';
    }

    n.targetX = Math.max(-WORLD_HALF + 20, Math.min(WORLD_HALF - 20, n.targetX));
    n.targetZ = Math.max(-WORLD_HALF + 20, Math.min(WORLD_HALF - 20, n.targetZ));
    const dx = (n.targetX - POKHAR_CENTER.x) / (POKHAR_CENTER.rx + 3);
    const dz = (n.targetZ - POKHAR_CENTER.z) / (POKHAR_CENTER.rz + 3);
    if (dx * dx + dz * dz < 1.0) {
      n.targetX = POKHAR_CENTER.x - POKHAR_CENTER.rx - 5;
    }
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
    onBadmashAttack?: (dmg: number, name: string) => void,
  ): void {
    const dummy = this.dummy;
    const closeCandidates: Array<{ idx: number; dist: number; moving: boolean; swing: number }> = [];

    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      let moving = false;

      if (n.waitTimer > 0) {
        n.waitTimer -= dt;
        if (n.waitTimer <= 0) this.pickNewTarget(n, timeOfDay, weather);
      } else {
        const dx = n.targetX - n.x;
        const dz = n.targetZ - n.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 1.4) {
          n.waitTimer = 2.0 + Math.random() * 5.0;
        } else {
          moving = true;
          const spd = weather === 'barish' ? n.speed * 1.35 : n.speed;
          const nx = dx / dist;
          const nz = dz / dist;
          n.x += nx * spd * dt;
          n.z += nz * spd * dt;
          n.yaw = Math.atan2(nx, nz);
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

      const dPlayer = Math.hypot(n.x - playerX, n.z - playerZ);
      const swing = moving ? Math.sin(elapsed * 7.2 * (n.speed / 1.8) + n.phase) * 0.45 : 0;

      if (dPlayer < 16) {
        closeCandidates.push({ idx: i, dist: dPlayer, moving, swing });
      }
    }

    closeCandidates.sort((a, b) => a.dist - b.dist);
    const heroSet = new Set<number>();
    const chosenHeroes = closeCandidates.slice(0, this.heroRigs.length);
    chosenHeroes.forEach((ch) => heroSet.add(ch.idx));

    // Update InstancedMesh crowd (hide slots promoted to close-up HumanoidRig!)
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      if (heroSet.has(i)) {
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

      const s = n.scale;
      const moving = n.waitTimer <= 0;
      const swing = moving ? Math.sin(elapsed * 7.2 * (n.speed / 1.8) + n.phase) * 0.45 : 0;
      const bob = moving ? Math.abs(Math.sin(elapsed * 7.2 * (n.speed / 1.8) + n.phase)) * 0.045 : 0;
      const perpX = Math.cos(n.yaw) * s;
      const perpZ = -Math.sin(n.yaw) * s;

      dummy.position.set(n.x, (1.02 + bob) * s, n.z);
      dummy.rotation.set(0, n.yaw, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      this.torsoMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(n.x, (1.56 + bob) * s, n.z);
      dummy.updateMatrix();
      this.headMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(n.x, (1.6 + bob) * s, n.z);
      dummy.updateMatrix();
      this.hatMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(n.x + perpX * 0.28, (1.04 + bob) * s, n.z + perpZ * 0.28);
      dummy.rotation.set(-swing * 0.85, n.yaw, 0);
      dummy.updateMatrix();
      this.armLMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(n.x - perpX * 0.28, (1.04 + bob) * s, n.z - perpZ * 0.28);
      dummy.rotation.set(swing * 0.85, n.yaw, 0);
      dummy.updateMatrix();
      this.armRMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(n.x + perpX * 0.12, 0.34 * s, n.z + perpZ * 0.12);
      dummy.rotation.set(swing, n.yaw, 0);
      dummy.updateMatrix();
      this.legLMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(n.x - perpX * 0.12, 0.34 * s, n.z - perpZ * 0.12);
      dummy.rotation.set(-swing, n.yaw, 0);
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

    // Update sculpted close-up Hero NPCs (eyes blinking, lip-sync mouth, wave!)
    for (let k = 0; k < this.heroRigs.length; k++) {
      const rig = this.heroRigs[k];
      const slot = chosenHeroes[k];
      if (!slot) {
        rig.root.visible = false;
        continue;
      }
      const n = this.npcs[slot.idx];
      rig.root.visible = true;
      rig.root.position.set(n.x, 0, n.z);
      rig.root.scale.setScalar(n.scale);
      // Look toward player when very close!
      const lookYaw = slot.dist < 5.2 ? Math.atan2(playerX - n.x, playerZ - n.z) : n.yaw;
      rig.root.rotation.y = lookYaw;

      if (this.heroNpcId[k] !== n.id) {
        this.heroNpcId[k] = n.id;
        rig.skinMat.color.setHex(n.skinColor);
        rig.topMat.color.setHex(n.topColor);
        rig.bottomMat.color.setHex(n.bottomColor);
        rig.hairMat.color.setHex(n.role === 'elder' ? 0xd2d6dc : 0x1b1614);
        rig.gamchaMesh.visible = n.gender === 'M' && n.id % 2 === 0;
      }

      const talking = this.talkingNpcId === n.id && elapsed < this.talkingUntil;
      const waving = slot.dist < 4.5 && !slot.moving;
      const sw = slot.swing;

      rig.legLPivot.rotation.x = sw;
      rig.legRPivot.rotation.x = -sw;
      rig.kneeLPivot.rotation.x = sw > 0 ? sw * 0.45 : 0;
      rig.kneeRPivot.rotation.x = -sw > 0 ? -sw * 0.45 : 0;
      rig.armLPivot.rotation.x = waving ? -2.2 : -sw * 0.85;
      rig.armLPivot.rotation.z = waving ? 0.35 + Math.sin(elapsed * 8) * 0.25 : 0;
      rig.armRPivot.rotation.x = sw * 0.85;
      animateBlink(rig, elapsed, n.phase);
      animateMouthTalk(rig, talking, elapsed);
    }

    // Update Badmash fighters (AI roam, chase nearby player, knockback, HP bar!)
    for (const bm of this.badmashList) {
      const vis = this.badmashRigs.get(bm.id);
      if (!vis) continue;

      if (bm.defeated) {
        bm.respawnTimer -= dt;
        vis.root.visible = false;
        if (bm.respawnTimer <= 0) {
          bm.defeated = false;
          bm.hp = bm.maxHp;
          bm.x = bm.homeX;
          bm.z = bm.homeZ;
          vis.root.visible = true;
        }
        continue;
      }

      vis.root.visible = true;
      bm.hitFlash = Math.max(0, bm.hitFlash - dt * 5);
      vis.rig.topMat.color.setHex(bm.hitFlash > 0.1 ? 0xff4444 : 0x262626);

      if (bm.staggerTimer > 0) {
        bm.staggerTimer -= dt;
        vis.rig.bodyGroup.rotation.x = -0.25;
      } else {
        vis.rig.bodyGroup.rotation.x = 0;
        const dx = playerX - bm.x;
        const dz = playerZ - bm.z;
        const d = Math.hypot(dx, dz);
        if (d < 12 && d > 1.9) {
          // Chase player menacingly!
          bm.x += (dx / d) * 3.1 * dt;
          bm.z += (dz / d) * 3.1 * dt;
          bm.yaw = Math.atan2(dx, dz);
          const sw = Math.sin(elapsed * 8.5 + bm.phase) * 0.55;
          vis.rig.legLPivot.rotation.x = sw;
          vis.rig.legRPivot.rotation.x = -sw;
          vis.rig.armLPivot.rotation.x = -0.9;
          vis.rig.armRPivot.rotation.x = -1.1;
        } else if (d <= 2.1) {
          bm.yaw = Math.atan2(dx, dz);
          bm.attackCooldown -= dt;
          if (bm.attackCooldown <= 0) {
            bm.attackCooldown = 1.65;
            vis.rig.armRPivot.rotation.x = -2.2;
            onBadmashAttack?.(8, bm.name);
          }
        } else {
          // Patrol gently near home post
          const px = bm.homeX + Math.sin(elapsed * 0.7 + bm.phase) * 3.5;
          const pz = bm.homeZ + Math.cos(elapsed * 0.5 + bm.phase) * 2.5;
          const pdx = px - bm.x;
          const pdz = pz - bm.z;
          bm.x += pdx * dt * 1.4;
          bm.z += pdz * dt * 1.4;
          bm.yaw = Math.atan2(pdx, pdz);
          vis.rig.armLPivot.rotation.x = 0;
          vis.rig.armRPivot.rotation.x = -0.35;
        }
      }

      vis.root.position.set(bm.x, 0, bm.z);
      vis.rig.root.rotation.y = bm.yaw;
      const hpFrac = Math.max(0.01, bm.hp / bm.maxHp);
      vis.hpFill.scale.x = hpFrac;
      vis.hpFill.position.x = -(1 - hpFrac) * 0.45;
      vis.hpBg.lookAt(camX, 2.28, camZ);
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
        if (dot > -0.15) {
          bestD = d;
          best = bm;
        }
      }
    }

    if (!best) return { hit: null, defeated: false };
    best.hp = Math.max(0, best.hp - damage);
    best.staggerTimer = 0.48;
    best.hitFlash = 1.0;
    const dx = best.x - px;
    const dz = best.z - pz;
    const d = Math.hypot(dx, dz) || 1;
    best.x += (dx / d) * knock;
    best.z += (dz / d) * knock;

    if (best.hp <= 0) {
      best.defeated = true;
      best.respawnTimer = 45;
      return { hit: best, defeated: true };
    }
    return { hit: best, defeated: false };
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

  public getNearestBadmash(px: number, pz: number, maxDist = 9): { name: string; hp: number; maxHp: number } | null {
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
    return best ? { name: best.name, hp: best.hp, maxHp: best.maxHp } : null;
  }

  public talkTo(npc: VillagerNPC): string {
    const lines = DIALOGUES[npc.role] || DIALOGUES.farmer;
    const text = lines[Math.floor(Math.random() * lines.length)];
    npc.greeting = text;
    npc.friendship = Math.min(100, npc.friendship + 12);
    npc.waitTimer = 6.5;
    return text;
  }
}
