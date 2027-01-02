import * as THREE from 'three';
import type { InteractableDef } from './types';

export type InteriorTemplateKind = 'house' | 'shop';

export interface ActiveInteriorState {
  id: string;
  title: string;
  kind: InteriorTemplateKind;
  shopKind?: 'kirana' | 'chai' | 'dukan_manage';
  returnX: number;
  returnZ: number;
  returnYaw: number;
  ownerName: string;
}

const ORIGIN_Y = -92; // isolated off-map room coordinate (zero exterior map edits!)
const ROOM_HALF_W = 4.6;
const ROOM_HALF_D = 3.8;

/**
 * Lazy-loaded Reusable Interior Template Manager (Phase 5).
 * Builds ONLY ONE house or shop room mesh on demand when entered — never creates 108 interiors simultaneously!
 */
export class InteriorManager {
  public readonly group = new THREE.Group();
  private active: ActiveInteriorState | null = null;
  private roomGroup = new THREE.Group();
  private fanBlade: THREE.Group | null = null;
  private shopkeeperHead: THREE.Mesh | null = null;
  private interactables: InteractableDef[] = [];

  constructor() {
    this.group.position.set(0, ORIGIN_Y, 0);
    this.group.add(this.roomGroup);
    this.group.visible = false;
  }

  public isInside(): boolean {
    return this.active !== null;
  }

  public getActive(): ActiveInteriorState | null {
    return this.active;
  }

  public getOriginY(): number {
    return ORIGIN_Y;
  }

  public getInteractables(): InteractableDef[] {
    return this.interactables;
  }

  public clampPlayer(x: number, z: number): { x: number; z: number } {
    return {
      x: THREE.MathUtils.clamp(x, -ROOM_HALF_W + 0.65, ROOM_HALF_W - 0.65),
      z: THREE.MathUtils.clamp(z, -ROOM_HALF_D + 0.65, ROOM_HALF_D - 0.65),
    };
  }

  public enter(cfg: ActiveInteriorState): { spawnX: number; spawnZ: number; spawnYaw: number } {
    this.clearRoom();
    this.active = cfg;
    this.buildTemplate(cfg.kind, cfg.ownerName, cfg.shopKind);
    this.group.visible = true;
    return { spawnX: 0, spawnZ: ROOM_HALF_D - 1.2, spawnYaw: Math.PI };
  }

  public exit(): ActiveInteriorState | null {
    const prev = this.active;
    this.clearRoom();
    this.active = null;
    this.group.visible = false;
    return prev;
  }

