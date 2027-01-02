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
  private maxHeroRigs = 6;
  private talkingNpcId: number | null = null;
  private talkingUntil = 0;

  private badmashRigs = new Map<string, { rig: HumanoidRig; hpBg: THREE.Mesh; hpFill: THREE.Mesh; root: THREE.Group }>();

  public setHeroRigCap(cap: number): void {
    this.maxHeroRigs = Math.max(1, Math.min(this.heroRigs.length, cap));
  }

  public getNPCById(id: number): VillagerNPC | null {
    return this.npcs.find((n) => n.id === id) || null;
  }

  constructor(seeds: VillagerNPC[], badmashSeeds: BadmashNPC[]) {
    this.npcs = seeds;
    this.badmashList = badmashSeeds;
    const count = seeds.length;

    const headGeo = new THREE.SphereGeometry(0.2, 8, 6);
    this.headMesh = new THREE.InstancedMesh(headGeo, new THREE.MeshStandardMaterial({ roughness: 0.78 }), count);

    const torsoGeo = new THREE.CylinderGeometry(0.23, 0.21, 0.72, 8);
    this.torsoMesh = new THREE.InstancedMesh(torsoGeo, new THREE.MeshStandardMaterial({ roughness: 0.85 }), count);

    const armGeo = new THREE.CylinderGeometry(0.06, 0.05, 0.56, 6);
    this.armLMesh = new THREE.InstancedMesh(armGeo, new THREE.MeshStandardMaterial({ roughness: 0.82 }), count);
    this.armRMesh = new THREE.InstancedMesh(armGeo, new THREE.MeshStandardMaterial({ roughness: 0.82 }), count);

    const legGeo = new THREE.CylinderGeometry(0.088, 0.068, 0.82, 6);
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

      // Overhead HP bar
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
  }

  private pickNewTarget(n: VillagerNPC, timeOfDay: number, weather: WeatherType): void {
    if (timeOfDay >= 20.5 || timeOfDay < 5.3 || weather === 'barish') {
      n.targetX = n.homeX + (Math.random() - 0.5) * 6;
      n.targetZ = n.homeZ + (Math.random() - 0.5) * 6;
      n.activity = weather === 'barish' ? 'Barish se bach rahe hain' : 'Ghar pe aaram';
      return;
    }

    if (n.role === 'student' && timeOfDay >= 7 && timeOfDay < 13.5) {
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
  ): void {
    const dummy = this.dummy;
    const closeCandidates: Array<{ idx: number; dist: number; moving: boolean; swing: number }> = [];

    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      let moving = false;

      if (messengerNpcId !== null && n.id === messengerNpcId) {
        // Messenger villager runs straight to the player waving for help!
        const dx = playerX - n.x;
        const dz = playerZ - n.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 3.2) {
          moving = true;
          const spd = 6.2;
          n.x += (dx / dist) * spd * dt;
          n.z += (dz / dist) * spd * dt;
          n.yaw = Math.atan2(dx, dz);
          n.waitTimer = 0;
        } else {
          n.yaw = Math.atan2(dx, dz);
          n.waitTimer = 0.5;
        }
      } else if (n.waitTimer > 0) {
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
          n.waitTimer = 0.35;
        }
      }

      const dPlayer = Math.hypot(n.x - playerX, n.z - playerZ);
      const swing = moving ? Math.sin(elapsed * 7.2 * (n.speed / 1.8) + n.phase) * 0.45 : 0;

      if (dPlayer < 22 || (messengerNpcId !== null && n.id === messengerNpcId)) {
        closeCandidates.push({ idx: i, dist: n.id === messengerNpcId ? -1 : dPlayer, moving, swing });
      }
    }

    closeCandidates.sort((a, b) => a.dist - b.dist);
    const heroSet = new Set<number>();
    const chosenHeroes = closeCandidates.slice(0, this.maxHeroRigs);
    chosenHeroes.forEach((ch) => heroSet.add(ch.idx));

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

      dummy.position.set(n.x + perpX * 0.12, 0.40 * s, n.z + perpZ * 0.12);
      dummy.rotation.set(swing, n.yaw, 0);
      dummy.updateMatrix();
      this.legLMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(n.x - perpX * 0.12, 0.40 * s, n.z - perpZ * 0.12);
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

    // Close-up sculpted Hero NPCs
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
      const isMessenger = messengerNpcId !== null && n.id === messengerNpcId;
      const waving = isMessenger || (slot.dist < 4.5 && !slot.moving);
      const sw = slot.swing;

      rig.legLPivot.rotation.x = sw;
      rig.legRPivot.rotation.x = -sw;
      rig.kneeLPivot.rotation.x = sw > 0 ? sw * 0.45 : 0;
      rig.kneeRPivot.rotation.x = -sw > 0 ? -sw * 0.45 : 0;
      rig.armLPivot.rotation.x = waving ? -2.35 : -sw * 0.85;
      rig.armLPivot.rotation.z = waving ? 0.35 + Math.sin(elapsed * 12) * 0.3 : 0;
      rig.armRPivot.rotation.x = isMessenger ? -2.35 : sw * 0.85;
      rig.armRPivot.rotation.z = isMessenger ? -0.35 - Math.sin(elapsed * 12) * 0.3 : 0;
      animateBlink(rig, elapsed, n.phase);
      animateMouthTalk(rig, talking || isMessenger, elapsed);
    }

    // AGGRESSIVE Badmash & Boss AI (they spot, taunt, chase, WIND UP, LUNGE & HIT BACK!)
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
        // Smooth ragdoll-style backward KO fall before disappearing!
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
          // Visible overhead swing wind-up before hitting!
          bm.windupTimer -= dt;
          bm.yaw = Math.atan2(dx, dz);
          vis.rig.armRPivot.rotation.x = -2.75;
          vis.rig.armRPivot.rotation.z = -0.35;
          if (bm.windupTimer <= 0) {
            // Execute lunge strike!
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
            bm.windupTimer = 0.34; // clear readable telegraph so player can Block or Counter!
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

      // Solid Badmash ↔ building wall collision push-out!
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
    for (const n of this.npcs) {
      const dx = n.x - hx;
      const dz = n.z - hz;
      const d = Math.hypot(dx, dz);
      if (d < radius && d > 0.05) {
        n.targetX = n.x + (dx / d) * 6.5;
        n.targetZ = n.z + (dz / d) * 6.5;
        n.waitTimer = 0;
        count++;
      }
    }
    return count;
  }

  public dodgeNPCNear(px: number, pz: number, radius = 3.2): VillagerNPC | null {
    let panicked: VillagerNPC | null = null;
    for (const n of this.npcs) {
      const dx = n.x - px;
      const dz = n.z - pz;
      const d = Math.hypot(dx, dz);
      if (d < radius && d > 0.05) {
        // Side-step away sharply
        n.targetX = n.x + (dx / d) * 5.2;
        n.targetZ = n.z + (dz / d) * 5.2;
        n.waitTimer = 0;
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

  public talkTo(npc: VillagerNPC): string {
    const lines = DIALOGUES[npc.role] || DIALOGUES.farmer;
    const text = lines[Math.floor(Math.random() * lines.length)];
    npc.greeting = text;
    npc.friendship = Math.min(100, npc.friendship + 12);
    npc.waitTimer = 6.5;
    return text;
  }
}
