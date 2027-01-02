import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { applySubsurfaceScattering, getGlobalPBR } from './pbrTextures';
import { PLAYER_SSS_SUN_DIR } from './playerModelLoader';
import type { VillagerNPC, WeatherType } from './types';

export type NpcArchetype =
  | 'child'
  | 'young_man'
  | 'adult_man'
  | 'elder_man'
  | 'woman'
  | 'elder_woman'
  | 'farmer'
  | 'worker';

export type NpcAnimName =
  | 'Idle'
  | 'Walk'
  | 'Run'
  | 'Talk'
  | 'Greet'
  | 'Farewell'
  | 'Sit'
  | 'Work'
  | 'Eat'
  | 'Punch'
  | 'Danda'
  | 'Block';

export type NpcPersonality = 'warm' | 'humorous' | 'wise' | 'busy' | 'curious';

export const ARCHETYPE_URLS: Record<NpcArchetype, string> = {
  child: './models/player_bachpan.glb',
  young_man: './models/player_jawani.glb',
  adult_man: './models/player_grihastha.glb',
  elder_man: './models/player_budhapa.glb',
  woman: './models/villager_woman.glb',
  elder_woman: './models/villager_elder_woman.glb',
  farmer: './models/villager_farmer.glb',
  worker: './models/villager_worker.glb',
};

const sharedLoader = new GLTFLoader();
const gltfCache = new Map<NpcArchetype, Promise<GLTF>>();

export function getNpcArchetype(n: Pick<VillagerNPC, 'role' | 'gender' | 'age'>): NpcArchetype {
  if (n.age < 17) return 'child';
  if (n.gender === 'F') return n.age >= 54 || n.role === 'elder' ? 'elder_woman' : 'woman';
  if (n.role === 'elder' || n.age >= 58) return 'elder_man';
  if (n.role === 'farmer') return 'farmer';
  if (n.role === 'worker') return 'worker';
  if (n.role === 'shopkeeper' || n.age >= 32) return 'adult_man';
  return 'young_man';
}

export function getNpcPersonality(id: number): NpcPersonality {
  const list: NpcPersonality[] = ['warm', 'humorous', 'wise', 'busy', 'curious'];
  return list[Math.abs(id) % list.length];
}

export function loadArchetypeGLTF(archetype: NpcArchetype): Promise<GLTF> {
  let p = gltfCache.get(archetype);
  if (!p) {
    p = new Promise<GLTF>((resolve, reject) => {
      sharedLoader.load(ARCHETYPE_URLS[archetype], resolve, undefined, (err) => {
        gltfCache.delete(archetype);
        reject(err);
      });
    });
    gltfCache.set(archetype, p);
  }
  return p;
}

export function preloadVillagerArchetypes(): void {
  (Object.keys(ARCHETYPE_URLS) as NpcArchetype[]).forEach((arch) => {
    void loadArchetypeGLTF(arch).catch(() => {
      // Safe fallback remains active if any archetype fails
    });
  });
}

export interface PooledNpcGLB {
  archetype: NpcArchetype;
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Partial<Record<NpcAnimName, THREE.AnimationAction>>;
  headBone: THREE.Object3D | null;
  handRBone: THREE.Object3D | null;
  /** Per-instance cloned tintable materials (textures stay shared across all NPCs!). */
  tintMats: {
    torso?: THREE.MeshStandardMaterial;
    bottom?: THREE.MeshStandardMaterial;
    skin?: THREE.MeshStandardMaterial;
    gamcha?: THREE.MeshStandardMaterial;
    hair?: THREE.MeshStandardMaterial;
  };
  currentAnim: NpcAnimName | null;
  currentAction: THREE.AnimationAction | null;
  playAnim: (name: NpcAnimName, fadeSec?: number, timeScale?: number, once?: boolean) => void;
  applyNpcTint: (n: VillagerNPC) => void;
  setTalkingPulse: (talking: boolean, elapsed: number) => void;
  dispose: () => void;
}

