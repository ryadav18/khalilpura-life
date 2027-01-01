import * as THREE from 'three';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import {
  CHAI_MENU,
  CROP_META,
  getLifeStage,
  KIRANA_ITEMS,
  LIFE_STAGE_META,
  PLAYER_HOME_POS,
  WEATHER_META,
} from './constants';
import { VillageAudio } from './audio';
import { NPCSystem } from './npcSystem';
import { PlayerController } from './playerController';
import { createSkyDome } from './shaders';
import { clearSave, loadSave, writeSave } from './storage';
import { createTextureBundle } from './textures';
import type { CropType, HudSnapshot, InteractableDef, SaveData, WeatherType } from './types';
import { buildKhalilpuraScene, type BuiltVillage } from './villageBuilder';
import { WeatherSystem } from './weatherSystem';
import { generateKhalilpuraWorld, type WorldData } from './worldData';

const WEATHER_ORDER: WeatherType[] = ['dhoop', 'badal', 'barish', 'kohra', 'aandhi'];

export class GameEngine {
  public readonly world: WorldData;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private skyUniforms: Record<string, THREE.IUniform>;
  private village: BuiltVillage;
  private npcs: NPCSystem;
  private weatherSys: WeatherSystem;
  private player: PlayerController;
  public readonly audio = new VillageAudio();

  private rafId = 0;
  private lastTs = 0;
  private elapsed = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private hudEmitAccum = 0;
  private saveAccum = 0;
  private weatherTimer = 95;
  private dukanSaleTimer = 0;
  private lastRoosterDay = -1;

  // Input state
  public inputX = 0;
  public inputY = 0;
  public sprinting = false;

  // Game state
  private started = false;
  private paused = false;
  private lifeComplete = false;
  private state: SaveData;
  private timeSpeed = 1; // 1x = 1 game hour per ~24 real sec
  private busyAction: { label: string; duration: number; timer: number; onDone: () => void } | null = null;
  private toast: { id: number; text: string; tone: 'info' | 'good' | 'warn' | 'funny'; timer: number } | null = null;
  private toastSeq = 0;
  private waypoint: { x: number; z: number; label: string } | null = null;
  private activeDialogue: { npcName: string; role: string; text: string; friendship: number } | null = null;
  private shopMode: HudSnapshot['shopMode'] = null;
  private pendingFarmPlotId: string | null = null;
  private onHud: (snap: HudSnapshot) => void;

  constructor(canvas: HTMLCanvasElement, onHud: (snap: HudSnapshot) => void) {
    this.onHud = onHud;
    this.world = generateKhalilpuraWorld();
    this.state = loadSave() || this.createFreshState(1, 'Raju Yadav');
    this.audio.setMuted(this.state.muted);

    // Sync saved plot states into world.plots
    this.syncPlotsFromSave();

    // High-craft WebGL2 renderer tuned for mobile GPUs
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.25, 500);

    // Sky Dome shader
    const sky = createSkyDome();
    this.skyUniforms = sky.uniforms;
    this.scene.add(sky.mesh);

    // Dynamic lights
    this.hemiLight = new THREE.HemisphereLight('#d6ebff', '#6d5e43', 0.9);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff2d2', 2.0);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 220;
    const d = 68;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Textures & 3D Khalilpura village
    const tex = createTextureBundle();
    this.village = buildKhalilpuraScene(this.world, tex);
    this.village.updateHouseLevel(this.state.houseLevel);
    this.village.updatePlots(this.world.plots, 0);
    this.updateDukanSign();
    this.scene.add(this.village.root);

    // 340 villagers crowd
    this.npcs = new NPCSystem(this.world.npcSeeds);
    this.scene.add(this.npcs.group);

    // Weather, smoke, fireflies & birds
    this.weatherSys = new WeatherSystem(this.village.smokeSources);
    this.scene.add(this.weatherSys.group);

    // Player
    this.player = new PlayerController(this.state.playerPos.x, this.state.playerPos.z);
    this.player.yaw = this.state.playerPos.yaw;
    this.player.camYaw = this.state.playerPos.yaw + Math.PI;
    this.scene.add(this.player.group);

    // Update parked bicycle visibility
    this.village.bicycleMesh.visible = this.state.hasBicycle && !this.player.onBicycle;

    window.addEventListener('resize', this.handleResize);
    this.lastTs = performance.now();
    this.emitHud();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private createFreshState(generation: number, playerName: string): SaveData {
    return {
      version: 1,
      playerName,
      generation,
      ageYears: generation === 1 ? 8 : 6,
      ageFraction: 0,
      day: 1,
      timeOfDay: 7.5, // Warm golden Bihar morning!
      weather: 'dhoop',
      rupees: 250,
      houseLevel: 1,
      hasBicycle: true, // Classic family Hero cycle parked right outside Apna Ghar!
      hasCow: true,
      married: false,
      spouseName: '',
      childrenCount: 0,
      dukanOpen: false,
      dukanStock: 8,
      dukanEarned: 0,
      karma: 10,
      friendsMade: 0,
      totalHarvests: 0,
      stats: {
        hunger: 82,
        energy: 88,
        thirst: 78,
        hygiene: 86,
        bladder: 72,
        happiness: 84,
        health: 95,
        education: 12,
      },
      inventory: {
        dhaan: 2,
        gehun: 1,
        sarson: 1,
        makka: 0,
        milk: 1,
        litti: 2,
        sattu: 2,
        chaiPackets: 8,
        seeds: 5,
      },
      plots: this.world.plots.map((p) => ({
        id: p.id,
        crop: p.crop,
        stage: p.stage,
        growth: p.growth,
        watered: p.watered,
      })),
      playerPos: { x: PLAYER_HOME_POS.x, z: PLAYER_HOME_POS.z - 8.5, yaw: Math.PI },
      memories: ['Khalilpura mein naya safar shuru hua (PIN 804426, Arwal, Bihar)!'],
      autoWeather: true,
      muted: false,
    };
  }

