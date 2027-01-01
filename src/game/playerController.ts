import * as THREE from 'three';
import { LIFE_STAGE_META, POKHAR_CENTER, WORLD_HALF } from './constants';
import type { LifeStage } from './types';
import type { WorldData } from './worldData';
import { buildBicycleMesh } from './villageBuilder';

export class PlayerController {
  public readonly group = new THREE.Group();
  public x: number;
  public z: number;
  public y = 0;
  public vy = 0;
  public yaw = Math.PI;
  public camYaw = Math.PI;
  public camPitch = 0.34;
  public camDist = 11.5;
  public onGround = true;
  public isMoving = false;
  public onBicycle = false;
  public isBusy = false;

  private head: THREE.Mesh;
  private hair: THREE.Mesh;
  private torso: THREE.Mesh;
  private armL: THREE.Mesh;
  private armR: THREE.Mesh;
  private legL: THREE.Mesh;
  private legR: THREE.Mesh;
  private cane: THREE.Mesh;
  private ridingBike: THREE.Group;
  private skinMat: THREE.MeshStandardMaterial;
  private hairMat: THREE.MeshStandardMaterial;
  private topMat: THREE.MeshStandardMaterial;
  private bottomMat: THREE.MeshStandardMaterial;
  private animPhase = 0;
  private currentStage: LifeStage | null = null;
  private radius = 0.48;