export function instantiateNpcFromGLTF(archetype: NpcArchetype, gltf: GLTF): PooledNpcGLB {
  const model = SkeletonUtils.clone(gltf.scene);
  const root = new THREE.Group();
  root.add(model);

  const tintMats: PooledNpcGLB['tintMats'] = {};
  let headBone: THREE.Object3D | null = null;
  let handRBone: THREE.Object3D | null = null;

  const pbr = getGlobalPBR();
  model.traverse((obj) => {
    if (obj.name === 'Head') headBone = obj;
    if (obj.name === 'Hand_R') handRBone = obj;
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
        mesh.frustumCulled = false;
      }
      const origMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const nextMats = origMats.map((m) => {
        const std = m as THREE.MeshStandardMaterial;
        if (std.name === 'mat_0' || std.name === 'mat_1' || std.name === 'mat_2' || std.name === 'mat_4' || std.name === 'mat_5') {
          const cloned = std.clone();
          if (std.name === 'mat_0') {
            tintMats.torso = cloned;
            cloned.normalMap = pbr.fabric.normal;
            cloned.normalScale.set(0.45, 0.45);
            cloned.roughnessMap = pbr.fabric.roughness;
            cloned.roughness = 0.88;
            cloned.metalness = 0.0;
          } else if (std.name === 'mat_1') {
            tintMats.bottom = cloned;
            cloned.normalMap = pbr.fabric.normal;
            cloned.normalScale.set(0.45, 0.45);
            cloned.roughnessMap = pbr.fabric.roughness;
            cloned.roughness = 0.9;
            cloned.metalness = 0.0;
          } else if (std.name === 'mat_2') {
            tintMats.skin = cloned;
            cloned.normalMap = pbr.skin.normal;
            cloned.normalScale.set(0.32, 0.32);
            cloned.roughnessMap = pbr.skin.roughness;
            cloned.aoMap = pbr.skin.ao;
            cloned.aoMapIntensity = 0.38;
            cloned.roughness = 0.62;
            cloned.metalness = 0.0;
            cloned.envMapIntensity = 0.95;
            applySubsurfaceScattering(cloned, 'npc-skin', 0xe86b4a, 0.34, PLAYER_SSS_SUN_DIR);
          } else if (std.name === 'mat_4') {
            tintMats.hair = cloned;
            cloned.roughness = 0.55;
            cloned.metalness = 0.04;
          } else if (std.name === 'mat_5') {
            tintMats.gamcha = cloned;
            cloned.normalMap = pbr.fabric.normal;
            cloned.normalScale.set(0.5, 0.5);
            cloned.roughnessMap = pbr.fabric.roughness;
            cloned.roughness = 0.86;
          }
          cloned.needsUpdate = true;
          return cloned;
        }
        if (std && std.isMeshStandardMaterial && /metal|steel|brass|iron|lota|tool/i.test(std.name)) {
          const cloned = std.clone();
          cloned.normalMap = pbr.metalBrushed.normal;
          cloned.roughnessMap = pbr.metalBrushed.roughness;
          cloned.metalness = Math.max(cloned.metalness, 0.8);
          cloned.roughness = 0.35;
          cloned.envMapIntensity = 1.4;
          cloned.needsUpdate = true;
          return cloned;
        }
        return m;
      });
      mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0];
    }
  });

  const mixer = new THREE.AnimationMixer(model);
  const actions: Partial<Record<NpcAnimName, THREE.AnimationAction>> = {};
  const wanted: NpcAnimName[] = ['Idle', 'Walk', 'Run', 'Talk', 'Greet', 'Farewell', 'Sit', 'Work', 'Eat', 'Punch', 'Danda', 'Block'];
  for (const clip of gltf.animations) {
    if (wanted.includes(clip.name as NpcAnimName)) {
      actions[clip.name as NpcAnimName] = mixer.clipAction(clip);
    }
  }

  let currentAnim: NpcAnimName | null = null;
  let currentAction: THREE.AnimationAction | null = null;

  const playAnim = (name: NpcAnimName, fadeSec = 0.2, timeScale = 1.0, once = false): void => {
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
    if (currentAnim === name && !once) return;
    next.reset().setEffectiveWeight(1.0).play();
    if (currentAction && currentAction !== next) {
      currentAction.crossFadeTo(next, fadeSec, false);
    }
    currentAction = next;
    currentAnim = name;
  };

  const applyNpcTint = (n: VillagerNPC): void => {
    if (tintMats.torso) tintMats.torso.color.setHex(n.topColor);
    if (tintMats.bottom) tintMats.bottom.color.setHex(n.gender === 'F' ? n.topColor : n.bottomColor);
    if (tintMats.skin && (archetype === 'woman' || archetype === 'elder_woman' || archetype === 'farmer' || archetype === 'worker')) {
      // Blend toward seed skin tone gently without darkening embedded face/skin map too hard
      const c = new THREE.Color(n.skinColor).lerp(new THREE.Color(0xffffff), 0.42);
      tintMats.skin.color.copy(c);
    }
    if (tintMats.gamcha) {
      const accents = [0xd93829, 0xf59e0b, 0x0f766e, 0xb91c1c, 0xc2410c, 0x7c2d12];
      tintMats.gamcha.color.setHex(accents[n.id % accents.length]);
    }
  };

  const setTalkingPulse = (talking: boolean, elapsed: number): void => {
    if (!headBone) return;
    if (talking) headBone.scale.set(1, 1 + Math.abs(Math.sin(elapsed * 14)) * 0.025, 1);
    else headBone.scale.set(1, 1, 1);
  };

  playAnim('Idle', 0.01, 1.0);

  return {
    archetype,
    root,
    mixer,
    actions,
    headBone,
    handRBone,
    tintMats,
    get currentAnim() {
      return currentAnim;
    },
    get currentAction() {
      return currentAction;
    },
    playAnim,
    applyNpcTint,
    setTalkingPulse,
    dispose: () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
      // Only dispose per-instance cloned materials; shared GLTF geometries/textures stay cached!
      Object.values(tintMats).forEach((m) => m?.dispose());
    },
  };
}

