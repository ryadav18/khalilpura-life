import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { applySubsurfaceScattering, getGlobalPBR } from './pbrTextures';
import type { LifeStage } from './types';

export const PLAYER_SSS_SUN_DIR: THREE.IUniform<THREE.Vector3> = { value: new THREE.Vector3(0.5, 0.7, 0.35).normalize() };

export type PlayerAnimName =
  | 'Idle'
  | 'Walk'
  | 'Run'
  | 'TurnLeft'
  | 'TurnRight'
  | 'Jump'
  | 'RideCycle'
  | 'SitVehicle'
  | 'Punch'
  | 'Kick'
  | 'Danda'
  | 'Block';

export interface PlayerStageAppearance {
  url: string;
  /** Exact rest-pose Y height of the Hips bone (meters) for flush vehicle seating. */
  hipRestY: number;
  /** Stride cycle distance (meters) matching Walk/Run keyframes for zero foot sliding. */
  strideWalk: number;
  strideRun: number;
  /** Whether a bamboo walking cane is equipped by default when not holding Danda. */
  hasCane: boolean;
  /** Whether right-wrist steel kada bracelet is worn. */
  hasKada: boolean;
  desc: string;
}

export const PLAYER_STAGE_APPEARANCE: Record<LifeStage, PlayerStageAppearance> = {
  bachpan: {
    url: './models/player_bachpan.glb',
    hipRestY: 0.5772,
    strideWalk: 1.15,
    strideRun: 1.72,
    hasCane: false,
    hasKada: false,
    desc: 'Child — blue village school shirt, shorts & clean face',
  },
  jawani: {
    url: './models/player_jawani.glb',
    hipRestY: 0.85,
    strideWalk: 1.50,
    strideRun: 2.28,
    hasCane: false,
    hasKada: true,
    desc: 'Youth — saffron kurta, denim trousers, red Bihar gamcha & mustache',
  },
  grihastha: {
    url: './models/player_grihastha.glb',
    hipRestY: 0.85,
    strideWalk: 1.48,
    strideRun: 2.20,
    hasCane: false,
    hasKada: true,
    desc: 'Adult — cream kurta, slate trousers, gamcha & neat beard',
  },
  budhapa: {
    url: './models/player_budhapa.glb',
    hipRestY: 0.816,
    strideWalk: 1.24,
    strideRun: 1.68,
    hasCane: true,
    hasKada: false,
    desc: 'Elder — white kurta-dhoti, silver hair/beard, gentle stoop & cane',
  },
};

export interface PlayerGLBInstance {
  stage: LifeStage;
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Partial<Record<PlayerAnimName, THREE.AnimationAction>>;
  bones: Map<string, THREE.Object3D>;
  dandaProp: THREE.Group;
  caneProp: THREE.Group;
  shadowBlob: THREE.Mesh;
  activeAnim: PlayerAnimName | null;
  playAnim: (name: PlayerAnimName, fadeSec?: number, timeScale?: number, once?: boolean) => void;
  setTalkingPulse: (talking: boolean, elapsed: number) => void;
  applyOutfit: (topHex: string, bottomHex: string, hairHex: string) => void;
  dispose: () => void;
}

const sharedLoader = new GLTFLoader();

function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 3, 32, 32, 30);
  g.addColorStop(0, 'rgba(18,12,8,0.52)');
  g.addColorStop(0.55, 'rgba(18,12,8,0.22)');
  g.addColorStop(1, 'rgba(18,12,8,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function buildDandaProp(): THREE.Group {
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.025, 1.32, 8),
    new THREE.MeshStandardMaterial({ color: 0xb98e46, roughness: 0.65 }),
  );
  shaft.castShadow = true;
  const grip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 0.22, 8),
    new THREE.MeshStandardMaterial({ color: 0x3a281d, roughness: 0.85 }),
  );
  grip.position.y = -0.34;
  g.add(shaft, grip);
  g.position.set(0, -0.05, 0.42);
  g.rotation.x = Math.PI / 2 - 0.12;
  g.visible = false;
  return g;
}

function buildCaneProp(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x5c3a22, roughness: 0.72 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.021, 0.86, 8), mat);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.017, 6, 10, Math.PI), mat);
  hook.position.set(0, 0.43, 0.05);
  hook.rotation.y = Math.PI / 2;
  g.add(shaft, hook);
  g.position.set(0, -0.36, 0.08);
  g.visible = false;
  return g;
}

