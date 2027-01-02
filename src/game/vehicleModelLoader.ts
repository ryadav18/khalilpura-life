import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getGlobalPBR } from './pbrTextures';
import type { VehicleKind } from './types';

export interface VehicleVisualHandle {
  kind: VehicleKind;
  root: THREE.Group;
  paintMats: THREE.MeshStandardMaterial[];
  wheelsFront: THREE.Object3D[];
  wheelsRear: THREE.Object3D[];
  steerPivots: THREE.Object3D[];
  pedals: THREE.Object3D | null;
  headlightMats: THREE.MeshStandardMaterial[];
  taillightMats: THREE.MeshStandardMaterial[];
  beamMesh: THREE.Mesh | null;
  glowMesh: THREE.Mesh | null;
  setPaint(hex: number): void;
  setLights(beamOn: boolean, isHigh: boolean, isDarkOrStorm: boolean, braking: boolean, reversing: boolean): void;
  updateMotion(distDelta: number, wheelRadius: number, steerAngle: number, pedalDelta: number): void;
  dispose(): void;
}

const VEHICLE_GLB_PATHS: Record<VehicleKind, string> = {
  cycle: './models/vehicle_cycle.glb',
  bike: './models/vehicle_bike.glb',
  auto: './models/vehicle_auto.glb',
  tractor: './models/vehicle_tractor.glb',
  car: './models/vehicle_car.glb',
  pickup: './models/vehicle_pickup.glb',
};

const LIGHT_OFFSETS: Record<VehicleKind, { y: number; z: number; wide: number; len: number }> = {
  cycle: { y: 0.95, z: 0.80, wide: 1.2, len: 6.5 },
  bike: { y: 1.04, z: 0.80, wide: 1.85, len: 11.5 },
  auto: { y: 0.84, z: 1.62, wide: 2.2, len: 12.0 },
  tractor: { y: 1.24, z: 1.68, wide: 2.4, len: 13.0 },
  car: { y: 0.74, z: 1.96, wide: 2.6, len: 14.5 },
  pickup: { y: 0.88, z: 1.86, wide: 2.7, len: 14.0 },
};

const PLATE_OFFSETS: Record<VehicleKind, Array<{ x: number; y: number; z: number; rotY: number; bg: string }>> = {
  cycle: [],
  bike: [
    { x: 0, y: 0.65, z: -0.995, rotY: Math.PI, bg: '#f8fafc' },
  ],
  auto: [
    { x: 0, y: 0.46, z: -1.425, rotY: Math.PI, bg: '#facc15' },
    { x: 0, y: 0.46, z: 1.595, rotY: 0, bg: '#facc15' },
  ],
  tractor: [
    { x: 0, y: 1.0, z: -1.465, rotY: Math.PI, bg: '#facc15' },
  ],
  car: [
    { x: 0, y: 0.48, z: -2.065, rotY: Math.PI, bg: '#f8fafc' },
    { x: 0, y: 0.48, z: 2.065, rotY: 0, bg: '#f8fafc' },
  ],
  pickup: [
    { x: 0, y: 0.48, z: -2.035, rotY: Math.PI, bg: '#facc15' },
    { x: 0, y: 0.48, z: 1.995, rotY: 0, bg: '#facc15' },
  ],
};

function makeBeamAlpha(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.42)');
  g.addColorStop(0.8, 'rgba(255,255,255,0.08)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, 128);
  return new THREE.CanvasTexture(c);
}