  private syncPlotsFromSave(): void {
    for (const saved of this.state.plots) {
      const p = this.world.plots.find((w) => w.id === saved.id);
      if (p) {
        p.crop = saved.crop;
        p.stage = saved.stage;
        p.growth = saved.growth;
        p.watered = saved.watered;
      }
    }
  }

  private updateDukanSign(): void {
    const mat = this.village.dukanOpenSign.material as THREE.MeshBasicMaterial;
    mat.color.set(this.state.dukanOpen ? '#2ecc71' : '#e03e2d');
  }

  public hasExistingSave(): boolean {
    return loadSave() !== null;
  }

  public startGame(isNew = false, playerName?: string): void {
    this.audio.unlock();
    if (isNew) {
      clearSave();
      this.state = this.createFreshState(1, (playerName || '').trim() || 'Raju Yadav');
      this.syncPlotsFromSave();
      this.player.x = this.state.playerPos.x;
      this.player.z = this.state.playerPos.z;
      this.player.yaw = this.state.playerPos.yaw;
      this.player.onBicycle = false;
      this.village.updateHouseLevel(1);
      this.updateDukanSign();
      this.lifeComplete = false;
    }
    this.started = true;
    this.paused = false;
    this.audio.playBirdChirp();
    this.showToast(`Swagat hai ${this.state.playerName}! Khalilpura, Arwal me aapka ghar taiyar hai.`, 'good');
    this.emitHud();
  }

  public startNextGeneration(): void {
    const nextGen = this.state.generation + 1;
    const houseLvl = this.state.houseLevel;
    const heritageMoney = Math.max(300, Math.floor(this.state.rupees * 0.45));
    this.state = this.createFreshState(nextGen, `${this.state.playerName.split(' ')[0]} Jr.`);
    this.state.houseLevel = houseLvl;
    this.state.rupees = heritageMoney;
    this.state.memories = [`Peedhi ${nextGen} shuru hui! Purane parivar ne ₹${heritageMoney} aur Level-${houseLvl} ghar chhoda.`];
    this.village.updateHouseLevel(houseLvl);
    this.player.x = PLAYER_HOME_POS.x;
    this.player.z = PLAYER_HOME_POS.z - 8.5;
    this.player.onBicycle = false;
    this.lifeComplete = false;
    this.shopMode = null;
    this.persist();
    this.showToast(`Nayi Peedhi (${nextGen}) shuru hui! Virasat: ₹${heritageMoney}`, 'good');
    this.emitHud();
  }

  public setPaused(p: boolean): void {
    this.paused = p;
    this.emitHud();
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.state.muted = !this.state.muted;
    this.audio.setMuted(this.state.muted);
    this.persist();
    this.emitHud();
  }

  public setWeather(w: WeatherType): void {
    this.state.weather = w;
    this.state.autoWeather = false;
    this.showToast(`Mausam badla: ${WEATHER_META[w].label}`, 'info');
    if (w === 'barish') {
      // Monsoon rain waters all crops automatically!
      this.world.plots.forEach((p) => {
        if (p.owner === 'player' && (p.stage === 'sown' || p.stage === 'growing')) {
          p.watered = true;
        }
      });
      this.audio.playThunder();
    }
    this.persist();
    this.emitHud();
  }

  public setAutoWeather(v: boolean): void {
    this.state.autoWeather = v;
    this.emitHud();
  }

  public setTimeOfDay(hour: number): void {
    this.state.timeOfDay = ((hour % 24) + 24) % 24;
    this.showToast(`Samay: ${this.formatTime(this.state.timeOfDay)} (${this.getTimePhase()})`, 'info');
    this.emitHud();
  }

  public setTimeSpeed(s: number): void {
    this.timeSpeed = s;
    this.emitHud();
  }

  public setShopMode(m: HudSnapshot['shopMode']): void {
    this.shopMode = m;
    this.emitHud();
  }

  public closeDialogue(): void {
    this.activeDialogue = null;
    this.emitHud();
  }

  public setWaypoint(x: number, z: number, label: string): void {
    this.waypoint = { x, z, label };
    this.village.waypointMarker.position.set(x, 0, z);
    this.village.waypointMarker.visible = true;
    this.showToast(`Rasta set: ${label}`, 'info');
    this.emitHud();
  }

  public clearWaypoint(): void {
    this.waypoint = null;
    this.village.waypointMarker.visible = false;
    this.emitHud();
  }

  public teleportTo(x: number, z: number, label: string): void {
    this.player.x = x;
    this.player.z = z;
    this.shopMode = null;
    this.clearWaypoint();
    this.showToast(`Pahunch gaye: ${label}`, 'good');
    this.haptic();
    this.emitHud();
  }

  public orbitCamera(deltaYaw: number, deltaPitch: number): void {
    this.player.camYaw -= deltaYaw;
    this.player.camPitch = THREE.MathUtils.clamp(this.player.camPitch + deltaPitch, 0.14, 1.05);
  }

