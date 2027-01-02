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
  public camPitch = 0.09; // Eye/shoulder level behind player — never high bird's-eye!
  public camDist = 4.65;
  public onGround = true;
  public isMoving = false;
  public isBusy = false;
  public activeVehicle: VehicleDef | null = null;
  public dandaEquipped = false;
  public talking = false;
  public blocking = false;
  public boostFuel = 100;
  public boosting = false;
  public knockX = 0;
  public knockZ = 0;

  // Combat & camera feel
  private attackKind: 'none' | 'punch' | 'danda' | 'kick' | 'jump_slam' = 'none';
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
      this.vy = 7.4;
      this.onGround = false;
    }
  }

  public startAttack(kind: 'punch' | 'danda' | 'kick' | 'jump_slam'): void {
    this.attackKind = kind;
    this.attackDuration = kind === 'danda' ? 0.36 : kind === 'jump_slam' ? 0.44 : kind === 'kick' ? 0.32 : 0.24;
    this.attackTimer = this.attackDuration;
    this.comboStep = (this.comboStep + 1) % 3;
    if (kind === 'danda') this.dandaEquipped = true;
    // Slight forward combat lunge for punch/kick feel!
    if (!this.activeVehicle) {
      const lunge = kind === 'jump_slam' ? 3.8 : kind === 'kick' ? 2.6 : 1.5;
      this.knockX += Math.sin(this.yaw) * lunge;
      this.knockZ += Math.cos(this.yaw) * lunge;
    }
  }

  public applyKnockback(dx: number, dz: number, strength = 6.5): void {
    this.knockX += dx * strength;
    this.knockZ += dz * strength;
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
    onBump?: (kind: 'wall' | 'npc' | 'badmash' | 'animal' | 'vehicle', name: string, heavy: boolean, bx: number, bz: number) => void,
    boostPressed = false,
    steerSensitivity = 1.0,
  ): void {
    this.applyStage(stage);
    this.manualCamCooldown = Math.max(0, this.manualCamCooldown - dt);
    this.camShake = Math.max(0, this.camShake - dt * 2.8);

    const meta = LIFE_STAGE_META[stage];
    const mag = Math.hypot(inputX, inputY);
    this.isMoving = mag > 0.08 && !this.isBusy;

    let speedNorm = 0;

    // Apply decaying knockback / lunge recoil
    if (Math.hypot(this.knockX, this.knockZ) > 0.15 && !this.activeVehicle) {
      const kRes = this.resolveCollisions(this.x + this.knockX * dt, this.z + this.knockZ * dt, world, doorOpen, this.radius);
      this.x = kRes.x;
      this.z = kRes.z;
      this.knockX *= Math.max(0, 1 - dt * 8.5);
      this.knockZ *= Math.max(0, 1 - dt * 8.5);
    }

    if (this.activeVehicle && !this.isBusy) {
      const v = this.activeVehicle;
      const throttle = Math.abs(inputY) > 0.06 ? inputY : 0;
      const steer = Math.abs(inputX) > 0.06 ? inputX : 0;
      const braking = throttle < -0.1 && v.speed > 0.6;

      // Turbo / Nitro Boost!
      this.boosting = boostPressed && this.boostFuel > 3 && throttle >= 0;
      if (this.boosting) {
        this.boostFuel = Math.max(0, this.boostFuel - dt * 34);
        this.camShake = Math.max(this.camShake, 0.12);
      } else {
        this.boostFuel = Math.min(100, this.boostFuel + dt * 16);
      }

      const maxSpd = this.boosting ? v.maxSpeed * 1.44 : v.maxSpeed;
      const effAccel = this.boosting ? v.accel * 1.85 : v.accel;

      if (throttle > 0 || this.boosting) {
        const drive = this.boosting ? Math.max(1, throttle) : throttle;
        v.speed += effAccel * drive * dt;
      } else if (throttle < 0) {
        v.speed += (v.speed > 0.5 ? v.accel * 2.3 : v.accel * 0.65) * throttle * dt;
      } else {
        v.speed *= Math.max(0, 1 - dt * 2.2);
        if (Math.abs(v.speed) < 0.08) v.speed = 0;
      }
      v.speed = THREE.MathUtils.clamp(v.speed, -v.maxSpeed * 0.36, maxSpd);

      if (Math.abs(v.speed) > 0.25) {
        const dirSign = v.speed >= 0 ? 1 : -1;
        v.yaw -= steer * v.turnRate * steerSensitivity * dirSign * Math.min(1, Math.abs(v.speed) / 4.2) * dt;
      }

      const vx = Math.sin(v.yaw) * v.speed * dt;
      const vz = Math.cos(v.yaw) * v.speed * dt;
      const vRad = v.kind === 'tractor' ? 1.28 : v.kind === 'auto' ? 0.98 : 0.72;
      const rawX = v.x + vx;
      const rawZ = v.z + vz;
      const next = this.resolveCollisions(rawX, rawZ, world, doorOpen, vRad);
      if (Math.hypot(next.x - rawX, next.z - rawZ) > 0.04 && Math.abs(v.speed) > 2.2) {
        const heavy = Math.abs(v.speed) > 9.0;
        this.camShake = Math.max(this.camShake, heavy ? 0.55 : 0.25);
        onBump?.('wall', 'Deewar', heavy, next.x, next.z);
        v.speed = -v.speed * 0.25;
      }
      v.x = next.x;
      v.z = next.z;

      // Solid vehicle ↔ Badmash / Villagers collisions!
      if (Math.abs(v.speed) > 1.0) {
        for (const bm of world.badmashSeeds) {
          if (bm.defeated) continue;
          const dx = bm.x - v.x;
          const dz = bm.z - v.z;
          const d = Math.hypot(dx, dz);
          if (d < vRad + 0.65 && d > 0.01) {
            bm.x += (dx / d) * (vRad + 0.72 - d + 0.9);
            bm.z += (dz / d) * (vRad + 0.72 - d + 0.9);
            onBump?.('badmash', bm.name, true, bm.x, bm.z);
            v.speed *= 0.65;
          }
        }
        for (const n of world.npcSeeds) {
          const dx = n.x - v.x;
          const dz = n.z - v.z;
          const d = Math.hypot(dx, dz);
          if (d < vRad + 0.52 && d > 0.01) {
            n.x += (dx / d) * (vRad + 0.6 - d + 0.35);
            n.z += (dz / d) * (vRad + 0.6 - d + 0.35);
            if (Math.abs(v.speed) > 4.0) {
              onBump?.('npc', n.name, false, n.x, n.z);
              v.speed *= 0.55;
            }
          }
        }
      }

      this.x = v.x;
      this.z = v.z;
      this.yaw = v.yaw;
      speedNorm = Math.abs(v.speed) / v.maxSpeed;
      this.isMoving = Math.abs(v.speed) > 0.3;

      const vm = vehicleMeshes.get(v.id);
      if (vm) {
        const onRoad = world.isOnRoad(v.x, v.z);
        const bump = this.isMoving ? Math.sin(elapsed * 22) * (onRoad === 'pakki' ? 0.008 : onRoad === 'gali' ? 0.028 : 0.044) * speedNorm : 0;
        vm.position.set(v.x, bump, v.z);
        vm.rotation.y = v.yaw;
        const leanTarget = v.kind === 'cycle' || v.kind === 'bike' ? -steer * 0.26 * Math.min(1, speedNorm) : 0;
        vm.rotation.z = THREE.MathUtils.lerp(vm.rotation.z, leanTarget, Math.min(1, dt * 8));
        vm.children.forEach((ch) => {
          if (ch.name === 'wheel_f' || ch.name === 'wheel_r') {
            ch.rotation.x += v.speed * dt * 2.2;
          } else if (ch.name === 'brake_light') {
            const mat = (ch as THREE.Mesh).material as THREE.MeshStandardMaterial;
            mat.emissiveIntensity = braking ? 2.6 : 0.45;
          }
        });
      }

      if (this.manualCamCooldown <= 0 && Math.abs(v.speed) > 0.8) {
        const desiredCam = v.yaw + Math.PI;
        let diff = desiredCam - this.camYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.camYaw += diff * Math.min(1, dt * 4.5);
      }

      // EXACT per-vehicle seating alignment (scaled cleanly so Bachpan & Jawani BOTH sit flush on the seat!)
      const sc = this.rig.root.scale.y || 1;
      const seatPose =
        v.kind === 'cycle'
          ? { seatTop: 1.11, seatZ: -0.34, torsoX: 0.24, legX: -0.78, kneeX: 0.94, spread: 0.14, armX: -1.16, elbowX: -0.3 }
          : v.kind === 'bike'
            ? { seatTop: 0.89, seatZ: -0.30, torsoX: 0.18, legX: -0.92, kneeX: 1.14, spread: 0.16, armX: -1.04, elbowX: -0.34 }
            : v.kind === 'auto'
              ? { seatTop: 0.96, seatZ: 0.34, torsoX: 0.04, legX: -1.06, kneeX: 1.05, spread: 0.12, armX: -0.9, elbowX: -0.42 }
              : { seatTop: 1.72, seatZ: -0.76, torsoX: 0.08, legX: -1.12, kneeX: 1.02, spread: 0.15, armX: -1.05, elbowX: -0.36 };

      const seatedY = seatPose.seatTop + 0.11 * sc;
      this.rig.bodyGroup.position.set(0, seatedY / sc, seatPose.seatZ / sc);
      this.rig.bodyGroup.rotation.set(seatPose.torsoX, 0, 0);
      this.rig.legLPivot.position.x = seatPose.spread;
      this.rig.legRPivot.position.x = -seatPose.spread;
      this.rig.legLPivot.rotation.x = seatPose.legX;
      this.rig.legRPivot.rotation.x = seatPose.legX;
      this.rig.kneeLPivot.rotation.x = seatPose.kneeX;
      this.rig.kneeRPivot.rotation.x = seatPose.kneeX;
      this.rig.armLPivot.rotation.set(seatPose.armX, 0, 0);
      this.rig.armRPivot.rotation.set(seatPose.armX, 0, 0);
      this.rig.elbowLPivot.rotation.x = seatPose.elbowX;
      this.rig.elbowRPivot.rotation.x = seatPose.elbowX;
      this.rig.dandaMesh.visible = false;
      this.rig.caneMesh.visible = false;
    } else {
      this.boosting = false;
      this.boostFuel = Math.min(100, this.boostFuel + dt * 16);
      // Reset limb offsets from vehicle seating!
      this.rig.bodyGroup.position.z = 0;
      this.rig.legLPivot.position.x = 0.115;
      this.rig.legRPivot.position.x = -0.115;
      this.rig.elbowLPivot.rotation.x = 0;
      this.rig.elbowRPivot.rotation.x = 0;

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

        const baseSpeed = this.blocking ? 2.4 : sprinting || mag > 0.88 ? 8.3 : 5.1;
        const spd = baseSpeed * meta.speedMult * Math.min(1, mag);

        const resolved = this.resolveCollisions(this.x + dirX * spd * dt, this.z + dirZ * spd * dt, world, doorOpen, this.radius);
        this.x = resolved.x;
        this.z = resolved.z;

        const targetYaw = Math.atan2(dirX, dirZ);
        let diff = targetYaw - this.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.yaw += diff * Math.min(1, dt * 13);

        if (this.manualCamCooldown <= 0 && Math.abs(inputX) > 0.25 && inputY > 0.15) {
          this.camYaw -= inputX * dt * 1.45;
        }
        this.animPhase += dt * spd * 1.95;
      }

      // Solid On-Foot Player ↔ Villagers, Badmash, Parked Vehicles, Cows & Dogs!
      for (const n of world.npcSeeds) {
        const dx = this.x - n.x;
        const dz = this.z - n.z;
        const minD = this.radius + 0.38;
        const d = Math.hypot(dx, dz);
        if (d < minD && d > 0.001) {
          const push = (minD - d) * 0.55;
          this.x += (dx / d) * push;
          this.z += (dz / d) * push;
          n.x -= (dx / d) * push * 0.8;
          n.z -= (dz / d) * push * 0.8;
          if (this.isMoving && sprinting) onBump?.('npc', n.name, false, n.x, n.z);
        }
      }
      for (const bm of world.badmashSeeds) {
        if (bm.defeated) continue;
        const dx = this.x - bm.x;
        const dz = this.z - bm.z;
        const minD = this.radius + (bm.isBoss ? 0.55 : 0.42);
        const d = Math.hypot(dx, dz);
        if (d < minD && d > 0.001) {
          const push = (minD - d) * 0.55;
          this.x += (dx / d) * push;
          this.z += (dz / d) * push;
          bm.x -= (dx / d) * push * 0.5;
          bm.z -= (dz / d) * push * 0.5;
        }
      }
      for (const v of world.vehicles) {
        const vr = v.kind === 'tractor' ? 1.35 : v.kind === 'auto' ? 1.05 : 0.65;
        const dx = this.x - v.x;
        const dz = this.z - v.z;
        const minD = this.radius + vr;
        const d = Math.hypot(dx, dz);
        if (d < minD && d > 0.001) {
          this.x = v.x + (dx / d) * minD;
          this.z = v.z + (dz / d) * minD;
        }
      }
      for (const c of world.cows) {
        const dx = this.x - c.x;
        const dz = this.z - c.z;
        const minD = this.radius + 0.92;
        const d = Math.hypot(dx, dz);
        if (d < minD && d > 0.001) {
          this.x = c.x + (dx / d) * minD;
          this.z = c.z + (dz / d) * minD;
        }
      }
      for (const dog of world.dogs) {
        const dx = this.x - dog.x;
        const dz = this.z - dog.z;
        const minD = this.radius + 0.42;
        const d = Math.hypot(dx, dz);
        if (d < minD && d > 0.001) {
          dog.x = this.x - (dx / d) * minD;
          dog.z = this.z - (dz / d) * minD;
        }
      }

      if (!this.onGround) {
        this.vy -= 18 * dt;
        this.y += this.vy * dt;
        if (this.y <= 0) {
          this.y = 0;
          this.vy = 0;
          this.onGround = true;
        }
      }

      const sw = this.isMoving ? Math.sin(this.animPhase) * 0.62 : 0;
      const bob = this.isMoving ? Math.abs(Math.sin(this.animPhase)) * 0.06 : Math.sin(elapsed * 2.5) * 0.012;
      const hunch = stage === 'budhapa' ? 0.14 : 0;
      this.rig.bodyGroup.position.y = 0.88 + bob;
      this.rig.bodyGroup.rotation.x = this.isMoving ? (sprinting ? 0.14 : 0.06) + hunch : hunch;
      this.rig.bodyGroup.rotation.y = 0;
      this.rig.bodyGroup.rotation.z = 0;

      this.rig.legLPivot.rotation.x = sw;
      this.rig.legRPivot.rotation.x = -sw;
      this.rig.kneeLPivot.rotation.x = sw > 0 ? sw * 0.55 : 0;
      this.rig.kneeRPivot.rotation.x = -sw > 0 ? -sw * 0.55 : 0;

      this.rig.dandaMesh.visible = this.dandaEquipped;
      this.rig.caneMesh.visible = stage === 'budhapa' && !this.dandaEquipped;

      if (this.blocking) {
        this.rig.armLPivot.rotation.x = -1.65;
        this.rig.armRPivot.rotation.x = -1.65;
        this.rig.armLPivot.rotation.z = -0.35;
        this.rig.armRPivot.rotation.z = 0.35;
        this.rig.elbowLPivot.rotation.x = -0.4;
        this.rig.elbowRPivot.rotation.x = -0.4;
      } else if (this.attackTimer > 0) {
        this.attackTimer -= dt;
        const p = 1 - Math.max(0, this.attackTimer / this.attackDuration);
        const snap = Math.sin(p * Math.PI);
        if (this.attackKind === 'punch') {
          // 3-hit Mukka combo: Left Jab -> Right Cross -> Heavy Uppercut!
          if (this.comboStep === 1) {
            this.rig.bodyGroup.rotation.y = -0.38 * snap;
            this.rig.armLPivot.rotation.x = -1.72 * snap;
            this.rig.armRPivot.rotation.x = -0.35;
          } else if (this.comboStep === 2) {
            this.rig.bodyGroup.rotation.y = 0.42 * snap;
            this.rig.armRPivot.rotation.x = -1.76 * snap;
            this.rig.armLPivot.rotation.x = -0.35;
          } else {
            // Uppercut!
            this.rig.bodyGroup.rotation.x = -0.18 * snap;
            this.rig.armRPivot.rotation.x = -2.3 * snap;
            this.rig.elbowRPivot.rotation.x = -0.95 * snap;
          }
        } else if (this.attackKind === 'kick') {
          // Snapping high Laat (Kick)!
          this.rig.bodyGroup.rotation.x = -0.26 * snap;
          this.rig.bodyGroup.rotation.y = 0.25 * snap;
          this.rig.legRPivot.rotation.x = -1.72 * snap;
          this.rig.kneeRPivot.rotation.x = 0.15 * snap;
          this.rig.armLPivot.rotation.x = -0.7 * snap;
          this.rig.armRPivot.rotation.x = 0.45 * snap;
        } else if (this.attackKind === 'jump_slam') {
          // Flying Jump-Kick / Overhead Lathi Slam!
          this.rig.bodyGroup.rotation.x = -0.32 + p * 0.85;
          this.rig.legLPivot.rotation.x = -1.2 * snap;
          this.rig.legRPivot.rotation.x = -1.55 * snap;
          this.rig.armRPivot.rotation.x = -2.4 + p * 2.2;
          this.rig.armLPivot.rotation.x = -1.1 * snap;
        } else {
          // Danda / Lathi alternating wide horizontal slash & heavy overhead smash!
          if (this.comboStep === 0) {
            this.rig.bodyGroup.rotation.x = (p - 0.3) * 0.55;
            this.rig.armRPivot.rotation.x = -2.75 + p * 2.5;
            this.rig.armRPivot.rotation.z = -0.15;
          } else {
            this.rig.bodyGroup.rotation.y = (p - 0.5) * 1.55;
            this.rig.armRPivot.rotation.x = -1.35;
            this.rig.armRPivot.rotation.z = -(p - 0.5) * 2.1;
          }
        }
      } else {
        this.attackKind = 'none';
        this.rig.armLPivot.rotation.z = 0;
        this.rig.armRPivot.rotation.z = 0;
        this.rig.armLPivot.rotation.x = stage === 'budhapa' && !this.dandaEquipped ? -0.3 : -sw * 0.85;
        this.rig.armRPivot.rotation.x = this.dandaEquipped ? -0.52 : sw * 0.85;
      }
    }

    animateBlink(this.rig, elapsed, 0.5);
    animateMouthTalk(this.rig, this.talking, elapsed);

    this.group.position.set(this.x, this.y, this.z);
    this.group.rotation.y = this.yaw;

    // Dynamic FOV kick when speeding or Nitro boosting!
    const targetFov = this.activeVehicle ? 60 + speedNorm * 10 + (this.boosting ? 11 : 0) : inInterior ? 56 : 60;
    if (Math.abs(camera.fov - targetFov) > 0.1) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 6));
      camera.updateProjectionMatrix();
    }

    // CLOSE SHOULDER / PLAYER-HEIGHT CAMERA (no high overhead angle!)
    const useDist = inInterior ? 3.8 : this.activeVehicle ? 5.8 : this.camDist;
    const usePitch = inInterior ? 0.18 : THREE.MathUtils.clamp(this.camPitch, -0.05, 0.34);
    const targetLook = new THREE.Vector3(this.x, this.y + (this.activeVehicle ? 1.55 : 1.42), this.z);

    // Wall-occlusion guard: pull camera closer if brick wall sits between camera & player!
    let safeDist = useDist;
    const dirCamX = Math.sin(this.camYaw) * Math.cos(usePitch);
    const dirCamZ = Math.cos(this.camYaw) * Math.cos(usePitch);
    for (let step = 0.8; step <= useDist; step += 0.6) {
      const tx = targetLook.x + dirCamX * step;
      const tz = targetLook.z + dirCamZ * step;
      let hit = false;
      for (const b of world.collidersBox) {
        if (b.height < 1.8 || (b.kind === 'door' && doorOpen)) continue;
        if (tx > b.minX - 0.15 && tx < b.maxX + 0.15 && tz > b.minZ - 0.15 && tz < b.maxZ + 0.15) {
          hit = true;
          break;
        }
      }
      if (hit) {
        safeDist = Math.max(1.8, step - 0.55);
        break;
      }
    }

    const shakeX = (Math.random() - 0.5) * this.camShake * 0.45;
    const shakeY = (Math.random() - 0.5) * this.camShake * 0.35;
    const camX = targetLook.x + dirCamX * safeDist + shakeX;
    const camY = Math.max(1.18, Math.min(3.0, targetLook.y + Math.sin(usePitch) * safeDist + 0.35)) + shakeY;
    const camZ = targetLook.z + dirCamZ * safeDist;

    camera.position.lerp(new THREE.Vector3(camX, camY, camZ), Math.min(1, dt * 11));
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