function buildKadaProp(): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.TorusGeometry(0.036, 0.005, 6, 12),
    new THREE.MeshStandardMaterial({ color: 0xd8dee6, roughness: 0.25, metalness: 0.88 }),
  );
  m.rotation.x = Math.PI / 2;
  m.position.set(0, 0.018, 0);
  return m;
}

function disposeObjectTree(root: THREE.Object3D): void {
  const disposedTex = new Set<THREE.Texture>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const mat of mats) {
      const std = mat as THREE.MeshStandardMaterial;
      for (const tex of [std.map, std.emissiveMap, std.alphaMap, std.bumpMap]) {
        if (tex && !disposedTex.has(tex)) {
          disposedTex.add(tex);
          tex.dispose();
        }
      }
      mat.dispose();
    }
  });
}

/**
 * Asset-loading interface for Khalilpura game-ready GLB player models.
 * Handles async GLTFLoader loading, Skeleton bone mapping, AnimationMixer cross-fades,
 * prop sockets (bamboo danda, walking cane, steel kada), and strict GPU resource disposal.
 */
export function loadPlayerGLB(stage: LifeStage, maxAnisotropy = 4): Promise<PlayerGLBInstance> {
  const cfg = PLAYER_STAGE_APPEARANCE[stage];
  const aniso = Math.min(4, Math.max(1, maxAnisotropy));

  return new Promise<PlayerGLBInstance>((resolve, reject) => {
    sharedLoader.load(
      cfg.url,
      (gltf: GLTF) => {
        try {
          const model = gltf.scene;
          const root = new THREE.Group();
          root.add(model);

          // Grounded radial contact shadow beneath feet
          const shadowTex = createContactShadowTexture();
          const shadowBlob = new THREE.Mesh(
            new THREE.PlaneGeometry(0.84, 0.84),
            new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.72, depthWrite: false }),
          );
          shadowBlob.rotation.x = -Math.PI / 2;
          shadowBlob.position.y = 0.018;
          root.add(shadowBlob);

          const pbr = getGlobalPBR();
          const bones = new Map<string, THREE.Object3D>();
          model.traverse((node) => {
            if (node.name) bones.set(node.name, node);
            if ((node as THREE.Mesh).isMesh) {
              const mesh = node as THREE.Mesh;
              mesh.castShadow = true;
              mesh.receiveShadow = true;
              // Prevent animated SkinnedMesh frustum-cull flicker during jumps/attacks
              if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
                mesh.frustumCulled = false;
              }
              const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
              for (const m of mats) {
                const std = m as THREE.MeshStandardMaterial;
                if (std.map) {
                  std.map.anisotropy = aniso;
                  std.map.needsUpdate = true;
                }
                const mn = (std.name || '').toLowerCase();
                if (mn.includes('skin') || mn.includes('face') || mn.includes('head') || mn.includes('hand')) {
                  std.normalMap = pbr.skin.normal;
                  std.normalScale = new THREE.Vector2(0.35, 0.35);
                  std.roughnessMap = pbr.skin.roughness;
                  std.aoMap = pbr.skin.ao;
                  std.aoMapIntensity = 0.38;
                  std.roughness = 0.56;
                  std.envMapIntensity = 0.72;
                  applySubsurfaceScattering(std, 'player-skin', 0xe86b4a, 0.38, PLAYER_SSS_SUN_DIR);
                } else if (mn.includes('metal') || mn.includes('steel') || mn.includes('kada')) {
                  std.normalMap = pbr.metalBrushed.normal;
                  std.roughness = 0.22;
                  std.metalness = 0.92;
                  std.envMapIntensity = 1.45;
                } else if (!mn.includes('hair') && !mn.includes('eye')) {
                  std.normalMap = pbr.fabric.normal;
                  std.normalScale = new THREE.Vector2(0.45, 0.45);
                  std.roughnessMap = pbr.fabric.roughness;
                  std.aoMap = pbr.fabric.ao;
                  std.aoMapIntensity = 0.42;
                  std.roughness = 0.88;
                }
                std.needsUpdate = true;
              }
            }
          });

          // Attach authentic Bihar accessories onto skeletal bone sockets!
          const handR = bones.get('Hand_R') ?? model;
          const handL = bones.get('Hand_L') ?? model;
          const dandaProp = buildDandaProp();
          const caneProp = buildCaneProp();
          handR.add(dandaProp);
          handL.add(caneProp);
          if (cfg.hasKada && bones.has('Hand_R')) {
            handR.add(buildKadaProp());
          }

          // Bind AnimationMixer & all embedded glTF clips
          const mixer = new THREE.AnimationMixer(model);
          const actions: Partial<Record<PlayerAnimName, THREE.AnimationAction>> = {};
          const knownNames: PlayerAnimName[] = [
            'Idle',
            'Walk',
            'Run',
            'TurnLeft',
            'TurnRight',
            'Jump',
            'RideCycle',
            'SitVehicle',
            'Punch',
            'Kick',
            'Danda',
            'Block',
          ];
          for (const clip of gltf.animations) {
            if (knownNames.includes(clip.name as PlayerAnimName)) {
              const act = mixer.clipAction(clip);
              actions[clip.name as PlayerAnimName] = act;
            }
          }

          let currentName: PlayerAnimName | null = null;
          let currentAction: THREE.AnimationAction | null = null;
          const headBone = bones.get('Head') ?? null;

          const playAnim = (name: PlayerAnimName, fadeSec = 0.18, timeScale = 1.0, once = false): void => {
            const next = actions[name] ?? actions.Idle;
            if (!next) return;
            next.setEffectiveTimeScale(timeScale);
            if (once) {
              next.setLoop(THREE.LoopOnce, 1);
              next.clampWhenFinished = true;
            } else {
              next.setLoop(THREE.LoopRepeat, Infinity);
              next.clampWhenFinished = false;
            }
            if (currentName === name && !once) {
              return;
            }
            next.reset().setEffectiveWeight(1.0).play();
            if (currentAction && currentAction !== next) {
              currentAction.crossFadeTo(next, fadeSec, false);
            }
            currentAction = next;
            currentName = name;
          };

          // Subtle live head speech bob when speaking dialogue!
          const setTalkingPulse = (talking: boolean, elapsed: number): void => {
            if (!headBone) return;
            if (talking) {
              headBone.scale.set(1, 1 + Math.abs(Math.sin(elapsed * 14)) * 0.025, 1);
            } else {
              headBone.scale.set(1, 1, 1);
            }
          };

          const applyOutfit = (topHex: string, bottomHex: string, hairHex: string): void => {
            model.traverse((obj) => {
              const mesh = obj as THREE.Mesh;
              if (!mesh.isMesh) return;
              const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
              for (const m of mats) {
                const std = m as THREE.MeshStandardMaterial;
                if (!std) continue;
                if (std.name === 'mat_0') {
                  std.color.set(topHex);
                  std.needsUpdate = true;
                } else if (std.name === 'mat_1') {
                  std.color.set(bottomHex);
                  std.needsUpdate = true;
                } else if (std.name === 'mat_4') {
                  std.color.set(hairHex);
                  if (hairHex.toLowerCase() === '#f1f5f9') {
                    std.emissive.set('#64748b');
                    std.emissiveIntensity = 0.45;
                  } else if (hairHex.toLowerCase() === '#b8bec6') {
                    std.emissive.set('#475569');
                    std.emissiveIntensity = 0.25;
                  } else if (hairHex.toLowerCase() === '#9a6b49') {
                    std.emissive.set('#4a2d1b');
                    std.emissiveIntensity = 0.2;
                  } else {
                    std.emissive.set('#000000');
                    std.emissiveIntensity = 0;
                  }
                  std.needsUpdate = true;
                }
              }
            });
          };

          playAnim('Idle', 0.01, 1.0);

          const instance: PlayerGLBInstance = {
            stage,
            root,
            mixer,
            actions,
            bones,
            dandaProp,
            caneProp,
            shadowBlob,
            get activeAnim() {
              return currentName;
            },
            playAnim,
            setTalkingPulse,
            applyOutfit,
            dispose: () => {
              mixer.stopAllAction();
              mixer.uncacheRoot(model);
              disposeObjectTree(root);
            },
          };

          resolve(instance);
        } catch (err) {
          reject(err);
        }
      },
      undefined,
      (error) => reject(error),
    );
  });
}