  public zoomCamera(delta: number): void {
    this.player.camDist = THREE.MathUtils.clamp(this.player.camDist + delta, 5.5, 24);
  }

  public triggerJump(): void {
    this.audio.unlock();
    this.player.jump();
  }

  public toggleBicycle(): void {
    this.audio.unlock();
    if (!this.state.hasBicycle) {
      this.showToast('Kisan Kirana Dukan se Hero Cycle kharido (₹320)!', 'warn');
      return;
    }
    this.player.onBicycle = !this.player.onBicycle;
    this.village.bicycleMesh.visible = !this.player.onBicycle;
    if (!this.player.onBicycle) {
      this.village.bicycleMesh.position.set(this.player.x + 1.0, 0, this.player.z);
    }
    this.audio.playCycleBell();
    this.haptic();
    this.showToast(this.player.onBicycle ? 'Hero Cycle par sawar! Tring-Tring!' : 'Cycle khadi kar di.', 'info');
    this.emitHud();
  }

  public ringBell(): void {
    this.audio.unlock();
    this.audio.playCycleBell();
    this.showToast('Tring-Tring! Hato bhai!', 'funny');
  }

  private haptic(): void {
    try {
      void Haptics.impact({ style: ImpactStyle.Light });
    } catch {
      // Browser fallback
    }
  }

  public showToast(text: string, tone: 'info' | 'good' | 'warn' | 'funny' = 'info'): void {
    this.toast = { id: ++this.toastSeq, text, tone, timer: 3.4 };
  }

  private addMemory(text: string): void {
    this.state.memories.unshift(`Age ${this.state.ageYears} (Day ${this.state.day}): ${text}`);
    if (this.state.memories.length > 25) this.state.memories.length = 25;
  }

  private clampStats(): void {
    const s = this.state.stats;
    s.hunger = THREE.MathUtils.clamp(s.hunger, 0, 100);
    s.energy = THREE.MathUtils.clamp(s.energy, 0, 100);
    s.thirst = THREE.MathUtils.clamp(s.thirst, 0, 100);
    s.hygiene = THREE.MathUtils.clamp(s.hygiene, 0, 100);
    s.bladder = THREE.MathUtils.clamp(s.bladder, 0, 100);
    s.happiness = THREE.MathUtils.clamp(s.happiness, 0, 100);
    s.health = THREE.MathUtils.clamp(s.health, 0, 100);
    s.education = THREE.MathUtils.clamp(s.education, 0, 100);
  }

  private runBusy(label: string, duration: number, onDone: () => void): void {
    this.player.isBusy = true;
    this.busyAction = { label, duration, timer: 0, onDone };
    this.emitHud();
  }

  public triggerInteract(): void {
    this.audio.unlock();
    if (this.busyAction) return;

    const near = this.findNearestInteractable();
    if (near) {
      this.handleInteract(near);
      return;
    }

    const npc = this.npcs.getNearestNPC(this.player.x, this.player.z, 4.8);
    if (npc) {
      const text = this.npcs.talkTo(npc);
      if (npc.friendship === 12) {
        this.state.friendsMade++;
      }
      this.state.stats.happiness += 8;
      this.clampStats();
      this.audio.playActionPop();
      this.activeDialogue = {
        npcName: npc.name,
        role: `${npc.role.toUpperCase()} • Age ${npc.age}`,
        text,
        friendship: npc.friendship,
      };
      this.emitHud();
    }
  }

