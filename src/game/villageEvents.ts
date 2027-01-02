import * as THREE from 'three';
import { POKHAR_CENTER } from './constants';
import type { ActiveVillageEvent, VillageEventId } from './types';

export interface VillageEventCatalogEntry {
  id: VillageEventId;
  title: string;
  hindiDesc: string;
  x: number;
  z: number;
  durationSec: number;
  rewardRs: number;
  karmaGain: number;
  happyGain: number;
}

export const VILLAGE_EVENT_CATALOG: VillageEventCatalogEntry[] = [
  {
    id: 'shaadi',
    title: 'Gaon Ki Shaadi',
    hindiDesc: 'Samudayik Bhawan par dulha-dulhan ki dhol-nagaade wali shaadi aur dawat!',
    x: -18,
    z: -13.5,
    durationSec: 65,
    rewardRs: 65,
    karmaGain: 15,
    happyGain: 28,
  },
  {
    id: 'mela',
    title: 'Khalilpura Mela',
    hindiDesc: 'Chowk par rang-birangi roshni, jalebi-samosa aur gaon ke mela ki raunak!',
    x: 0,
    z: 0,
    durationSec: 75,
    rewardRs: 80,
    karmaGain: 12,
    happyGain: 26,
  },
  {
    id: 'chhath',
    title: 'Chhath Puja Mahaparv',
    hindiDesc: 'Pokhar Ghat par arghya, earthen diyas aur shaanti se bhara maha parv!',
    x: 60,
    z: -38,
    durationSec: 70,
    rewardRs: 45,
    karmaGain: 30,
    happyGain: 30,
  },
  {
    id: 'utsav',
    title: 'Holi / Sarson Utsav',
    hindiDesc: 'Vidyalaya Maidan mein rang, dholak aur bhaichare ka utsav!',
    x: -6,
    z: -62,
    durationSec: 65,
    rewardRs: 55,
    karmaGain: 18,
    happyGain: 28,
  },
];

/**
 * Lightweight optional village event decorator (zero draw calls when inactive!).
 * Uses exact existing village locations — never moves or replaces any buildings.
 */
export class VillageEventManager {
  public readonly group = new THREE.Group();
  private active: ActiveVillageEvent | null = null;
  private decorGroup = new THREE.Group();
  private diyaList: THREE.Mesh[] = [];
  private glowLight = new THREE.PointLight('#ffbe5c', 0, 26, 1.5);

  constructor() {
    this.group.add(this.decorGroup);
    this.group.add(this.glowLight);
    this.group.visible = false;
  }

  public getActive(): ActiveVillageEvent | null {
    return this.active ? { ...this.active } : null;
  }

  public start(id: VillageEventId): VillageEventCatalogEntry | null {
    const def = VILLAGE_EVENT_CATALOG.find((e) => e.id === id);
    if (!def) return null;
    this.stop();
    this.active = {
      id: def.id,
      title: def.title,
      hindiDesc: def.hindiDesc,
      x: def.x,
      z: def.z,
      remainingSec: def.durationSec,
    };
    this.buildDecor(def);
    this.group.visible = true;
    return def;
  }

