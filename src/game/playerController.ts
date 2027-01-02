import * as THREE from 'three';
import { getCharacterTextures } from './characterTextures';
import { LIFE_STAGE_META, POKHAR_CENTER, WORLD_HALF } from './constants';
import { animateBlink, animateMouthTalk, createHumanoidRig, type HumanoidRig } from './humanoidRig';
import type { LifeStage, VehicleDef } from './types';
import type { WorldData } from './worldData';

const damp = (curr: number, target: number, lambda: number, dt: number): number =>
  THREE.MathUtils.lerp(curr, target, 1 - Math.exp(-lambda * dt));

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
  public cameraSensitivity = 1.0;

  // Combat, animation blending & camera feel
  private attackKind: 'none' | 'punch' | 'danda' | 'kick' | 'jump_slam' = 'none';
  private attackTimer = 0;
  private attackDuration = 0.28;
  private comboStep = 0;
  public camShake = 0;
  private manualCamCooldown = 0;
  private animPhase = 0;
  private lastSinPhase = 0;
  private moveBlend = 0;
  private runBlend = 0;
  private airBlend = 0;
  private blockBlend = 0;
  private seatBlend = 0;
  private landSquash = 0;
  private jumpAnticipation = 0;
  private turnLean = 0;
  private smoothSpeed = 0;
  private camLookTarget = new THREE.Vector3();
  private camTargetPos = new THREE.Vector3();
  private camInitialized = false;
  private camSafeDist = 4.65;
  private currentStage: LifeStage | null = null;
  private radius = 0.48;

  constructor(startX: number, startZ: number) {
    this.x = startX;
    this.z = startZ;

    this.rig = createHumanoidRig({
      skin: 0xa86f49,
      top: 0xe06a24,
      bottom: 0x2f435a,
      gamcha: 0xd93829,
      detail: 'hero',
    });
    this.group.add(this.rig.root);
    this.group.position.set(this.x, this.y, this.z);
    this.applyStage('jawani');
  }

  public applyStage(stage: LifeStage): void {
    if (this.currentStage === stage) return;
    this.currentStage = stage;
    const meta = LIFE_STAGE_META[stage];
    const ct = getCharacterTextures();
    this.rig.root.scale.setScalar(meta.heightScale);

    if (stage === 'bachpan') {
      this.rig.faceMat.map = ct.faceYoungMap;
      this.rig.hairMat.color.setHex(0x1a1412);
      this.rig.topMat.color.setHex(0x3a86b8);
      this.rig.bottomMat.color.setHex(0x2f3c4f);
      this.rig.gamchaMesh.visible = false;
      this.rig.beltMesh.visible = false;
      this.rig.mustacheMesh.visible = false;
      this.rig.beardMesh.visible = false;
    } else if (stage === 'jawani') {
      this.rig.faceMat.map = ct.faceYoungMap;
      this.rig.hairMat.color.setHex(0x181312);
      this.rig.topMat.color.setHex(0xe06a24);
      this.rig.bottomMat.color.setHex(0x30475e);
      this.rig.gamchaMesh.visible = true;
      this.rig.beltMesh.visible = false;
      this.rig.mustacheMesh.visible = true;
      this.rig.beardMesh.visible = false;
    } else if (stage === 'grihastha') {
      this.rig.faceMat.map = ct.faceAdultMap;
      this.rig.hairMat.color.setHex(0x241e1a);
      this.rig.topMat.color.setHex(0xf2e8cf);
      this.rig.bottomMat.color.setHex(0x4b5563);
      this.rig.gamchaMesh.visible = true;
      this.rig.beltMesh.visible = false;
      this.rig.mustacheMesh.visible = true;
      this.rig.beardMesh.visible = true;
    } else {
      this.rig.faceMat.map = ct.faceElderMap;
      this.rig.hairMat.color.setHex(0xc9ced4);
      this.rig.topMat.color.setHex(0xf5f0e1);
      this.rig.bottomMat.color.setHex(0xe2d8c5);
      this.rig.gamchaMesh.visible = true;
      this.rig.beltMesh.visible = false;
      this.rig.mustacheMesh.visible = true;
      this.rig.beardMesh.visible = true;
    }
    this.rig.faceMat.needsUpdate = true;
  }

  public markManualCamera(): void {
    this.manualCamCooldown = 1.6;
  }

  public jump(): void {
    if (this.onGround && !this.isBusy && !this.activeVehicle) {
      this.jumpAnticipation = 1.0;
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
    onFootstep?: (sprinting: boolean) => void,
    onLandDust?: () => void,
  ): void {
    this.applyStage(stage);
    this.manualCamCooldown = Math.max(0, this.manualCamCooldown - dt);
    this.camShake = Math.max(0, this.camShake - dt * 2.8);
    this.jumpAnticipation = Math.max(0, this.jumpAnticipation - dt * 5.0);
    this.landSquash = Math.max(0, this.landSquash - dt * 4.2);

    const prevX = this.x;
    const prevZ = this.z;
    const wasOnGround = this.onGround;

    const meta = LIFE_STAGE_META[stage];
    const mag = Math.hypot(inputX, inputY);
    this.isMoving = mag > 0.08 && !this.isBusy;

    let speedNorm = 0;
    let isRunningNow = false;
    let yawDelta = 0;

    // Apply decaying knockback / lunge recoil
    if (Math.hypot(this.knockX, this.knockZ) > 0.15 && !this.activeVehicle) {
      const kRes = this.resolveCollisions(this.x + this.knockX * dt, this.z + this.knockZ * dt, world, doorOpen, this.radius);
      this.x = kRes.x;
      this.z = kRes.z;
      this.knockX *= Math.max(0, 1 - dt * 8.5);
      this.knockZ *= Math.max(0, 1 - dt * 8.5);
    }

    if (this.activeVehicle && !this.isBusy) {
      this.seatBlend = damp(this.seatBlend, 1.0, 14, dt);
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

      // Solid vehicle <-> Badmash / Villagers collisions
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
      this.y = 0;
      this.vy = 0;
      this.onGround = true;
      speedNorm = Math.abs(v.speed) / v.maxSpeed;
      this.isMoving = Math.abs(v.speed) > 0.3;

      const vm = vehicleMeshes.get(v.id);
      if (vm) {
        const onRoad = world.isOnRoad(v.x, v.z);
        const bump = this.isMoving ? Math.sin(elapsed * 22) * (onRoad === 'pakki' ? 0.008 : onRoad === 'gali' ? 0.028 : 0.044) * speedNorm : 0;
        vm.position.set(v.x, bump, v.z);
        vm.rotation.y = v.yaw;
        const leanTarget = v.kind === 'cycle' || v.kind === 'bike' ? -steer * 0.26 * Math.min(1, speedNorm) : 0;
        vm.rotation.z = damp(vm.rotation.z, leanTarget, 9, dt);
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

      // Exact per-vehicle seating alignment (scaled cleanly across Bachpan -> Budhapa)
      const sc = this.rig.root.scale.y || 1;
      const seatPose =
        v.kind === 'cycle'
          ? { seatTop: 1.11, seatZ: -0.34, torsoX: 0.24, legX: -0.78, kneeX: 0.94, spread: 0.14, armX: -1.16, elbowX: -0.3, ankleX: -0.15 }
          : v.kind === 'bike'
            ? { seatTop: 0.89, seatZ: -0.30, torsoX: 0.18, legX: -0.92, kneeX: 1.14, spread: 0.16, armX: -1.04, elbowX: -0.34, ankleX: -0.18 }
            : v.kind === 'auto'
              ? { seatTop: 0.96, seatZ: 0.34, torsoX: 0.04, legX: -1.06, kneeX: 1.05, spread: 0.12, armX: -0.9, elbowX: -0.42, ankleX: 0.08 }
              : { seatTop: 1.72, seatZ: -0.76, torsoX: 0.08, legX: -1.12, kneeX: 1.02, spread: 0.15, armX: -1.05, elbowX: -0.36, ankleX: 0.05 };

      const seatedY = seatPose.seatTop + 0.10 * sc;
      const pedalBob = v.kind === 'cycle' && this.isMoving ? Math.sin(elapsed * 10 * Math.max(0.5, speedNorm)) * 0.25 : 0;
      const steerTwist = steer * 0.18;

      this.rig.bodyGroup.position.x = damp(this.rig.bodyGroup.position.x, 0, 14, dt);
      this.rig.bodyGroup.position.y = damp(this.rig.bodyGroup.position.y, seatedY / sc, 16, dt);
      this.rig.bodyGroup.position.z = damp(this.rig.bodyGroup.position.z, seatPose.seatZ / sc, 16, dt);
      this.rig.bodyGroup.rotation.x = damp(this.rig.bodyGroup.rotation.x, 0, 12, dt);
      this.rig.bodyGroup.rotation.y = damp(this.rig.bodyGroup.rotation.y, 0, 12, dt);
      this.rig.bodyGroup.rotation.z = damp(this.rig.bodyGroup.rotation.z, -steer * 0.08 * speedNorm, 10, dt);

      this.rig.spinePivot.rotation.x = damp(this.rig.spinePivot.rotation.x, seatPose.torsoX + (this.boosting ? 0.14 : 0), 12, dt);
      this.rig.spinePivot.rotation.y = damp(this.rig.spinePivot.rotation.y, steerTwist * 0.35, 10, dt);
      this.rig.spinePivot.rotation.z = damp(this.rig.spinePivot.rotation.z, 0, 10, dt);
      this.rig.neckPivot.rotation.x = damp(this.rig.neckPivot.rotation.x, -seatPose.torsoX * 0.72, 10, dt);
      this.rig.neckPivot.rotation.y = damp(this.rig.neckPivot.rotation.y, -steerTwist * 0.65, 10, dt);

      this.rig.legLPivot.position.x = seatPose.spread;
      this.rig.legRPivot.position.x = -seatPose.spread;
      this.rig.legLPivot.rotation.x = damp(this.rig.legLPivot.rotation.x, seatPose.legX + pedalBob, 14, dt);
      this.rig.legRPivot.rotation.x = damp(this.rig.legRPivot.rotation.x, seatPose.legX - pedalBob, 14, dt);
      this.rig.kneeLPivot.rotation.x = damp(this.rig.kneeLPivot.rotation.x, seatPose.kneeX - pedalBob * 0.5, 14, dt);
      this.rig.kneeRPivot.rotation.x = damp(this.rig.kneeRPivot.rotation.x, seatPose.kneeX + pedalBob * 0.5, 14, dt);
      this.rig.ankleLPivot.rotation.x = damp(this.rig.ankleLPivot.rotation.x, seatPose.ankleX, 12, dt);
      this.rig.ankleRPivot.rotation.x = damp(this.rig.ankleRPivot.rotation.x, seatPose.ankleX, 12, dt);

      this.rig.armLPivot.rotation.x = damp(this.rig.armLPivot.rotation.x, seatPose.armX, 14, dt);
      this.rig.armRPivot.rotation.x = damp(this.rig.armRPivot.rotation.x, seatPose.armX, 14, dt);
      this.rig.armLPivot.rotation.z = damp(this.rig.armLPivot.rotation.z, steerTwist * 0.35 + 0.08, 12, dt);
      this.rig.armRPivot.rotation.z = damp(this.rig.armRPivot.rotation.z, steerTwist * 0.35 - 0.08, 12, dt);
      this.rig.elbowLPivot.rotation.x = damp(this.rig.elbowLPivot.rotation.x, seatPose.elbowX, 14, dt);
      this.rig.elbowRPivot.rotation.x = damp(this.rig.elbowRPivot.rotation.x, seatPose.elbowX, 14, dt);
      this.rig.wristLPivot.rotation.x = damp(this.rig.wristLPivot.rotation.x, 0.25, 12, dt);
      this.rig.wristRPivot.rotation.x = damp(this.rig.wristRPivot.rotation.x, 0.25, 12, dt);

      this.rig.dandaMesh.visible = false;
      this.rig.caneMesh.visible = false;
      this.rig.shadowBlob.visible = false;
    } else {
      this.boosting = false;
      this.boostFuel = Math.min(100, this.boostFuel + dt * 16);
      this.seatBlend = damp(this.seatBlend, 0.0, 14, dt);
      this.rig.shadowBlob.visible = true;

      // ON-FOOT MOVEMENT
      let targetSpeed = 0;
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

        isRunningNow = !this.blocking && (sprinting || mag > 0.88);
        const baseSpeed = this.blocking ? 2.4 : isRunningNow ? 8.3 : 5.1;
        targetSpeed = baseSpeed * meta.speedMult * Math.min(1, mag);

        const resolved = this.resolveCollisions(this.x + dirX * targetSpeed * dt, this.z + dirZ * targetSpeed * dt, world, doorOpen, this.radius);
        this.x = resolved.x;
        this.z = resolved.z;

        const targetYaw = Math.atan2(dirX, dirZ);
        let diff = targetYaw - this.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        yawDelta = diff;
        this.yaw += diff * Math.min(1, dt * 13);

        if (this.manualCamCooldown <= 0 && Math.abs(inputX) > 0.25 && inputY > 0.15) {
          this.camYaw -= inputX * dt * 1.35;
        }
      }

      // Smooth velocity + distance-synced foot phase (zero foot sliding!)
      const distMoved = Math.hypot(this.x - prevX, this.z - prevZ);
      this.smoothSpeed = damp(this.smoothSpeed, this.isMoving ? targetSpeed : 0, 11, dt);
      const strideLen = isRunningNow ? 2.35 : 1.52;
      if (this.onGround && distMoved > 0.002 && this.isMoving) {
        this.animPhase += (distMoved / strideLen) * Math.PI * 2;
        const curSin = Math.sin(this.animPhase);
        // Trigger footstep exactly as each foot swings through ground contact!
        if ((this.lastSinPhase < 0 && curSin >= 0) || (this.lastSinPhase > 0 && curSin <= 0)) {
          onFootstep?.(isRunningNow);
        }
        this.lastSinPhase = curSin;
      } else if (!this.isMoving && this.onGround) {
        this.lastSinPhase = Math.sin(this.animPhase);
      }

      // Solid On-Foot Player <-> Villagers, Badmash, Parked Vehicles, Cows & Dogs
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

      // Gravity & landing squash trigger
      if (!this.onGround) {
        this.vy -= 18 * dt;
        this.y += this.vy * dt;
        if (this.y <= 0) {
          this.y = 0;
          this.vy = 0;
          this.onGround = true;
        }
      }
      if (!wasOnGround && this.onGround) {
        this.landSquash = 1.0;
        onLandDust?.();
        onFootstep?.(true);
      }

      // Blended locomotion weights
      const moveTarget = this.isMoving && this.onGround ? Math.min(1, this.smoothSpeed / 4.2) : 0;
      const runTarget = isRunningNow && this.isMoving && this.onGround ? 1 : 0;
      this.moveBlend = damp(this.moveBlend, moveTarget, 10, dt);
      this.runBlend = damp(this.runBlend, runTarget, 8, dt);
      this.airBlend = damp(this.airBlend, this.onGround ? 0 : 1, 14, dt);
      this.blockBlend = damp(this.blockBlend, this.blocking ? 1 : 0, 14, dt);
      const leanTarget = THREE.MathUtils.clamp(-yawDelta * 0.28 * (0.4 + this.runBlend * 0.9), -0.18, 0.18);
      this.turnLean = damp(this.turnLean, leanTarget, 10, dt);

      // Update contact shadow directly beneath feet even during jumps
      const shScale = Math.max(0.55, 1.0 - this.y * 0.22);
      this.rig.shadowBlob.position.y = -this.y / (this.rig.root.scale.y || 1) + 0.018;
      this.rig.shadowBlob.scale.set(shScale, shScale, 1);
      (this.rig.shadowBlob.material as THREE.MeshBasicMaterial).opacity = Math.max(0.2, 0.72 - this.y * 0.2);

      // Reset hip X spread smoothly from vehicles
      this.rig.legLPivot.position.x = damp(this.rig.legLPivot.position.x, 0.105, 14, dt);
      this.rig.legRPivot.position.x = damp(this.rig.legRPivot.position.x, -0.105, 14, dt);
      this.rig.bodyGroup.position.z = damp(this.rig.bodyGroup.position.z, 0, 14, dt);

      // Stride waveforms
      const sinP = Math.sin(this.animPhase);
      const cosP = Math.cos(this.animPhase);
      const ampLeg = (0.56 + this.runBlend * 0.34) * this.moveBlend;
      const hunch = stage === 'budhapa' ? 0.13 : 0;

      // Idle breathing & relaxed subtle weight shift
      const breath = Math.sin(elapsed * 2.15);
      const weightShift = Math.sin(elapsed * 0.7) * 0.016 * (1 - this.moveBlend);
      const headIdleYaw = Math.sin(elapsed * 0.58) * 0.08 * (1 - this.moveBlend);
      const landDip = Math.sin(this.landSquash * Math.PI) * 0.11;
      const takeoffDip = Math.sin(this.jumpAnticipation * Math.PI) * 0.05;

      // Hip / BodyGroup targets
      const gaitBob = Math.abs(sinP) * (0.045 + this.runBlend * 0.045) * this.moveBlend;
      const hipY = 0.90 + gaitBob + breath * 0.008 * (1 - this.moveBlend) - landDip - takeoffDip;
      const hipX = weightShift + cosP * 0.014 * this.moveBlend;
      const hipRotX = (0.05 + this.runBlend * 0.11) * this.moveBlend + hunch + landDip * 0.6;
      const hipRotY = sinP * (0.065 + this.runBlend * 0.055) * this.moveBlend;
      const hipRotZ = this.turnLean + cosP * 0.032 * this.moveBlend;

      // Spine counter-rotation & subtle breathing expansion
      const spineRotX = this.runBlend * 0.08 + breath * 0.018 * (1 - this.moveBlend);
      const spineRotY = -sinP * (0.11 + this.runBlend * 0.09) * this.moveBlend;
      const spineRotZ = -this.turnLean * 0.35 - cosP * 0.024 * this.moveBlend;

      this.rig.chestGroup.scale.set(
        1 + breath * 0.008,
        1 + breath * 0.012 - landDip * 0.25,
        1 + breath * 0.01,
      );

      // Leg stride + heel-to-toe ankle roll
      let legLX = sinP * ampLeg;
      let legRX = -sinP * ampLeg;
      let kneeLX = (Math.max(0, sinP) * (0.68 + this.runBlend * 0.35) + Math.max(0, -cosP) * 0.18) * this.moveBlend + landDip * 2.2;
      let kneeRX = (Math.max(0, -sinP) * (0.68 + this.runBlend * 0.35) + Math.max(0, cosP) * 0.18) * this.moveBlend + landDip * 2.2;
      let ankleLX = (-sinP * 0.32 - Math.max(0, cosP) * 0.12) * this.moveBlend;
      let ankleRX = (sinP * 0.32 - Math.max(0, -cosP) * 0.12) * this.moveBlend;

      // Airborne jump tuck pose blended smoothly by airBlend
      if (this.airBlend > 0.02) {
        const airRise = THREE.MathUtils.clamp(this.vy / 7.4, -1, 1);
        legLX = THREE.MathUtils.lerp(legLX, -0.58 - airRise * 0.28, this.airBlend);
        legRX = THREE.MathUtils.lerp(legRX, 0.28 - airRise * 0.16, this.airBlend);
        kneeLX = THREE.MathUtils.lerp(kneeLX, 0.92, this.airBlend);
        kneeRX = THREE.MathUtils.lerp(kneeRX, 0.52, this.airBlend);
        ankleLX = THREE.MathUtils.lerp(ankleLX, 0.32, this.airBlend);
        ankleRX = THREE.MathUtils.lerp(ankleRX, 0.38, this.airBlend);
      }

      // Arms natural counter-swing + elbow bend + gentle idle hang
      const armAmp = (0.58 + this.runBlend * 0.36) * this.moveBlend;
      let armLX = stage === 'budhapa' && !this.dandaEquipped ? -0.34 : -sinP * armAmp - 0.06;
      let armRX = this.dandaEquipped ? -0.52 : sinP * armAmp - 0.06;
      let armLZ = 0.06 + Math.abs(breath) * 0.015;
      let armRZ = -0.06 - Math.abs(breath) * 0.015;
      let elbowLX = -0.18 - (0.25 + this.runBlend * 0.65) * this.moveBlend - Math.max(0, -sinP) * 0.32 * this.moveBlend;
      let elbowRX = this.dandaEquipped
        ? -0.34
        : -0.18 - (0.25 + this.runBlend * 0.65) * this.moveBlend - Math.max(0, sinP) * 0.32 * this.moveBlend;
      let wristLX = 0;
      let wristRX = 0;

      if (this.airBlend > 0.02) {
        armLX = THREE.MathUtils.lerp(armLX, -0.95, this.airBlend);
        armRX = THREE.MathUtils.lerp(armRX, -0.95, this.airBlend);
        armLZ = THREE.MathUtils.lerp(armLZ, 0.38, this.airBlend);
        armRZ = THREE.MathUtils.lerp(armRZ, -0.38, this.airBlend);
        elbowLX = THREE.MathUtils.lerp(elbowLX, -0.6, this.airBlend);
        elbowRX = THREE.MathUtils.lerp(elbowRX, -0.6, this.airBlend);
      }

      // Apply locomotion smoothly (non-combat baseline)
      let tBodyX = hipX;
      let tBodyY = hipY;
      let tBodyRotX = hipRotX;
      let tBodyRotY = hipRotY;
      let tBodyRotZ = hipRotZ;
      let tSpineX = spineRotX;
      let tSpineY = spineRotY;
      let tSpineZ = spineRotZ;
      let tNeckX = -hunch * 0.55;
      let tNeckY = headIdleYaw - spineRotY * 0.4;

      this.rig.dandaMesh.visible = this.dandaEquipped;
      this.rig.caneMesh.visible = stage === 'budhapa' && !this.dandaEquipped;

      if (this.blockBlend > 0.05 && this.attackTimer <= 0) {
        armLX = THREE.MathUtils.lerp(armLX, -1.62, this.blockBlend);
        armRX = THREE.MathUtils.lerp(armRX, -1.62, this.blockBlend);
        armLZ = THREE.MathUtils.lerp(armLZ, -0.32, this.blockBlend);
        armRZ = THREE.MathUtils.lerp(armRZ, 0.32, this.blockBlend);
        elbowLX = THREE.MathUtils.lerp(elbowLX, -0.58, this.blockBlend);
        elbowRX = THREE.MathUtils.lerp(elbowRX, -0.58, this.blockBlend);
        tSpineX += 0.14 * this.blockBlend;
      }

      if (this.attackTimer > 0) {
        this.attackTimer -= dt;
        const p = 1 - Math.max(0, this.attackTimer / this.attackDuration);
        const snap = Math.sin(p * Math.PI);
        if (this.attackKind === 'punch') {
          if (this.comboStep === 1) {
            tSpineY = -0.52 * snap;
            armLX = -1.72 * snap;
            elbowLX = -0.15 * snap;
            armRX = -0.55;
            elbowRX = -1.2;
          } else if (this.comboStep === 2) {
            tSpineY = 0.55 * snap;
            armRX = -1.76 * snap;
            elbowRX = -0.12 * snap;
            armLX = -0.55;
            elbowLX = -1.2;
          } else {
            tBodyRotX = -0.18 * snap;
            tSpineY = 0.35 * snap;
            armRX = -2.35 * snap;
            elbowRX = -0.95 * snap;
            wristRX = -0.3 * snap;
          }
        } else if (this.attackKind === 'kick') {
          tBodyRotX = -0.26 * snap;
          tSpineY = 0.32 * snap;
          legRX = -1.72 * snap;
          kneeRX = 0.15 * snap;
          ankleRX = 0.25 * snap;
          armLX = -0.82 * snap;
          armRX = 0.5 * snap;
        } else if (this.attackKind === 'jump_slam') {
          tBodyRotX = -0.32 + p * 0.85;
          legLX = -1.2 * snap;
          legRX = -1.55 * snap;
          armRX = -2.4 + p * 2.2;
          armLX = -1.1 * snap;
        } else {
          if (this.comboStep === 0) {
            tSpineX = (p - 0.3) * 0.62;
            armRX = -2.75 + p * 2.55;
            armRZ = -0.15;
            elbowRX = -0.25;
          } else {
            tSpineY = (p - 0.5) * 1.65;
            armRX = -1.35;
            armRZ = -(p - 0.5) * 2.15;
            elbowRX = -0.22;
          }
        }
      } else {
        this.attackKind = 'none';
      }

      const animK = this.attackTimer > 0 ? 22 : 14;
      this.rig.bodyGroup.position.x = damp(this.rig.bodyGroup.position.x, tBodyX, animK, dt);
      this.rig.bodyGroup.position.y = damp(this.rig.bodyGroup.position.y, tBodyY, animK, dt);
      this.rig.bodyGroup.rotation.x = damp(this.rig.bodyGroup.rotation.x, tBodyRotX, animK, dt);
      this.rig.bodyGroup.rotation.y = damp(this.rig.bodyGroup.rotation.y, tBodyRotY, animK, dt);
      this.rig.bodyGroup.rotation.z = damp(this.rig.bodyGroup.rotation.z, tBodyRotZ, animK, dt);

      this.rig.spinePivot.rotation.x = damp(this.rig.spinePivot.rotation.x, tSpineX, animK, dt);
      this.rig.spinePivot.rotation.y = damp(this.rig.spinePivot.rotation.y, tSpineY, animK, dt);
      this.rig.spinePivot.rotation.z = damp(this.rig.spinePivot.rotation.z, tSpineZ, animK, dt);

      this.rig.neckPivot.rotation.x = damp(this.rig.neckPivot.rotation.x, tNeckX, 10, dt);
      this.rig.neckPivot.rotation.y = damp(this.rig.neckPivot.rotation.y, tNeckY, 10, dt);

      this.rig.legLPivot.rotation.x = damp(this.rig.legLPivot.rotation.x, legLX, animK, dt);
      this.rig.legRPivot.rotation.x = damp(this.rig.legRPivot.rotation.x, legRX, animK, dt);
      this.rig.kneeLPivot.rotation.x = damp(this.rig.kneeLPivot.rotation.x, kneeLX, animK, dt);
      this.rig.kneeRPivot.rotation.x = damp(this.rig.kneeRPivot.rotation.x, kneeRX, animK, dt);
      this.rig.ankleLPivot.rotation.x = damp(this.rig.ankleLPivot.rotation.x, ankleLX, animK, dt);
      this.rig.ankleRPivot.rotation.x = damp(this.rig.ankleRPivot.rotation.x, ankleRX, animK, dt);

      this.rig.armLPivot.rotation.x = damp(this.rig.armLPivot.rotation.x, armLX, animK, dt);
      this.rig.armRPivot.rotation.x = damp(this.rig.armRPivot.rotation.x, armRX, animK, dt);
      this.rig.armLPivot.rotation.z = damp(this.rig.armLPivot.rotation.z, armLZ, animK, dt);
      this.rig.armRPivot.rotation.z = damp(this.rig.armRPivot.rotation.z, armRZ, animK, dt);
      this.rig.elbowLPivot.rotation.x = damp(this.rig.elbowLPivot.rotation.x, elbowLX, animK, dt);
      this.rig.elbowRPivot.rotation.x = damp(this.rig.elbowRPivot.rotation.x, elbowRX, animK, dt);
      this.rig.wristLPivot.rotation.x = damp(this.rig.wristLPivot.rotation.x, wristLX, animK, dt);
      this.rig.wristRPivot.rotation.x = damp(this.rig.wristRPivot.rotation.x, wristRX, animK, dt);
    }

    animateBlink(this.rig, elapsed, 0.5);
    animateMouthTalk(this.rig, this.talking, elapsed);

    this.group.position.set(this.x, this.y, this.z);
    this.group.rotation.y = this.yaw;

    // Dynamic FOV kick when speeding or Nitro boosting
    const targetFov = this.activeVehicle ? 60 + speedNorm * 10 + (this.boosting ? 11 : 0) : inInterior ? 56 : 60;
    if (Math.abs(camera.fov - targetFov) > 0.1) {
      camera.fov = damp(camera.fov, targetFov, 7, dt);
      camera.updateProjectionMatrix();
    }

    // SMOOTH THIRD-PERSON SHOULDER CAMERA (no high angle, NO zoom, wall + tree collision!)
    const useDist = inInterior ? 3.8 : this.activeVehicle ? 5.8 : this.camDist;
    const usePitch = inInterior ? 0.18 : THREE.MathUtils.clamp(this.camPitch, -0.05, 0.34);

    // Subtle look-ahead along heading so player sees ahead comfortably
    const lookAhead = this.activeVehicle ? Math.min(1.1, speedNorm * 1.1) : this.isMoving ? 0.32 : 0;
    const targetY = this.activeVehicle ? 1.55 : this.y * 0.55 + 1.44;
    const desiredLookX = this.x + Math.sin(this.yaw) * lookAhead;
    const desiredLookZ = this.z + Math.cos(this.yaw) * lookAhead;

    if (!this.camInitialized) {
      this.camLookTarget.set(desiredLookX, targetY, desiredLookZ);
      this.camSafeDist = useDist;
      this.camInitialized = true;
    } else {
      this.camLookTarget.x = damp(this.camLookTarget.x, desiredLookX, 12, dt);
      this.camLookTarget.y = damp(this.camLookTarget.y, targetY, 8, dt);
      this.camLookTarget.z = damp(this.camLookTarget.z, desiredLookZ, 12, dt);
    }

    // Collision guard against buildings/walls AND large tree trunks/poles
    let hitDist = useDist;
    const dirCamX = Math.sin(this.camYaw) * Math.cos(usePitch);
    const dirCamZ = Math.cos(this.camYaw) * Math.cos(usePitch);
    for (let step = 0.7; step <= useDist; step += 0.45) {
      const tx = this.camLookTarget.x + dirCamX * step;
      const tz = this.camLookTarget.z + dirCamZ * step;
      let hit = false;
      for (let bi = 0; bi < world.collidersBox.length; bi++) {
        const b = world.collidersBox[bi];
        if (b.height < 1.8 || (b.kind === 'door' && doorOpen)) continue;
        if (tx > b.minX - 0.22 && tx < b.maxX + 0.22 && tz > b.minZ - 0.22 && tz < b.maxZ + 0.22) {
          hit = true;
          break;
        }
      }
      if (!hit) {
        for (let ci = 0; ci < world.collidersCircle.length; ci++) {
          const c = world.collidersCircle[ci];
          if (c.r < 0.35) continue; // Ignore skinny poles for smoother camera
          const dx = tx - c.x;
          const dz = tz - c.z;
          const rr = c.r + 0.28;
          if (dx * dx + dz * dz < rr * rr) {
            hit = true;
            break;
          }
        }
      }
      if (hit) {
        hitDist = Math.max(1.75, step - 0.45);
        break;
      }
    }
    // Pull in quickly on collision, ease back out smoothly
    const distRate = hitDist < this.camSafeDist ? 18 : 6;
    this.camSafeDist = damp(this.camSafeDist, hitDist, distRate, dt);

    const shakeX = (Math.random() - 0.5) * this.camShake * 0.45;
    const shakeY = (Math.random() - 0.5) * this.camShake * 0.35;
    const camX = this.camLookTarget.x + dirCamX * this.camSafeDist + shakeX;
    const camY = Math.max(1.18, Math.min(3.0, this.camLookTarget.y + Math.sin(usePitch) * this.camSafeDist + 0.35)) + shakeY;
    const camZ = this.camLookTarget.z + dirCamZ * this.camSafeDist;

    this.camTargetPos.set(camX, camY, camZ);
    camera.position.x = damp(camera.position.x, this.camTargetPos.x, 12, dt);
    camera.position.y = damp(camera.position.y, this.camTargetPos.y, 10, dt);
    camera.position.z = damp(camera.position.z, this.camTargetPos.z, 12, dt);
    camera.lookAt(this.camLookTarget);
  }

  private resolveCollisions(nx: number, nz: number, world: WorldData, doorOpen: boolean, rad: number): { x: number; z: number } {
    let x = Math.max(-WORLD_HALF + 8, Math.min(WORLD_HALF - 8, nx));
    let z = Math.max(-WORLD_HALF + 8, Math.min(WORLD_HALF - 8, nz));

    for (const b of world.collidersBox) {
      if (b.kind === 'door' && doorOpen) continue; // Walk right through open door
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