  private handleInteract(act: InteractableDef): void {
    this.haptic();
    switch (act.kind) {
      case 'sleep':
        this.runBusy('Charpai par so rahe hain...', 1.8, () => {
          this.state.stats.energy = 100;
          this.state.stats.health += 12;
          this.state.stats.bladder -= 12;
          this.state.stats.hunger -= 10;
          this.advanceToNextMorning();
          this.clampStats();
          this.audio.playRooster();
          this.showToast(`Subah ho gayi! Day ${this.state.day} — Age ${this.state.ageYears} saal.`, 'good');
          this.persist();
        });
        break;
      case 'eat_home':
        if (this.state.inventory.litti > 0) {
          this.runBusy('Ghar ka garam Litti-Chokha kha rahe hain...', 1.3, () => {
            this.state.inventory.litti--;
            this.state.stats.hunger += 55;
            this.state.stats.energy += 18;
            this.state.stats.happiness += 18;
            this.clampStats();
            this.audio.playActionPop();
            this.showToast('Wah! Maa ke haath ka Litti-Chokha!', 'good');
          });
        } else if (this.state.inventory.sattu > 0) {
          this.runBusy('Thanda Sattu sharbat pee rahe hain...', 1.0, () => {
            this.state.inventory.sattu--;
            this.state.stats.hunger += 30;
            this.state.stats.thirst += 45;
            this.state.stats.energy += 12;
            this.clampStats();
            this.showToast('Sattu piya — pet bhar gaya aur taqat aayi!', 'good');
          });
        } else {
          this.runBusy('Dal-Bhaat-Tarkari bana kar kha rahe hain...', 1.5, () => {
            this.state.stats.hunger += 40;
            this.state.stats.thirst += 15;
            this.clampStats();
            this.showToast('Saada Dal-Bhaat khaya. Bazar se Litti lao!', 'info');
          });
        }
        break;
      case 'shauchalaya':
        this.runBusy('Shauchalaya mein hain... (Darwaza band)', 2.1, () => {
          this.state.stats.bladder = 100;
          this.state.stats.hygiene = Math.max(this.state.stats.hygiene, 82);
          this.state.stats.happiness += 14;
          this.clampStats();
          this.audio.playWaterSplash();
          this.showToast('Halka ho gaye! Ekdum fresh feel — Swachh Khalilpura!', 'funny');
        });
        break;
      case 'khet_shauch':
        this.runBusy('Khet kinare shauch kar rahe hain... (Shhh!)', 2.3, () => {
          this.state.stats.bladder = 100;
          this.state.stats.hygiene -= 18;
          this.state.stats.happiness += 10;
          this.clampStats();
          this.showToast('Halka ho gaye! Ab Chapa-kal par haath zaroor dho lena!', 'funny');
        });
        break;
      case 'handpump':
        this.audio.playWaterSplash();
        this.runBusy('Chapa-kal chala kar haath-muh dho rahe hain...', 1.2, () => {
          this.state.stats.thirst = 100;
          this.state.stats.hygiene = 100;
          this.state.stats.energy += 10;
          this.clampStats();
          this.showToast('Thanda paani piya aur haath-muh chamak gaye!', 'good');
        });
        break;
      case 'pokhar_bath':
        this.audio.playWaterSplash();
        this.runBusy('Khalilpura Pokhar ghat par snan kar rahe hain...', 1.8, () => {
          this.state.stats.hygiene = 100;
          this.state.stats.thirst += 25;
          this.state.stats.happiness += 22;
          this.state.stats.energy += 14;
          this.clampStats();
          this.showToast('Pokhar me nahakar bada maza aaya!', 'good');
        });
        break;
      case 'chai_stall':
        this.shopMode = 'chai';
        this.emitHud();
        break;
      case 'kirana_shop':
        this.shopMode = 'kirana';
        this.emitHud();
        break;
      case 'my_dukan':
        this.shopMode = 'dukan_manage';
        this.emitHud();
        break;
      case 'farm':
        if (act.plotId) this.handleFarmPlot(act.plotId);
        break;
      case 'school':
        this.runBusy('Prathamik Vidyalaya mein padhai chal rahi hai...', 2.0, () => {
          this.state.stats.education += 14;
          this.state.stats.energy -= 12;
          this.state.stats.happiness += 8;
          this.state.timeOfDay = (this.state.timeOfDay + 2) % 24;
          this.clampStats();
          this.showToast('Padhai mast hui! Education +14!', 'good');
          if (this.state.stats.education >= 50 && !this.state.memories.some((m) => m.includes('Top kiya'))) {
            this.addMemory('Prathamik Vidyalaya Khalilpura mein Top kiya!');
          }
        });
        break;
      case 'play_cricket':
        this.runBusy('Gully Cricket: Chhakka maaro!', 1.8, () => {
          this.state.stats.happiness += 28;
          this.state.stats.energy -= 18;
          this.state.stats.thirst -= 15;
          this.state.karma += 2;
          this.clampStats();
          const runs = 12 + Math.floor(Math.random() * 38);
          this.audio.playActionPop();
          this.showToast(`Badhiya! ${runs} run maare doston ke saath!`, 'good');
        });
        break;
      case 'mandir':
        this.audio.playTempleBell();
        this.runBusy('Devi Asthan Mandir mein pranam aur aarti...', 1.7, () => {
          this.state.karma += 12;
          this.state.stats.happiness += 24;
          this.state.stats.health += 6;
          this.clampStats();
          this.showToast('Jai Mata Di! Man ko shanti mili (+12 Karma).', 'good');
        });
        break;
      case 'masjid':
        this.runBusy('Khalilpura Masjid mein dua aur shanti...', 1.7, () => {
          this.state.karma += 12;
          this.state.stats.happiness += 24;
          this.state.stats.health += 6;
          this.clampStats();
          this.showToast('Ameen! Dil ko sukoon mila (+12 Karma).', 'good');
        });
        break;
      case 'samudayik':
        this.runBusy('Samudayik Bhawan Panchayat meeting...', 1.6, () => {
          this.state.karma += 8;
          this.state.rupees += 60;
          this.state.stats.happiness += 12;
          this.audio.playCoin();
          this.clampStats();
          this.showToast('Gaon ke kaam me madad ki! ₹60 samman aur +8 Karma.', 'good');
        });
        break;
      case 'chabutra':
        this.runBusy('Peepal ki chhaon mein gyaan aur aaram...', 1.6, () => {
          this.state.stats.energy += 25;
          this.state.stats.happiness += 18;
          this.state.karma += 6;
          this.clampStats();
          this.showToast('Peepal ki thandi hawa! Budhape aur jeevan ka sukoon.', 'good');
        });
        break;
      case 'petrol':
        this.runBusy('Bhagwati Petroleum (NH Link) delivery shift...', 2.2, () => {
          const wage = this.state.ageYears < 16 ? 45 : 95;
          this.state.rupees += wage;
          this.state.stats.energy -= 20;
          this.state.stats.hunger -= 12;
          this.state.stats.thirst -= 14;
          this.audio.playCoin();
          this.clampStats();
          this.showToast(`Kamai ho gayi! +₹${wage} (Bhagwati Petroleum)`, 'good');
        });
        break;
      case 'cow':
        this.runBusy('Gaay ki sewa aur doodh dohna...', 1.5, () => {
          this.state.inventory.milk += 2;
          this.state.rupees += 30;
          this.state.karma += 4;
          this.state.stats.happiness += 10;
          this.audio.playCoin();
          this.clampStats();
          this.showToast('Taaza doodh (+2) aur ₹30 kamai! Gaay khush hai.', 'good');
        });
        break;
      case 'cycle':
        this.toggleBicycle();
        break;
      case 'upgrade_home':
        this.upgradeHouse();
        break;
    }
  }