/**
 * Smooth sculpted anatomical geometries for the 340-NPC GPU InstancedMesh LOD crowd
 * (replaces primitive box/cylinder villagers even at medium & far distances!).
 */
export function buildSculptedCrowdGeometries(): {
  headGeo: THREE.BufferGeometry;
  torsoGeo: THREE.BufferGeometry;
  armGeo: THREE.BufferGeometry;
  legGeo: THREE.BufferGeometry;
  hatGeo: THREE.BufferGeometry;
} {
  // Oval sculpted head
  const headPts = [
    new THREE.Vector2(0.01, -0.14),
    new THREE.Vector2(0.095, -0.11),
    new THREE.Vector2(0.14, -0.02),
    new THREE.Vector2(0.142, 0.07),
    new THREE.Vector2(0.115, 0.145),
    new THREE.Vector2(0.01, 0.175),
  ];
  const headGeo = new THREE.LatheGeometry(headPts, 10);
  headGeo.scale(0.92, 1.0, 0.98);
  headGeo.computeVertexNormals();

  // Contoured kurta/sari flared torso
  const torsoPts = [
    new THREE.Vector2(0.01, -0.40),
    new THREE.Vector2(0.24, -0.38),
    new THREE.Vector2(0.195, -0.10),
    new THREE.Vector2(0.18, 0.08),
    new THREE.Vector2(0.225, 0.25),
    new THREE.Vector2(0.20, 0.34),
    new THREE.Vector2(0.08, 0.37),
    new THREE.Vector2(0.01, 0.38),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoPts, 10);
  torsoGeo.scale(1.06, 1.0, 0.72);
  torsoGeo.computeVertexNormals();

  // Tapered upper-to-lower contoured arm
  const armPts = [
    new THREE.Vector2(0.01, -0.30),
    new THREE.Vector2(0.036, -0.26),
    new THREE.Vector2(0.048, -0.02),
    new THREE.Vector2(0.056, 0.18),
    new THREE.Vector2(0.046, 0.28),
    new THREE.Vector2(0.01, 0.29),
  ];
  const armGeo = new THREE.LatheGeometry(armPts, 7);
  armGeo.computeVertexNormals();

  // Tapered thigh-to-ankle leg overlapped cleanly into torso bottom!
  const legPts = [
    new THREE.Vector2(0.01, -0.42),
    new THREE.Vector2(0.048, -0.40),
    new THREE.Vector2(0.064, -0.14),
    new THREE.Vector2(0.072, 0.06),
    new THREE.Vector2(0.086, 0.34),
    new THREE.Vector2(0.076, 0.42),
    new THREE.Vector2(0.01, 0.43),
  ];
  const legGeo = new THREE.LatheGeometry(legPts, 7);
  legGeo.computeVertexNormals();

  // Hair / Pagri / Pallu cap
  const hatGeo = new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.56);
  hatGeo.scale(0.95, 1.02, 1.02);

  return { headGeo, torsoGeo, armGeo, legGeo, hatGeo };
}

// ─────────────────────────── Rich Context-Aware Hindi Personalities ───────────────────────────
const GREET_PREFIX: Record<NpcPersonality, string[]> = {
  warm: ['Namaste ji!', 'Ram Ram bhai!', 'Pranam! Aao baat karein.', 'Kaise ho? Sab khushaal?'],
  humorous: ['Arre waah, aa gaye hero!', 'Haan bhai, kahan ghoom rahe ho?', 'Aaj samosa khilaoge kya?'],
  wise: ['Khush raho!', 'Subah-shaam sabka haal puchhna achhi baat hai.', 'Aaj ka din shubh hai.'],
  busy: ['Arre abhi kaam me tha, par bolo!', 'Jaldi batao bhai, kya haal?', 'Haan ji, boliye!'],
  curious: ['Arre ruko! Ek baat batao?', 'Aaj gaon me kya naya chal raha hai?', 'Kahan ja rahe ho bhai?'],
};

