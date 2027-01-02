import * as THREE from 'three';
import { VEHICLE_SPECS } from './constants';
import type { VehicleKind, VillagerNPC } from './types';
import { buildVehicleMesh } from './villageBuilder';
import type { VehicleModelLoader, VehicleVisualHandle } from './vehicleModelLoader';

export interface TrafficAgent {
  id: string;
  kind: VehicleKind;
  name: string;
  plate: string;
  color: number;
  waypoints: Array<{ x: number; z: number }>;
  wpIdx: number;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  cruiseSpeed: number;
  colliderRadius: number;
  wheelRadius: number;
  steerAngle: number;
  hornCooldown: number;
  waitTimer: number;
  group: THREE.Group;
  handle: VehicleVisualHandle | null;
}

/**
 * Lightweight Phase 7 Village AI Traffic System.
 * Strictly follows EXISTING road coordinates from worldData.ts (zero map edits!):
 *   - Main Pakki Sadak (z = 0, width 10m): Indian left-hand lanes at z = -2.35 (+X east) & z = +2.35 (-X west)
 *   - Vidyalaya Marg (x = 0, width 8.2m): x = +1.95 (-Z north) & x = -1.95 (+Z south)
 *   - Uttar Bypass Road (z = -158) & Dakshin Bypass Road (z = +158)
 * Capped at 6 AI vehicles to prevent overcrowding and maintain smooth Android FPS.
 */
export class TrafficSystem {
  public agents: TrafficAgent[] = [];
  private container = new THREE.Group();
  private loader: VehicleModelLoader;
  private disposed = false;

  constructor(scene: THREE.Scene, loader: VehicleModelLoader) {
    this.loader = loader;
    this.container.name = 'village_traffic';
    scene.add(this.container);
    this.spawnFleet();
  }