  private upgradeHouse(): void {
    if (this.state.houseLevel >= 3) {
      this.showToast('Aapka ghar pehle se hi Shandar 2-Story Solar Villa hai!', 'good');
      return;
    }
    const cost = this.state.houseLevel === 1 ? 450 : 1200;
    if (this.state.rupees < cost) {
      this.showToast(`Ghar Upgrade ke liye ₹${cost} chahiye (abhi ₹${this.state.rupees}).`, 'warn');
      return;
    }
    this.state.rupees -= cost;
    this.state.houseLevel++;
    this.village.updateHouseLevel(this.state.houseLevel);
    this.audio.playCoin();
    this.state.karma += 20;
    this.state.stats.happiness = 100;
    const msg =
      this.state.houseLevel === 2
        ? 'Apna Ghar ab Pakka Dhalai Terrace + Sintex Tank ban gaya!'
        : 'Badhai! Apna Ghar ab 2-Story Solar Villa ban gaya!';
    this.addMemory(msg);
    this.showToast(msg, 'good');
    this.persist();
    this.emitHud();
  }

  public buyChaiItem(itemId: string): void {
    const item = CHAI_MENU.find((m) => m.id === itemId);
    if (!item) return;
    if (this.state.rupees < item.price) {
      this.showToast(`₹${item.price} chahiye! Kheti ya Dukan se kamao.`, 'warn');
      return;
    }
    this.state.rupees -= item.price;
    this.state.stats.hunger += item.hunger;
    this.state.stats.thirst += item.thirst;
    this.state.stats.energy += item.energy;
    this.state.stats.happiness += item.happy;
    this.clampStats();
    this.audio.playCoin();
    this.showToast(`${item.name} liya! Ekdum swadisht!`, 'good');
    this.emitHud();
  }

  public buyKiranaItem(itemId: string): void {
    const item = KIRANA_ITEMS.find((m) => m.id === itemId);
    if (!item) return;
    if (this.state.rupees < item.price) {
      this.showToast(`₹${item.price} chahiye!`, 'warn');
      return;
    }
    if (itemId === 'cow' && this.state.hasCow) {
      this.showToast('Ghar par pehle se Gaay hai!', 'info');
      return;
    }
    if (itemId === 'cycle' && this.state.hasBicycle) {
      this.showToast('Aapke paas pehle se Hero Cycle hai!', 'info');
      return;
    }
    this.state.rupees -= item.price;
    if (itemId === 'litti') this.state.inventory.litti += 1;
    else if (itemId === 'sattu') this.state.inventory.sattu += 1;
    else if (itemId === 'seeds') this.state.inventory.seeds += 3;
    else if (itemId === 'chaiPackets') this.state.dukanStock += 6;
    else if (itemId === 'cow') {
      this.state.hasCow = true;
      this.addMemory('Desi Gaay ghar laye!');
    } else if (itemId === 'cycle') {
      this.state.hasBicycle = true;
      this.village.bicycleMesh.visible = true;
      this.addMemory('Nayi Hero Cycle kharidi!');
    }
    this.audio.playCoin();
    this.showToast(`${item.name} kharida!`, 'good');
    this.persist();
    this.emitHud();
  }

  public toggleDukan(): void {
    this.state.dukanOpen = !this.state.dukanOpen;
    this.updateDukanSign();
    this.showToast(
      this.state.dukanOpen
        ? 'Apni Dukan khul gayi! Grahak aa rahe hain...'
        : 'Apni Dukan band kar di.',
      this.state.dukanOpen ? 'good' : 'info',
    );
    this.persist();
    this.emitHud();
  }

  public restockDukan(): void {
    if (this.state.rupees < 50) {
      this.showToast('Restock ke liye ₹50 chahiye.', 'warn');
      return;
    }
    this.state.rupees -= 50;
    this.state.dukanStock += 8;
    this.audio.playCoin();
    this.showToast('Dukan mein +8 ration/chai stock aa gaya!', 'good');
    this.emitHud();
  }

  public serveOneCustomer(): void {
    if (this.state.dukanStock <= 0) {
      this.showToast('Stock khatam! Pehle restock karo.', 'warn');
      return;
    }
    this.state.dukanStock--;
    const earn = 35 + Math.floor(Math.random() * 25);
    this.state.rupees += earn;
    this.state.dukanEarned += earn;
    this.state.stats.energy -= 6;
    this.state.stats.happiness += 6;
    this.audio.playCoin();
    this.clampStats();
    this.showToast(`Grahak ko samaan becha! +₹${earn}`, 'good');
    this.emitHud();
  }

