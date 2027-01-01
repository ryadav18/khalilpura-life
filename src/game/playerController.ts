import * as THREE from 'three';
import { LIFE_STAGE_META, POKHAR_CENTER, WORLD_HALF } from './constants';
import { animateBlink, animateMouthTalk, createHumanoidRig, type HumanoidRig } from './humanoidRig';
import type { LifeStage, VehicleDef } from './types';
import type { WorldData } from './worldData';

export class PlayerController {
  public readonly group = new THREE.Group();
  public readonly rig: HumanoidRig;
  public x: number;
  public z: number;
  public y = 0;
  public vy = 0;
  public yaw = Math.PI;
  public camYaw = Math.PI;
  public camPitch = 0.34;
  public camDist = 11.2;
  public onGround = true;
  public isMoving = false;
  public isBusy = false;
  public activeVehicle: VehicleDef | null = null;
  public dandaEquipped = false;
  public talking = false;

  // Combat & camera feel
  private attackKind: 'none' | 'punch' | 'danda' = 'none';
  private attackTimer = 0;
  private attackDuration = 0.28;
  private comboStep = 0;
  public camShake = 0;
  private manualCamCooldown = 0;
  private animPhase = 0;
  private currentStage: LifeStage | null = null;
  private radius = 0.48;

  constructor(startX: number, startZ: number) {
    this.x = startX;
    this.z = startZ;

    this.rig = createHumanoidRig({
      skin: 0x9e6744,
      top: 0xe06a24,
      bottom: 0x2f435a,
      gamcha: 0xd93829,
    });
    this.group.add(this.rig.root);
    this.group.position.set(this.x, this.y, this.z);
    this.applyStage('jawani');
  }

  public applyStage(stage: LifeStage): void {
    if (this.currentStage === stage) return;
    this.currentStage = stage;
    const meta = LIFE_STAGE_META[stage];
    this.rig.root.scale.setScalar(meta.heightScale);
    if (stage === 'bachpan') {
      this.rig.hairMat.color.setHex(0x1a1513);
      this.rig.topMat.color.setHex(0x3a86b8);
      this.rig.bottomMat.color.setHex(0x2f3c4f);
      this.rig.gamchaMesh.visible = false;
    } else if (stage === 'jawani') {
      this.rig.hairMat.color.setHex(0x181312);
      this.rig.topMat.color.setHex(0xe06a24);
      this.rig.bottomMat.color.setHex(0x30475e);
      this.rig.gamchaMesh.visible = true;
    } else if (stage === 'grihastha') {
      this.rig.hairMat.color.setHex(0x26211e);
      this.rig.topMat.color.setHex(0xf2e8cf);
      this.rig.bottomMat.color.setHex(0x4b5563);
      this.rig.gamchaMesh.visible = true;
    } else {
      this.rig.hairMat.color.setHex(0xc9ced4);
      this.rig.topMat.color.setHex(0xf5f0e1);
      this.rig.bottomMat.color.setHex(0xe2d8c5);
      this.rig.gamchaMesh.visible = true;
    }
  }

  public markManualCamera(): void {
    this.manualCamCooldown = 1.6;
  }

  public jump(): void {
    if (this.onGround && !this.isBusy && !this.activeVehicle) {
      this.vy = 6.9;
      this.onGround = false;
    }
  }

  public startAttack(kind: 'punch' | 'danda'): void {
    this.attackKind = kind;
    this.attackDuration = kind === 'danda' ? 0.36 : 0.24;
    this.attackTimer = this.attackDuration;
    this.comboStep = (this.comboStep + 1) % 3;
    if (kind === 'danda') this.dandaEquipped = true;
  }

