import * as THREE from 'three';
import { PLAYER_HOME_POS, POKHAR_CENTER } from './constants';
import type { WeatherType } from './types';

export interface CollectibleSpot {
  id: string;
  label: string;
  x: number;
  z: number;
  rewardRs: number;
  kind: 'coin' | 'letter' | 'amulet';
}

/**
 * 25 Hidden "Purani Yaadein" Collectibles placed strictly on EXISTING village roads,
 * courtyards, ghat edges, and landmarks (zero map edits!).
 */
export const COLLECTIBLE_SPOTS: CollectibleSpot[] = [
  { id: 'c01', label: 'Purana Sikha (Chowk)', x: 4.5, z: 4.2, rewardRs: 35, kind: 'coin' },
  { id: 'c02', label: 'Dada ji ki Chitthi', x: PLAYER_HOME_POS.x + 4.8, z: PLAYER_HOME_POS.z - 4.0, rewardRs: 50, kind: 'letter' },
  { id: 'c03', label: 'Mandir Prashad Coin', x: 46, z: -24.5, rewardRs: 40, kind: 'amulet' },
  { id: 'c04', label: 'Masjid Gate Yaad', x: 24, z: -61.5, rewardRs: 40, kind: 'amulet' },
  { id: 'c05', label: 'School Trophy Coin', x: -24, z: -61.0, rewardRs: 45, kind: 'coin' },
  { id: 'c06', label: 'Pokhar Ghat Moti', x: POKHAR_CENTER.x - POKHAR_CENTER.rx - 1.5, z: POKHAR_CENTER.z, rewardRs: 65, kind: 'amulet' },
  { id: 'c07', label: 'Pokhar Purab Kinara', x: POKHAR_CENTER.x + POKHAR_CENTER.rx + 2.0, z: POKHAR_CENTER.z + 6, rewardRs: 55, kind: 'coin' },
  { id: 'c08', label: 'Chai Stall Token', x: 14.5, z: 7.5, rewardRs: 30, kind: 'coin' },
  { id: 'c09', label: 'Kirana Ledger Slip', x: 27.5, z: 7.5, rewardRs: 35, kind: 'letter' },
  { id: 'c10', label: 'Apni Dukan Lucky Coin', x: 20, z: -4.2, rewardRs: 40, kind: 'coin' },
  { id: 'c11', label: 'Samudayik Booth Note', x: -18, z: -12.5, rewardRs: 45, kind: 'letter' },
  { id: 'c12', label: 'Petrol Pump Receipt', x: -146, z: -6.5, rewardRs: 50, kind: 'letter' },
  { id: 'c13', label: 'Akhara Brass Token', x: -36, z: -56, rewardRs: 55, kind: 'amulet' },
  { id: 'c14', label: 'Uttar Bypass Stone', x: 0, z: -154.5, rewardRs: 60, kind: 'coin' },
  { id: 'c15', label: 'Uttar Purab Khet Coin', x: 120, z: -154.5, rewardRs: 65, kind: 'coin' },
  { id: 'c16', label: 'Uttar Paschim Mor', x: -120, z: -154.5, rewardRs: 65, kind: 'coin' },
  { id: 'c17', label: 'Dakshin Bypass Sikka', x: 0, z: 154.5, rewardRs: 60, kind: 'coin' },
  { id: 'c18', label: 'Dakshin Purab Khet', x: 125, z: 154.5, rewardRs: 65, kind: 'amulet' },
  { id: 'c19', label: 'Dakshin Paschim Mor', x: -125, z: 154.5, rewardRs: 65, kind: 'coin' },
  { id: 'c20', label: 'Purab Pakki Sadak', x: 158, z: 4.8, rewardRs: 55, kind: 'coin' },
  { id: 'c21', label: 'Paschim Pakki Sadak', x: -92, z: -4.8, rewardRs: 50, kind: 'coin' },
  { id: 'c22', label: 'Vidyalaya Marg Uttar', x: 4.5, z: -115, rewardRs: 45, kind: 'letter' },
  { id: 'c23', label: 'Vidyalaya Marg Dakshin', x: -4.5, z: 98, rewardRs: 45, kind: 'coin' },
  { id: 'c24', label: 'Pokhar Uttar Neem', x: POKHAR_CENTER.x, z: POKHAR_CENTER.z - POKHAR_CENTER.rz - 2.5, rewardRs: 60, kind: 'amulet' },
  { id: 'c25', label: 'Gaon ka Swarn Padak', x: 182, z: -3.8, rewardRs: 120, kind: 'amulet' },
];