  private spawnFleet(): void {
    // 6 balanced, non-overlapping loops along existing roads (Indian left-hand lane offsets!)
    const defs: Array<{
      id: string;
      kind: VehicleKind;
      name: string;
      plate: string;
      color: number;
      cruiseSpeed: number;
      startIdx: number;
      waypoints: Array<{ x: number; z: number }>;
    }> = [
      // 1. Eastbound/Westbound Auto-Rickshaw on Main Pakki Sadak
      {
        id: 'ai_auto_1',
        kind: 'auto',
        name: 'Village Tempo',
        plate: 'BR-56 PA 1104',
        color: 0x1b6b3a,
        cruiseSpeed: 7.2,
        startIdx: 0,
        waypoints: [
          { x: -120, z: -2.35 },
          { x: 165, z: -2.35 },
          { x: 165, z: 2.35 },
          { x: -120, z: 2.35 },
        ],
      },
      // 2. Maruti Car cruising Main Pakki Sadak (opposite phase!)
      {
        id: 'ai_car_1',
        kind: 'car',
        name: 'Arwal Taxi Car',
        plate: 'BR-56 C 0921',
        color: 0xe8edf2,
        cruiseSpeed: 8.8,
        startIdx: 2,
        waypoints: [
          { x: -185, z: -2.35 },
          { x: 190, z: -2.35 },
          { x: 190, z: 2.35 },
          { x: -185, z: 2.35 },
        ],
      },
      // 3. Splendor Bike on Vidyalaya Marg (North-South spine)
      {
        id: 'ai_bike_1',
        kind: 'bike',
        name: 'Gaon Bike',
        plate: 'BR-56 D 3318',
        color: 0xb91c1c,
        cruiseSpeed: 7.8,
        startIdx: 0,
        waypoints: [
          { x: 1.95, z: 145 },
          { x: 1.95, z: -145 },
          { x: -1.95, z: -145 },
          { x: -1.95, z: 145 },
        ],
      },
      // 4. Chhota Hathi Goods Pickup on Uttar Bypass <-> Main Sadak loop (stays clear of buildings!)
      {
        id: 'ai_pickup_1',
        kind: 'pickup',
        name: 'Kisan Pickup',
        plate: 'BR-56 G 7710',
        color: 0x1d4ed8,
        cruiseSpeed: 6.5,
        startIdx: 0,
        waypoints: [
          { x: -195, z: -156.5 },
          { x: 195, z: -156.5 },
          { x: 195, z: -159.5 },
          { x: -195, z: -159.5 },
        ],
      },
      // 5. Kisan Tractor on Dakshin Bypass Road (near outer khet!)
      {
        id: 'ai_tractor_1',
        kind: 'tractor',
        name: 'Sarpanch Tractor',
        plate: 'BR-56 T 4208',
        color: 0xc92a2a,
        cruiseSpeed: 4.8,
        startIdx: 0,
        waypoints: [
          { x: -185, z: 156.4 },
          { x: 185, z: 156.4 },
          { x: 185, z: 159.6 },
          { x: -185, z: 159.6 },
        ],
      },
      // 6. Hero Cycle meandering Purab/Main shoulder near Chowk-Bazar-School
      {
        id: 'ai_cycle_1',
        kind: 'cycle',
        name: 'Villager Cycle',
        plate: 'CYCLE',
        color: 0x1e2421,
        cruiseSpeed: 3.4,
        startIdx: 1,
        waypoints: [
          { x: -72, z: -2.9 },
          { x: 88, z: -2.9 },
          { x: 88, z: 2.9 },
          { x: -72, z: 2.9 },
        ],
      },
    ];

    for (const d of defs) {
      const spec = VEHICLE_SPECS[d.kind];
      const startWp = d.waypoints[d.startIdx % d.waypoints.length];
      const nextWp = d.waypoints[(d.startIdx + 1) % d.waypoints.length];
      const yaw = Math.atan2(nextWp.x - startWp.x, nextWp.z - startWp.z);
      const group = new THREE.Group();
      // Immediate lightweight procedural fallback while GLB streams in
      const fallback = buildVehicleMesh({
        id: d.id,
        kind: d.kind,
        name: d.name,
        plate: d.plate,
        x: startWp.x,
        z: startWp.z,
        yaw,
        speed: 0,
        maxSpeed: d.cruiseSpeed,
        accel: 6,
        turnRate: 2,
        color: d.color,
      });
      group.add(fallback);
      group.position.set(startWp.x, 0, startWp.z);
      group.rotation.y = yaw;
      this.container.add(group);

      const agent: TrafficAgent = {
        id: d.id,
        kind: d.kind,
        name: d.name,
        plate: d.plate,
        color: d.color,
        waypoints: d.waypoints,
        wpIdx: (d.startIdx + 1) % d.waypoints.length,
        x: startWp.x,
        z: startWp.z,
        yaw,
        speed: d.cruiseSpeed * 0.5,
        cruiseSpeed: d.cruiseSpeed,
        colliderRadius: spec.colliderRadius,
        wheelRadius: spec.wheelRadius,
        steerAngle: 0,
        hornCooldown: 4 + Math.random() * 6,
        waitTimer: 0,
        group,
        handle: null,
      };
      this.agents.push(agent);

      // Upgrade asynchronously to cached optimized GLB (no beam mesh overhead for distant AI traffic)
      void this.loader.instantiate(d.kind, d.color, d.plate, false).then((handle) => {
        if (!handle || this.disposed) {
          handle?.dispose();
          return;
        }
        group.remove(fallback);
        group.add(handle.root);
        agent.handle = handle;
      });
    }
  }

