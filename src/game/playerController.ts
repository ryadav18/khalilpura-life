import * as THREE from 'three';
import { getCharacterTextures } from './characterTextures';
import { LIFE_STAGE_META, POKHAR_CENTER, VEHICLE_SPECS, WORLD_HALF } from './constants';
import { animateBlink, animateMouthTalk, createHumanoidRig, type HumanoidRig } from './humanoidRig';
import {
  loadPlayerGLB,
  PLAYER_STAGE_APPEARANCE,
  type PlayerAnimName,
  type PlayerGLBInstance,
} from './playerModelLoader';
import type { LifeStage, VehicleDef } from './types';
import type { VehicleVisualHandle } from './vehicleModelLoader';
import type { WorldData } from './worldData';

const damp = (curr: number, target: number, lambda: number, dt: number): number =>
  THREE.MathUtils.lerp(curr, target, 1 - Math.exp(-lambda * dt));

export class PlayerController {
  public readonly group = new THREE.Group();
  /** Safe procedural fallback rig shown only while a GLB loads or if GLB loading fails. */
  public readonly rig: HumanoidRig;
  private glbModel: PlayerGLBInstance | null = null;
  private glbLoadSeq = 0;
  private maxAnisotropy = 4;
  private disposed = false;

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
  public lastVehicleBraking = false;
  public lastVehicleReversing = false;
  public dandaEquipped = false;
  public talking = false;
  public blocking = false;
  public stance: 'stand' | 'crouch' | 'prone' = 'stand';
  public isSwimming = false;
  public waterDepth = 0;
  private swimRippleAccum = 0;
  private stanceBlend = 0; // 0 stand, 1 crouch, 2 prone
  private crawlPhase = 0;
  private uprightBlend = 0;
  public boostFuel = 100;
  public boosting = false;
  public knockX = 0;
  public knockZ = 0;
  public cameraSensitivity = 1.0;

  // Smooth on-foot velocity (acceleration & deceleration)
  private velX = 0;
  private velZ = 0;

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
  private activeOutfit = { top: '#ffffff', bottom: '#ffffff', hair: '#e2e2e2' };
  public templateBounds: { originY: number; halfW: number; halfD: number } | null = null;

  public snapCamera(): void {
    this.camInitialized = false;
  }

  constructor(startX: number, startZ: number, initialStage: LifeStage = 'jawani', maxAnisotropy = 4) {
    this.x = startX;
    this.z = startZ;
    this.maxAnisotropy = Math.min(4, Math.max(1, maxAnisotropy));

    // Safe procedural fallback kept hidden once the game-ready GLB finishes loading
    this.rig = createHumanoidRig({
      skin: 0xa86f49,
      top: 0xe06a24,
      bottom: 0x2f435a,
      gamcha: 0xd93829,
      detail: 'hero',
    });
    this.group.add(this.rig.root);
    this.group.position.set(this.x, this.y, this.z);
    this.applyStage(initialStage);
  }

  public setOutfit(topHex: string, bottomHex: string, hairHex: string): void {
    this.activeOutfit = { top: topHex, bottom: bottomHex, hair: hairHex };
    this.glbModel?.applyOutfit(topHex, bottomHex, hairHex);
    this.rig.topMat.color.set(topHex);
    this.rig.bottomMat.color.set(bottomHex);
    this.rig.hairMat.color.set(hairHex);
  }

  public getActiveModelKind(): 'glb' | 'fallback' {
    return this.glbModel ? 'glb' : 'fallback';
  }

  public getActiveAnimName(): string {
    return this.glbModel?.activeAnim ?? (this.isMoving ? 'Walk' : 'Idle');
  }

  public setMaxAnisotropy(aniso: number): void {
    this.maxAnisotropy = Math.min(4, Math.max(1, aniso));
  }