  public proposeShaadi(): void {
    if (this.state.ageYears < 20) {
      this.showToast('Shaadi ke liye kam se kam age 20 saal honi chahiye!', 'warn');
      return;
    }
    if (this.state.married) {
      if (this.state.childrenCount < 4 && this.state.rupees >= 150) {
        this.state.childrenCount++;
        this.state.karma += 25;
        this.state.stats.happiness = 100;
        const msg = `Parivar mein naya bachcha aaya! Total bachche: ${this.state.childrenCount}`;
        this.addMemory(msg);
        this.showToast(msg, 'good');
        this.persist();
        this.emitHud();
      } else {
        this.showToast(`Khushhaal parivar: ${this.state.spouseName} aur ${this.state.childrenCount} bachche!`, 'info');
      }
      return;
    }
    if (this.state.rupees < 300) {
      this.showToast('Shaadi dhoom-dham se karne ke liye ₹300 chahiye!', 'warn');
      return;
    }
    this.state.rupees -= 300;
    this.state.married = true;
    this.state.spouseName = ['Sunita Devi', 'Kavita Verma', 'Priya Singh', 'Puja Yadav'][Math.floor(Math.random() * 4)];
    this.state.karma += 40;
    this.state.stats.happiness = 100;
    const msg = `Badhai! ${this.state.spouseName} ke saath Khalilpura mein dhoom-dham se Shaadi hui!`;
    this.addMemory(msg);
    this.audio.playTempleBell();
    this.showToast(msg, 'good');
    this.persist();
    this.emitHud();
  }

  private handleFarmPlot(plotId: string): void {
    const plot = this.world.plots.find((p) => p.id === plotId);
    if (!plot) return;

    if (plot.stage === 'fallow') {
      this.runBusy('Khet mein hal chala rahe hain (Plowing)...', 1.5, () => {
        plot.stage = 'plowed';
        this.state.stats.energy -= 12;
        this.clampStats();
        this.showToast(`${plot.label} jut gaya! Ab Beej bowo (Sow).`, 'good');
        this.persist();
      });
    } else if (plot.stage === 'plowed') {
      this.pendingFarmPlotId = plot.id;
      this.shopMode = 'farm_seed';
      this.emitHud();
    } else if ((plot.stage === 'sown' || plot.stage === 'growing') && !plot.watered) {
      this.audio.playWaterSplash();
      this.runBusy('Khet mein paani pata rahe hain (Watering)...', 1.3, () => {
        plot.watered = true;
        plot.growth = Math.min(1, plot.growth + 0.35);
        if (plot.growth >= 1) plot.stage = 'ready';
        else plot.stage = 'growing';
        this.state.stats.energy -= 10;
        this.clampStats();
        this.showToast(`${plot.label} mein paani diya! Fasal badh rahi hai.`, 'good');
        this.persist();
      });
    } else if (plot.stage === 'ready') {
      const meta = CROP_META[plot.crop];
      this.runBusy(`${meta.label} kaat rahe hain (Harvesting)...`, 1.7, () => {
        plot.stage = 'fallow';
        plot.growth = 0;
        plot.watered = false;
        this.state.inventory[plot.crop]++;
        this.state.rupees += meta.sellPrice;
        this.state.totalHarvests++;
        this.state.karma += 6;
        this.state.stats.energy -= 14;
        this.state.stats.happiness += 16;
        this.audio.playCoin();
        this.clampStats();
        if (this.state.totalHarvests === 1) this.addMemory('Pehli fasal kaati aur mandi mein bechi!');
        this.showToast(`Fasal kaat li! +₹${meta.sellPrice} (${meta.label})`, 'good');
        this.persist();
      });
    } else {
      this.showToast(`${plot.label}: ${CROP_META[plot.crop].label} pak raha hai (${Math.round(plot.growth * 100)}%).`, 'info');
    }
  }

  public plantCrop(crop: CropType): void {
    const plot = this.world.plots.find((p) => p.id === this.pendingFarmPlotId);
    if (!plot) return;
    const meta = CROP_META[crop];
    if (this.state.inventory.seeds <= 0 && this.state.rupees < meta.seedCost) {
      this.showToast(`₹${meta.seedCost} ya Beej pack chahiye!`, 'warn');
      return;
    }
    if (this.state.inventory.seeds > 0) this.state.inventory.seeds--;
    else this.state.rupees -= meta.seedCost;
    plot.crop = crop;
    plot.stage = 'sown';
    plot.growth = 0.2;
    plot.watered = this.state.weather === 'barish';
    this.shopMode = null;
    this.pendingFarmPlotId = null;
    this.audio.playActionPop();
    this.showToast(`${meta.label} bo diya! Paani do aur intezar karo.`, 'good');
    this.persist();
    this.emitHud();
  }

  private advanceToNextMorning(): void {
    this.state.day++;
    this.state.timeOfDay = 6.2;
    // Age smoothly: every 1 game day = +1 year of life journey (so player experiences Bachpan → Budhapa gracefully!)
    this.state.ageFraction += 1.0;
    const oldStage = getLifeStage(this.state.ageYears);
    this.state.ageYears = Math.min(82, this.state.ageYears + 1);
    const newStage = getLifeStage(this.state.ageYears);
    if (oldStage !== newStage) {
      const m = `Zindagi ka naya daur: ${LIFE_STAGE_META[newStage].label}!`;
      this.addMemory(m);
      this.showToast(m, 'good');
    }

    // Advance crops overnight
    for (const p of this.world.plots) {
      if (p.owner !== 'player') continue;
      if (p.stage === 'sown' || p.stage === 'growing') {
        const gain = p.watered || this.state.weather === 'barish' ? 0.55 : 0.25;
        p.growth = Math.min(1, p.growth + gain);
        p.stage = p.growth >= 1 ? 'ready' : 'growing';
        p.watered = this.state.weather === 'barish';
      }
    }

    // Daily income from Desi Gaay
    if (this.state.hasCow) {
      this.state.rupees += 20;
    }

    // Natural seasonal weather shift
    if (this.state.autoWeather && Math.random() < 0.45) {
      this.state.weather = WEATHER_ORDER[Math.floor(Math.random() * WEATHER_ORDER.length)];
    }

    if (this.state.ageYears >= 80 && !this.lifeComplete) {
      this.lifeComplete = true;
      this.addMemory('Khalilpura mein ek poori, shandaar zindagi jee kar yaadgaar banayi!');
    }
  }