  public update(
    dt: number,
    playerX: number,
    playerZ: number,
    playerInVehicle: boolean,
    npcs: VillagerNPC[],
    darkLightsOn: boolean,
    onTrafficHorn?: (kind: VehicleKind, volScale: number) => void,
  ): void {
    for (const a of this.agents) {
      a.hornCooldown = Math.max(0, a.hornCooldown - dt);
      const wp = a.waypoints[a.wpIdx];
      const dx = wp.x - a.x;
      const dz = wp.z - a.z;
      const distWp = Math.hypot(dx, dz);

      if (distWp < 2.2) {
        a.wpIdx = (a.wpIdx + 1) % a.waypoints.length;
      }

      const desiredYaw = Math.atan2(dx, dz);
      let yawDiff = desiredYaw - a.yaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

      const fx = Math.sin(a.yaw);
      const fz = Math.cos(a.yaw);

      // Check obstacle headway ahead: player, other AI traffic, NPCs
      let blocked = false;
      let honk = false;
      const checkDist = a.colliderRadius + 4.8;

      const px = playerX - a.x;
      const pz = playerZ - a.z;
      const pFwd = px * fx + pz * fz;
      const pLat = Math.abs(px * fz - pz * fx);
      if (pFwd > 0.3 && pFwd < checkDist + (playerInVehicle ? 2.2 : 0.6) && pLat < a.colliderRadius + 1.35) {
        blocked = true;
        honk = pFwd < checkDist + 0.5;
      }

      if (!blocked) {
        for (const b of this.agents) {
          if (b === a) continue;
          const bx = b.x - a.x;
          const bz = b.z - a.z;
          const bFwd = bx * fx + bz * fz;
          const bLat = Math.abs(bx * fz - bz * fx);
          if (bFwd > 0.2 && bFwd < a.colliderRadius + b.colliderRadius + 5.5 && bLat < Math.max(a.colliderRadius, b.colliderRadius) + 1.1) {
            blocked = true;
            break;
          }
        }
      }

      // Lightweight NPC avoidance check only within 85m of player
      const distToPlayer = Math.hypot(playerX - a.x, playerZ - a.z);
      if (!blocked && distToPlayer < 85) {
        for (let i = 0; i < npcs.length; i += 2) {
          const n = npcs[i];
          const nx = n.x - a.x;
          const nz = n.z - a.z;
          if (Math.abs(nx) > 6.5 || Math.abs(nz) > 6.5) continue;
          const nFwd = nx * fx + nz * fz;
          const nLat = Math.abs(nx * fz - nz * fx);
          if (nFwd > 0.4 && nFwd < a.colliderRadius + 3.2 && nLat < a.colliderRadius + 0.9) {
            blocked = true;
            honk = true;
            break;
          }
        }
      }

      const sharpTurnSlow = Math.abs(yawDiff) > 0.55 ? 0.55 : 1.0;
      const targetSpeed = blocked ? 0 : a.cruiseSpeed * sharpTurnSlow;
      const rate = blocked ? 9.5 : 3.2;
      a.speed += (targetSpeed - a.speed) * Math.min(1, dt * rate);
      if (Math.abs(a.speed) < 0.05 && blocked) a.speed = 0;

      if (honk && a.hornCooldown <= 0 && distToPlayer < 32 && onTrafficHorn) {
        a.hornCooldown = 7.5 + Math.random() * 5;
        onTrafficHorn(a.kind, Math.max(0.18, 1 - distToPlayer / 32) * 0.45);
      }

      // Smooth steering
      const turnStep = Math.min(Math.abs(yawDiff), 2.4 * dt) * Math.sign(yawDiff);
      if (a.speed > 0.15) {
        a.yaw += turnStep;
      } else {
        a.yaw += turnStep * 0.15;
      }
      a.steerAngle = Math.max(-0.42, Math.min(0.42, yawDiff * 0.8));

      const distMove = a.speed * dt;
      a.x += Math.sin(a.yaw) * distMove;
      a.z += Math.cos(a.yaw) * distMove;

      a.group.position.set(a.x, 0, a.z);
      a.group.rotation.y = a.yaw;

      // Distance LOD: spin wheels, steer & update lights only within 95m
      if (distToPlayer < 95) {
        a.group.visible = true;
        if (a.handle) {
          a.handle.updateMotion(distMove, a.wheelRadius, a.steerAngle, a.kind === 'cycle' ? distMove * 3.1 : 0);
          a.handle.setLights(darkLightsOn, false, darkLightsOn, blocked && a.speed < 2.2, false);
        } else {
          a.group.traverse((ch) => {
            if (ch.name === 'wheel_f' || ch.name === 'wheel_r') {
              ch.rotation.x += distMove / a.wheelRadius;
            }
          });
        }
      } else {
        a.group.visible = distToPlayer < 175;
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    for (const a of this.agents) {
      a.handle?.dispose();
      a.handle = null;
    }
    this.container.parent?.remove(this.container);
    this.agents = [];
  }
}