function makePlateTex(plate: string, bg: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 58);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 31px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(plate, 128, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Shared GLB cache & instance builder for all 6 Phase 7 vehicles.
 * Shares textures/geometries across player & AI traffic; only clones `mat_paint` per instance
 * so live repainting never mutates other vehicles!
 */
export class VehicleModelLoader {
  private loader = new GLTFLoader();
  private cache = new Map<VehicleKind, Promise<THREE.Group | null>>();
  private beamAlpha: THREE.CanvasTexture | null = null;
  private headlightGlowMap?: THREE.Texture;

  constructor(headlightGlowMap?: THREE.Texture) {
    this.headlightGlowMap = headlightGlowMap;
  }

  public loadTemplate(kind: VehicleKind): Promise<THREE.Group | null> {
    const existing = this.cache.get(kind);
    if (existing) return existing;
    const p = new Promise<THREE.Group | null>((resolve) => {
      this.loader.load(
        VEHICLE_GLB_PATHS[kind],
        (gltf) => resolve(gltf.scene),
        undefined,
        (err) => {
          console.warn(`[VehicleModelLoader] Failed to load ${kind} GLB, using fallback:`, err);
          resolve(null);
        },
      );
    });
    this.cache.set(kind, p);
    return p;
  }

  public async instantiate(
    kind: VehicleKind,
    paintColor: number,
    plate: string,
    includeBeam = true,
  ): Promise<VehicleVisualHandle | null> {
    const tpl = await this.loadTemplate(kind);
    if (!tpl) return null;

    const root = new THREE.Group();
    const cloned = tpl.clone(true);
    const paintMats: THREE.MeshStandardMaterial[] = [];
    const headlightMats: THREE.MeshStandardMaterial[] = [];
    const taillightMats: THREE.MeshStandardMaterial[] = [];
    const ownedMats: THREE.Material[] = [];
    const ownedTex: THREE.Texture[] = [];

    const pbr = getGlobalPBR();
    const paintCloneCache = new Map<THREE.Material, THREE.MeshStandardMaterial>();
    const lightCloneCache = new Map<THREE.Material, THREE.MeshStandardMaterial>();

    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = kind !== 'cycle';
        mesh.receiveShadow = true;
        const swapMat = (m: THREE.Material): THREE.Material => {
          if (!(m instanceof THREE.MeshStandardMaterial)) return m;
          const mn = (m.name || '').toLowerCase();
          if (m.name === 'mat_paint') {
            let cm = paintCloneCache.get(m);
            if (!cm) {
              // True clearcoat automotive lacquer with micro orange-peel normalMap & HDRI sky reflections!
              cm = new THREE.MeshPhysicalMaterial({
                name: 'mat_paint',
                color: paintColor,
                map: m.map ?? undefined,
                normalMap: pbr.carPaint.normal,
                normalScale: new THREE.Vector2(0.18, 0.18),
                roughnessMap: pbr.carPaint.roughness,
                roughness: 0.22,
                metalness: kind === 'cycle' ? 0.55 : 0.42,
                clearcoat: 1.0,
                clearcoatRoughness: 0.08,
                envMapIntensity: 1.65,
              });
              if (!m.map) delete (cm as { map?: THREE.Texture | null }).map;
              paintCloneCache.set(m, cm);
              paintMats.push(cm);
              ownedMats.push(cm);
            }
            return cm;
          }
          if (m.name === 'mat_headlight' || m.name === 'mat_taillight') {
            let cm = lightCloneCache.get(m);
            if (!cm) {
              cm = m.clone();
              // HDR emissive intensity drives real selective UnrealBloomPass!
              cm.emissive.set(m.name === 'mat_headlight' ? '#fff4cf' : '#ff2e1f');
              cm.emissiveIntensity = m.name === 'mat_headlight' ? 0.45 : 0.35;
              cm.roughness = 0.12;
              cm.envMapIntensity = 1.5;
              lightCloneCache.set(m, cm);
              ownedMats.push(cm);
              if (m.name === 'mat_headlight') headlightMats.push(cm);
              else taillightMats.push(cm);
            }
            return cm;
          }
          if (mn.includes('rubber') || mn.includes('tire') || mn.includes('tyre')) {
            m.normalMap = pbr.rubber.normal;
            m.normalScale = new THREE.Vector2(0.95, 0.95);
            m.roughnessMap = pbr.rubber.roughness;
            m.aoMap = pbr.rubber.ao;
            m.aoMapIntensity = 0.55;
            m.roughness = 0.92;
            m.needsUpdate = true;
          } else if (mn.includes('chrome') || mn.includes('metal') || mn.includes('rim') || mn.includes('exhaust')) {
            m.normalMap = pbr.metalBrushed.normal;
            m.normalScale = new THREE.Vector2(0.35, 0.35);
            m.roughnessMap = pbr.metalBrushed.roughness;
            m.roughness = 0.16;
            m.metalness = 0.95;
            m.envMapIntensity = 1.85;
            m.needsUpdate = true;
          } else if (mn.includes('glass') || mn.includes('wind')) {
            m.roughness = 0.06;
            m.metalness = 0.18;
            m.envMapIntensity = 2.0;
            m.needsUpdate = true;
          }
          return m;
        };
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map(swapMat);
        } else {
          mesh.material = swapMat(mesh.material);
        }
      }
    });

    root.add(cloned);

    const wheelsFront: THREE.Object3D[] = [];
    const wheelsRear: THREE.Object3D[] = [];
    const steerPivots: THREE.Object3D[] = [];
    let pedals: THREE.Object3D | null = null;
    cloned.traverse((o) => {
      if (o.name === 'wheel_f' || o.name === 'wheel_fl' || o.name === 'wheel_fr') wheelsFront.push(o);
      if (o.name === 'wheel_r' || o.name === 'wheel_rl' || o.name === 'wheel_rr') wheelsRear.push(o);
      if (o.name === 'steer_pivot' || o.name === 'steer_pivot_l' || o.name === 'steer_pivot_r') steerPivots.push(o);
      if (o.name === 'pedals') pedals = o;
    });

    // Attach crisp BR-56 number plates
    const plateDefs = PLATE_OFFSETS[kind];
    for (const pd of plateDefs) {
      const pTex = makePlateTex(plate, pd.bg);
      ownedTex.push(pTex);
      const pm = new THREE.MeshStandardMaterial({ map: pTex, roughness: 0.38, metalness: 0.1 });
      ownedMats.push(pm);
      const pGeo = new THREE.PlaneGeometry(0.42, 0.105);
      const plateMesh = new THREE.Mesh(pGeo, pm);
      plateMesh.position.set(pd.x, pd.y, pd.z);
      plateMesh.rotation.y = pd.rotY;
      root.add(plateMesh);
    }

    // Soft feathered headlight beam cone + road glow splash
    let beamMesh: THREE.Mesh | null = null;
    let glowMesh: THREE.Mesh | null = null;
    if (includeBeam) {
      if (!this.beamAlpha) this.beamAlpha = makeBeamAlpha();
      const lo = LIGHT_OFFSETS[kind];
      const beamMat = new THREE.MeshBasicMaterial({
        color: 0xffeeb3,
        alphaMap: this.beamAlpha,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      ownedMats.push(beamMat);
      beamMesh = new THREE.Mesh(new THREE.ConeGeometry(lo.wide, lo.len, 14, 1, true), beamMat);
      beamMesh.rotation.x = -Math.PI / 2 + 0.13;
      beamMesh.position.set(0, lo.y - 0.42, lo.z + lo.len * 0.48);
      beamMesh.name = 'headlight_beam';
      beamMesh.visible = false;
      root.add(beamMesh);

      if (this.headlightGlowMap) {
        const glowMat = new THREE.MeshBasicMaterial({
          map: this.headlightGlowMap,
          color: 0xfff3b8,
          transparent: true,
          opacity: 0.28,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        ownedMats.push(glowMat);
        glowMesh = new THREE.Mesh(new THREE.PlaneGeometry(lo.wide * 2.8, lo.len * 1.15), glowMat);
        glowMesh.rotation.x = -Math.PI / 2;
        glowMesh.position.set(0, 0.09, lo.z + lo.len * 0.56);
        glowMesh.name = 'headlight_glow';
        glowMesh.visible = false;
        root.add(glowMesh);
      }
    }

    const handle: VehicleVisualHandle = {
      kind,
      root,
      paintMats,
      wheelsFront,
      wheelsRear,
      steerPivots,
      pedals,
      headlightMats,
      taillightMats,
      beamMesh,
      glowMesh,
      setPaint(hex: number) {
        for (const m of paintMats) m.color.setHex(hex);
      },
      setLights(beamOn: boolean, isHigh: boolean, isDarkOrStorm: boolean, braking: boolean, reversing: boolean) {
        if (beamMesh) {
          beamMesh.visible = beamOn;
          const bMat = beamMesh.material as THREE.MeshBasicMaterial;
          bMat.opacity = isHigh ? 0.25 : 0.14;
          beamMesh.scale.set(isHigh ? 1.25 : 1.0, isHigh ? 1.35 : 1.0, isHigh ? 1.2 : 1.0);
        }
        if (glowMesh) {
          glowMesh.visible = beamOn;
          const dayFade = isDarkOrStorm ? 1.0 : 0.28;
          (glowMesh.material as THREE.MeshBasicMaterial).opacity = (isHigh ? 0.42 : 0.26) * dayFade;
        }
        for (const hm of headlightMats) {
          hm.emissiveIntensity = beamOn ? (isHigh ? 3.2 : 2.1) : 0.08;
        }
        for (const tm of taillightMats) {
          if (braking) {
            tm.emissive.setHex(0xef4444);
            tm.emissiveIntensity = 3.4;
          } else if (reversing) {
            tm.emissive.setHex(0xfde68a);
            tm.emissiveIntensity = 2.2;
          } else {
            tm.emissive.setHex(0x991b1b);
            tm.emissiveIntensity = isDarkOrStorm || beamOn ? 1.4 : 0.25;
          }
        }
      },
      updateMotion(distDelta: number, wheelRadius: number, steerAngle: number, pedalDelta: number) {
        const frontRot = distDelta / Math.max(0.22, Math.min(wheelRadius, 0.44));
        const rearRot = distDelta / Math.max(0.22, wheelRadius);
        for (const wf of wheelsFront) wf.rotation.x += frontRot;
        for (const wr of wheelsRear) wr.rotation.x += rearRot;
        for (const sp of steerPivots) sp.rotation.y = steerAngle;
        if (pedals) pedals.rotation.x += pedalDelta;
      },
      dispose() {
        ownedMats.forEach((m) => m.dispose());
        ownedTex.forEach((t) => t.dispose());
        beamMesh?.geometry.dispose();
        glowMesh?.geometry.dispose();
      },
    };
    return handle;
  }

  public dispose(): void {
    this.beamAlpha?.dispose();
    this.beamAlpha = null;
    this.cache.clear();
  }
}