  public advanceAgeManual(): void {
    this.advanceToNextMorning();
    this.showToast(`Agla Saal! Age ${this.state.ageYears} (${LIFE_STAGE_META[getLifeStage(this.state.ageYears)].label})`, 'info');
    this.persist();
    this.emitHud();
  }

  private findNearestInteractable(): InteractableDef | null {
    let best: InteractableDef | null = null;
    let bestD = Infinity;
    for (const act of this.world.interactables) {
      const d = Math.hypot(act.x - this.player.x, act.z - this.player.z);
      if (d < act.radius && d < bestD) {
        bestD = d;
        best = act;
      }
    }
    return best;
  }

  private persist(): void {
    this.state.playerPos = { x: this.player.x, z: this.player.z, yaw: this.player.yaw };
    this.state.plots = this.world.plots.map((p) => ({
      id: p.id,
      crop: p.crop,
      stage: p.stage,
      growth: p.growth,
      watered: p.watered,
    }));
    writeSave(this.state);
  }

  private formatTime(h: number): string {
    const hrs = Math.floor(h) % 24;
    const mins = Math.floor((h % 1) * 60);
    const ap = hrs >= 12 ? 'PM' : 'AM';
    const hh = hrs % 12 === 0 ? 12 : hrs % 12;
    return `${hh}:${mins < 10 ? '0' : ''}${mins} ${ap}`;
  }

  private getTimePhase(): string {
    const h = this.state.timeOfDay;
    if (h >= 5 && h < 10.5) return 'Subah';
    if (h >= 10.5 && h < 16) return 'Dopahar';
    if (h >= 16 && h < 19.3) return 'Shaam';
    return 'Raat';
  }