  constructor(startX: number, startZ: number) {
    this.x = startX;
    this.z = startZ;

    this.skinMat = new THREE.MeshStandardMaterial({ color: 0x9c6644, roughness: 0.78 });
    this.hairMat = new THREE.MeshStandardMaterial({ color: 0x1b1715, roughness: 0.9 });
    this.topMat = new THREE.MeshStandardMaterial({ color: 0xd96b27, roughness: 0.8 });
    this.bottomMat = new THREE.MeshStandardMaterial({ color: 0x3b4d63, roughness: 0.85 });

    this.torso = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.74, 0.32), this.topMat);
    this.torso.position.y = 1.05;
    this.torso.castShadow = true;

    this.head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), this.skinMat);
    this.head.position.y = 1.66;
    this.head.castShadow = true;

    this.hair = new THREE.Mesh(new THREE.SphereGeometry(0.255, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56), this.hairMat);
    this.hair.position.y = 1.68;

    const armGeo = new THREE.BoxGeometry(0.16, 0.62, 0.16);
    this.armL = new THREE.Mesh(armGeo, this.topMat);
    this.armL.position.set(0.38, 1.06, 0);
    this.armL.castShadow = true;
    this.armR = new THREE.Mesh(armGeo, this.topMat);
    this.armR.position.set(-0.38, 1.06, 0);
    this.armR.castShadow = true;

    const legGeo = new THREE.BoxGeometry(0.19, 0.68, 0.19);
    this.legL = new THREE.Mesh(legGeo, this.bottomMat);
    this.legL.position.set(0.15, 0.36, 0);
    this.legL.castShadow = true;
    this.legR = new THREE.Mesh(legGeo, this.bottomMat);
    this.legR.position.set(-0.15, 0.36, 0);
    this.legR.castShadow = true;

    // Walking cane for Budhapa (old age)
    this.cane = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.03, 0.95, 6),
      new THREE.MeshStandardMaterial({ color: '#5c3c24', roughness: 0.8 }),
    );
    this.cane.position.set(-0.46, 0.48, 0.2);
    this.cane.visible = false;

    this.ridingBike = buildBicycleMesh();
    this.ridingBike.visible = false;

    this.group.add(this.torso, this.head, this.hair, this.armL, this.armR, this.legL, this.legR, this.cane, this.ridingBike);
    this.group.position.set(this.x, this.y, this.z);
    this.applyStage('jawani');
  }

  public applyStage(stage: LifeStage): void {
    if (this.currentStage === stage) return;
    this.currentStage = stage;
    const meta = LIFE_STAGE_META[stage];
    this.group.scale.setScalar(meta.heightScale);
    if (stage === 'bachpan') {
      this.hairMat.color.setHex(0x1a1513);
      this.topMat.color.setHex(0x3a86b8); // village school shirt
      this.bottomMat.color.setHex(0x2f3c4f);
      this.cane.visible = false;
    } else if (stage === 'jawani') {
      this.hairMat.color.setHex(0x181312);
      this.topMat.color.setHex(0xe06a24); // warm terracotta-saffron kurta
      this.bottomMat.color.setHex(0x30475e);
      this.cane.visible = false;
    } else if (stage === 'grihastha') {
      this.hairMat.color.setHex(0x26211e);
      this.topMat.color.setHex(0xf2e8cf); // crisp cream kurta
      this.bottomMat.color.setHex(0x4b5563);
      this.cane.visible = false;
    } else {
      this.hairMat.color.setHex(0xc9ced4); // silver-grey elder hair!
      this.topMat.color.setHex(0xf5f0e1);
      this.bottomMat.color.setHex(0xe2d8c5); // classic dhoti tone
      this.cane.visible = true;
    }
  }

  public jump(): void {
    if (this.onGround && !this.isBusy && !this.onBicycle) {
      this.vy = 6.8;
      this.onGround = false;
    }
  }

  public update(
    dt: number,
    inputX: number, // -1..1 screen right
    inputY: number, // -1..1 screen forward (positive = forward)
    sprinting: boolean,
    stage: LifeStage,
    world: WorldData,
    camera: THREE.PerspectiveCamera,
    camFollow: boolean,
  ): void {
    this.applyStage(stage);
    this.ridingBike.visible = this.onBicycle;
    this.cane.visible = stage === 'budhapa' && !this.onBicycle;

    const meta = LIFE_STAGE_META[stage];
    const mag = Math.hypot(inputX, inputY);
    this.isMoving = mag > 0.08 && !this.isBusy;

    if (this.isMoving) {
      // Camera-relative movement direction
      const fwdX = -Math.sin(this.camYaw);
      const fwdZ = -Math.cos(this.camYaw);
      const rightX = Math.cos(this.camYaw);
      const rightZ = -Math.sin(this.camYaw);

      const moveX = rightX * inputX + fwdX * inputY;
      const moveZ = rightZ * inputX + fwdZ * inputY;
      const norm = Math.hypot(moveX, moveZ) || 1;
      const dirX = moveX / norm;
      const dirZ = moveZ / norm;

      const baseSpeed = this.onBicycle ? 12.6 : sprinting || mag > 0.88 ? 8.2 : 5.1;
      const spd = baseSpeed * (this.onBicycle ? Math.max(0.85, meta.speedMult) : meta.speedMult) * Math.min(1, mag);

      const nextX = this.x + dirX * spd * dt;
      const nextZ = this.z + dirZ * spd * dt;
      const resolved = this.resolveCollisions(nextX, nextZ, world);
      this.x = resolved.x;
      this.z = resolved.z;

      const targetYaw = Math.atan2(dirX, dirZ);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, dt * 12);

      // Gentle camera follow alignment when running forward
      if (camFollow && Math.abs(inputX) > 0.35 && inputY > 0.25) {
        this.camYaw -= inputX * dt * 1.15;
      }

      this.animPhase += dt * (this.onBicycle ? 10 : spd * 1.85);
    }

    // Gravity & jump arc
    if (!this.onGround) {
      this.vy -= 18 * dt;
      this.y += this.vy * dt;
      if (this.y <= 0) {
        this.y = 0;
        this.vy = 0;
        this.onGround = true;
      }
    }

    // Character animation
    if (this.onBicycle) {
      this.torso.position.y = 1.32;
      this.torso.rotation.x = 0.22;
      this.head.position.set(0, 1.9, 0.12);
      this.hair.position.set(0, 1.92, 0.12);
      this.armL.position.set(0.32, 1.3, 0.28);
      this.armR.position.set(-0.32, 1.3, 0.28);
      this.armL.rotation.x = -0.9;
      this.armR.rotation.x = -0.9;
      this.legL.position.set(0.15, 0.72 + Math.sin(this.animPhase) * 0.12, -0.05);
      this.legR.position.set(-0.15, 0.72 - Math.sin(this.animPhase) * 0.12, -0.05);
      this.legL.rotation.x = Math.cos(this.animPhase) * 0.35;
      this.legR.rotation.x = -Math.cos(this.animPhase) * 0.35;
    } else {
      const swing = this.isMoving ? Math.sin(this.animPhase) * 0.58 : 0;
      const bob = this.isMoving ? Math.abs(Math.sin(this.animPhase)) * 0.065 : Math.sin(performance.now() * 0.0025) * 0.015;
      const hunch = stage === 'budhapa' ? 0.12 : 0;
      this.torso.position.y = 1.05 + bob;
      this.torso.rotation.x = hunch;
      this.head.position.set(0, 1.66 + bob, hunch * 0.45);
      this.hair.position.set(0, 1.68 + bob, hunch * 0.45);
      this.armL.position.set(0.38, 1.06 + bob, 0);
      this.armR.position.set(-0.38, 1.06 + bob, 0);
      this.armL.rotation.x = -swing;
      this.armR.rotation.x = stage === 'budhapa' ? -0.35 : swing;
      this.legL.position.set(0.15, 0.36, 0);
      this.legR.position.set(-0.15, 0.36, 0);
      this.legL.rotation.x = swing;
      this.legR.rotation.x = -swing;
    }

    this.group.position.set(this.x, this.y, this.z);
    this.group.rotation.y = this.yaw;

    // Smooth third-person orbit camera
    const targetLook = new THREE.Vector3(this.x, this.y + (this.onBicycle ? 1.85 : 1.55), this.z);
    const camX = targetLook.x + Math.sin(this.camYaw) * Math.cos(this.camPitch) * this.camDist;
    const camY = Math.max(1.25, targetLook.y + Math.sin(this.camPitch) * this.camDist);
    const camZ = targetLook.z + Math.cos(this.camYaw) * Math.cos(this.camPitch) * this.camDist;

    camera.position.lerp(new THREE.Vector3(camX, camY, camZ), Math.min(1, dt * 10));
    camera.lookAt(targetLook);
  }

  private resolveCollisions(nx: number, nz: number, world: WorldData): { x: number; z: number } {
    let x = Math.max(-WORLD_HALF + 8, Math.min(WORLD_HALF - 8, nx));
    let z = Math.max(-WORLD_HALF + 8, Math.min(WORLD_HALF - 8, nz));
    const r = this.radius;

    // Solid AABB push-out against all 108 houses & landmarks
    for (const b of world.collidersBox) {
      const closestX = Math.max(b.minX, Math.min(x, b.maxX));
      const closestZ = Math.max(b.minZ, Math.min(z, b.maxZ));
      const dx = x - closestX;
      const dz = z - closestZ;
      const d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 > 0.00001) {
          const d = Math.sqrt(d2);
          x += (dx / d) * (r - d);
          z += (dz / d) * (r - d);
        } else {
          // Inside box fallback: eject along shortest axis
          const dl = Math.abs(x - b.minX);
          const dr = Math.abs(b.maxX - x);
          const dt = Math.abs(z - b.minZ);
          const db = Math.abs(b.maxZ - z);
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) x = b.minX - r;
          else if (m === dr) x = b.maxX + r;
          else if (m === dt) z = b.minZ - r;
          else z = b.maxZ + r;
        }
      }
    }

    // Circle colliders (trees, poles, handpumps)
    for (const c of world.collidersCircle) {
      const minD = r + c.r;
      const dx = x - c.x;
      const dz = z - c.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD && d2 > 0.00001) {
        const d = Math.sqrt(d2);
        x += (dx / d) * (minD - d);
        z += (dz / d) * (minD - d);
      }
    }

    // Prevent walking deep into Khalilpura Pokhar (allow wading along shallow ghat edge!)
    const pdx = (x - POKHAR_CENTER.x) / (POKHAR_CENTER.rx - 2.6);
    const pdz = (z - POKHAR_CENTER.z) / (POKHAR_CENTER.rz - 2.6);
    const pNorm = pdx * pdx + pdz * pdz;
    if (pNorm < 1.0 && pNorm > 0.0001) {
      const k = 1.0 / Math.sqrt(pNorm);
      x = POKHAR_CENTER.x + pdx * k * (POKHAR_CENTER.rx - 2.6);
      z = POKHAR_CENTER.z + pdz * k * (POKHAR_CENTER.rz - 2.6);
    }

    return { x, z };
  }
}