  private buildTemplate(kind: InteriorTemplateKind, ownerName: string, shopKind?: 'kirana' | 'chai' | 'dukan_manage'): void {
    const floorMat = new THREE.MeshStandardMaterial({
      color: kind === 'shop' ? '#cfc6b8' : '#d8c4a4',
      roughness: 0.85,
    });
    const wallMat = new THREE.MeshStandardMaterial({
      color: kind === 'shop' ? '#e7e2d5' : '#f0e2c6',
      roughness: 0.9,
      side: THREE.FrontSide,
    });
    const woodMat = new THREE.MeshStandardMaterial({ color: '#6b4428', roughness: 0.78 });
    const trimMat = new THREE.MeshStandardMaterial({ color: kind === 'shop' ? '#1e4f68' : '#9a4d2e', roughness: 0.8 });

    // Room floor, ceiling & 4 walls
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_HALF_W * 2, ROOM_HALF_D * 2), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_HALF_W * 2, ROOM_HALF_D * 2), new THREE.MeshStandardMaterial({ color: '#e8e4da', roughness: 0.95 }));
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = 3.5;

    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_HALF_W * 2, 3.5), wallMat);
    backWall.position.set(0, 1.75, -ROOM_HALF_D);
    const frontWall = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_HALF_W * 2, 3.5), wallMat);
    frontWall.rotation.y = Math.PI;
    frontWall.position.set(0, 1.75, ROOM_HALF_D);
    const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_HALF_D * 2, 3.5), wallMat);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(-ROOM_HALF_W, 1.75, 0);
    const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_HALF_D * 2, 3.5), wallMat);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.set(ROOM_HALF_W, 1.75, 0);

    // Lower painted dado strip
    const dado = new THREE.Mesh(new THREE.BoxGeometry(ROOM_HALF_W * 2 - 0.05, 0.72, 0.06), trimMat);
    dado.position.set(0, 0.36, -ROOM_HALF_D + 0.03);

    // Exit door back outside
    const exitDoor = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.2, 0.1), woodMat);
    exitDoor.position.set(0, 1.1, ROOM_HALF_D - 0.05);

    // Warm interior ceiling light + spinning fan
    const roomLight = new THREE.PointLight('#ffdb96', 28, 18, 1.3);
    roomLight.position.set(0, 3.0, 0);
    const hemi = new THREE.PointLight('#dbeafe', 8, 16, 1.2);
    hemi.position.set(0, 1.6, 2.0);
    const fanGroup = new THREE.Group();
    fanGroup.position.set(0, 3.32, 0);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.25, 6), woodMat);
    rod.position.y = 0.08;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 10), new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.4, metalness: 0.6 }));
    fanGroup.add(rod, hub);
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.02, 0.14), new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.4, metalness: 0.5 }));
      const ang = (i / 3) * Math.PI * 2;
      blade.position.set(Math.cos(ang) * 0.52, -0.02, Math.sin(ang) * 0.52);
      blade.rotation.y = -ang;
      fanGroup.add(blade);
    }
    this.fanBlade = fanGroup;
    this.roomGroup.add(floor, ceil, backWall, frontWall, leftWall, rightWall, dado, exitDoor, roomLight, hemi, fanGroup);

    if (kind === 'house') {
      // Charpai / Bed
      const bedFrame = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.22, 1.2), woodMat);
      bedFrame.position.set(-2.6, 0.44, -2.0);
      const sheet = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.12, 1.08), new THREE.MeshStandardMaterial({ color: '#3b82f6', roughness: 0.85 }));
      sheet.position.set(-2.6, 0.58, -2.0);
      const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.65), new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.9 }));
      pillow.position.set(-3.3, 0.68, -2.0);

      // Study/Dining Table & Chairs
      const table = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.9), woodMat);
      table.position.set(0.2, 0.78, -0.8);
      const legGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.76, 6);
      for (const lx of [-0.65, 0.65]) {
        for (const lz of [-0.36, 0.36]) {
          const leg = new THREE.Mesh(legGeo, woodMat);
          leg.position.set(0.2 + lx, 0.38, -0.8 + lz);
          this.roomGroup.add(leg);
        }
      }
      const chair = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.46, 0.55), woodMat);
      chair.position.set(0.2, 0.23, 0.05);

      // Rural Kitchen Corner (Chulha, Shelf, Matka)
      const counter = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.82, 0.85), new THREE.MeshStandardMaterial({ color: '#b48a62', roughness: 0.9 }));
      counter.position.set(2.85, 0.41, -2.9);
      const matka = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), new THREE.MeshStandardMaterial({ color: '#a84f2b', roughness: 0.82 }));
      matka.position.set(3.45, 1.05, -2.85);
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.24, 10), new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.25, metalness: 0.8 }));
      pot.position.set(2.3, 0.94, -2.85);

      this.roomGroup.add(bedFrame, sheet, pillow, table, chair, counter, matka, pot);
      this.interactables = [
        { id: 'int_exit', label: 'Darwaza: Bahar Jao', sublabel: `${ownerName} ke ghar se bahar niklo`, icon: 'home', kind: 'interior_exit', x: 0, z: ROOM_HALF_D - 0.8, radius: 2.3 },
        { id: 'int_bed', label: 'Charpai (Aaram / So Jao)', sublabel: 'Thakaan utaro (+Energy)', icon: 'bed', kind: 'interior_bed', x: -2.6, z: -1.6, radius: 2.2 },
        { id: 'int_chair', label: 'Kursi par Baitho', sublabel: 'Thoda baith kar chai/baat karo', icon: 'tree', kind: 'interior_chair', x: 0.2, z: 0.1, radius: 2.0 },
        { id: 'int_kitchen', label: 'Rasoi / Chulha', sublabel: 'Ghar ka khana & paani', icon: 'food', kind: 'interior_kitchen', x: 2.8, z: -2.2, radius: 2.3 },
      ];
    } else {
      // Village Shop Interior (Counter, Stock Shelves, Ration Sacks & Animated Shopkeeper!)
      const counter = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.98, 0.95), woodMat);
      counter.position.set(0, 0.49, -1.0);
      const shelfMat = new THREE.MeshStandardMaterial({ color: '#785134', roughness: 0.84 });
      for (let row = 0; row < 3; row++) {
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.08, 0.55), shelfMat);
        shelf.position.set(0, 1.0 + row * 0.72, -3.35);
        this.roomGroup.add(shelf);
        for (let k = -3; k <= 3; k++) {
          const box = new THREE.Mesh(
            new THREE.BoxGeometry(0.46, 0.36, 0.34),
            new THREE.MeshStandardMaterial({ color: [0xef4444, 0xf59e0b, 0x22c55e, 0x3b82f6][(k + row + 6) % 4], roughness: 0.65 }),
          );
          box.position.set(k * 0.85, 1.22 + row * 0.72, -3.32);
          this.roomGroup.add(box);
        }
      }
      // Ration sacks
      const sackMat = new THREE.MeshStandardMaterial({ color: '#a8895c', roughness: 0.95 });
      for (const sx of [-3.6, -2.9]) {
        const sack = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.75, 8), sackMat);
        sack.position.set(sx, 0.37, 0.2);
        this.roomGroup.add(sack);
      }
      // Friendly animated shopkeeper standing behind counter
      const skBody = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 1.15, 10), new THREE.MeshStandardMaterial({ color: shopKind === 'chai' ? 0xd97706 : 0x0ea5e9, roughness: 0.8 }));
      skBody.position.set(0, 0.9, -2.15);
      const skHead = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshStandardMaterial({ color: 0xa66d46, roughness: 0.75 }));
      skHead.position.set(0, 1.72, -2.15);
      this.shopkeeperHead = skHead;

      this.roomGroup.add(counter, skBody, skHead);
      this.interactables = [
        { id: 'int_exit', label: 'Darwaza: Bahar Jao', sublabel: 'Bazar mein wapas niklo', icon: 'home', kind: 'interior_exit', x: 0, z: ROOM_HALF_D - 0.8, radius: 2.3 },
        { id: 'int_shop', label: shopKind === 'chai' ? 'Chai & Nashta Kharido' : shopKind === 'dukan_manage' ? 'Apni Dukan Sambhalo' : 'Dukandar: Kharido / Becho', sublabel: `${ownerName} se baat aur len-den`, icon: 'shop', kind: 'interior_shopkeeper', shopKind: shopKind ?? 'kirana', x: 0, z: -0.2, radius: 2.6 },
      ];
    }
  }

  public update(dt: number, elapsed: number): void {
    if (!this.active) return;
    if (this.fanBlade) this.fanBlade.rotation.y += dt * 5.2;
    if (this.shopkeeperHead) {
      this.shopkeeperHead.rotation.y = Math.sin(elapsed * 1.4) * 0.25;
      this.shopkeeperHead.position.y = 1.72 + Math.sin(elapsed * 2.4) * 0.02;
    }
  }

  private clearRoom(): void {
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    this.roomGroup.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      geos.add(m.geometry);
      const ms = Array.isArray(m.material) ? m.material : [m.material];
      ms.forEach((mm) => mats.add(mm));
    });
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    this.roomGroup.clear();
    this.fanBlade = null;
    this.shopkeeperHead = null;
    this.interactables = [];
  }

  public dispose(): void {
    this.clearRoom();
    this.active = null;
  }
}