  private handleResize = (): void => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  };

  private loop = (ts: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const rawDt = (ts - this.lastTs) / 1000;
    this.lastTs = ts;
    const dt = Math.min(rawDt, 0.05);
    this.elapsed += dt;

    this.fpsAccum += rawDt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    // Gentle cinematic title orbit before Play is tapped
    if (!this.started) {
      const a = this.elapsed * 0.14;
      this.camera.position.set(Math.cos(a) * 44, 17, Math.sin(a) * 44);
      this.camera.lookAt(8, 3, -6);
      this.npcs.update(dt, this.elapsed, this.state.timeOfDay, this.state.weather);
      this.weatherSys.update(
        dt,
        this.elapsed,
        this.state.timeOfDay,
        this.state.weather,
        0,
        0,
        this.scene,
        this.sunLight,
        this.hemiLight,
        this.skyUniforms,
        this.village.waterUniforms,
        this.village.windowGlowMat,
        this.village.nightLights,
        this.village.groundMat,
        this.village.roadMat,
        this.village.galiMat,
        this.village.flags,
      );
      this.village.updatePlots(this.world.plots, this.elapsed);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (!this.paused) {
      // Update busy action progress
      if (this.busyAction) {
        this.busyAction.timer += dt;
        if (this.busyAction.timer >= this.busyAction.duration) {
          const done = this.busyAction.onDone;
          this.busyAction = null;
          this.player.isBusy = false;
          done();
        }
      }

      // Day-night clock progression
      this.state.timeOfDay += (dt / 26) * this.timeSpeed;
      if (this.state.timeOfDay >= 24) {
        this.state.timeOfDay -= 24;
        this.advanceToNextMorning();
      }
      if (this.state.timeOfDay >= 6 && this.state.timeOfDay < 6.1 && this.lastRoosterDay !== this.state.day) {
        this.lastRoosterDay = this.state.day;
        this.audio.playRooster();
      }

      // Auto weather cycle
      if (this.state.autoWeather) {
        this.weatherTimer -= dt;
        if (this.weatherTimer <= 0) {
          this.weatherTimer = 80 + Math.random() * 60;
          const nextW = WEATHER_ORDER[Math.floor(Math.random() * WEATHER_ORDER.length)];
          this.state.weather = nextW;
          this.showToast(`Mausam badla: ${WEATHER_META[nextW].label}`, 'info');
        }
      }

      // Passive survival needs decay
      const decayMult = this.player.isMoving ? 1.45 : 0.7;
      this.state.stats.hunger -= dt * 0.22 * decayMult;
      this.state.stats.thirst -= dt * 0.28 * decayMult;
      this.state.stats.energy -= dt * (this.sprinting ? 0.45 : 0.16) * decayMult;
      this.state.stats.bladder -= dt * 0.24; // gradual need for Shauch/Hagna!
      if (this.state.stats.bladder < 18) this.state.stats.happiness -= dt * 0.4;
      if (this.state.stats.hunger < 15) this.state.stats.health -= dt * 0.25;
      this.clampStats();

      // Passive crop growth in daytime/rain
      for (const p of this.world.plots) {
        if (p.owner === 'player' && (p.stage === 'sown' || p.stage === 'growing')) {
          if (this.state.weather === 'barish') p.watered = true;
          const gRate = p.watered ? 0.011 : 0.0025;
          p.growth = Math.min(1, p.growth + dt * gRate * this.timeSpeed);
          if (p.growth >= 1) p.stage = 'ready';
          else if (p.growth >= 0.35) p.stage = 'growing';
        }
      }

      // Passive customer sales while Apni Dukan is Open!
      if (this.state.dukanOpen && this.state.dukanStock > 0) {
        this.dukanSaleTimer += dt;
        if (this.dukanSaleTimer >= 12) {
          this.dukanSaleTimer = 0;
          this.state.dukanStock--;
          const gain = 28 + Math.floor(Math.random() * 18);
          this.state.rupees += gain;
          this.state.dukanEarned += gain;
          this.showToast(`Apni Dukan pe bikri hui! +₹${gain}`, 'good');
        }
      }

      // Clear waypoint when arrived
      if (this.waypoint && Math.hypot(this.waypoint.x - this.player.x, this.waypoint.z - this.player.z) < 4.5) {
        this.showToast(`Pahunch gaye: ${this.waypoint.label}!`, 'good');
        this.clearWaypoint();
      }

      // Animate waypoint ring
      if (this.village.waypointMarker.visible) {
        this.village.waypointMarker.rotation.y += dt * 1.4;
      }

      // Update player & footstep audio
      const stage = getLifeStage(this.state.ageYears);
      this.player.update(
        dt,
        this.inputX,
        this.inputY,
        this.sprinting,
        stage,
        this.world,
        this.camera,
        true,
      );
      if (this.player.isMoving && this.player.onGround) {
        const road = this.world.isOnRoad(this.player.x, this.player.z);
        this.audio.playFootstep(road === 'pakki' || road === 'gali', this.player.onBicycle);
      }

      // Update toast timer
      if (this.toast) {
        this.toast.timer -= dt;
        if (this.toast.timer <= 0) this.toast = null;
      }

      // Update NPC crowd, weather, water & crops
      this.npcs.update(dt, this.elapsed, this.state.timeOfDay, this.state.weather);
      this.weatherSys.update(
        dt,
        this.elapsed,
        this.state.timeOfDay,
        this.state.weather,
        this.player.x,
        this.player.z,
        this.scene,
        this.sunLight,
        this.hemiLight,
        this.skyUniforms,
        this.village.waterUniforms,
        this.village.windowGlowMat,
        this.village.nightLights,
        this.village.groundMat,
        this.village.roadMat,
        this.village.galiMat,
        this.village.flags,
      );
      this.village.updatePlots(this.world.plots, this.elapsed);
      this.audio.updateAmbience(this.state.timeOfDay, this.state.weather, this.elapsed);

      // Periodic auto-save every 15s
      this.saveAccum += dt;
      if (this.saveAccum >= 15) {
        this.saveAccum = 0;
        this.persist();
      }
    }

    this.renderer.render(this.scene, this.camera);

    // Emit throttled HUD snapshot (~10 Hz for smooth zero-jank UI!)
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.1) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  };

  private emitHud(): void {
    const stage = getLifeStage(this.state.ageYears);
    const nearbyInteract = this.findNearestInteractable();
    const nearbyNpc = nearbyInteract ? null : this.npcs.getNearestNPC(this.player.x, this.player.z, 4.6);

    this.onHud({
      started: this.started,
      paused: this.paused,
      lifeComplete: this.lifeComplete,
      playerName: this.state.playerName,
      generation: this.state.generation,
      ageYears: this.state.ageYears,
      lifeStage: stage,
      lifeStageLabel: LIFE_STAGE_META[stage].label,
      day: this.state.day,
      timeOfDay: this.state.timeOfDay,
      timeFormatted: this.formatTime(this.state.timeOfDay),
      timePhase: this.getTimePhase(),
      weather: this.state.weather,
      weatherLabel: WEATHER_META[this.state.weather].short,
      rupees: this.state.rupees,
      houseLevel: this.state.houseLevel,
      married: this.state.married,
      spouseName: this.state.spouseName,
      childrenCount: this.state.childrenCount,
      hasCow: this.state.hasCow,
      onBicycle: this.player.onBicycle,
      hasBicycle: this.state.hasBicycle,
      dukanOpen: this.state.dukanOpen,
      dukanStock: this.state.dukanStock,
      dukanEarned: this.state.dukanEarned,
      karma: this.state.karma,
      friendsMade: this.state.friendsMade,
      totalHarvests: this.state.totalHarvests,
      houseCount: this.world.houses.length,
      npcCount: this.npcs.npcs.length,
      currentArea: this.world.getAreaName(this.player.x, this.player.z),
      stats: { ...this.state.stats },
      inventory: { ...this.state.inventory },
      nearbyInteract,
      nearbyNpc,
      busyAction: this.busyAction
        ? { label: this.busyAction.label, progress: Math.min(1, this.busyAction.timer / this.busyAction.duration) }
        : null,
      toast: this.toast ? { id: this.toast.id, text: this.toast.text, tone: this.toast.tone } : null,
      memories: [...this.state.memories],
      waypoint: this.waypoint,
      timeSpeed: this.timeSpeed,
      autoWeather: this.state.autoWeather,
      muted: this.state.muted,
      fps: this.currentFps,
      playerX: this.player.x,
      playerZ: this.player.z,
      playerYaw: this.player.yaw,
      activeDialogue: this.activeDialogue,
      shopMode: this.shopMode,
      plots: this.world.plots,
    });
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.dispose();
  }
}