  private buildDecor(def: VillageEventCatalogEntry): void {
    const palette =
      def.id === 'shaadi' ? [0xf59e0b, 0xef4444, 0xfde047] :
      def.id === 'mela' ? [0xec4899, 0x3b82f6, 0xfacc15, 0x22c55e] :
      def.id === 'chhath' ? [0xff9e2c, 0xfde047, 0xf97316] :
      [0xf43f5e, 0xa855f7, 0x22c55e, 0xfacc15];

    if (def.id === 'chhath') {
      // Glowing floating earthen diyas along the west shore of Pokhar!
      const dishGeo = new THREE.CylinderGeometry(0.18, 0.12, 0.08, 7);
      const flameGeo = new THREE.SphereGeometry(0.09, 6, 5);
      const dishMat = new THREE.MeshStandardMaterial({ color: 0xa14a22, roughness: 0.85 });
      const flameMat = new THREE.MeshBasicMaterial({ color: 0xffdd75 });
      for (let i = 0; i < 14; i++) {
        const ang = (i - 6.5) * 0.11;
        const dx = POKHAR_CENTER.x - POKHAR_CENTER.rx * (0.85 + (i % 3) * 0.08) * Math.cos(ang);
        const dz = POKHAR_CENTER.z + POKHAR_CENTER.rz * 0.82 * Math.sin(ang);
        const dish = new THREE.Mesh(dishGeo, dishMat);
        dish.position.set(dx, 0.18, dz);
        const flame = new THREE.Mesh(flameGeo, flameMat);
        flame.position.set(0, 0.12, 0);
        dish.add(flame);
        this.decorGroup.add(dish);
        this.diyaList.push(dish);
      }
      this.glowLight.position.set(def.x + 2, 2.5, def.z);
      this.glowLight.color.set('#ffaa44');
      this.glowLight.intensity = 18;
    } else {
      // Overhead colorful bunting flags + 4 bamboo festival poles around existing open landmark plaza
      const poleGeo = new THREE.CylinderGeometry(0.06, 0.08, 4.6, 6);
      const poleMat = new THREE.MeshStandardMaterial({ color: 0x7c5432, roughness: 0.88 });
      const flagGeo = new THREE.ConeGeometry(0.28, 0.55, 3);
      const rad = def.id === 'mela' ? 8.2 : 6.4;
      for (let p = 0; p < 4; p++) {
        const a = (p / 4) * Math.PI * 2 + 0.4;
        const px = def.x + Math.cos(a) * rad;
        const pz = def.z + Math.sin(a) * rad;
        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.set(px, 2.3, pz);
        this.decorGroup.add(pole);

        const aNext = ((p + 1) / 4) * Math.PI * 2 + 0.4;
        const nx = def.x + Math.cos(aNext) * rad;
        const nz = def.z + Math.sin(aNext) * rad;
        for (let k = 1; k <= 5; k++) {
          const t = k / 6;
          const sag = Math.sin(t * Math.PI) * 0.6;
          const mat = new THREE.MeshBasicMaterial({ color: palette[(p + k) % palette.length] });
          const f = new THREE.Mesh(flagGeo, mat);
          f.position.set(px + (nx - px) * t, 4.35 - sag, pz + (nz - pz) * t);
          f.rotation.x = Math.PI;
          this.decorGroup.add(f);
          this.diyaList.push(f);
        }
      }
      this.glowLight.position.set(def.x, 4.2, def.z);
      this.glowLight.color.set(def.id === 'shaadi' ? '#ffd166' : '#ffdf9a');
      this.glowLight.intensity = 20;
    }
  }

  public stop(): void {
    this.active = null;
    this.group.visible = false;
    this.glowLight.intensity = 0;
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    this.decorGroup.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      geos.add(m.geometry);
      const ms = Array.isArray(m.material) ? m.material : [m.material];
      ms.forEach((mm) => mats.add(mm));
    });
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    this.decorGroup.clear();
    this.diyaList = [];
  }

  public update(dt: number, elapsed: number): boolean {
    if (!this.active) return false;
    this.active.remainingSec -= dt;
    if (this.active.id === 'chhath') {
      for (let i = 0; i < this.diyaList.length; i++) {
        this.diyaList[i].position.y = 0.16 + Math.sin(elapsed * 2.2 + i) * 0.03;
      }
    } else {
      for (let i = 0; i < this.diyaList.length; i++) {
        this.diyaList[i].rotation.z = Math.sin(elapsed * 3.1 + i * 0.6) * 0.22;
      }
    }
    this.glowLight.intensity = 16 + Math.sin(elapsed * 4.2) * 3.5;
    if (this.active.remainingSec <= 0) {
      this.stop();
      return true; // signaled event ended
    }
    return false;
  }

  public dispose(): void {
    this.stop();
  }
}