interface RippleRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

/**
 * Lightweight GPU-cheap v9.0.0 Atmosphere & Visual Polish Layer:
 * - Reflective rain puddles along existing roads (fade in/out with weather wetness)
 * - Golden-hour god-ray sunbeam shafts over Chowk, Mandir & Pokhar
 * - Grounded contact AO shadow pads under key landmarks & Apna Ghar
 * - Night warm halo bloom sprites (zero heavy post-processing pass!)
 * - Daytime butterflies fluttering over meadow & Pokhar bank
 * - Expanding 3D swimming ripple ring pool on Pokhar surface
 * - Spinning golden Collectible Shards + Race/Delivery Checkpoint Ring
 */
export class V9Atmosphere {
  public readonly group = new THREE.Group();
  private puddles: THREE.Mesh[] = [];
  private puddleMat: THREE.MeshStandardMaterial;
  private wetness = 0;

  private sunbeams: THREE.Mesh[] = [];
  private sunbeamMat: THREE.MeshBasicMaterial;

  private nightHalos: THREE.Sprite[] = [];
  private haloMat: THREE.SpriteMaterial;
  private haloTex: THREE.CanvasTexture;
  private aoTex: THREE.CanvasTexture;

  private butterflies: THREE.Mesh[] = [];
  private ripples: RippleRing[] = [];
  private rippleIdx = 0;
  private rippleGeo: THREE.RingGeometry;
  private rippleMatBase: THREE.MeshBasicMaterial;

  private collectibleMeshes = new Map<string, THREE.Mesh>();
  private collectibleGeo: THREE.OctahedronGeometry;
  private collectibleMats: Record<CollectibleSpot['kind'], THREE.MeshStandardMaterial>;

  private checkpointGroup = new THREE.Group();
  private checkpointRing: THREE.Mesh;
  private checkpointBeam: THREE.Mesh;

  private patakhaLights: THREE.Sprite[] = [];

