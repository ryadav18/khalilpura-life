import * as THREE from 'three';
import { DIALOGUES, POKHAR_CENTER, WORLD_HALF } from './constants';
import type { VillagerNPC, WeatherType } from './types';

/**
 * High-performance crowd system rendering ALL 340 Khalilpura villagers
 * using multi-part InstancedMesh (head, torso, legs, headgear) with real
 * daily schedules (Subah fields/school -> Dopahar bazar/shade -> Shaam mandir/pokhar -> Raat home).
 */
export class NPCSystem {
  public readonly npcs: VillagerNPC[];
  public readonly group = new THREE.Group();
  private headMesh: THREE.InstancedMesh;
  private torsoMesh: THREE.InstancedMesh;
  private legLMesh: THREE.InstancedMesh;
  private legRMesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();

  constructor(seeds: VillagerNPC[]) {
    this.npcs = seeds;
    const count = seeds.length;

    const headGeo = new THREE.SphereGeometry(0.21, 8, 6);
    const headMat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
    this.headMesh = new THREE.InstancedMesh(headGeo, headMat, count);

    const torsoGeo = new THREE.BoxGeometry(0.46, 0.68, 0.28);
    const torsoMat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
    this.torsoMesh = new THREE.InstancedMesh(torsoGeo, torsoMat, count);
    this.torsoMesh.castShadow = false;

    const legGeo = new THREE.BoxGeometry(0.16, 0.66, 0.16);
    const legMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
    this.legLMesh = new THREE.InstancedMesh(legGeo, legMat, count);
    this.legRMesh = new THREE.InstancedMesh(legGeo, legMat, count);

    for (let i = 0; i < count; i++) {
      const n = seeds[i];
      this.headMesh.setColorAt(i, this.tmpColor.setHex(n.skinColor));
      this.torsoMesh.setColorAt(i, this.tmpColor.setHex(n.topColor));
      this.legLMesh.setColorAt(i, this.tmpColor.setHex(n.bottomColor));
      this.legRMesh.setColorAt(i, this.tmpColor.setHex(n.bottomColor));
      this.pickNewTarget(n, 8, 'dhoop');
    }

    this.headMesh.instanceColor!.needsUpdate = true;
    this.torsoMesh.instanceColor!.needsUpdate = true;
    this.legLMesh.instanceColor!.needsUpdate = true;
    this.legRMesh.instanceColor!.needsUpdate = true;

    this.group.add(this.headMesh, this.torsoMesh, this.legLMesh, this.legRMesh);
  }

  private pickNewTarget(n: VillagerNPC, timeOfDay: number, weather: WeatherType): void {
    // At night or heavy monsoon rain, villagers head back towards their home!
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
      // Iconic Bihar village evening gathering: Chowk, Mandir, Pokhar Ghat, Chai Stall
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
      // Roam along Main Pakki Sadak & village galis
      if (Math.random() < 0.55) {
        n.targetX = -115 + Math.random() * 230;
        n.targetZ = (Math.random() - 0.5) * 6;
      } else {
        n.targetX = n.homeX + (Math.random() - 0.5) * 32;
        n.targetZ = n.homeZ + (Math.random() - 0.5) * 32;
      }
      n.activity = 'Gali mein tahal rahe hain';
    }

    // Clamp & steer clear of Pokhar water center
    n.targetX = Math.max(-WORLD_HALF + 20, Math.min(WORLD_HALF - 20, n.targetX));
    n.targetZ = Math.max(-WORLD_HALF + 20, Math.min(WORLD_HALF - 20, n.targetZ));
    const dx = (n.targetX - POKHAR_CENTER.x) / (POKHAR_CENTER.rx + 3);
    const dz = (n.targetZ - POKHAR_CENTER.z) / (POKHAR_CENTER.rz + 3);
    if (dx * dx + dz * dz < 1.0) {
      n.targetX = POKHAR_CENTER.x - POKHAR_CENTER.rx - 5;
    }
  }

  public update(dt: number, elapsed: number, timeOfDay: number, weather: WeatherType): void {
    const dummy = this.dummy;

    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      let moving = false;

      if (n.waitTimer > 0) {
        n.waitTimer -= dt;
        if (n.waitTimer <= 0) {
          this.pickNewTarget(n, timeOfDay, weather);
        }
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

      // Steer NPCs cleanly outside raised Peepal Chabutra edge
      const cdx = n.x - -10;
      const cdz = n.z - 8;
      const cDist = Math.hypot(cdx, cdz);
      if (cDist < 4.25 && cDist > 0.01) {
        n.x = -10 + (cdx / cDist) * 4.25;
        n.z = 8 + (cdz / cDist) * 4.25;
      }

      const s = n.scale;
      const swing = moving ? Math.sin(elapsed * 7.2 * (n.speed / 1.8) + n.phase) * 0.45 : 0;
      const bob = moving ? Math.abs(Math.sin(elapsed * 7.2 * (n.speed / 1.8) + n.phase)) * 0.05 : 0;

      // Torso
      dummy.position.set(n.x, (0.98 + bob) * s, n.z);
      dummy.rotation.set(0, n.yaw, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      this.torsoMesh.setMatrixAt(i, dummy.matrix);

      // Head
      dummy.position.set(n.x, (1.56 + bob) * s, n.z);
      dummy.rotation.set(0, n.yaw, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      this.headMesh.setMatrixAt(i, dummy.matrix);

      // Left Leg
      const perpX = Math.cos(n.yaw) * 0.12 * s;
      const perpZ = -Math.sin(n.yaw) * 0.12 * s;
      dummy.position.set(n.x + perpX, 0.34 * s, n.z + perpZ);
      dummy.rotation.set(swing, n.yaw, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      this.legLMesh.setMatrixAt(i, dummy.matrix);

      // Right Leg
      dummy.position.set(n.x - perpX, 0.34 * s, n.z - perpZ);
      dummy.rotation.set(-swing, n.yaw, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      this.legRMesh.setMatrixAt(i, dummy.matrix);
    }

    this.headMesh.instanceMatrix.needsUpdate = true;
    this.torsoMesh.instanceMatrix.needsUpdate = true;
    this.legLMesh.instanceMatrix.needsUpdate = true;
    this.legRMesh.instanceMatrix.needsUpdate = true;
  }

  public getNearestNPC(px: number, pz: number, maxDist = 4.2): VillagerNPC | null {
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

  public talkTo(npc: VillagerNPC): string {
    const lines = DIALOGUES[npc.role] || DIALOGUES.farmer;
    const text = lines[Math.floor(Math.random() * lines.length)];
    npc.greeting = text;
    npc.friendship = Math.min(100, npc.friendship + 12);
    npc.waitTimer = 6.0;
    return text;
  }
}