  public update(
    dt: number,
    elapsed: number,
    inputX: number,
    inputY: number,
    sprinting: boolean,
    stage: LifeStage,
    world: WorldData,
    camera: THREE.PerspectiveCamera,
    inInterior: boolean,
    doorOpen: boolean,
    vehicleMeshes: Map<string, THREE.Group>,
  ): void {
    this.applyStage(stage);
    this.manualCamCooldown = Math.max(0, this.manualCamCooldown - dt);
    this.camShake = Math.max(0, this.camShake - dt * 2.8);

    const meta = LIFE_STAGE_META[stage];
    const mag = Math.hypot(inputX, inputY);
    this.isMoving = mag > 0.08 && !this.isBusy;

    let speedNorm = 0;

    if (this.activeVehicle && !this.isBusy) {
      // VEHICLE DRIVING PHYSICS (acceleration, coasting drag, braking, lean-into-turns!)
      const v = this.activeVehicle;
      const throttle = Math.abs(inputY) > 0.06 ? inputY : 0;
      const steer = Math.abs(inputX) > 0.06 ? inputX : 0;

      if (throttle > 0) {
        v.speed += v.accel * throttle * dt;
      } else if (throttle < 0) {
        v.speed += (v.speed > 0.5 ? v.accel * 1.9 : v.accel * 0.6) * throttle * dt;
      } else {
        // Rolling resistance drag
        v.speed *= Math.max(0, 1 - dt * 2.4);
        if (Math.abs(v.speed) < 0.08) v.speed = 0;
      }
      v.speed = THREE.MathUtils.clamp(v.speed, -v.maxSpeed * 0.35, v.maxSpeed);

      if (Math.abs(v.speed) > 0.25) {
        const dirSign = v.speed >= 0 ? 1 : -1;
        v.yaw -= steer * v.turnRate * dirSign * Math.min(1, Math.abs(v.speed) / 4.5) * dt;
      }

      const vx = Math.sin(v.yaw) * v.speed * dt;
      const vz = Math.cos(v.yaw) * v.speed * dt;
      const next = this.resolveCollisions(v.x + vx, v.z + vz, world, doorOpen, v.kind === 'tractor' ? 1.25 : 0.85);
      if (Math.hypot(next.x - (v.x + vx), next.z - (v.z + vz)) > 0.04) {
        v.speed *= 0.35; // gentle bump slow-down
      }
      v.x = next.x;
      v.z = next.z;
      this.x = v.x;
      this.z = v.z;
      this.yaw = v.yaw;
      speedNorm = Math.abs(v.speed) / v.maxSpeed;
      this.isMoving = Math.abs(v.speed) > 0.3;

      // Update vehicle 3D transform + lean + suspension bump + wheel spin!
      const vm = vehicleMeshes.get(v.id);
      if (vm) {
        const onRoad = world.isOnRoad(v.x, v.z);
        const bump = this.isMoving ? Math.sin(elapsed * 22) * (onRoad === 'pakki' ? 0.01 : onRoad === 'gali' ? 0.032 : 0.048) * speedNorm : 0;
        vm.position.set(v.x, bump, v.z);
        vm.rotation.y = v.yaw;
        // Lean cycle & motorcycle cleanly into turns!
        const leanTarget = v.kind === 'cycle' || v.kind === 'bike' ? -steer * 0.22 * speedNorm : 0;
        vm.rotation.z = THREE.MathUtils.lerp(vm.rotation.z, leanTarget, Math.min(1, dt * 8));
        vm.children.forEach((ch) => {
          if (ch.name === 'wheel_f' || ch.name === 'wheel_r') {
            ch.rotation.x += v.speed * dt * 2.2;
          }
        });
      }

      // Smooth chase camera follows vehicle!
      if (this.manualCamCooldown <= 0 && Math.abs(v.speed) > 0.8) {
        const desiredCam = v.yaw + Math.PI;
        let diff = desiredCam - this.camYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.camYaw += diff * Math.min(1, dt * 3.8);
      }

      // Seated driver pose
      this.rig.bodyGroup.position.y = v.kind === 'tractor' ? 1.55 : v.kind === 'auto' ? 1.05 : 1.08;
      this.rig.bodyGroup.rotation.x = v.kind === 'bike' ? 0.25 : 0.08;
      this.rig.legLPivot.rotation.x = -1.1;
      this.rig.legRPivot.rotation.x = -1.1;
      this.rig.kneeLPivot.rotation.x = 1.1;
      this.rig.kneeRPivot.rotation.x = 1.1;
      this.rig.armLPivot.rotation.x = -0.95;
      this.rig.armRPivot.rotation.x = -0.95;
      this.rig.dandaMesh.visible = false;
      this.rig.caneMesh.visible = false;
    } else {
      // ON-FOOT MOVEMENT
      if (this.isMoving) {
        const fwdX = -Math.sin(this.camYaw);
        const fwdZ = -Math.cos(this.camYaw);
        const rightX = Math.cos(this.camYaw);
        const rightZ = -Math.sin(this.camYaw);

        const moveX = rightX * inputX + fwdX * inputY;
        const moveZ = rightZ * inputX + fwdZ * inputY;
        const norm = Math.hypot(moveX, moveZ) || 1;
        const dirX = moveX / norm;
        const dirZ = moveZ / norm;

        const baseSpeed = sprinting || mag > 0.88 ? 8.3 : 5.1;
        const spd = baseSpeed * meta.speedMult * Math.min(1, mag);

        const resolved = this.resolveCollisions(this.x + dirX * spd * dt, this.z + dirZ * spd * dt, world, doorOpen, this.radius);
        this.x = resolved.x;
        this.z = resolved.z;

        const targetYaw = Math.atan2(dirX, dirZ);
        let diff = targetYaw - this.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.yaw += diff * Math.min(1, dt * 13);

        // Auto chase camera follows gently behind player when running forward!
        if (this.manualCamCooldown <= 0 && Math.abs(inputX) > 0.25 && inputY > 0.15) {
          this.camYaw -= inputX * dt * 1.45;
        }
        this.animPhase += dt * spd * 1.95;
      }

      // Gravity & jump
      if (!this.onGround) {
        this.vy -= 18 * dt;
        this.y += this.vy * dt;
        if (this.y <= 0) {
          this.y = 0;
          this.vy = 0;
          this.onGround = true;
        }
      }

      // Sculpted Humonoid Walk + Combat Animations!
      const sw = this.isMoving ? Math.sin(this.animPhase) * 0.62 : 0;
      const bob = this.isMoving ? Math.abs(Math.sin(this.animPhase)) * 0.06 : Math.sin(elapsed * 2.5) * 0.012;
      const hunch = stage === 'budhapa' ? 0.14 : 0;
      this.rig.bodyGroup.position.y = 0.88 + bob;
      this.rig.bodyGroup.rotation.x = this.isMoving ? (sprinting ? 0.14 : 0.06) + hunch : hunch;
      this.rig.bodyGroup.rotation.y = 0;

      this.rig.legLPivot.rotation.x = sw;
      this.rig.legRPivot.rotation.x = -sw;
      this.rig.kneeLPivot.rotation.x = sw > 0 ? sw * 0.55 : 0;
      this.rig.kneeRPivot.rotation.x = -sw > 0 ? -sw * 0.55 : 0;

      this.rig.dandaMesh.visible = this.dandaEquipped;
      this.rig.caneMesh.visible = stage === 'budhapa' && !this.dandaEquipped;

      if (this.attackTimer > 0) {
        this.attackTimer -= dt;
        const p = 1 - Math.max(0, this.attackTimer / this.attackDuration);
        const snap = Math.sin(p * Math.PI);
        if (this.attackKind === 'punch') {
          const isLeft = this.comboStep === 1;
          this.rig.bodyGroup.rotation.y = (isLeft ? -0.35 : 0.35) * snap;
          if (isLeft) {
            this.rig.armLPivot.rotation.x = -1.65 * snap;
            this.rig.armRPivot.rotation.x = -0.35;
          } else {
            this.rig.armRPivot.rotation.x = -1.65 * snap;
            this.rig.armLPivot.rotation.x = -0.35;
          }
        } else {
          // Wide Bamboo Danda sweep!
          this.rig.bodyGroup.rotation.y = (p - 0.5) * 1.4;
          this.rig.armRPivot.rotation.x = -1.35;
          this.rig.armRPivot.rotation.z = -(p - 0.5) * 1.9;
        }
      } else {
        this.attackKind = 'none';
        this.rig.armRPivot.rotation.z = 0;
        this.rig.armLPivot.rotation.x = stage === 'budhapa' && !this.dandaEquipped ? -0.3 : -sw * 0.85;
        this.rig.armRPivot.rotation.x = this.dandaEquipped ? -0.52 : sw * 0.85;
      }
    }

    animateBlink(this.rig, elapsed, 0.5);
    animateMouthTalk(this.rig, this.talking, elapsed);

    this.group.position.set(this.x, this.y, this.z);
    this.group.rotation.y = this.yaw;

    // Smart dynamic FOV kick when speeding on motorcycle/auto/tractor!
    const targetFov = this.activeVehicle ? 58 + speedNorm * 10 : inInterior ? 54 : 58;
    if (Math.abs(camera.fov - targetFov) > 0.1) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 6));
      camera.updateProjectionMatrix();
    }

    // Dynamic chase camera distance & interior cutaway elevation
    const useDist = inInterior ? 9.0 : this.activeVehicle ? this.camDist + 2.4 : this.camDist;
    const usePitch = inInterior ? 0.68 : this.camPitch;
    const targetLook = new THREE.Vector3(this.x, this.y + (this.activeVehicle ? 1.8 : 1.48), this.z);
    const shakeX = (Math.random() - 0.5) * this.camShake * 0.55;
    const shakeY = (Math.random() - 0.5) * this.camShake * 0.45;

    const camX = targetLook.x + Math.sin(this.camYaw) * Math.cos(usePitch) * useDist + shakeX;
    const camY = Math.max(1.25, targetLook.y + Math.sin(usePitch) * useDist + shakeY);
    const camZ = targetLook.z + Math.cos(this.camYaw) * Math.cos(usePitch) * useDist;

    camera.position.lerp(new THREE.Vector3(camX, camY, camZ), Math.min(1, dt * 9));
    camera.lookAt(targetLook);
  }

  private resolveCollisions(nx: number, nz: number, world: WorldData, doorOpen: boolean, rad: number): { x: number; z: number } {
    let x = Math.max(-WORLD_HALF + 8, Math.min(WORLD_HALF - 8, nx));
    let z = Math.max(-WORLD_HALF + 8, Math.min(WORLD_HALF - 8, nz));

    for (const b of world.collidersBox) {
      if (b.kind === 'door' && doorOpen) continue; // Walk RIGHT THROUGH open door!
      const closestX = Math.max(b.minX, Math.min(x, b.maxX));
      const closestZ = Math.max(b.minZ, Math.min(z, b.maxZ));
      const dx = x - closestX;
      const dz = z - closestZ;
      const d2 = dx * dx + dz * dz;
      if (d2 < rad * rad) {
        if (d2 > 0.00001) {
          const d = Math.sqrt(d2);
          x += (dx / d) * (rad - d);
          z += (dz / d) * (rad - d);
        } else {
          const dl = Math.abs(x - b.minX);
          const dr = Math.abs(b.maxX - x);
          const dt = Math.abs(z - b.minZ);
          const db = Math.abs(b.maxZ - z);
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) x = b.minX - rad;
          else if (m === dr) x = b.maxX + rad;
          else if (m === dt) z = b.minZ - rad;
          else z = b.maxZ + rad;
        }
      }
    }

    for (const c of world.collidersCircle) {
      const minD = rad + c.r;
      const dx = x - c.x;
      const dz = z - c.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD && d2 > 0.00001) {
        const d = Math.sqrt(d2);
        x += (dx / d) * (minD - d);
        z += (dz / d) * (minD - d);
      }
    }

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
