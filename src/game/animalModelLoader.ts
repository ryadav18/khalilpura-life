import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { AnimalSpecies } from './types';

export interface LoadedAnimalArchetype {
  species: AnimalSpecies;
  scene: THREE.Group;
  clips: THREE.AnimationClip[];
  clipMap: Map<string, THREE.AnimationClip>;
}

export interface AnimalModelInstance {
  group: THREE.Group;
  root: THREE.Object3D;
  species: AnimalSpecies;
  isGLB: boolean;
  mixer: THREE.AnimationMixer | null;
  actions: Map<string, THREE.AnimationAction>;
  activeClip: string;
  play: (name: string, fadeSec?: number, timeScale?: number, once?: boolean) => void;
  updateMixer: (dt: number) => void;
  dispose: () => void;
}

const ANIMAL_GLB_PATHS: Record<AnimalSpecies, string> = {
  cow: './models/animal_cow.glb',
  buffalo: './models/animal_buffalo.glb',
  goat: './models/animal_goat.glb',
  sheep: './models/animal_sheep.glb',
  chicken: './models/animal_chicken.glb',
  rooster: './models/animal_rooster.glb',
  dog: './models/animal_dog.glb',
};

const loader = new GLTFLoader();
const archetypeCache = new Map<AnimalSpecies, Promise<LoadedAnimalArchetype | null>>();
let sharedShadowGeo: THREE.CircleGeometry | null = null;
let sharedShadowMat: THREE.MeshBasicMaterial | null = null;

function getContactShadow(radiusX: number, radiusZ: number): THREE.Mesh {
  if (!sharedShadowGeo) sharedShadowGeo = new THREE.CircleGeometry(1, 14);
  if (!sharedShadowMat) {
    sharedShadowMat = new THREE.MeshBasicMaterial({
      color: 0x16120c,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
  }
  const m = new THREE.Mesh(sharedShadowGeo, sharedShadowMat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.025;
  m.scale.set(radiusX, radiusZ, 1);
  return m;
}

export function loadAnimalArchetype(species: AnimalSpecies, maxAnisotropy = 4): Promise<LoadedAnimalArchetype | null> {
  const existing = archetypeCache.get(species);
  if (existing) return existing;
  const p = new Promise<LoadedAnimalArchetype | null>((resolve) => {
    loader.load(
      ANIMAL_GLB_PATHS[species],
      (gltf) => {
        const clipMap = new Map<string, THREE.AnimationClip>();
        for (const c of gltf.animations) clipMap.set(c.name, c);
        gltf.scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = species === 'cow' || species === 'buffalo' || species === 'dog' || species === 'goat' || species === 'sheep';
          mesh.receiveShadow = true;
          mesh.frustumCulled = false;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of mats) {
            const sm = mat as THREE.MeshStandardMaterial;
            if (sm.map) {
              sm.map.anisotropy = Math.min(4, maxAnisotropy);
              sm.map.needsUpdate = true;
            }
          }
        });
        resolve({ species, scene: gltf.scene, clips: gltf.animations, clipMap });
      },
      undefined,
      () => resolve(null),
    );
  });
  archetypeCache.set(species, p);
  return p;
}

/**
 * Safe lightweight procedural fallback shown only if a GLB fails to load.
 */
function buildFallbackAnimal(species: AnimalSpecies, coatTint: number): THREE.Group {
  const g = new THREE.Group();
  const isBird = species === 'chicken' || species === 'rooster';
  const bodyMat = new THREE.MeshStandardMaterial({ color: coatTint, roughness: 0.88 });
  if (isBird) {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), bodyMat);
    body.scale.set(0.85, 0.9, 1.25);
    body.position.y = 0.28;
    const comb = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.07, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xc82323, roughness: 0.6 }),
    );
    comb.position.set(0, 0.44, 0.14);
    g.add(body, comb);
  } else {
    const s = species === 'cow' || species === 'buffalo' ? 1.0 : species === 'dog' ? 0.5 : 0.62;
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32 * s, 0.85 * s, 6, 8), bodyMat);
    body.rotation.x = Math.PI / 2;
    body.position.y = 0.92 * s;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22 * s, 8, 6), bodyMat);
    head.position.set(0, 1.22 * s, 0.68 * s);
    g.add(body, head);
  }
  return g;
}

/**
 * Instantiates a pooled GLB animal sharing geometry/textures with its archetype,
 * cloning only the coat material (mat_0) when a unique coat tint variant is requested.
 */
export function instantiateAnimalModel(
  arch: LoadedAnimalArchetype | null,
  species: AnimalSpecies,
  coatTint?: number,
  scale = 1,
): AnimalModelInstance {
  const group = new THREE.Group();
  const sr =
    species === 'buffalo' ? [0.58, 1.02] :
    species === 'cow' ? [0.50, 0.92] :
    species === 'goat' || species === 'sheep' ? [0.28, 0.52] :
    species === 'dog' ? [0.24, 0.46] :
    [0.16, 0.22];
  group.add(getContactShadow(sr[0] * scale, sr[1] * scale));

  const clonedMats: THREE.Material[] = [];
  let root: THREE.Object3D;
  let mixer: THREE.AnimationMixer | null = null;
  const actions = new Map<string, THREE.AnimationAction>();
  let isGLB = false;

  if (arch) {
    root = cloneSkinned(arch.scene);
    root.scale.setScalar(scale);
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.frustumCulled = false;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (coatTint !== undefined && mat && mat.name === 'mat_0') {
        const cm = mat.clone();
        cm.color.setHex(coatTint);
        mesh.material = cm;
        clonedMats.push(cm);
      }
    });
    group.add(root);
    mixer = new THREE.AnimationMixer(root);
    for (const clip of arch.clips) {
      const act = mixer.clipAction(clip);
      actions.set(clip.name, act);
    }
    const idle = actions.get('Idle');
    if (idle) idle.play();
    isGLB = true;
  } else {
    root = buildFallbackAnimal(species, coatTint ?? 0xd9cbb8);
    root.scale.setScalar(scale);
    group.add(root);
  }

  let activeClip = 'Idle';
  const play = (name: string, fadeSec = 0.24, timeScale = 1, once = false): void => {
    if (!mixer) return;
    const next = actions.get(name) || actions.get('Idle');
    if (!next) return;
    const nextName = next.getClip().name;
    if (activeClip === nextName && !once) {
      next.timeScale = timeScale;
      return;
    }
    const prev = actions.get(activeClip);
    next.reset();
    next.timeScale = timeScale;
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    next.clampWhenFinished = once;
    next.play();
    if (prev && prev !== next) {
      next.crossFadeFrom(prev, fadeSec, false);
    }
    activeClip = nextName;
  };

  return {
    group,
    root,
    species,
    isGLB,
    mixer,
    actions,
    get activeClip() {
      return activeClip;
    },
    play,
    updateMixer(dt: number) {
      if (mixer) mixer.update(dt);
    },
    dispose() {
      if (mixer) {
        mixer.stopAllAction();
        mixer.uncacheRoot(root);
      }
      for (const m of clonedMats) m.dispose();
      if (!isGLB) {
        root.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          m.geometry.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mm) => mm.dispose());
        });
      }
    },
  };
}