  public dispose(): void {
    this.disposed = true;
    this.glbLoadSeq++;
    if (this.glbModel) {
      this.group.remove(this.glbModel.root);
      this.glbModel.dispose();
      this.glbModel = null;
    }
    // Dispose fallback rig GPU resources
    this.rig.root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      m.geometry?.dispose();
      if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
      else m.material?.dispose();
    });
  }

  public applyStage(stage: LifeStage): void {
    if (this.currentStage === stage) return;
    this.currentStage = stage;
    const meta = LIFE_STAGE_META[stage];
    const ct = getCharacterTextures();

    // Update fallback rig immediately so there's zero visual mismatch during async GLB swap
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

    // Load dedicated rigged GLB model for this life stage (strict race-condition & leak protection)
    const seq = ++this.glbLoadSeq;
    loadPlayerGLB(stage, this.maxAnisotropy)
      .then((nextModel) => {
        if (this.disposed || seq !== this.glbLoadSeq) {
          nextModel.dispose();
          return;
        }
        const prev = this.glbModel;
        this.glbModel = nextModel;
        this.group.add(nextModel.root);
        this.rig.root.visible = false;
        if (prev) {
          this.group.remove(prev.root);
          prev.dispose();
        }
        // Sync prop visibility & saved wardrobe outfit right away
        nextModel.dandaProp.visible = this.dandaEquipped && !this.activeVehicle;
        nextModel.caneProp.visible = PLAYER_STAGE_APPEARANCE[stage].hasCane && !this.dandaEquipped && !this.activeVehicle;
        nextModel.applyOutfit(this.activeOutfit.top, this.activeOutfit.bottom, this.activeOutfit.hair);
      })
      .catch((err) => {
        if (!this.disposed && seq === this.glbLoadSeq && !this.glbModel) {
          console.warn(`[Khalilpura] GLB load failed for stage "${stage}", keeping fallback rig:`, err);
          this.rig.root.visible = true;
        }
      });
  }

  public markManualCamera(): void {
    this.manualCamCooldown = 1.6;
  }

  public setStance(next: 'stand' | 'crouch' | 'prone'): void {
    if (this.activeVehicle || this.isSwimming) {
      this.stance = 'stand';
      return;
    }
    this.stance = next;
  }

  public toggleCrouch(): void {
    if (this.activeVehicle || this.isSwimming) return;
    this.stance = this.stance === 'crouch' ? 'stand' : 'crouch';
  }

  public toggleProne(): void {
    if (this.activeVehicle || this.isSwimming) return;
    this.stance = this.stance === 'prone' ? 'stand' : 'prone';
  }

  public jump(): void {
    if (this.isBusy || this.activeVehicle || this.isSwimming) return;
    if (this.stance !== 'stand') {
      this.stance = 'stand';
    }
    if (this.onGround) {
      this.jumpAnticipation = 1.0;
      this.vy = 7.6;
      this.onGround = false;
      this.glbModel?.playAnim('Jump', 0.1, 1.0, true);
    }
  }

  public startAttack(kind: 'punch' | 'danda' | 'kick' | 'jump_slam'): void {
    this.attackKind = kind;
    this.attackDuration = kind === 'danda' ? 0.36 : kind === 'jump_slam' ? 0.44 : kind === 'kick' ? 0.32 : 0.24;
    this.attackTimer = this.attackDuration;
    this.comboStep = (this.comboStep + 1) % 3;
    if (kind === 'danda') this.dandaEquipped = true;
    if (!this.activeVehicle) {
      const lunge = kind === 'jump_slam' ? 3.8 : kind === 'kick' ? 2.6 : 1.5;
      this.knockX += Math.sin(this.yaw) * lunge;
      this.knockZ += Math.cos(this.yaw) * lunge;
      const anim: PlayerAnimName = kind === 'danda' ? 'Danda' : kind === 'kick' || kind === 'jump_slam' ? 'Kick' : 'Punch';
      this.glbModel?.playAnim(anim, 0.08, 1.15, true);
    }
  }

  public applyKnockback(dx: number, dz: number, strength = 6.5): void {
    this.knockX += dx * strength;
    this.knockZ += dz * strength;
  }

  public findSafeExitPos(v: VehicleDef, world: WorldData, doorOpen: boolean): { x: number; z: number } {
    const offsets = [
      { dx: Math.cos(v.yaw) * 1.65, dz: -Math.sin(v.yaw) * 1.65 },
      { dx: -Math.cos(v.yaw) * 1.65, dz: Math.sin(v.yaw) * 1.65 },
      { dx: -Math.sin(v.yaw) * 2.1, dz: -Math.cos(v.yaw) * 2.1 },
      { dx: Math.sin(v.yaw) * 2.1, dz: Math.cos(v.yaw) * 2.1 },
    ];
    for (const off of offsets) {
      const tx = v.x + off.dx;
      const tz = v.z + off.dz;
      const res = this.resolveCollisions(tx, tz, world, doorOpen, 0.42);
      if (Math.hypot(res.x - tx, res.z - tz) < 0.25) return { x: res.x, z: res.z };
    }
    return { x: v.x + Math.cos(v.yaw) * 1.45, z: v.z - Math.sin(v.yaw) * 1.45 };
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
    trafficColliders?: Array<{ x: number; z: number; r: number; yaw?: number; kind?: VehicleDef['kind']; name: string }>,
    vehicleHandles?: Map<string, VehicleVisualHandle>,
    rainSlip = false,
    onFuelEmpty?: (vehicle: VehicleDef) => void,
    joySensitivity = 1.0,
    sprintLocked = false,
    camDistance = 4.6,
    onSwimSplash?: () => void,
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
    const stageCfg = PLAYER_STAGE_APPEARANCE[stage];
    const rawMag = Math.hypot(inputX, inputY);
    const effJoy = this.activeVehicle ? 1.0 : THREE.MathUtils.clamp(joySensitivity, 0.5, 1.6);
    const scaledX = this.activeVehicle ? inputX : inputX * effJoy;
    const scaledY = this.activeVehicle ? inputY : inputY * effJoy;
    const mag = this.activeVehicle ? rawMag : Math.min(1.0, Math.hypot(scaledX, scaledY));
    this.isMoving = rawMag > 0.08 && !this.isBusy;

    let speedNorm = 0;
    let isRunningNow = false;
    let yawDelta = 0;

    // Apply decaying knockback / lunge recoil
    if (Math.hypot(this.knockX, this.knockZ) > 0.15 && !this.activeVehicle) {
      const kRes = this.resolveCollisions(this.x + this.knockX * dt, this.z + this.knockZ * dt, world, doorOpen, this.radius, true);
      this.x = kRes.x;
      this.z = kRes.z;
      this.knockX *= Math.max(0, 1 - dt * 8.5);
      this.knockZ *= Math.max(0, 1 - dt * 8.5);
    }

    if (this.activeVehicle && !this.isBusy) {
      this.isSwimming = false;
      this.waterDepth = 0;
      this.stance = 'stand';
      this.velX = 0;
      this.velZ = 0;
      const v = this.activeVehicle;
      const spec = VEHICLE_SPECS[v.kind];
      const upg = v.upgrades ?? { engine: 0, brakes: 0, tank: 0, body: 0 };
      const engineMult = 1 + upg.engine * 0.12;
      const brakeUpgMult = 1 + upg.brakes * 0.18;
      const tankBurnMult = Math.max(0.45, 1 - upg.tank * 0.18);
      const bodyDmgMult = Math.max(0.35, 1 - upg.body * 0.22);
      const usesFuel = v.usesFuel ?? spec.usesFuel;
      const maxFuel = v.maxFuel ?? spec.maxFuel;
      if (v.fuel === undefined) v.fuel = maxFuel;
      if (v.condition === undefined) v.condition = 100;

      const onRoad = world.isOnRoad(v.x, v.z);
      const surfaceGrip = onRoad === 'pakki' ? 1.0 : onRoad === 'gali' ? spec.galiGrip : spec.offroadGrip;
      const condPenalty = v.condition < 35 ? 0.62 + (v.condition / 35) * 0.38 : 1.0;
      const hasFuel = !usesFuel || v.fuel > 0.15;

      const throttle = Math.abs(inputY) > 0.06 ? inputY : 0;
      const steer = Math.abs(inputX) > 0.06 ? inputX : 0;
      const braking = throttle < -0.1 && v.speed > 0.55;
      const reversing = v.speed < -0.25 || (throttle < -0.1 && v.speed <= 0.55 && hasFuel);
      this.lastVehicleBraking = braking;
      this.lastVehicleReversing = reversing;

      this.boosting = hasFuel && boostPressed && this.boostFuel > 3 && throttle >= 0;
      if (this.boosting) {
        this.boostFuel = Math.max(0, this.boostFuel - dt * 32);
        this.camShake = Math.max(this.camShake, 0.11);
      } else {
        this.boostFuel = Math.min(100, this.boostFuel + dt * 16);
      }

      const baseMax = v.maxSpeed * engineMult * surfaceGrip * condPenalty;
      const maxSpd = this.boosting ? baseMax * 1.40 : baseMax;
      const effAccel = (this.boosting ? v.accel * 1.75 : v.accel) * engineMult * condPenalty;
      const wetFactor = rainSlip ? 0.78 : 1.0;

      if (!hasFuel && Math.abs(throttle) > 0.1) {
        if (Math.abs(v.speed) < 1.2) onFuelEmpty?.(v);
      }

      if (hasFuel && (throttle > 0 || this.boosting)) {
        const drive = this.boosting ? Math.max(1, throttle) : throttle;
        v.speed += effAccel * drive * dt;
      } else if (throttle < 0) {
        if (v.speed > 0.55) {
          v.speed += v.accel * spec.brakeMult * brakeUpgMult * wetFactor * throttle * dt;
        } else if (hasFuel) {
          v.speed += v.accel * 0.72 * throttle * dt;
        } else {
          v.speed *= Math.max(0, 1 - dt * 2.4);
        }
      } else {
        const drag = onRoad === 'pakki' ? 1.85 : onRoad === 'gali' ? 2.3 : 2.9;
        v.speed *= Math.max(0, 1 - dt * drag);
        if (Math.abs(v.speed) < 0.08) v.speed = 0;
      }
      v.speed = THREE.MathUtils.clamp(v.speed, -baseMax * spec.reverseRatio, maxSpd);

      // Realistic fuel burn while driving motorized vehicles
      if (usesFuel && Math.abs(v.speed) > 0.4) {
        const speedRatioBurn = Math.min(1.2, Math.abs(v.speed) / Math.max(1, v.maxSpeed));
        const boostMult = this.boosting ? 1.9 : 1.0;
        const prevFuel = v.fuel;
        v.fuel = Math.max(0, v.fuel - spec.fuelBurnPerSec * speedRatioBurn * boostMult * tankBurnMult * dt);
        if (prevFuel > 0.15 && v.fuel <= 0.15) {
          onFuelEmpty?.(v);
        }
      }

      // Vehicle-specific turning with speed scaling & brake/tyre upgrade grip
      const targetSteerAngle = -steer * 0.42;
      v.steerAngle = damp(v.steerAngle ?? 0, targetSteerAngle, 12, dt);
      if (Math.abs(v.speed) > 0.22) {
        const dirSign = v.speed >= 0 ? 1 : -1;
        const turnUpg = 1 + upg.brakes * 0.08;
        const gripTurn = rainSlip ? 0.88 : 1.0;
        v.yaw -= steer * v.turnRate * turnUpg * gripTurn * steerSensitivity * dirSign * Math.min(1, Math.abs(v.speed) / 4.0) * dt;
      }

      const distMove = v.speed * dt;
      const vx = Math.sin(v.yaw) * distMove;
      const vz = Math.cos(v.yaw) * distMove;
      const vRad = v.colliderRadius ?? spec.colliderRadius;
      const rawX = v.x + vx;
      const rawZ = v.z + vz;
      const next = this.resolveCollisions(rawX, rawZ, world, doorOpen, vRad);
      if (Math.hypot(next.x - rawX, next.z - rawZ) > 0.04 && Math.abs(v.speed) > 2.0) {
        const heavy = Math.abs(v.speed) > 8.5;
        this.camShake = Math.max(this.camShake, heavy ? 0.55 : 0.25);
        v.condition = Math.max(5, v.condition - (heavy ? 5.5 : 2.0) * bodyDmgMult);
        onBump?.('wall', 'Deewar', heavy, next.x, next.z);
        v.speed = -v.speed * 0.24;
      }
      v.x = next.x;
      v.z = next.z;

      // Collisions against AI traffic vehicles & other parked vehicles
      const checkVehHit = (ox: number, oz: number, or: number, label: string) => {
        const dx = v.x - ox;
        const dz = v.z - oz;
        const d = Math.hypot(dx, dz);
        const minD = vRad + or;
        if (d < minD && d > 0.01) {
          const push = minD - d + 0.06;
          v.x += (dx / d) * push;
          v.z += (dz / d) * push;
          if (Math.abs(v.speed) > 2.2) {
            const heavy = Math.abs(v.speed) > 7.5;
            this.camShake = Math.max(this.camShake, heavy ? 0.5 : 0.22);
            v.condition = Math.max(5, (v.condition ?? 100) - (heavy ? 4.8 : 1.6) * bodyDmgMult);
            onBump?.('vehicle', label, heavy, (v.x + ox) * 0.5, (v.z + oz) * 0.5);
            v.speed = -v.speed * 0.22;
          }
        }
      };
      if (trafficColliders) {
        for (const tc of trafficColliders) checkVehHit(tc.x, tc.z, tc.r, tc.name);
      }
      for (const other of world.vehicles) {
        if (other.id === v.id) continue;
        const os = VEHICLE_SPECS[other.kind];
        checkVehHit(other.x, other.z, other.colliderRadius ?? os.colliderRadius, other.name);
      }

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
      speedNorm = Math.abs(v.speed) / Math.max(1, v.maxSpeed);
      this.isMoving = Math.abs(v.speed) > 0.25;

      const vm = vehicleMeshes.get(v.id);
      const vh = vehicleHandles?.get(v.id);
      const leanTarget = spec.leanFactor > 0 ? -steer * spec.leanFactor * Math.min(1, speedNorm) : 0;
      if (vm) {
        const bump = this.isMoving ? Math.sin(elapsed * 22) * (onRoad === 'pakki' ? 0.008 : onRoad === 'gali' ? 0.028 : 0.044) * speedNorm : 0;
        vm.position.set(v.x, bump, v.z);
        vm.rotation.y = v.yaw;
        vm.rotation.z = damp(vm.rotation.z, leanTarget, 9, dt);
        if (vh) {
          vh.updateMotion(distMove, v.wheelRadius ?? spec.wheelRadius, v.steerAngle ?? 0, v.kind === 'cycle' ? distMove * 3.1 : 0);
        } else {
          vm.children.forEach((ch) => {
            if (ch.name === 'wheel_f' || ch.name === 'wheel_r') {
              ch.rotation.x += distMove / Math.max(0.24, spec.wheelRadius);
            } else if (ch.name === 'brake_light') {
              const mat = (ch as THREE.Mesh).material as THREE.MeshStandardMaterial;
              mat.emissiveIntensity = braking ? 2.6 : reversing ? 1.5 : 0.45;
            }
          });
        }
      }

      if (this.manualCamCooldown <= 0 && Math.abs(v.speed) > 0.8) {
        const desiredCam = v.speed < -0.5 ? v.yaw : v.yaw + Math.PI;
        let diff = desiredCam - this.camYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.camYaw += diff * Math.min(1, dt * (v.speed < -0.5 ? 2.2 : 4.5));
      }

      const sc = meta.heightScale;
      const seatPose =
        v.kind === 'cycle'
          ? { seatTop: spec.seatTop, seatZ: spec.seatZ, torsoX: 0.24, legX: -0.78, kneeX: 0.94, spread: 0.14, armX: -1.16, elbowX: -0.3, ankleX: -0.15 }
          : v.kind === 'bike'
            ? { seatTop: spec.seatTop, seatZ: spec.seatZ, torsoX: 0.18, legX: -0.92, kneeX: 1.14, spread: 0.16, armX: -1.04, elbowX: -0.34, ankleX: -0.18 }
            : v.kind === 'auto'
              ? { seatTop: spec.seatTop, seatZ: spec.seatZ, torsoX: 0.04, legX: -1.06, kneeX: 1.05, spread: 0.12, armX: -0.9, elbowX: -0.42, ankleX: 0.08 }
              : v.kind === 'car'
                ? { seatTop: spec.seatTop, seatZ: spec.seatZ, torsoX: 0.05, legX: -1.18, kneeX: 1.08, spread: 0.12, armX: -0.92, elbowX: -0.38, ankleX: 0.05 }
                : v.kind === 'pickup'
                  ? { seatTop: spec.seatTop, seatZ: spec.seatZ, torsoX: 0.05, legX: -1.15, kneeX: 1.06, spread: 0.13, armX: -0.95, elbowX: -0.36, ankleX: 0.05 }
                  : { seatTop: spec.seatTop, seatZ: spec.seatZ, torsoX: 0.08, legX: -1.12, kneeX: 1.02, spread: 0.15, armX: -1.05, elbowX: -0.36, ankleX: 0.05 };

      // Animate GLB model on exact vehicle saddle (hide driver softly inside closed car/pickup cab if needed? keep visible through glass!)
      if (this.glbModel) {
        const gm = this.glbModel;
        const seatedRootY = seatPose.seatTop + 0.10 * sc - stageCfg.hipRestY;
        const seatX = v.kind === 'car' || v.kind === 'pickup' ? -0.32 : 0; // Indian right-hand drive sits on left/right inside cab (facing +Z, right side is -X!)
        gm.root.position.x = damp(gm.root.position.x, seatX, 16, dt);
        gm.root.position.y = damp(gm.root.position.y, seatedRootY, 16, dt);
        gm.root.position.z = damp(gm.root.position.z, seatPose.seatZ, 16, dt);
        gm.root.rotation.x = damp(gm.root.rotation.x, 0, 14, dt);
        gm.root.rotation.z = damp(gm.root.rotation.z, leanTarget * 0.65, 10, dt);
        gm.dandaProp.visible = false;
        gm.caneProp.visible = false;
        gm.shadowBlob.visible = false;
        // Scale down slightly inside closed cabins so head doesn't poke through roof
        gm.root.scale.setScalar(v.kind === 'car' ? 0.78 : v.kind === 'pickup' ? 0.84 : 1.0);
        if (v.kind === 'cycle') {
          const pedalRate = this.isMoving ? Math.max(0.45, speedNorm * 1.45) : 0.0;
          gm.playAnim('RideCycle', 0.18, pedalRate);
          if (!this.isMoving && gm.actions.RideCycle) {
            gm.actions.RideCycle.setEffectiveTimeScale(0);
          }
        } else {
          gm.playAnim('SitVehicle', 0.18, 1.0);
        }
        gm.mixer.update(dt);
        gm.setTalkingPulse(this.talking, elapsed);
      } else {
        // Fallback procedural rig vehicle pose
        const seatedY = seatPose.seatTop + 0.10 * sc;
        const pedalBob = v.kind === 'cycle' && this.isMoving ? Math.sin(elapsed * 10 * Math.max(0.5, speedNorm)) * 0.25 : 0;
        const steerTwist = steer * 0.18;
        this.rig.bodyGroup.position.x = damp(this.rig.bodyGroup.position.x, v.kind === 'car' || v.kind === 'pickup' ? -0.32 / sc : 0, 14, dt);
        this.rig.bodyGroup.position.y = damp(this.rig.bodyGroup.position.y, seatedY / sc, 16, dt);
        this.rig.bodyGroup.position.z = damp(this.rig.bodyGroup.position.z, seatPose.seatZ / sc, 16, dt);
        this.rig.bodyGroup.rotation.set(0, 0, -steer * 0.08 * speedNorm);
        this.rig.spinePivot.rotation.set(seatPose.torsoX + (this.boosting ? 0.14 : 0), steerTwist * 0.35, 0);
        this.rig.legLPivot.position.x = seatPose.spread;
        this.rig.legRPivot.position.x = -seatPose.spread;
        this.rig.legLPivot.rotation.x = seatPose.legX + pedalBob;
        this.rig.legRPivot.rotation.x = seatPose.legX - pedalBob;
        this.rig.kneeLPivot.rotation.x = seatPose.kneeX - pedalBob * 0.5;
        this.rig.kneeRPivot.rotation.x = seatPose.kneeX + pedalBob * 0.5;
        this.rig.armLPivot.rotation.x = seatPose.armX;
        this.rig.armRPivot.rotation.x = seatPose.armX;
        this.rig.elbowLPivot.rotation.x = seatPose.elbowX;
        this.rig.elbowRPivot.rotation.x = seatPose.elbowX;
        this.rig.dandaMesh.visible = false;
        this.rig.caneMesh.visible = false;
        this.rig.shadowBlob.visible = false;
      }
    } else {
      this.lastVehicleBraking = false;
      this.lastVehicleReversing = false;
      this.boosting = false;
      this.boostFuel = Math.min(100, this.boostFuel + dt * 16);
      if (this.glbModel) {
        this.glbModel.root.position.x = damp(this.glbModel.root.position.x, 0, 14, dt);
        this.glbModel.root.scale.setScalar(1.0);
      }

      // Evaluate Pokhar water depth & stair/plinth ground elevation BEFORE moving
      const gInfo = this.getGroundElevation(this.x, this.z, world);
      this.waterDepth = gInfo.waterDepth;
      const enteredDeep = !this.templateBounds && gInfo.inDeepWater;
      if (enteredDeep) {
        this.isSwimming = true;
        this.stance = 'stand';
        this.blocking = false;
        this.onGround = true;
        this.vy = 0;
      } else if (this.isSwimming && (gInfo.pNorm >= 0.87 || gInfo.onStep)) {
        this.isSwimming = false;
      }

      const targetStanceVal = this.isSwimming ? 0 : this.stance === 'prone' ? 2 : this.stance === 'crouch' ? 1 : 0;
      this.stanceBlend = damp(this.stanceBlend, targetStanceVal, 10, dt);

      // ON-FOOT MOVEMENT with smooth acceleration, joystick speed scaling, sprint lock, crouch/prone & swimming!
      let targetVx = 0;
      let targetVz = 0;
      const effSprint = !this.blocking && this.stance === 'stand' && (sprinting || sprintLocked);
      if (this.isMoving) {
        const fwdX = -Math.sin(this.camYaw);
        const fwdZ = -Math.cos(this.camYaw);
        const rightX = Math.cos(this.camYaw);
        const rightZ = -Math.sin(this.camYaw);

        const moveX = rightX * scaledX + fwdX * scaledY;
        const moveZ = rightZ * scaledX + fwdZ * scaledY;
        const norm = Math.hypot(moveX, moveZ) || 1;
        const dirX = moveX / norm;
        const dirZ = moveZ / norm;

        if (this.isSwimming) {
          isRunningNow = effSprint || mag > 0.9;
          const swimSpd = (isRunningNow ? 4.8 : 3.55) * meta.speedMult * Math.min(1, mag);
          targetVx = dirX * swimSpd;
          targetVz = dirZ * swimSpd;
        } else {
          const wadingFactor = this.waterDepth > 0.14 ? 0.78 : 1.0;
          isRunningNow = this.stance === 'stand' && !this.blocking && effSprint;
          const baseSpeed = this.stance === 'prone'
            ? 1.45
            : this.stance === 'crouch'
              ? 2.85
              : this.blocking
                ? 2.4
                : isRunningNow
                  ? 8.1
                  : 5.0;
          const targetSpeed = baseSpeed * meta.speedMult * wadingFactor * Math.min(1, mag);
          targetVx = dirX * targetSpeed;
          targetVz = dirZ * targetSpeed;
        }

        const targetYaw = Math.atan2(dirX, dirZ);
        let diff = targetYaw - this.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        yawDelta = diff;
        this.yaw += diff * (1 - Math.exp(-(this.isSwimming ? 7.5 : this.stance === 'prone' ? 6.5 : 12.5) * dt));

        if (this.manualCamCooldown <= 0 && Math.abs(scaledX) > 0.25 && scaledY > 0.15) {
          this.camYaw -= THREE.MathUtils.clamp(scaledX, -1, 1) * dt * 1.3;
        }
      }

      const accelRate = this.isSwimming ? 5.5 : this.isMoving ? 15.0 : 12.0;
      this.velX = damp(this.velX, targetVx, accelRate, dt);
      this.velZ = damp(this.velZ, targetVz, accelRate, dt);
      if (Math.hypot(this.velX, this.velZ) > 0.05) {
        const resolved = this.resolveCollisions(this.x + this.velX * dt, this.z + this.velZ * dt, world, doorOpen, this.radius, true);
        this.x = resolved.x;
        this.z = resolved.z;
      }

      // Distance-synced foot phase OR swim splash ripples!
      const distMoved = Math.hypot(this.x - prevX, this.z - prevZ);
      this.smoothSpeed = Math.hypot(this.velX, this.velZ);
      if (this.isSwimming) {
        this.swimRippleAccum += dt;
        const splashCd = this.smoothSpeed > 0.4 ? 0.46 : 1.25;
        if (this.swimRippleAccum >= splashCd) {
          this.swimRippleAccum = 0;
          onSwimSplash?.();
        }
        this.animPhase += dt * (this.smoothSpeed > 0.4 ? 5.6 : 2.3);
      } else if (this.waterDepth > 0.16 && this.smoothSpeed > 0.4) {
        this.swimRippleAccum += dt;
        if (this.swimRippleAccum >= 0.56) {
          this.swimRippleAccum = 0;
          onSwimSplash?.();
        }
      }

      const strideLen = isRunningNow ? stageCfg.strideRun : stageCfg.strideWalk;
      if (!this.isSwimming && this.onGround && distMoved > 0.002 && this.smoothSpeed > 0.35) {
        this.animPhase += (distMoved / strideLen) * Math.PI * 2;
        const curSin = Math.sin(this.animPhase);
        if ((this.lastSinPhase < 0 && curSin >= 0) || (this.lastSinPhase > 0 && curSin <= 0)) {
          if (this.stance === 'stand') onFootstep?.(isRunningNow);
          else if (this.stance === 'crouch' && Math.random() < 0.65) onFootstep?.(false);
        }
        this.lastSinPhase = curSin;
      } else if (this.onGround) {
        this.lastSinPhase = Math.sin(this.animPhase);
      }

      // Solid On-Foot Collisions (including EXACT 2D OBB push-out for BOTH parked & moving traffic vehicles!)
      if (!this.templateBounds) {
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
            if (this.isMoving && effSprint) onBump?.('npc', n.name, false, n.x, n.z);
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
          const obb = this.resolveVehicleOBB(this.x, this.z, this.radius, v.x, v.z, v.yaw, v.kind);
          if (obb.hit) {
            this.x = obb.x;
            this.z = obb.z;
          }
        }
        if (trafficColliders) {
          for (const tc of trafficColliders) {
            if (tc.kind && typeof tc.yaw === 'number') {
              const obb = this.resolveVehicleOBB(this.x, this.z, this.radius, tc.x, tc.z, tc.yaw, tc.kind);
              if (obb.hit) {
                this.x = obb.x;
                this.z = obb.z;
                onBump?.('vehicle', tc.name, false, (this.x + tc.x) * 0.5, (this.z + tc.z) * 0.5);
              }
            } else {
              const dx = this.x - tc.x;
              const dz = this.z - tc.z;
              const minD = this.radius + tc.r;
              const d = Math.hypot(dx, dz);
              if (d < minD && d > 0.001) {
                this.x = tc.x + (dx / d) * minD;
                this.z = tc.z + (dz / d) * minD;
                onBump?.('vehicle', tc.name, false, (this.x + tc.x) * 0.5, (this.z + tc.z) * 0.5);
              }
            }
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
      }

      // Re-sample ground/stair/water elevation at final post-collision position so feet NEVER sink into steps!
      const finalG = this.getGroundElevation(this.x, this.z, world);
      this.waterDepth = finalG.waterDepth;
      const sc = meta.heightScale;
      const floorY = this.isSwimming
        ? (this.smoothSpeed > 0.4 ? -0.34 : -1.02) * sc + Math.sin(elapsed * 2.8) * 0.045
        : finalG.y;

      if (this.isSwimming) {
        this.y = damp(this.y, floorY, 7.5, dt);
        this.vy = 0;
        this.onGround = true;
      } else if (!this.onGround) {
        this.vy -= 18 * dt;
        this.y += this.vy * dt;
        if (this.y <= floorY) {
          this.y = floorY;
          this.vy = 0;
          this.onGround = true;
        }
      } else {
        this.y = damp(this.y, floorY, 18, dt);
      }
      if (!wasOnGround && this.onGround && !this.isSwimming) {
        this.landSquash = 1.0;
        onLandDust?.();
        onFootstep?.(true);
      }

      const leanTarget = this.isSwimming
        ? THREE.MathUtils.clamp(-yawDelta * 0.35, -0.22, 0.22)
        : this.stance === 'prone'
          ? 0
          : THREE.MathUtils.clamp(-yawDelta * 0.14 * Math.min(1, this.smoothSpeed / 6), -0.075, 0.075);
      this.turnLean = damp(this.turnLean, leanTarget, 10, dt);

      if (this.attackTimer > 0) {
        this.attackTimer = Math.max(0, this.attackTimer - dt);
      } else {
        this.attackKind = 'none';
      }

      // Advance crawl cycle smoothly when moving in prone or crouch
      if (this.stance === 'prone' && this.smoothSpeed > 0.18) {
        this.crawlPhase += dt * (3.6 + this.smoothSpeed * 2.1);
      } else if (this.stance === 'crouch' && this.smoothSpeed > 0.2) {
        this.crawlPhase += dt * (2.6 + this.smoothSpeed * 1.9);
      }

      // Keep root upright when standing/walking/crouching; lay completely flat flush on ground when prone!
      const isSwMoving = this.isSwimming && this.smoothSpeed > 0.45;
      const targetRootRotX = this.isSwimming
        ? isSwMoving
          ? 1.12 + Math.sin(this.animPhase * 0.5) * 0.06
          : 0.14
        : this.stance === 'prone'
          ? Math.PI * 0.5 - 0.06
          : 0;
      const targetRootY = this.isSwimming
        ? 0
        : this.stance === 'prone'
          ? 0.14 * sc
          : 0;
      const targetRootZ = this.isSwimming
        ? isSwMoving
          ? -0.35 * sc
          : 0
        : this.stance === 'prone'
          ? -0.55 * sc
          : 0;
      const crouchAmt = THREE.MathUtils.clamp(this.stance === 'crouch' ? 1 : 0, 0, 1);
      this.uprightBlend = damp(this.uprightBlend, crouchAmt, 12, dt);

      // Drive skeletal GLB AnimationMixer + post-mixer anatomical bone overrides!
      if (this.glbModel) {
        const gm = this.glbModel;
        gm.root.position.y = damp(gm.root.position.y, targetRootY, 14, dt);
        gm.root.position.z = damp(gm.root.position.z, targetRootZ, 14, dt);
        gm.root.rotation.x = damp(gm.root.rotation.x, targetRootRotX, 11, dt);
        gm.root.rotation.z = damp(gm.root.rotation.z, this.turnLean, 10, dt);
        // Never squash scale.y — crouch uses real bent Hips/Thigh/Shin bones!
        gm.root.scale.set(1.0, 1.0, 1.0);

        gm.dandaProp.visible = this.dandaEquipped && !this.isSwimming && this.stance !== 'prone';
        gm.caneProp.visible = stageCfg.hasCane && !this.dandaEquipped && !this.isSwimming && this.stance === 'stand';
        gm.shadowBlob.visible = !this.isSwimming && this.waterDepth < 0.22;
        if (gm.shadowBlob.visible) {
          const heightAboveFloor = Math.max(0, this.y - finalG.y);
          const shScale = this.stance === 'prone' ? 1.35 : Math.max(0.55, 1.0 - heightAboveFloor * 0.22);
          gm.shadowBlob.position.y = finalG.y - this.y + 0.022;
          gm.shadowBlob.scale.set(shScale, this.stance === 'prone' ? shScale * 1.45 : shScale, 1);
          (gm.shadowBlob.material as THREE.MeshBasicMaterial).opacity = Math.max(0.2, 0.72 - heightAboveFloor * 0.2);
        }

        if (this.attackTimer > 0 && !this.isSwimming && this.stance !== 'prone') {
          // One-shot attack already triggered in startAttack()
        } else if (this.isSwimming) {
          gm.playAnim(isSwMoving ? 'Run' : 'Idle', 0.2, isSwMoving ? 0.65 : 0.7);
        } else if (!this.onGround) {
          if (gm.activeAnim !== 'Jump') gm.playAnim('Jump', 0.1, 1.0, true);
        } else if (this.blocking && this.stance === 'stand') {
          gm.playAnim('Block', 0.12, 1.0);
        } else if (this.stance === 'prone') {
          // Keep base clip at Idle so legs NEVER walk upright while lying flat!
          gm.playAnim('Idle', 0.15, 0.45);
        } else if (this.stance === 'crouch') {
          // Keep base clip at Idle and drive real crouch-walk stride via bones below!
          gm.playAnim('Idle', 0.14, 0.55);
        } else if (isRunningNow && this.smoothSpeed > 5.3 * meta.speedMult) {
          const ts = THREE.MathUtils.clamp(this.smoothSpeed / (8.1 * meta.speedMult), 0.85, 1.28);
          gm.playAnim('Run', 0.16, ts);
        } else if (this.smoothSpeed > 0.45) {
          const ts = THREE.MathUtils.clamp(this.smoothSpeed / (5.0 * meta.speedMult), 0.68, 1.38);
          gm.playAnim('Walk', 0.18, ts);
        } else if (Math.abs(yawDelta) > 0.22) {
          gm.playAnim(yawDelta > 0 ? 'TurnLeft' : 'TurnRight', 0.15, 1.15);
        } else {
          gm.playAnim('Idle', 0.22, 1.0);
        }
        gm.mixer.update(dt);

        // Post-mixer anatomical bone overrides (real Hips, Spine, Chest, Neck, Head, Thigh, Shin, Arm!)
        const b = gm.bones;
        const hips = b.get('Hips');
        const spine = b.get('Spine');
        const chest = b.get('Chest');
        const neck = b.get('Neck');
        const head = b.get('Head');
        const thighL = b.get('Thigh_L');
        const thighR = b.get('Thigh_R');
        const shinL = b.get('Shin_L');
        const shinR = b.get('Shin_R');
        const footL = b.get('Foot_L');
        const footR = b.get('Foot_R');
        const armL = b.get('UpperArm_L');
        const armR = b.get('UpperArm_R');
        const foreL = b.get('Forearm_L');
        const foreR = b.get('Forearm_R');

        if (this.stance === 'prone' && !this.isSwimming) {
          // Real belly-crawl on the ground!
          const moving = this.smoothSpeed > 0.18;
          const cw = moving ? Math.sin(this.crawlPhase) : 0;
          const breath = Math.sin(elapsed * 2.2) * 0.018;
          if (hips) {
            hips.position.y = stageCfg.hipRestY;
            hips.rotation.set(0, cw * 0.11, 0);
          }
          if (spine) spine.rotation.set(-0.06 + breath, -cw * 0.08, 0);
          if (chest) chest.rotation.set(-0.10 + breath, -cw * 0.08, 0);
          if (neck) neck.rotation.set(-0.56, 0, 0);
          if (head) head.rotation.set(-0.62, cw * 0.05, 0);

          // Arms extended ahead pulling on elbows alternately
          if (armL) armL.rotation.set(-2.32 + cw * 0.52, 0, -0.28);
          if (armR) armR.rotation.set(-2.32 - cw * 0.52, 0, 0.28);
          if (foreL) foreL.rotation.set(-0.88 - Math.max(0, cw) * 0.42, 0, 0);
          if (foreR) foreR.rotation.set(-0.88 - Math.max(0, -cw) * 0.42, 0, 0);

          // Legs flat behind with low alternating frog-crawl push
          if (thighL) thighL.rotation.set(0.06 - (moving ? Math.max(0, -cw) * 0.34 : 0), 0, -0.14);
          if (thighR) thighR.rotation.set(0.06 - (moving ? Math.max(0, cw) * 0.34 : 0), 0, 0.14);
          if (shinL) shinL.rotation.set(0.18 + (moving ? Math.max(0, -cw) * 0.62 : 0), 0, 0);
          if (shinR) shinR.rotation.set(0.18 + (moving ? Math.max(0, cw) * 0.62 : 0), 0, 0);
          if (footL) footL.rotation.set(0.65, 0, 0);
          if (footR) footR.rotation.set(0.65, 0, 0);
        } else if (this.stance === 'crouch' && !this.isSwimming) {
          // Real bent-knee stealth crouch (feet planted flush, NO scale.y squash!)
          const moving = this.smoothSpeed > 0.2;
          const sw = moving ? Math.sin(this.crawlPhase) : 0;
          const bob = moving ? Math.abs(sw) * 0.032 : Math.sin(elapsed * 2.5) * 0.008;
          if (hips) {
            hips.position.y = stageCfg.hipRestY - 0.29 + bob;
            hips.rotation.set(0.10, sw * 0.08, 0);
          }
          if (spine) spine.rotation.set(0.18, -sw * 0.05, 0);
          if (chest) chest.rotation.set(0.12, -sw * 0.05, 0);
          if (neck) neck.rotation.set(-0.16, 0, 0);
          if (head) head.rotation.set(-0.22, 0, 0);

          if (thighL) thighL.rotation.set(-1.08 + sw * 0.34, 0, -0.06);
          if (thighR) thighR.rotation.set(-1.08 - sw * 0.34, 0, 0.06);
          if (shinL) shinL.rotation.set(1.36 - Math.max(0, sw) * 0.25, 0, 0);
          if (shinR) shinR.rotation.set(1.36 - Math.max(0, -sw) * 0.25, 0, 0);
          if (footL) footL.rotation.set(-0.28, 0, 0);
          if (footR) footR.rotation.set(-0.28, 0, 0);

          if (armL) armL.rotation.set(-0.35 - sw * 0.24, 0, -0.14);
          if (armR) armR.rotation.set(-0.35 + sw * 0.24, 0, 0.14);
          if (foreL) foreL.rotation.set(-0.82, 0, 0);
          if (foreR) foreR.rotation.set(-0.82, 0, 0);
        } else if (!this.isSwimming && this.attackTimer <= 0 && !this.blocking) {
          // Upright Humanistic Posture Stabilizer — eliminates forward hunched lean while walking/running!
          if (hips) hips.rotation.x *= isRunningNow ? 0.35 : 0.08;
          if (spine) spine.rotation.x *= isRunningNow ? 0.38 : 0.10;
          if (chest) chest.rotation.x *= isRunningNow ? 0.40 : 0.10;
          if (neck) neck.rotation.x = THREE.MathUtils.lerp(neck.rotation.x, 0, 0.78);
        }

        gm.setTalkingPulse(this.talking, elapsed);
      } else {
        // Fallback procedural rig animation while GLB loads or if unavailable
        this.rig.shadowBlob.visible = !this.isSwimming && this.waterDepth < 0.22;
        if (this.rig.shadowBlob.visible) {
          const heightAboveFloor = Math.max(0, this.y - finalG.y);
          const shScale = this.stance === 'prone' ? 1.35 : Math.max(0.55, 1.0 - heightAboveFloor * 0.22);
          this.rig.shadowBlob.position.y = (finalG.y - this.y) / (this.rig.root.scale.y || 1) + 0.022;
          this.rig.shadowBlob.scale.set(shScale, shScale, 1);
        }

        const moveTarget = this.smoothSpeed > 0.35 && this.onGround ? Math.min(1, this.smoothSpeed / 4.2) : 0;
        const runTarget = isRunningNow && this.onGround ? 1 : 0;
        this.moveBlend = damp(this.moveBlend, moveTarget, 10, dt);
        this.runBlend = damp(this.runBlend, runTarget, 8, dt);
        this.airBlend = damp(this.airBlend, this.onGround ? 0 : 1, 14, dt);
        this.blockBlend = damp(this.blockBlend, this.blocking ? 1 : 0, 14, dt);

        const sinP = Math.sin(this.animPhase);
        const cosP = Math.cos(this.animPhase);
        const cw = this.smoothSpeed > 0.18 ? Math.sin(this.crawlPhase) : 0;
        const ampLeg = (0.52 + this.runBlend * 0.32) * this.moveBlend;
        const hunch = stage === 'budhapa' ? 0.08 : 0;
        const landDip = Math.sin(this.landSquash * Math.PI) * 0.11;
        this.rig.bodyGroup.position.x = cosP * 0.014 * this.moveBlend;
        this.rig.bodyGroup.position.y =
          this.stance === 'prone'
            ? 0.16
            : this.stance === 'crouch'
              ? 0.62 + Math.abs(cw) * 0.03 - landDip
              : 0.90 + Math.abs(sinP) * (0.042 + this.runBlend * 0.04) * this.moveBlend - landDip;
        this.rig.bodyGroup.position.z = this.stance === 'prone' ? -0.45 : 0;
        this.rig.bodyGroup.rotation.set(
          this.isSwimming
            ? targetRootRotX
            : this.stance === 'prone'
              ? 1.48
              : this.stance === 'crouch'
                ? 0.22
                : this.runBlend * 0.055 * this.moveBlend + hunch,
          sinP * 0.05 * this.moveBlend,
          this.turnLean,
        );
        if (this.stance === 'prone') {
          this.rig.legLPivot.rotation.x = -Math.max(0, -cw) * 0.32;
          this.rig.legRPivot.rotation.x = -Math.max(0, cw) * 0.32;
          this.rig.kneeLPivot.rotation.x = Math.max(0, -cw) * 0.55;
          this.rig.kneeRPivot.rotation.x = Math.max(0, cw) * 0.55;
          this.rig.armLPivot.rotation.x = -2.25 + cw * 0.45;
          this.rig.armRPivot.rotation.x = -2.25 - cw * 0.45;
        } else if (this.stance === 'crouch') {
          this.rig.legLPivot.rotation.x = -0.95 + cw * 0.3;
          this.rig.legRPivot.rotation.x = -0.95 - cw * 0.3;
          this.rig.kneeLPivot.rotation.x = 1.25;
          this.rig.kneeRPivot.rotation.x = 1.25;
          this.rig.armLPivot.rotation.x = -0.35 - cw * 0.22;
          this.rig.armRPivot.rotation.x = -0.35 + cw * 0.22;
        } else {
          this.rig.legLPivot.rotation.x = this.isSwimming ? sinP * 0.45 : sinP * ampLeg;
          this.rig.legRPivot.rotation.x = this.isSwimming ? -sinP * 0.45 : -sinP * ampLeg;
          this.rig.kneeLPivot.rotation.x = Math.max(0, sinP) * 0.65 * this.moveBlend + landDip * 2.2;
          this.rig.kneeRPivot.rotation.x = Math.max(0, -sinP) * 0.65 * this.moveBlend + landDip * 2.2;
          this.rig.armLPivot.rotation.x = this.isSwimming ? -1.4 + sinP * 0.65 : -sinP * 0.52 * this.moveBlend;
          this.rig.armRPivot.rotation.x = this.isSwimming ? -1.4 - sinP * 0.65 : this.dandaEquipped ? -0.52 : sinP * 0.52 * this.moveBlend;
        }
        this.rig.dandaMesh.visible = this.dandaEquipped && !this.isSwimming && this.stance !== 'prone';
        this.rig.caneMesh.visible = stageCfg.hasCane && !this.dandaEquipped && !this.isSwimming && this.stance === 'stand';
        animateBlink(this.rig, elapsed, 0.5);
        animateMouthTalk(this.rig, this.talking, elapsed);
      }
    }

    this.group.position.set(this.x, this.y, this.z);
    this.group.rotation.y = this.yaw;

    // Dynamic FOV kick when speeding or Nitro boosting
    const targetFov = this.activeVehicle ? 60 + speedNorm * 10 + (this.boosting ? 11 : 0) : inInterior ? 56 : 60;
    if (Math.abs(camera.fov - targetFov) > 0.1) {
      camera.fov = damp(camera.fov, targetFov, 7, dt);
      camera.updateProjectionMatrix();
    }

    // SMOOTH THIRD-PERSON FREE-LOOK CAMERA (TPP View Distance slider + look all the way up at sky/clouds!)
    const tb = this.templateBounds;
    const baseY = tb ? tb.originY : this.isSwimming ? 0.08 : Math.max(0, this.y);
    const clampedDist = THREE.MathUtils.clamp(camDistance, 2.8, 9.0);
    const useDist = tb ? Math.min(3.5, clampedDist) : inInterior ? Math.min(4.1, clampedDist) : this.activeVehicle ? Math.max(4.6, clampedDist * 1.24) : clampedDist;
    const usePitch = inInterior || tb
      ? THREE.MathUtils.clamp(this.camPitch, -0.32, 0.55)
      : THREE.MathUtils.clamp(this.camPitch, -0.82, 1.08);

    const stanceCamDrop = this.isSwimming ? -0.32 : this.stance === 'prone' ? -0.82 : this.stance === 'crouch' ? -0.38 : 0;
    const lookAhead = this.activeVehicle ? Math.min(1.1, speedNorm * 1.1) : this.smoothSpeed > 0.5 ? 0.32 : 0;
    // Negative pitch lets the camera drop low and tilt UP toward sky, sun, clouds & stars!
    const skyLift = usePitch < 0 ? Math.min(4.4, -usePitch * 5.2) : 0;
    const targetY = this.activeVehicle
      ? 1.55 + skyLift * 0.75
      : baseY + (stage === 'bachpan' ? 1.15 : 1.44) + stanceCamDrop + skyLift;
    const desiredLookX = this.x + Math.sin(this.yaw) * lookAhead - Math.sin(this.camYaw) * skyLift * 0.65;
    const desiredLookZ = this.z + Math.cos(this.yaw) * lookAhead - Math.cos(this.camYaw) * skyLift * 0.65;

    if (!this.camInitialized) {
      this.camLookTarget.set(desiredLookX, targetY, desiredLookZ);
      this.camSafeDist = useDist;
      this.camInitialized = true;
    } else {
      this.camLookTarget.x = damp(this.camLookTarget.x, desiredLookX, 12, dt);
      this.camLookTarget.y = damp(this.camLookTarget.y, targetY, 10, dt);
      this.camLookTarget.z = damp(this.camLookTarget.z, desiredLookZ, 12, dt);
    }

    let hitDist = useDist;
    const dirCamX = Math.sin(this.camYaw) * Math.cos(usePitch);
    const dirCamZ = Math.cos(this.camYaw) * Math.cos(usePitch);
    if (!tb) {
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
            if (c.r < 0.35) continue;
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
    }
    const distRate = hitDist < this.camSafeDist ? 18 : 6;
    this.camSafeDist = damp(this.camSafeDist, hitDist, distRate, dt);

    const shakeX = (Math.random() - 0.5) * this.camShake * 0.45;
    const shakeY = (Math.random() - 0.5) * this.camShake * 0.35;
    let camX = this.x + dirCamX * this.camSafeDist + shakeX;
    let camZ = this.z + dirCamZ * this.camSafeDist;
    const pivotY = this.activeVehicle ? 1.48 : baseY + (stage === 'bachpan' ? 1.1 : 1.42) + stanceCamDrop;
    const rawCamY = pivotY + Math.sin(usePitch) * this.camSafeDist + 0.36;
    const maxCamY = tb ? tb.originY + 2.65 : baseY + Math.max(5.5, useDist * 1.15);
    const camY = THREE.MathUtils.clamp(rawCamY, (tb ? tb.originY : 0) + 0.42, maxCamY) + shakeY;
    if (tb) {
      camX = THREE.MathUtils.clamp(camX, -tb.halfW + 0.35, tb.halfW - 0.35);
      camZ = THREE.MathUtils.clamp(camZ, -tb.halfD + 0.35, tb.halfD - 0.35);
    }

    this.camTargetPos.set(camX, camY, camZ);
    camera.position.x = damp(camera.position.x, this.camTargetPos.x, 12, dt);
    camera.position.y = damp(camera.position.y, this.camTargetPos.y, 10, dt);
    camera.position.z = damp(camera.position.z, this.camTargetPos.z, 12, dt);
    camera.lookAt(this.camLookTarget);
  }

  private getGroundElevation(
    x: number,
    z: number,
    world: WorldData,
  ): { y: number; waterDepth: number; inDeepWater: boolean; onStep: boolean; pNorm: number } {
    if (this.templateBounds) {
      return { y: this.templateBounds.originY, waterDepth: 0, inDeepWater: false, onStep: false, pNorm: 9 };
    }
    let y = 0;
    let onStep = false;

    // 1. Apna Ghar tiled interior floor (0.18m high in villageBuilder.ts)
    if (world.isInsidePlayerHome(x, z)) {
      y = Math.max(y, 0.18);
      onStep = true;
    }

    // 2. Pokhar west concrete ghat steps (5 steps: s = 0..4, yTop = 0.54 - s * 0.09)
    const relPX = x - POKHAR_CENTER.x;
    const relPZ = z - POKHAR_CENTER.z;
    if (Math.abs(relPZ) <= 6.55) {
      for (let s = 0; s < 5; s++) {
        const cx = -POKHAR_CENTER.rx + 1.6 + s * 1.15;
        if (Math.abs(relPX - cx) <= 1.32) {
          y = Math.max(y, 0.54 - s * 0.09);
          onStep = true;
        }
      }
    }

    // 3. Pokhar depth profile (water surface at y = 0.08)
    const pNorm = Math.hypot(relPX / POKHAR_CENTER.rx, relPZ / POKHAR_CENTER.rz);
    let waterDepth = 0;
    let inDeepWater = false;
    if (!onStep && pNorm < 0.98) {
      if (pNorm < 0.84) {
        inDeepWater = true;
        waterDepth = 1.2;
      } else {
        const t = (0.98 - pNorm) / 0.14; // 0 at dry bank -> 1 at deep edge
        y = THREE.MathUtils.lerp(0.055, -0.45, t);
        waterDepth = Math.max(0, 0.08 - y);
      }
    }

    // 4. All 108 village house front steps (yTop = 0.16) & plinths (yTop = 0.32) in house local rotated space
    for (let i = 0; i < world.houses.length; i++) {
      const h = world.houses[i];
      const dx = x - h.x;
      const dz = z - h.z;
      const quickR = Math.max(h.w, h.d) * 0.72 + 1.2;
      if (dx * dx + dz * dz > quickR * quickR) continue;
      const cr = Math.cos(h.rotation);
      const sr = Math.sin(h.rotation);
      const lx = dx * cr - dz * sr;
      const lz = dx * sr + dz * cr;
      const stepHalfW = (h.style === 'dukan_front' ? 2.8 : 1.55) * 0.5 + 0.12;
      if (Math.abs(lx) <= stepHalfW && Math.abs(lz - (h.d * 0.5 + 0.34)) <= 0.32) {
        y = Math.max(y, 0.16);
        onStep = true;
      }
      if (Math.abs(lx) <= h.w * 0.5 + 0.24 && Math.abs(lz) <= h.d * 0.5 + 0.24) {
        y = Math.max(y, 0.32);
        onStep = true;
      }
    }

    // 5. Landmark steps & raised bases (Mandir, Masjid, Samudayik, Vidyalaya, Chowk, Shauchalaya)
    for (let i = 0; i < world.landmarks.length; i++) {
      const lm = world.landmarks[i];
      const dx = x - lm.x;
      const dz = z - lm.z;
      const hw = lm.w * 0.5;
      const hd = lm.d * 0.5;
      if (lm.kind === 'mandir') {
        if (Math.abs(dx) <= hw + 0.35 && Math.abs(dz) <= hd + 0.35) {
          y = Math.max(y, 0.24);
          onStep = true;
        }
        if (Math.abs(dx) <= hw + 0.08 && Math.abs(dz) <= hd + 0.08) {
          y = Math.max(y, 0.7);
          onStep = true;
        }
      } else if (lm.kind === 'masjid' && Math.abs(dx) <= 1.7 && Math.abs(dz - (hd + 0.3)) <= 0.42) {
        y = Math.max(y, 0.2);
        onStep = true;
      } else if (lm.kind === 'samudayik' && Math.abs(dx) <= 1.7 && Math.abs(dz - (hd + 0.34)) <= 0.42) {
        y = Math.max(y, 0.18);
        onStep = true;
      } else if (lm.kind === 'shauchalaya' && Math.abs(dx) <= hw * 0.78 + 0.15 && Math.abs(dz - (hd + 0.26)) <= 0.38) {
        y = Math.max(y, 0.16);
        onStep = true;
      } else if (lm.kind === 'vidyalaya' && Math.abs(dx) <= hw * 0.5 + 0.2 && Math.abs(dz - (hd + 0.35)) <= 0.55) {
        y = Math.max(y, 0.18);
        onStep = true;
      } else if (lm.kind === 'chowk' && Math.abs(dx) <= hw + 0.2 && Math.abs(dz) <= hd + 0.2) {
        y = Math.max(y, 0.08);
      }
    }

    return { y, waterDepth, inDeepWater, onStep, pNorm };
  }

  private resolveVehicleOBB(
    px: number,
    pz: number,
    rad: number,
    vx: number,
    vz: number,
    vyaw: number,
    kind: VehicleDef['kind'],
  ): { x: number; z: number; hit: boolean } {
    let hw = 0.85;
    let hl = 1.5;
    if (kind === 'cycle') {
      hw = 0.34;
      hl = 0.94;
    } else if (kind === 'bike') {
      hw = 0.4;
      hl = 1.06;
    } else if (kind === 'auto') {
      hw = 0.86;
      hl = 1.54;
    } else if (kind === 'tractor') {
      hw = 1.14;
      hl = 1.66;
    } else if (kind === 'car') {
      hw = 0.94;
      hl = 2.04;
    } else if (kind === 'pickup') {
      hw = 0.96;
      hl = 2.04;
    }

    const dx = px - vx;
    const dz = pz - vz;
    if (dx * dx + dz * dz > (hl + rad + 1.4) * (hl + rad + 1.4)) {
      return { x: px, z: pz, hit: false };
    }
    const c = Math.cos(vyaw);
    const s = Math.sin(vyaw);
    let lx = dx * c - dz * s;
    let lz = dx * s + dz * c;
    const cx = Math.max(-hw, Math.min(lx, hw));
    const cz = Math.max(-hl, Math.min(lz, hl));
    const ex = lx - cx;
    const ez = lz - cz;
    const d2 = ex * ex + ez * ez;
    if (d2 >= rad * rad) return { x: px, z: pz, hit: false };

    if (d2 > 0.00001) {
      const d = Math.sqrt(d2);
      const push = rad - d + 0.015;
      lx += (ex / d) * push;
      lz += (ez / d) * push;
    } else {
      const dl = Math.abs(lx + hw);
      const dr = Math.abs(hw - lx);
      const dt = Math.abs(lz + hl);
      const db = Math.abs(hl - lz);
      const m = Math.min(dl, dr, dt, db);
      if (m === dl) lx = -hw - rad - 0.015;
      else if (m === dr) lx = hw + rad + 0.015;
      else if (m === dt) lz = -hl - rad - 0.015;
      else lz = hl + rad + 0.015;
    }
    return {
      x: vx + lx * c + lz * s,
      z: vz - lx * s + lz * c,
      hit: true,
    };
  }

  private resolveCollisions(
    nx: number,
    nz: number,
    world: WorldData,
    doorOpen: boolean,
    rad: number,
    allowWater = false,
  ): { x: number; z: number } {
    if (this.templateBounds) {
      return {
        x: THREE.MathUtils.clamp(nx, -this.templateBounds.halfW + 0.65, this.templateBounds.halfW - 0.65),
        z: THREE.MathUtils.clamp(nz, -this.templateBounds.halfD + 0.65, this.templateBounds.halfD - 0.65),
      };
    }
    let x = Math.max(-WORLD_HALF + 8, Math.min(WORLD_HALF - 8, nx));
    let z = Math.max(-WORLD_HALF + 8, Math.min(WORLD_HALF - 8, nz));

    for (const b of world.collidersBox) {
      if (b.kind === 'door' && doorOpen) continue;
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

    if (!allowWater) {
      const pdx = (x - POKHAR_CENTER.x) / (POKHAR_CENTER.rx - 2.6);
      const pdz = (z - POKHAR_CENTER.z) / (POKHAR_CENTER.rz - 2.6);
      const pNorm = pdx * pdx + pdz * pdz;
      if (pNorm < 1.0 && pNorm > 0.0001) {
        const k = 1.0 / Math.sqrt(pNorm);
        x = POKHAR_CENTER.x + pdx * k * (POKHAR_CENTER.rx - 2.6);
        z = POKHAR_CENTER.z + pdz * k * (POKHAR_CENTER.rz - 2.6);
      }
    }

    return { x, z };
  }
}