const FAREWELL_LINES: Record<NpcPersonality, string[]> = {
  warm: ['Achha phir milenge, apna khyal rakhna!', 'Namaste, aate rehna!'],
  humorous: ['Chalta hoon bhai, warna biwi dategi!', 'Bye-bye, chai udhaar rahi!'],
  wise: ['Shubh yatra! Sahi raaste par chalte rehna.', 'Bhagwan bhala kare, phir milenge.'],
  busy: ['Chalo kaam khatam kar loon, baad me milte hain!', 'Theek hai bhai, nikal raha hoon.'],
  curious: ['Baad me poori kahaani sunana!', 'Aage milkar baat karenge!'],
};

const BASE_ROLE_LINES: Record<VillagerNPC['role'], string[]> = {
  farmer: [
    'Is saal dhaan aur gehun ka fasal bahut badhiya lag raha hai.',
    'Subah se khet me paani pataye hain, ab thoda sustayenge.',
    'Arwal mandi me anaaj ka daam aaj sahi mil raha hai.',
    'Sarson ke khet dekhkar dil khush ho jata hai!',
  ],
  shopkeeper: [
    'Aaiye! Taaza kulhad chai aur garama-garam samosa taiyaar hai!',
    'Apni dukan bhi bazar me khoob chalti hai aajkal.',
    'Bajitpur mod se aane-jaane wale sab log yahin rukte hain.',
    'Naya ration aur meetha gud abhi aaya hai dukaan me.',
  ],
  student: [
    'School se padh kar nikla hoon, shaam ko cricket khelenge!',
    'Masterji ne aaj vigyaan me badhiya kahani sunayi.',
    'Chhutti me Samudayik Bhawan ke paas gilli-danda hoga!',
    'Exam nazdeek hai, isliye roz subah padh raha hoon.',
  ],
  homemaker: [
    'Chapa-kal se paani laakar abhi litti-chokha bana rahi hoon.',
    'Shaam ko Devi Mandir me deep jalane jana hai.',
    'Chhat pe papad aur aachar sukha rahe hain dhoop me.',
    'Aangan me sab bachche khel rahe hain, ghar me raunak hai.',
  ],
  elder: [
    'Hamare Khalilpura jaisa apnapan kahin aur nahi milta.',
    'Peepal ki chhaon me baithne se saari thakaan utar jati hai.',
    'Pehle kachchi galiyan thi, ab pakki dhalai aur bijli hai.',
    'Mehnat, prem aur imandari yahi asli sampatti hai.',
  ],
  worker: [
    'Arwal road aur naali ke kaam me aaj bahut tezi hai.',
    'Eent bhatta se nayi gadi abhi chowk par pahunchi hai.',
    'Din bhar ki mehnat ke baad pokhar kinare thandi hawa sukoon deti hai.',
    'BR-56 wala auto roz subah Bajitpur mod se nikalta hai.',
  ],
};

export function pickContextualDialogue(npc: VillagerNPC, timeOfDay: number, weather: WeatherType): string {
  const personality = getNpcPersonality(npc.id);
  const greetList = GREET_PREFIX[personality];
  const greet = greetList[(npc.id + Math.floor(timeOfDay)) % greetList.length];

  // Context-aware weather / time lines
  if (weather === 'barish') {
    return `${greet} Dekho kaisi tez barish ho rahi hai, bheeg jaoge!`;
  }
  if (weather === 'aandhi') {
    return `${greet} Aaj aandhi-dhool bahut hai, sambhal ke chalna!`;
  }
  if (weather === 'kohra') {
    return `${greet} Subah ka kohra itna ghana hai ki aage kuchh nahi dikh raha!`;
  }
  if (timeOfDay >= 20.5 || timeOfDay < 5.0) {
    return `${greet} Itni raat ho gayi hai, ghar jaakar aaram karo.`;
  }
  if (timeOfDay >= 17.2 && timeOfDay < 19.5 && Math.hypot(npc.x - 58, npc.z + 38) < 28) {
    return `${greet} Shaam ko pokhar ghat ki hawa aur mandir ki ghanti bahut pyari lagti hai.`;
  }

  const lines = BASE_ROLE_LINES[npc.role] || BASE_ROLE_LINES.farmer;
  const body = lines[Math.floor(Math.random() * lines.length)];
  return `${greet} ${body}`;
}

export function pickFarewellDialogue(npc: VillagerNPC): string {
  const list = FAREWELL_LINES[getNpcPersonality(npc.id)];
  return list[Math.floor(Math.random() * list.length)];
}