  constructor() {
    this.group.name = 'v9_atmosphere';

    // Shared radial glow texture for night bloom halos & sunbeams
    const hc = document.createElement('canvas');
    hc.width = 128;
    hc.height = 128;
    const hctx = hc.getContext('2d')!;
    const hg = hctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    hg.addColorStop(0, 'rgba(255, 224, 148, 0.92)');
    hg.addColorStop(0.32, 'rgba(255, 174, 72, 0.42)');
    hg.addColorStop(1, 'rgba(255, 140, 40, 0)');
    hctx.fillStyle = hg;
    hctx.fillRect(0, 0, 128, 128);
    this.haloTex = new THREE.CanvasTexture(hc);

    // Shared soft dark oval Contact AO texture
    const ac = document.createElement('canvas');
    ac.width = 64;
    ac.height = 64;
    const actx = ac.getContext('2d')!;
    const ag = actx.createRadialGradient(32, 32, 4, 32, 32, 30);
    ag.addColorStop(0, 'rgba(12, 10, 8, 0.55)');
    ag.addColorStop(0.55, 'rgba(12, 10, 8, 0.22)');
    ag.addColorStop(1, 'rgba(12, 10, 8, 0)');
    actx.fillStyle = ag;
    actx.fillRect(0, 0, 64, 64);
    this.aoTex = new THREE.CanvasTexture(ac);

    // 1. Reflective Rain Puddles strictly on existing Pakki Sadak & Chowk
    this.puddleMat = new THREE.MeshStandardMaterial({
      color: '#7da3be',
      roughness: 0.05,
      metalness: 0.92,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const puddleDefs = [
      { x: -12, z: 2.2, sx: 4.8, sz: 2.2, r: 0.15 },
      { x: 10, z: -2.4, sx: 5.5, sz: 2.0, r: -0.1 },
      { x: 34, z: 1.9, sx: 6.2, sz: 2.3, r: 0.22 },
      { x: -38, z: -2.1, sx: 4.4, sz: 1.9, r: -0.18 },
      { x: 62, z: 2.3, sx: 5.2, sz: 2.1, r: 0.05 },
      { x: 2.1, z: -32, sx: 2.6, sz: 4.5, r: 0.08 },
      { x: -2.0, z: 28, sx: 2.3, sz: 4.1, r: -0.12 },
      { x: 2.0, z: -84, sx: 2.8, sz: 4.8, r: 0.0 },
    ];
    const pGeo = new THREE.CircleGeometry(1, 20);
    for (const pd of puddleDefs) {
      const m = new THREE.Mesh(pGeo, this.puddleMat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = pd.r;
      m.scale.set(pd.sx, pd.sz, 1);
      m.position.set(pd.x, 0.052, pd.z);
      m.visible = false;
      this.puddles.push(m);
      this.group.add(m);
    }

    // 2. Golden-Hour Sunbeam / God-Ray Shafts (sunrise & sunset cinematic look!)
    const beamCanvas = document.createElement('canvas');
    beamCanvas.width = 64;
    beamCanvas.height = 128;
    const bctx = beamCanvas.getContext('2d')!;
    const bg = bctx.createLinearGradient(0, 0, 0, 128);
    bg.addColorStop(0, 'rgba(255, 214, 130, 0.0)');
    bg.addColorStop(0.25, 'rgba(255, 208, 118, 0.28)');
    bg.addColorStop(0.75, 'rgba(255, 196, 98, 0.16)');
    bg.addColorStop(1, 'rgba(255, 180, 80, 0.0)');
    bctx.fillStyle = bg;
    bctx.fillRect(0, 0, 64, 128);
    const beamTex = new THREE.CanvasTexture(beamCanvas);
    this.sunbeamMat = new THREE.MeshBasicMaterial({
      map: beamTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beamGeo = new THREE.PlaneGeometry(18, 46);
    const raySpots = [
      { x: 46, z: -32, y: 18 },
      { x: POKHAR_CENTER.x - 10, z: POKHAR_CENTER.z, y: 18 },
      { x: 0, z: 0, y: 17 },
    ];
    for (const rs of raySpots) {
      const m = new THREE.Mesh(beamGeo, this.sunbeamMat);
      m.position.set(rs.x, rs.y, rs.z);
      m.rotation.z = 0.42;
      m.visible = false;
      this.sunbeams.push(m);
      this.group.add(m);
    }

    // 3. Soft Contact AO Shadow Pads under landmarks & player home (grounds buildings into turf!)
    const aoMat = new THREE.MeshBasicMaterial({
      map: this.aoTex,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });
    const aoGeo = new THREE.PlaneGeometry(1, 1);
    const aoSpots = [
      { x: PLAYER_HOME_POS.x, z: PLAYER_HOME_POS.z, w: 14, d: 13 },
      { x: 46, z: -32, w: 14, d: 14 }, // Mandir
      { x: 24, z: -70, w: 16, d: 14 }, // Masjid
      { x: -24, z: -70, w: 22, d: 14 }, // Vidyalaya
      { x: -18, z: -20, w: 18, d: 14 }, // Samudayik Bhawan
      { x: 20, z: -12, w: 12, d: 10 }, // Apni Dukan
      { x: 14, z: 14, w: 10, d: 9 }, // Chai stall
      { x: 27, z: 14, w: 11, d: 10 }, // Kirana
    ];
    for (const a of aoSpots) {
      const m = new THREE.Mesh(aoGeo, aoMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(a.x, 0.025, a.z);
      m.scale.set(a.w, a.d, 1);
      this.group.add(m);
    }

    // 4. Night Lantern & Diya Halo Bloom Sprites (cinematic night glow, zero post-process!)
    this.haloMat = new THREE.SpriteMaterial({
      map: this.haloTex,
      color: '#ffbe66',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const haloSpots = [
      { x: 46, y: 2.2, z: -27.5, s: 7.5 },
      { x: POKHAR_CENTER.x - POKHAR_CENTER.rx + 0.6, y: 2.1, z: POKHAR_CENTER.z - 6, s: 5.5 },
      { x: POKHAR_CENTER.x - POKHAR_CENTER.rx + 0.6, y: 2.1, z: POKHAR_CENTER.z + 6, s: 5.5 },
      { x: 0, y: 4.5, z: 0, s: 8.5 },
      { x: 14, y: 2.6, z: 12.2, s: 5.5 },
      { x: 27, y: 2.6, z: 12.2, s: 5.5 },
      { x: PLAYER_HOME_POS.x, y: 2.8, z: PLAYER_HOME_POS.z - 4.2, s: 6.0 },
      { x: 20, y: 2.6, z: -8.0, s: 5.0 },
    ];
    for (const hs of haloSpots) {
      const sp = new THREE.Sprite(this.haloMat);
      sp.position.set(hs.x, hs.y, hs.z);
      sp.scale.set(hs.s, hs.s, 1);
      sp.visible = false;
      this.nightHalos.push(sp);
      this.group.add(sp);
    }

    // 5. Daytime Butterflies near Pokhar & village courtyard
    const bfCols = [0xfef08a, 0xfb923c, 0x38bdf8, 0xf472b6, 0xffffff];
    const bfGeo = new THREE.BufferGeometry();
    bfGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array([0, 0, 0, -0.18, 0.08, 0.14, -0.18, 0.08, -0.14, 0, 0, 0, 0.18, 0.08, -0.14, 0.18, 0.08, 0.14]), 3),
    );
    for (let i = 0; i < 20; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: bfCols[i % bfCols.length], side: THREE.DoubleSide });
      const bf = new THREE.Mesh(bfGeo, mat);
      const nearPond = i < 12;
      bf.userData = {
        cx: nearPond ? POKHAR_CENTER.x + (Math.random() - 0.5) * 66 : PLAYER_HOME_POS.x + (Math.random() - 0.5) * 42,
        cz: nearPond ? POKHAR_CENTER.z + (Math.random() - 0.5) * 48 : PLAYER_HOME_POS.z + (Math.random() - 0.5) * 32,
        cy: 0.75 + Math.random() * 1.4,
        phase: Math.random() * Math.PI * 2,
        rad: 2.0 + Math.random() * 3.5,
      };
      this.butterflies.push(bf);
      this.group.add(bf);
    }

    // 6. Expanding 3D Swimming Water Ripple Rings Pool
    this.rippleGeo = new THREE.RingGeometry(0.32, 0.44, 24);
    this.rippleMatBase = new THREE.MeshBasicMaterial({
      color: '#e0f2fe',
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < 6; i++) {
      const rm = this.rippleMatBase.clone();
      const mesh = new THREE.Mesh(this.rippleGeo, rm);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.095;
      mesh.visible = false;
      this.ripples.push({ mesh, life: 0, maxLife: 1.4 });
      this.group.add(mesh);
    }

    // 7. 25 Hidden Collectible Shards ("Purani Yaadein")
    this.collectibleGeo = new THREE.OctahedronGeometry(0.42, 0);
    this.collectibleMats = {
      coin: new THREE.MeshStandardMaterial({ color: '#facc15', emissive: '#ca8a04', emissiveIntensity: 0.75, metalness: 0.85, roughness: 0.2 }),
      letter: new THREE.MeshStandardMaterial({ color: '#fef3c7', emissive: '#d97706', emissiveIntensity: 0.55, metalness: 0.1, roughness: 0.5 }),
      amulet: new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.85, metalness: 0.7, roughness: 0.15 }),
    };
    for (const sp of COLLECTIBLE_SPOTS) {
      const m = new THREE.Mesh(this.collectibleGeo, this.collectibleMats[sp.kind]);
      m.position.set(sp.x, 1.05, sp.z);
      this.collectibleMeshes.set(sp.id, m);
      this.group.add(m);
    }

    // 8. Reusable Race / Delivery Checkpoint Arch Ring
    this.checkpointRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.2, 0.22, 10, 28),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.85 }),
    );
    this.checkpointRing.position.y = 3.2;
    this.checkpointBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(2.8, 3.2, 12, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.checkpointBeam.position.y = 6.0;
    this.checkpointGroup.add(this.checkpointRing, this.checkpointBeam);
    this.checkpointGroup.visible = false;
    this.group.add(this.checkpointGroup);

    // 9. Festival spark sprites (for Diwali / Holi bursts!)
    for (let i = 0; i < 6; i++) {
      const sm = new THREE.SpriteMaterial({
        map: this.haloTex,
        color: i % 2 === 0 ? '#facc15' : '#f472b6',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(sm);
      sp.visible = false;
      sp.userData = { life: 0, vx: 0, vy: 0, vz: 0 };
      this.patakhaLights.push(sp);
      this.group.add(sp);
    }
  }

  public spawnSwimRipple(x: number, z: number): void {
    const r = this.ripples[this.rippleIdx % this.ripples.length];
    this.rippleIdx++;
    r.life = r.maxLife;
    r.mesh.position.set(x, 0.095, z);
    r.mesh.scale.set(0.65, 0.65, 1);
    r.mesh.visible = true;
    (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.72;
  }

  public spawnFestivalBurst(x: number, z: number, colorHex: number): void {
    for (const sp of this.patakhaLights) {
      const a = Math.random() * Math.PI * 2;
      sp.position.set(x + Math.cos(a) * 1.4, 3.2 + Math.random() * 2.5, z + Math.sin(a) * 1.4);
      sp.scale.set(4.5, 4.5, 1);
      (sp.material as THREE.SpriteMaterial).color.setHex(colorHex);
      (sp.material as THREE.SpriteMaterial).opacity = 0.95;
      sp.visible = true;
      sp.userData = { life: 1.4, vx: Math.cos(a) * 2.4, vy: 3.5 + Math.random() * 2.2, vz: Math.sin(a) * 2.4 };
    }
  }

  public syncCollectibles(collectedIds: string[]): void {
    const set = new Set(collectedIds);
    this.collectibleMeshes.forEach((m, id) => {
      m.visible = !set.has(id);
    });
  }

  public setCheckpoint(x: number | null, z: number | null, colorHex = 0x38bdf8): void {
    if (x === null || z === null) {
      this.checkpointGroup.visible = false;
      return;
    }
    this.checkpointGroup.visible = true;
    this.checkpointGroup.position.set(x, 0, z);
    (this.checkpointRing.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
    (this.checkpointBeam.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
  }

  public update(
    dt: number,
    elapsed: number,
    timeOfDay: number,
    weather: WeatherType,
    playerX: number,
    playerZ: number,
    effectsQuality: 'low' | 'medium' | 'high',
  ): void {
    // Wet puddles build up during rain & slowly evaporate when sunny
    const targetWet = weather === 'barish' ? 0.92 : weather === 'badal' ? 0.25 : 0;
    const rate = weather === 'barish' ? 0.45 : 0.08;
    this.wetness = THREE.MathUtils.lerp(this.wetness, targetWet, Math.min(1, dt * rate));
    const showPuddles = this.wetness > 0.06 && effectsQuality !== 'low';
    this.puddleMat.opacity = this.wetness * 0.56;
    for (const p of this.puddles) p.visible = showPuddles;

    // Golden-hour sunbeams (sunrise 5.6..8.8h & sunset 16.0..19.2h)
    const rise = Math.max(0, 1 - Math.abs(timeOfDay - 7.1) / 1.8);
    const set = Math.max(0, 1 - Math.abs(timeOfDay - 17.5) / 1.8);
    const rayStrength = Math.max(rise, set) * (weather === 'barish' ? 0.15 : weather === 'badal' ? 0.45 : 1.0);
    const showRays = rayStrength > 0.05 && effectsQuality !== 'low';
    this.sunbeamMat.opacity = rayStrength * 0.24;
    for (let i = 0; i < this.sunbeams.length; i++) {
      const sb = this.sunbeams[i];
      sb.visible = showRays;
      if (showRays) {
        sb.rotation.y = elapsed * 0.03 + i * 0.7;
      }
    }

    // Night halos (dusk/night/kohra)
    const isDark = timeOfDay > 17.8 || timeOfDay < 6.4;
    const haloTarget = isDark ? 0.62 + Math.sin(elapsed * 3.1) * 0.06 : weather === 'kohra' ? 0.34 : 0;
    this.haloMat.opacity = THREE.MathUtils.lerp(this.haloMat.opacity, haloTarget, Math.min(1, dt * 2.5));
    const showHalos = this.haloMat.opacity > 0.04;
    for (const h of this.nightHalos) h.visible = showHalos;

    // Butterflies (daytime, clear/cloudy weather, distance-culled around player)
    const showBf = !isDark && weather !== 'barish' && weather !== 'aandhi' && effectsQuality !== 'low';
    for (const bf of this.butterflies) {
      const d = bf.userData;
      const close = Math.hypot(d.cx - playerX, d.cz - playerZ) < 68;
      bf.visible = showBf && close;
      if (bf.visible) {
        const t = elapsed * 1.15 + d.phase;
        bf.position.set(d.cx + Math.cos(t) * d.rad, d.cy + Math.sin(t * 2.2) * 0.35, d.cz + Math.sin(t * 0.85) * d.rad);
        bf.rotation.y = -t;
        const flap = 0.25 + Math.abs(Math.sin(elapsed * 16 + d.phase)) * 0.95;
        bf.scale.set(flap, 1, 1);
      }
    }

    // Expanding swimming ripple rings
    for (const r of this.ripples) {
      if (r.life <= 0) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.mesh.visible = false;
        continue;
      }
      const p = 1 - r.life / r.maxLife;
      const s = 0.65 + p * 3.8;
      r.mesh.scale.set(s, s, 1);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.68;
    }

    // Collectible gentle spin + bob (cull far ones for speed)
    this.collectibleMeshes.forEach((m) => {
      if (!m.visible) return;
      if (Math.hypot(m.position.x - playerX, m.position.z - playerZ) < 75) {
        m.rotation.y = elapsed * 2.2;
        m.position.y = 1.05 + Math.sin(elapsed * 3.2 + m.position.x * 0.3) * 0.16;
      }
    });

    // Checkpoint ring pulse
    if (this.checkpointGroup.visible) {
      this.checkpointRing.rotation.y += dt * 1.6;
      const pulse = 1 + Math.sin(elapsed * 4.2) * 0.08;
      this.checkpointRing.scale.set(pulse, pulse, pulse);
    }

    // Festival burst sprites
    for (const sp of this.patakhaLights) {
      if (sp.userData.life <= 0) continue;
      sp.userData.life -= dt;
      if (sp.userData.life <= 0) {
        sp.visible = false;
        continue;
      }
      sp.position.x += sp.userData.vx * dt;
      sp.position.y += sp.userData.vy * dt;
      sp.position.z += sp.userData.vz * dt;
      sp.userData.vy -= 4.2 * dt;
      (sp.material as THREE.SpriteMaterial).opacity = sp.userData.life / 1.4;
    }
  }

  public dispose(): void {
    this.haloTex.dispose();
    this.aoTex.dispose();
    this.puddleMat.dispose();
    this.sunbeamMat.map?.dispose();
    this.sunbeamMat.dispose();
    this.haloMat.dispose();
    this.rippleGeo.dispose();
    this.rippleMatBase.dispose();
    this.collectibleGeo.dispose();
    Object.values(this.collectibleMats).forEach((m) => m.dispose());
  }
}
