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
import { STORY_MISSIONS } from './missions';
import { NPCSystem } from './npcSystem';
import { PlayerController } from './playerController';
import { createSkyDome } from './shaders';
import { clearSave, loadSave, writeSave } from './storage';
import { createTextureBundle } from './textures';
import {
  COLOR_PRESETS,
  DEFAULT_SETTINGS,
  FPS_PRESETS,
  GRAPHICS_PRESETS,
  type ButtonLayoutItem,
  type CustomizableBtnId,
  type GameSettings,
  type HeadlightMode,
} from './settings';
import type {
  CropType,
  DistressEvent,
  FloatingPopup,
  GroundSurface,
  HudSnapshot,
  InteractableDef,
  SaveData,
  VehicleDef,
  WeatherType,
} from './types';
import { buildKhalilpuraScene, type BuiltVillage } from './villageBuilder';
import { WeatherSystem } from './weatherSystem';
import { generateKhalilpuraWorld, type WorldData } from './worldData';

const WEATHER_ORDER: WeatherType[] = ['dhoop', 'badal', 'barish', 'kohra', 'aandhi'];

export class GameEngine {
  public readonly world: WorldData;
  private canvasEl: HTMLCanvasElement;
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
  private lastRenderTs = 0;
  private elapsed = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private hudEmitAccum = 0;
  private saveAccum = 0;
  private weatherTimer = 95;
  private dukanSaleTimer = 0;
  private lastRoosterDay = -1;
  private hitStopTimer = 0;
  private combatCooldown = 0;
  private impactRingLife = 0;
  private damageFlash = 0;
  private storyCutIn: { level: number; title: string; story: string; timer: number } | null = null;
  private activeDistress: DistressEvent | null = null;
  private distressTimer = 22;
  private exhaustAccum = 0;
  private lodTimer = 0;
  private bumpCooldown = 0;
  private dustParticles: Array<{ mesh: THREE.Mesh; vx: number; vy: number; vz: number; life: number }> = [];
  private dustGroup = new THREE.Group();
  private bagSwing = 0;
  private lastEnteredHome = false;
  private barkTimer = 14;
  private floatingList: Array<{ id: number; text: string; color: string; wx: number; wy: number; wz: number; life: number }> = [];
  private popupSeq = 0;
  private dialogueSeq = 0;
  private settings: GameSettings = { ...DEFAULT_SETTINGS, buttonLayout: {} };
  private vehSpotLight: THREE.SpotLight;

  // Input state (multi-touch independent!)
  public inputX = 0;
  public inputY = 0;
  public sprinting = false;
  public boostPressed = false;

  // Game state
  private started = false;
  private paused = false;
  private lifeComplete = false;
  private state: SaveData;
  private timeSpeed = 1;
  private busyAction: { label: string; duration: number; timer: number; onDone: () => void } | null = null;
  private toast: { id: number; text: string; tone: 'info' | 'good' | 'warn' | 'funny'; timer: number } | null = null;
  private toastSeq = 0;
  private waypoint: { x: number; z: number; label: string } | null = null;
  private activeDialogue: { npcName: string; role: string; text: string; friendship: number; seq: number } | null = null;
  private shopMode: HudSnapshot['shopMode'] = null;
  private pendingFarmPlotId: string | null = null;
  private currentSurface: GroundSurface = 'grass';
  private onHud: (snap: HudSnapshot) => void;

  constructor(canvas: HTMLCanvasElement, onHud: (snap: HudSnapshot) => void) {
    this.canvasEl = canvas;
    this.onHud = onHud;
    this.world = generateKhalilpuraWorld();
    const loaded = loadSave();
    this.state = loaded ? this.migrateSave(loaded) : this.createFreshState(1, 'Raju Yadav');
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...(this.state.settings || {}),
      buttonLayout: { ...(this.state.settings?.buttonLayout || {}) },
    };
    this.audio.setMuted(this.state.muted);
    this.audio.setSpeechEnabled(this.state.speechEnabled);
    this.syncPlotsFromSave();

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.2, 620);

    // Dynamic headlight SpotLight attached to active vehicle!
    this.vehSpotLight = new THREE.SpotLight('#fff0b3', 0, 26, Math.PI / 5.2, 0.55, 1.4);
    this.vehSpotLight.castShadow = false;
    this.scene.add(this.vehSpotLight);
    this.scene.add(this.vehSpotLight.target);

    const sky = createSkyDome();
    this.skyUniforms = sky.uniforms;
    this.scene.add(sky.mesh);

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

    const tex = createTextureBundle();
    this.village = buildKhalilpuraScene(this.world, tex);
    this.village.updateHouseLevel(this.state.houseLevel);
    this.village.updatePlots(this.world.plots, 0);
    this.updateDukanSign();
    this.scene.add(this.village.root);

    this.npcs = new NPCSystem(this.world.npcSeeds, this.world.badmashSeeds);
    this.scene.add(this.npcs.group);

    this.weatherSys = new WeatherSystem(this.village.smokeSources);
    this.scene.add(this.weatherSys.group);

    // Pooled 3D impact dust & spark burst particles
    const puffGeo = new THREE.SphereGeometry(0.12, 6, 5);
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(
        puffGeo,
        new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0, depthWrite: false }),
      );
      m.visible = false;
      this.dustGroup.add(m);
      this.dustParticles.push({ mesh: m, vx: 0, vy: 0, vz: 0, life: 0 });
    }
    this.scene.add(this.dustGroup);

    this.player = new PlayerController(this.state.playerPos.x, this.state.playerPos.z);
    this.player.yaw = this.state.playerPos.yaw;
    this.player.camYaw = this.state.playerPos.yaw + Math.PI;
    this.scene.add(this.player.group);

    // Point waypoint to active story mission automatically!
    const m = STORY_MISSIONS[this.state.currentMissionIdx];
    if (m) this.setWaypoint(m.waypoint.x, m.waypoint.z, m.waypoint.label, true);

    window.addEventListener('resize', this.handleResize);
    this.applySettings();
    this.lastTs = performance.now();
    this.lastRenderTs = this.lastTs;
    this.emitHud();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public applySettings(): void {
    const g = GRAPHICS_PRESETS[this.settings.graphicsMode];
    const c = COLOR_PRESETS[this.settings.colorMode];
    const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(Math.min(dpr, g.pixelRatioCap));
    this.renderer.shadowMap.enabled = g.shadows;
    this.sunLight.castShadow = g.shadows;
    if (this.sunLight.shadow.mapSize.x !== g.shadowSize) {
      this.sunLight.shadow.mapSize.set(g.shadowSize, g.shadowSize);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
    this.sunLight.shadow.camera.left = -g.shadowRange;
    this.sunLight.shadow.camera.right = g.shadowRange;
    this.sunLight.shadow.camera.top = g.shadowRange;
    this.sunLight.shadow.camera.bottom = -g.shadowRange;
    this.sunLight.shadow.camera.updateProjectionMatrix();
    this.camera.far = g.farClip;
    this.camera.updateProjectionMatrix();
    this.renderer.toneMappingExposure = g.exposureBoost * c.exposure;
    this.canvasEl.style.filter = c.cssFilter;
    this.weatherSys.setRainCap(g.rainCount);
    this.npcs.setHeroRigCap(g.heroRigs);
  }

  public updateSettings(patch: Partial<GameSettings>): void {
    this.settings = {
      ...this.settings,
      ...patch,
      buttonLayout: patch.buttonLayout ? { ...patch.buttonLayout } : this.settings.buttonLayout,
    };
    this.state.settings = this.settings;
    this.applySettings();
    this.persist();
    this.emitHud();
  }

  public cycleHeadlightMode(): void {
    const order: HeadlightMode[] = ['auto', 'low', 'high', 'off'];
    const idx = order.indexOf(this.settings.headlightMode);
    const next = order[(idx + 1) % order.length];
    this.updateSettings({ headlightMode: next });
    this.showToast(`Headlight: ${next.toUpperCase()}`, 'info');
  }

  public saveButtonLayout(layout: Partial<Record<CustomizableBtnId, ButtonLayoutItem>>): void {
    this.updateSettings({ buttonLayout: layout });
    this.showToast('Custom Button Layout Save ho gaya!', 'good');
  }

  public resetButtonLayout(): void {
    this.updateSettings({ buttonLayout: {} });
    this.showToast('Buttons Default Position par aa gaye!', 'info');
  }

  public triggerDistressEvent(): void {
    const living = this.world.badmashSeeds.filter((b) => !b.defeated);
    if (living.length === 0) return;
    const targetBm = living.find((b) => !b.isBoss && Math.hypot(b.x - this.player.x, b.z - this.player.z) < 110) || living[0];
    // Pick a villager 12-28m from player to sprint up and report!
    const candidates = this.npcs.npcs.filter((n) => {
      const d = Math.hypot(n.x - this.player.x, n.z - this.player.z);
      return d >= 10 && d <= 36;
    });
    const messenger = candidates[Math.floor(Math.random() * candidates.length)] || this.npcs.npcs[0];
    const loc = this.world.getAreaName(targetBm.x, targetBm.z);
    this.activeDistress = {
      id: `dist_${Date.now()}`,
      badmashId: targetBm.id,
      badmashName: targetBm.name.replace(/\s*\(BOSS\)/i, ''),
      messengerId: messenger.id,
      messengerName: messenger.name.split(' ')[0],
      locationName: loc,
      x: targetBm.x,
      z: targetBm.z,
      phase: 'running',
      rewardRs: targetBm.isBoss ? 400 : 220,
    };
    this.showToast(`${messenger.name.split(' ')[0]} bhaag kar aapke paas aa raha hai!`, 'warn');
    this.emitHud();
  }

  private migrateSave(s: SaveData): SaveData {
    const fresh = this.createFreshState(s.generation || 1, s.playerName || 'Raju Yadav');
    return {
      ...fresh,
      ...s,
      stats: { ...fresh.stats, ...(s.stats || {}) },
      inventory: { ...fresh.inventory, ...(s.inventory || {}) },
      hasDanda: s.hasDanda ?? true,
      speechEnabled: s.speechEnabled ?? true,
      doorOpen: s.doorOpen ?? false,
      windowOpen: s.windowOpen ?? true,
      xp: s.xp ?? 0,
      level: s.level ?? 1,
      badmashDefeated: s.badmashDefeated ?? 0,
      currentMissionIdx: Math.min(Math.max(0, s.currentMissionIdx ?? 0), STORY_MISSIONS.length),
      missionProgress: s.missionProgress ?? 0,
      completedMissions: s.completedMissions ?? [],
      settings: {
        ...DEFAULT_SETTINGS,
        ...(s.settings || {}),
        buttonLayout: { ...(s.settings?.buttonLayout || {}) },
      },
    };
  }

  private createFreshState(generation: number, playerName: string): SaveData {
    return {
      version: 3,
      playerName,
      generation,
      ageYears: generation === 1 ? 8 : 6,
      ageFraction: 0,
      day: 1,
      timeOfDay: 7.5,
      weather: 'dhoop',
      rupees: 250,
      xp: 0,
      level: 1,
      houseLevel: 1,
      hasBicycle: true,
      hasCow: true,
      hasDanda: true,
      married: false,
      spouseName: '',
      childrenCount: 0,
      dukanOpen: false,
      dukanStock: 8,
      dukanEarned: 0,
      karma: 10,
      friendsMade: 0,
      totalHarvests: 0,
      badmashDefeated: 0,
      doorOpen: false,
      windowOpen: true,
      speechEnabled: true,
      currentMissionIdx: 0,
      missionProgress: 0,
      completedMissions: [],
      stats: {
        hunger: 82,
        energy: 88,
        thirst: 78,
        hygiene: 86,
        bladder: 72,
        happiness: 84,
        health: 100,
        education: 12,
        stamina: 100,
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
      playerPos: { x: PLAYER_HOME_POS.x, z: PLAYER_HOME_POS.z - 8.2, yaw: Math.PI },
      memories: ['Khalilpura v3.0 mein naya safar shuru hua (PIN 804426, Arwal, Bihar)!'],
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

  private triggerStoryCutIn(level: number, title: string, story: string): void {
    this.storyCutIn = { level, title, story, timer: 4.2 };
    if (this.state.speechEnabled) {
      this.audio.speak(`Chapter ${level}, ${title}. ${story}`, 'M');
    }
  }

  private spawnImpactBurst(wx: number, wy: number, wz: number, colorHex: number, count = 8): void {
    let spawned = 0;
    for (const p of this.dustParticles) {
      if (p.life > 0) continue;
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 3.2;
      p.vx = Math.cos(ang) * spd;
      p.vy = 1.4 + Math.random() * 2.8;
      p.vz = Math.sin(ang) * spd;
      p.life = 0.42 + Math.random() * 0.25;
      p.mesh.position.set(wx, wy, wz);
      p.mesh.scale.setScalar(0.8 + Math.random() * 0.6);
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(colorHex);
      mat.opacity = 0.9;
      p.mesh.visible = true;
      if (++spawned >= count) break;
    }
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
      this.player.camYaw = Math.PI;
      this.player.camPitch = 0.09;
      this.player.activeVehicle = null;
      this.player.dandaEquipped = false;
      this.player.blocking = false;
      this.damageFlash = 0;
      this.village.updateHouseLevel(1);
      this.updateDukanSign();
      this.lifeComplete = false;
      const m0 = STORY_MISSIONS[0];
      if (m0) this.setWaypoint(m0.waypoint.x, m0.waypoint.z, m0.waypoint.label, true);
    }
    this.started = true;
    this.paused = false;
    this.audio.playBirdChirp();
    const curM = STORY_MISSIONS[this.state.currentMissionIdx];
    if (curM) {
      this.triggerStoryCutIn(curM.level, curM.title, curM.story);
      this.showToast(`Swagat hai ${this.state.playerName}! Chapter ${curM.level}: ${curM.title}`, 'good');
    } else {
      this.showToast(`Swagat hai ${this.state.playerName}! Khalilpura Free Play`, 'good');
    }
    this.emitHud();
  }

  public startNextGeneration(): void {
    const nextGen = this.state.generation + 1;
    const houseLvl = this.state.houseLevel;
    const heritageMoney = Math.max(300, Math.floor(this.state.rupees * 0.45));
    this.state = this.createFreshState(nextGen, `${this.state.playerName.split(' ')[0]} Jr.`);
    this.state.houseLevel = houseLvl;
    this.state.rupees = heritageMoney;
    this.state.memories = [`Peedhi ${nextGen} shuru hui! Virasat: ₹${heritageMoney}, Ghar L${houseLvl}.`];
    this.village.updateHouseLevel(houseLvl);
    this.player.x = PLAYER_HOME_POS.x;
    this.player.z = PLAYER_HOME_POS.z - 8.2;
    this.player.activeVehicle = null;
    this.lifeComplete = false;
    this.shopMode = null;
    this.persist();
    this.showToast(`Nayi Peedhi (${nextGen}) shuru! Virasat ₹${heritageMoney}`, 'good');
    this.emitHud();
  }

  private addPopup(text: string, color: string, wx: number, wy: number, wz: number): void {
    this.floatingList.push({ id: ++this.popupSeq, text, color, wx, wy, wz, life: 1.25 });
  }

  private checkMissionEvent(eventKey: string): void {
    const m = STORY_MISSIONS[this.state.currentMissionIdx];
    if (!m || m.eventKey !== eventKey) return;
    this.state.missionProgress++;
    if (this.state.missionProgress >= m.goal) {
      this.state.completedMissions.push(m.id);
      this.state.rupees += m.rewardRs;
      this.gainXp(m.rewardXp);
      this.state.missionProgress = 0;
      this.state.currentMissionIdx++;
      this.audio.playMissionUp();
      this.addMemory(`Chapter ${m.level} Poora: ${m.title} (+₹${m.rewardRs})`);
      this.addPopup(`CHAPTER DONE! +₹${m.rewardRs}`, '#4ade80', this.player.x, 2.7, this.player.z);
      const nextM = STORY_MISSIONS[this.state.currentMissionIdx];
      if (nextM) {
        this.showToast(`Chapter ${m.level} Done! Next: ${nextM.title}`, 'good');
        this.setWaypoint(nextM.waypoint.x, nextM.waypoint.z, nextM.waypoint.label, true);
        this.triggerStoryCutIn(nextM.level, nextM.title, nextM.story);
      } else {
        this.showToast('Sabhi 12 Story Chapters poore! Aap Khalilpura ke Asli Hero ho!', 'good');
        this.clearWaypoint();
      }
      this.persist();
    } else {
      this.showToast(`Mission Progress: ${this.state.missionProgress}/${m.goal} (${m.title})`, 'info');
    }
  }

  private gainXp(amount: number): void {
    this.state.xp += amount;
    const needed = this.state.level * 120;
    if (this.state.xp >= needed) {
      this.state.xp -= needed;
      this.state.level++;
      this.state.stats.health = 100;
      this.state.stats.stamina = 100;
      this.showToast(`LEVEL UP! Ab aap Level ${this.state.level} ho!`, 'good');
    }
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

  public toggleSpeech(): void {
    this.state.speechEnabled = !this.state.speechEnabled;
    this.audio.setSpeechEnabled(this.state.speechEnabled);
    this.showToast(this.state.speechEnabled ? 'Bolne wali Voice ON!' : 'Voice OFF (Only Text)', 'info');
    this.persist();
    this.emitHud();
  }

  public setWeather(w: WeatherType): void {
    this.state.weather = w;
    this.state.autoWeather = false;
    this.showToast(`Mausam badla: ${WEATHER_META[w].label}`, 'info');
    if (w === 'barish') {
      this.world.plots.forEach((p) => {
        if (p.owner === 'player' && (p.stage === 'sown' || p.stage === 'growing')) p.watered = true;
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
    this.player.talking = false;
    this.audio.stopSpeech();
    this.emitHud();
  }

  public setWaypoint(x: number, z: number, label: string, silent = false): void {
    this.waypoint = { x, z, label };
    this.village.waypointMarker.position.set(x, 0, z);
    this.village.waypointMarker.visible = true;
    if (!silent) this.showToast(`Rasta set: ${label}`, 'info');
    this.emitHud();
  }

  public clearWaypoint(): void {
    this.waypoint = null;
    this.village.waypointMarker.visible = false;
    this.emitHud();
  }

  public teleportTo(x: number, z: number, label: string, lookYaw?: number): void {
    if (this.player.activeVehicle) {
      this.player.activeVehicle.x = x;
      this.player.activeVehicle.z = z;
      this.player.activeVehicle.speed = 0;
    }
    this.player.x = x;
    this.player.z = z;
    if (typeof lookYaw === 'number') {
      this.player.yaw = lookYaw;
      this.player.camYaw = lookYaw + Math.PI;
    }
    this.player.camPitch = 0.09;
    this.shopMode = null;
    this.clearWaypoint();
    this.showToast(`Pahunch gaye: ${label}`, 'good');
    this.haptic();
    this.emitHud();
  }

  public orbitCamera(deltaYaw: number, deltaPitch: number): void {
    const sens = this.settings.cameraSensitivity ?? 1.0;
    this.player.markManualCamera();
    this.player.camYaw -= deltaYaw * sens;
    this.player.camPitch = THREE.MathUtils.clamp(this.player.camPitch + deltaPitch * sens, -0.05, 0.34);
  }

  public setBlocking(active: boolean): void {
    this.player.blocking = active && !this.player.activeVehicle && !this.busyAction;
  }

  public quickHeal(): void {
    this.audio.unlock();
    if (this.state.stats.health >= 99) {
      this.showToast('Aap poori tarah fit ho!', 'info');
      return;
    }
    if (this.state.inventory.litti > 0) {
      this.state.inventory.litti--;
      this.state.stats.health = Math.min(100, this.state.stats.health + 45);
      this.state.stats.stamina = Math.min(100, this.state.stats.stamina + 40);
      this.state.stats.hunger = Math.min(100, this.state.stats.hunger + 22);
      this.audio.playActionPop();
      this.addPopup('+45 HP (LITTI)', '#4ade80', this.player.x, 2.3, this.player.z);
      this.showToast('Litti khayi! +45 HP aur full josh!', 'good');
    } else if (this.state.inventory.sattu > 0) {
      this.state.inventory.sattu--;
      this.state.stats.health = Math.min(100, this.state.stats.health + 38);
      this.state.stats.stamina = 100;
      this.state.stats.thirst = Math.min(100, this.state.stats.thirst + 28);
      this.audio.playActionPop();
      this.addPopup('+38 HP (SATTU)', '#4ade80', this.player.x, 2.3, this.player.z);
      this.showToast('Thanda Sattu piya! +38 HP & Full Stamina!', 'good');
    } else if (this.state.rupees >= 25) {
      this.state.rupees -= 25;
      this.state.stats.health = Math.min(100, this.state.stats.health + 40);
      this.state.stats.stamina = 100;
      this.audio.playCoin();
      this.addPopup('+40 HP (₹25)', '#4ade80', this.player.x, 2.3, this.player.z);
      this.showToast('Chai-Dawai li (-₹25)! +40 HP!', 'good');
    } else {
      this.showToast('Heal ke liye Litti/Sattu ya ₹25 chahiye!', 'warn');
    }
    this.emitHud();
  }

  private handleBadmashDefeat(hit: { id?: string; name: string; x: number; z: number; isBoss?: boolean }): void {
    const reward = hit.isBoss ? 500 : 85 + Math.floor(Math.random() * 45);
    this.state.rupees += reward;
    this.state.badmashDefeated++;
    this.state.karma += hit.isBoss ? 60 : 18;
    this.gainXp(hit.isBoss ? 180 : 45);
    this.audio.playCoin();
    this.spawnImpactBurst(hit.x, 1.3, hit.z, hit.isBoss ? 0xfacc15 : 0x4ade80, 12);
    this.addPopup(`+₹${reward} ${hit.isBoss ? 'BOSS KO!' : 'VICTORY!'}`, hit.isBoss ? '#facc15' : '#4ade80', hit.x, 3.0, hit.z);

    if (this.activeDistress && hit.id && hit.id === this.activeDistress.badmashId) {
      const dr = this.activeDistress.rewardRs;
      this.state.rupees += dr;
      this.state.karma += 25;
      this.gainXp(120);
      this.activeDistress = null;
      this.village.alertBeacon.visible = false;
      this.village.messengerBeacon.visible = false;
      this.clearWaypoint();
      this.addPopup(`RESCUE +₹${dr}!`, '#38bdf8', hit.x, 3.6, hit.z);
      this.showToast(`Shabash Hero! Gaon walon ko ${hit.name} se bacha liya! Extra +₹${dr}!`, 'good');
      if (this.state.speechEnabled) {
        this.audio.speak(`Wah ${this.state.playerName}! Aapne gaon walon ko bacha liya!`, 'M');
      }
    } else {
      this.showToast(
        hit.isBoss ? `KAMAAL! ${hit.name} haar gaya! Khalilpura Hero +₹${reward}!` : `${hit.name} KO! Inam +₹${reward}`,
        'good',
      );
    }
    if (hit.isBoss) {
      this.checkMissionEvent('defeat_boss');
    }
    this.checkMissionEvent('defeat_badmash');
  }

  public triggerJump(): void {
    this.audio.unlock();
    this.player.jump();
  }

  // COMBAT: 3-Hit Mukka, Laat (Kick), Lathi (Danda), and Mid-Air Jump-Slam!
  public triggerAttack(kind: 'punch' | 'danda' | 'kick'): void {
    this.audio.unlock();
    if (this.player.activeVehicle || this.busyAction || this.combatCooldown > 0) return;
    if (kind === 'danda' && !this.state.hasDanda) {
      this.showToast('Kirana Dukan se Bamboo Danda kharido (₹110)!', 'warn');
      return;
    }
    const airborne = !this.player.onGround;
    const effKind: 'punch' | 'danda' | 'kick' | 'jump_slam' = airborne ? 'jump_slam' : kind;

    if (this.state.stats.stamina < 8) {
      this.showToast('Thak gaye! Thoda aaram karo ya Quick Heal / Sattu lo.', 'warn');
      return;
    }

    this.player.blocking = false;
    this.state.stats.stamina = Math.max(0, this.state.stats.stamina - (effKind === 'jump_slam' ? 14 : effKind === 'danda' ? 12 : effKind === 'kick' ? 10 : 7));
    this.combatCooldown = effKind === 'jump_slam' ? 0.5 : effKind === 'danda' ? 0.42 : effKind === 'kick' ? 0.36 : 0.26;
    this.player.startAttack(effKind);

    if (effKind === 'danda' || effKind === 'jump_slam') this.audio.playDandaSwing();
    else this.audio.playPunchSwing();

    // Check Akhara punching sack!
    const bagDist = Math.hypot(this.player.x + 36, this.player.z + 60);
    if (bagDist < 3.8) {
      this.bagSwing = effKind === 'jump_slam' ? 1.5 : 1.1;
      this.audio.playDandaHit();
      this.player.camShake = 0.28;
      this.state.stats.happiness += 5;
      this.gainXp(effKind === 'jump_slam' ? 14 : 8);
      this.spawnImpactBurst(-36, 1.8, -60, 0xfbbf24, 7);
      this.addPopup(`TRAINING +${effKind === 'jump_slam' ? 14 : 8} XP`, '#ffd166', -36, 2.5, -60);
      this.haptic();
      this.emitHud();
      return;
    }

    // Check Badmash & Boss Fighters
    const range = effKind === 'jump_slam' ? 4.4 : effKind === 'danda' ? 3.9 : effKind === 'kick' ? 3.25 : 2.7;
    const damage = effKind === 'jump_slam' ? (kind === 'danda' ? 48 : 38) : effKind === 'danda' ? 34 : effKind === 'kick' ? 25 : 19;
    const knock = effKind === 'jump_slam' ? 4.0 : effKind === 'kick' ? 3.3 : effKind === 'danda' ? 2.5 : 1.4;
    const label = effKind === 'jump_slam' ? 'JUMP SLAM!' : effKind === 'danda' ? 'LATHI!' : effKind === 'kick' ? 'LAAT!' : 'MUKKA!';

    const res = this.npcs.hitBadmashInRange(this.player.x, this.player.z, this.player.yaw, range, damage, knock);
    if (res.hit) {
      if (effKind === 'danda' || effKind === 'jump_slam') this.audio.playDandaHit();
      else this.audio.playPunchHit();
      this.hitStopTimer = effKind === 'jump_slam' ? 0.075 : 0.045;
      this.player.camShake = effKind === 'jump_slam' ? 0.85 : effKind === 'danda' ? 0.65 : effKind === 'kick' ? 0.55 : 0.42;
      this.impactRingLife = 1.0;
      this.village.impactRing.position.set(res.hit.x, 0.2, res.hit.z);
      this.spawnImpactBurst(res.hit.x, 1.25, res.hit.z, effKind === 'jump_slam' ? 0xfacc15 : effKind === 'danda' ? 0xfbbf24 : effKind === 'kick' ? 0x38bdf8 : 0xfb7185, effKind === 'jump_slam' ? 14 : 8);
      this.haptic();
      this.addPopup(`-${damage} ${label}`, effKind === 'jump_slam' ? '#facc15' : '#ff6b6b', res.hit.x, 2.5, res.hit.z);

      if (res.defeated) {
        this.handleBadmashDefeat(res.hit);
      }
      this.emitHud();
      return;
    }

    // Villager dodge & panic reaction if swinging near peaceful villager!
    const vill = this.npcs.dodgeNPCNear(this.player.x, this.player.z, 3.2);
    if (vill) {
      this.showToast(`${vill.name.split(' ')[0]}: "Arre bachao! Hamein kyun maar rahe ho, Badmash mod par hain!"`, 'funny');
    }
    this.emitHud();
  }

  public toggleDanda(): void {
    if (!this.state.hasDanda) {
      this.showToast('Kirana Dukan se Danda kharido!', 'warn');
      return;
    }
    this.player.dandaEquipped = !this.player.dandaEquipped;
    this.audio.playActionPop();
    this.showToast(this.player.dandaEquipped ? 'Bamboo Danda haath mein!' : 'Danda rakh diya.', 'info');
    this.emitHud();
  }

  // VEHICLE Controls (Hero Cycle, Splendor Bike, Auto BR-56, Tractor!)
  public findNearestVehicle(maxDist = 4.6): VehicleDef | null {
    let best: VehicleDef | null = null;
    let bestD = maxDist;
    for (const v of this.world.vehicles) {
      const d = Math.hypot(v.x - this.player.x, v.z - this.player.z);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  public toggleNearestVehicle(): void {
    this.audio.unlock();
    if (this.player.activeVehicle) {
      const v = this.player.activeVehicle;
      v.speed = 0;
      this.player.x = v.x + Math.cos(v.yaw) * 1.45;
      this.player.z = v.z - Math.sin(v.yaw) * 1.45;
      this.player.activeVehicle = null;
      this.audio.updateEngine(null, 0);
      this.showToast(`${v.name} se utar gaye.`, 'info');
      this.emitHud();
      return;
    }
    const v = this.findNearestVehicle(5.0);
    if (!v) {
      const cyc = this.world.vehicles.find((x) => x.kind === 'cycle');
      if (cyc && this.state.hasBicycle) {
        cyc.x = this.player.x;
        cyc.z = this.player.z;
        cyc.yaw = this.player.yaw;
        this.player.activeVehicle = cyc;
        this.player.blocking = false;
        this.audio.playCycleBell();
        this.showToast('Hero Cycle par sawar! Tring-Tring!', 'good');
        this.checkMissionEvent('drive_vehicle');
        this.emitHud();
      } else {
        this.showToast('Kisi Bike, Auto BR-56 ya Tractor ke paas jao!', 'info');
      }
      return;
    }
    this.player.activeVehicle = v;
    this.player.blocking = false;
    this.player.x = v.x;
    this.player.z = v.z;
    this.audio.playHorn(v.kind);
    this.haptic();
    this.showToast(`${v.name} (${v.plate}) start!`, 'good');
    this.checkMissionEvent('drive_vehicle');
    this.emitHud();
  }

  public ringBell(): void {
    this.audio.unlock();
    if (this.player.activeVehicle) {
      const v = this.player.activeVehicle;
      this.audio.playHorn(v.kind);
      const moved = this.npcs.scatterNPCsOnHorn(v.x, v.z, 10.5);
      // Scatter nearby dogs too!
      for (const dog of this.world.dogs) {
        const dx = dog.x - v.x;
        const dz = dog.z - v.z;
        const d = Math.hypot(dx, dz);
        if (d < 9.5 && d > 0.1) {
          dog.targetX = dog.x + (dx / d) * 8;
          dog.targetZ = dog.z + (dz / d) * 8;
          dog.waitTimer = 0;
        }
      }
      this.showToast(
        moved > 0
          ? `${v.name} Horn! ${moved} log raaste se hat gaye!`
          : v.kind === 'cycle'
            ? 'Tring-Tring! Rasta khali karo!'
            : `${v.name} Horn! Peep-Peep!`,
        'funny',
      );
    } else {
      this.audio.playCycleBell();
      const moved = this.npcs.scatterNPCsOnHorn(this.player.x, this.player.z, 6.5);
      this.showToast(moved > 0 ? `Tring-Tring! ${moved} log side ho gaye!` : 'Tring-Tring! Hato bhai!', 'funny');
    }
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
    s.stamina = THREE.MathUtils.clamp(s.stamina, 0, 100);
  }

  private runBusy(label: string, duration: number, onDone: () => void): void {
    this.player.isBusy = true;
    this.busyAction = { label, duration, timer: 0, onDone };
    this.emitHud();
  }

  public triggerInteract(): void {
    this.audio.unlock();
    if (this.busyAction) return;

    if (this.player.activeVehicle) {
      this.toggleNearestVehicle();
      return;
    }

    const nearVeh = this.findNearestVehicle(4.0);
    if (nearVeh) {
      this.toggleNearestVehicle();
      return;
    }

    const near = this.findNearestInteractable();
    if (near) {
      this.handleInteract(near);
      return;
    }

    const npc = this.npcs.getNearestNPC(this.player.x, this.player.z, 4.9);
    if (npc) {
      const text = this.npcs.talkTo(npc);
      if (npc.friendship === 12) this.state.friendsMade++;
      this.state.stats.happiness += 8;
      this.clampStats();
      this.activeDialogue = {
        npcName: npc.name,
        role: `${npc.role.toUpperCase()} • Age ${npc.age}`,
        text,
        friendship: npc.friendship,
        seq: ++this.dialogueSeq,
      };
      this.npcs.setTalking(npc.id, 4.5, this.elapsed);
      this.player.talking = true;
      this.audio.speak(text, npc.gender, () => {
        this.player.talking = false;
      });
      this.checkMissionEvent('talk_npc');
      this.emitHud();
    }
  }

  private handleInteract(act: InteractableDef): void {
    this.haptic();
    switch (act.kind) {
      case 'door_toggle':
        this.state.doorOpen = !this.state.doorOpen;
        this.audio.playDoorCreak(this.state.doorOpen);
        this.showToast(this.state.doorOpen ? 'Darwaza khul gaya! Ab ghar ke andar jaao!' : 'Darwaza band kar diya.', 'info');
        this.persist();
        this.emitHud();
        break;
      case 'window_toggle':
        this.state.windowOpen = !this.state.windowOpen;
        this.audio.playWindowLatch(this.state.windowOpen);
        this.showToast(this.state.windowOpen ? 'Khidki khul gayi — thandi hawa aa rahi hai!' : 'Khidki band kar di.', 'info');
        this.persist();
        this.emitHud();
        break;
      case 'sparring':
        this.triggerAttack(this.player.dandaEquipped ? 'danda' : 'punch');
        break;
      case 'sleep':
        this.runBusy('Charpai par so rahe hain...', 1.8, () => {
          this.state.stats.energy = 100;
          this.state.stats.stamina = 100;
          this.state.stats.health = 100;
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
            this.state.stats.energy += 20;
            this.state.stats.happiness += 18;
            this.clampStats();
            this.audio.playActionPop();
            this.showToast('Wah! Maa ke haath ka Litti-Chokha!', 'good');
          });
        } else {
          this.runBusy('Dal-Bhaat-Tarkari bana kar kha rahe hain...', 1.5, () => {
            this.state.stats.hunger += 42;
            this.state.stats.thirst += 18;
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
          this.showToast('Halka ho gaye! Ab Chapa-kal par haath dho lena!', 'funny');
        });
        break;
      case 'handpump':
        this.audio.playWaterSplash();
        this.runBusy('Chapa-kal chala kar haath-muh dho rahe hain...', 1.2, () => {
          this.state.stats.thirst = 100;
          this.state.stats.hygiene = 100;
          this.state.stats.energy += 12;
          this.state.stats.stamina = 100;
          this.clampStats();
          this.showToast('Thanda paani piya aur haath-muh chamak gaye!', 'good');
          this.checkMissionEvent('handpump');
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
          this.state.stats.energy -= 10;
          this.state.stats.happiness += 8;
          this.gainXp(25);
          this.clampStats();
          this.showToast('Padhai mast hui! Education +14!', 'good');
          this.checkMissionEvent('school_or_cricket');
        });
        break;
      case 'play_cricket':
        this.runBusy('Gully Cricket: Chhakka maaro!', 1.8, () => {
          this.state.stats.happiness += 28;
          this.state.stats.energy -= 16;
          this.state.stats.thirst -= 12;
          this.state.karma += 2;
          this.gainXp(20);
          this.clampStats();
          const runs = 12 + Math.floor(Math.random() * 38);
          this.audio.playActionPop();
          this.showToast(`Badhiya! ${runs} run maare doston ke saath!`, 'good');
          this.checkMissionEvent('school_or_cricket');
        });
        break;
      case 'mandir':
        this.audio.playTempleBell();
        this.runBusy('Devi Asthan Mandir mein pranam aur aarti...', 1.7, () => {
          this.state.karma += 12;
          this.state.stats.happiness += 24;
          this.state.stats.health += 10;
          this.clampStats();
          this.showToast('Jai Mata Di! Man ko shanti mili (+12 Karma).', 'good');
          this.checkMissionEvent('pray');
        });
        break;
      case 'masjid':
        this.runBusy('Khalilpura Masjid mein dua aur shanti...', 1.7, () => {
          this.state.karma += 12;
          this.state.stats.happiness += 24;
          this.state.stats.health += 10;
          this.clampStats();
          this.showToast('Ameen! Dil ko sukoon mila (+12 Karma).', 'good');
          this.checkMissionEvent('pray');
        });
        break;
      case 'samudayik':
        this.runBusy('Samudayik Bhawan Panchayat meeting...', 1.6, () => {
          this.state.karma += 8;
          this.state.rupees += 60;
          this.state.stats.happiness += 12;
          this.audio.playCoin();
          this.clampStats();
          this.showToast('Gaon ke kaam me madad ki! ₹60 aur +8 Karma.', 'good');
        });
        break;
      case 'chabutra':
        this.runBusy('Peepal ki chhaon mein gyaan aur aaram...', 1.6, () => {
          this.state.stats.energy += 25;
          this.state.stats.stamina = 100;
          this.state.stats.happiness += 18;
          this.state.karma += 6;
          this.clampStats();
          this.showToast('Peepal ki thandi hawa! Budhape aur jeevan ka sukoon.', 'good');
        });
        break;
      case 'petrol':
        this.runBusy('Bhagwati Petroleum (NH Link) delivery shift...', 2.2, () => {
          const wage = this.state.ageYears < 16 ? 50 : 95;
          this.state.rupees += wage;
          this.gainXp(22);
          this.state.stats.energy -= 18;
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
          this.audio.playCoin();
          this.clampStats();
          this.showToast('Taaza doodh (+2) aur ₹30 kamai!', 'good');
        });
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
    this.gainXp(60);
    const msg = this.state.houseLevel === 2 ? 'Apna Ghar ab Pakka Dhalai Terrace ban gaya!' : 'Badhai! Apna Ghar ab 2-Story Solar Villa ban gaya!';
    this.addMemory(msg);
    this.showToast(msg, 'good');
    this.persist();
    this.emitHud();
  }

  public buyChaiItem(itemId: string): void {
    const item = CHAI_MENU.find((m) => m.id === itemId);
    if (!item) return;
    if (this.state.rupees < item.price) {
      this.showToast(`₹${item.price} chahiye!`, 'warn');
      return;
    }
    this.state.rupees -= item.price;
    this.state.stats.hunger += item.hunger;
    this.state.stats.thirst += item.thirst;
    this.state.stats.energy += item.energy;
    this.state.stats.happiness += item.happy;
    this.state.stats.stamina = 100;
    this.clampStats();
    this.audio.playCoin();
    this.showToast(`${item.name} liya! Ekdum swadisht!`, 'good');
    this.checkMissionEvent('chai_buy');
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
    if (itemId === 'danda' && this.state.hasDanda) {
      this.showToast('Strong Bamboo Danda pehle se hai!', 'info');
      return;
    }
    this.state.rupees -= item.price;
    if (itemId === 'litti') this.state.inventory.litti += 1;
    else if (itemId === 'sattu') this.state.inventory.sattu += 1;
    else if (itemId === 'seeds') this.state.inventory.seeds += 3;
    else if (itemId === 'chaiPackets') this.state.dukanStock += 6;
    else if (itemId === 'cow') this.state.hasCow = true;
    else if (itemId === 'cycle') this.state.hasBicycle = true;
    else if (itemId === 'danda') {
      this.state.hasDanda = true;
      this.player.dandaEquipped = true;
    }
    this.audio.playCoin();
    this.showToast(`${item.name} kharida!`, 'good');
    this.persist();
    this.emitHud();
  }

  public toggleDukan(): void {
    this.state.dukanOpen = !this.state.dukanOpen;
    this.updateDukanSign();
    this.showToast(this.state.dukanOpen ? 'Apni Dukan khul gayi!' : 'Apni Dukan band kar di.', this.state.dukanOpen ? 'good' : 'info');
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
    this.showToast('Dukan mein +8 stock aa gaya!', 'good');
    this.emitHud();
  }

  public serveOneCustomer(): void {
    if (this.state.dukanStock <= 0) {
      this.showToast('Stock khatam! Restock karo.', 'warn');
      return;
    }
    this.state.dukanStock--;
    const earn = 35 + Math.floor(Math.random() * 25);
    this.state.rupees += earn;
    this.state.dukanEarned += earn;
    this.gainXp(18);
    this.audio.playCoin();
    this.showToast(`Grahak ko samaan becha! +₹${earn}`, 'good');
    this.checkMissionEvent('dukan_sell');
    this.emitHud();
  }

  public proposeShaadi(): void {
    if (this.state.ageYears < 20) {
      this.showToast('Shaadi ke liye age 20+ honi chahiye!', 'warn');
      return;
    }
    if (this.state.married) {
      if (this.state.childrenCount < 4 && this.state.rupees >= 150) {
        this.state.childrenCount++;
        this.state.karma += 25;
        this.state.stats.happiness = 100;
        const msg = `Parivar mein naya bachcha aaya! Total: ${this.state.childrenCount}`;
        this.addMemory(msg);
        this.showToast(msg, 'good');
        this.persist();
        this.emitHud();
      }
      return;
    }
    if (this.state.rupees < 300) {
      this.showToast('Shaadi ke liye ₹300 chahiye!', 'warn');
      return;
    }
    this.state.rupees -= 300;
    this.state.married = true;
    this.state.spouseName = ['Sunita Devi', 'Kavita Verma', 'Priya Singh', 'Puja Yadav'][Math.floor(Math.random() * 4)];
    this.state.karma += 40;
    this.audio.playTempleBell();
    this.showToast(`Badhai! ${this.state.spouseName} ke saath Shaadi hui!`, 'good');
    this.persist();
    this.emitHud();
  }

  private handleFarmPlot(plotId: string): void {
    const plot = this.world.plots.find((p) => p.id === plotId);
    if (!plot) return;
    if (plot.stage === 'fallow') {
      this.runBusy('Khet mein hal chala rahe hain...', 1.5, () => {
        plot.stage = 'plowed';
        this.state.stats.energy -= 12;
        this.clampStats();
        this.showToast(`${plot.label} jut gaya! Ab Beej bowo.`, 'good');
        this.checkMissionEvent('farm_plow');
        this.persist();
      });
    } else if (plot.stage === 'plowed') {
      this.pendingFarmPlotId = plot.id;
      this.shopMode = 'farm_seed';
      this.emitHud();
    } else if ((plot.stage === 'sown' || plot.stage === 'growing') && !plot.watered) {
      this.audio.playWaterSplash();
      this.runBusy('Khet mein paani pata rahe hain...', 1.3, () => {
        plot.watered = true;
        plot.growth = Math.min(1, plot.growth + 0.35);
        plot.stage = plot.growth >= 1 ? 'ready' : 'growing';
        this.showToast(`${plot.label} mein paani diya!`, 'good');
        this.checkMissionEvent('farm_water');
        this.persist();
      });
    } else if (plot.stage === 'ready') {
      const meta = CROP_META[plot.crop];
      this.runBusy(`${meta.label} kaat rahe hain...`, 1.7, () => {
        plot.stage = 'fallow';
        plot.growth = 0;
        plot.watered = false;
        this.state.inventory[plot.crop]++;
        this.state.rupees += meta.sellPrice;
        this.state.totalHarvests++;
        this.gainXp(35);
        this.audio.playCoin();
        this.showToast(`Fasal kaat li! +₹${meta.sellPrice} (${meta.label})`, 'good');
        this.checkMissionEvent('harvest');
        this.persist();
      });
    } else {
      this.showToast(`${plot.label}: ${Math.round(plot.growth * 100)}% taiyar.`, 'info');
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
    this.showToast(`${meta.label} bo diya!`, 'good');
    this.checkMissionEvent('farm_sow');
    this.persist();
    this.emitHud();
  }

  private advanceToNextMorning(): void {
    this.state.day++;
    this.state.timeOfDay = 6.2;
    const oldStage = getLifeStage(this.state.ageYears);
    this.state.ageYears = Math.min(82, this.state.ageYears + 1);
    const newStage = getLifeStage(this.state.ageYears);
    if (oldStage !== newStage) {
      this.addMemory(`Naya daur: ${LIFE_STAGE_META[newStage].label}!`);
      this.showToast(`Zindagi ka naya daur: ${LIFE_STAGE_META[newStage].label}!`, 'good');
    }
    for (const p of this.world.plots) {
      if (p.owner !== 'player') continue;
      if (p.stage === 'sown' || p.stage === 'growing') {
        const gain = p.watered || this.state.weather === 'barish' ? 0.55 : 0.25;
        p.growth = Math.min(1, p.growth + gain);
        p.stage = p.growth >= 1 ? 'ready' : 'growing';
        p.watered = this.state.weather === 'barish';
      }
    }
    if (this.state.hasCow) this.state.rupees += 20;
    if (this.state.autoWeather && Math.random() < 0.45) {
      this.state.weather = WEATHER_ORDER[Math.floor(Math.random() * WEATHER_ORDER.length)];
    }
    if (this.state.ageYears >= 80 && !this.lifeComplete) {
      this.lifeComplete = true;
    }
  }

  public advanceAgeManual(): void {
    this.advanceToNextMorning();
    this.showToast(`Agla Saal! Age ${this.state.ageYears}`, 'info');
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

  private updateDogs(dt: number): void {
    for (const d of this.world.dogs) {
      const vis = this.village.dogMeshes.get(d.id);
      if (!vis) continue;
      if (d.waitTimer > 0) {
        d.waitTimer -= dt;
        if (d.waitTimer <= 0) {
          d.targetX = d.homeX + (Math.random() - 0.5) * 16;
          d.targetZ = d.homeZ + (Math.random() - 0.5) * 16;
        }
      } else {
        const dx = d.targetX - d.x;
        const dz = d.targetZ - d.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 1.0) {
          d.waitTimer = 1.5 + Math.random() * 4;
        } else {
          d.x += (dx / dist) * 2.2 * dt;
          d.z += (dz / dist) * 2.2 * dt;
          d.yaw = Math.atan2(dx, dz);
        }
      }
      vis.group.position.set(d.x, 0, d.z);
      vis.group.rotation.y = d.yaw;
      vis.tail.rotation.z = Math.sin(this.elapsed * 9 + d.phase) * 0.45;
      vis.legMeshes.forEach((lm, idx) => {
        lm.rotation.x = d.waitTimer > 0 ? 0 : Math.sin(this.elapsed * 9 + idx * Math.PI) * 0.4;
      });
    }
    this.barkTimer -= dt;
    if (this.barkTimer <= 0) {
      this.barkTimer = 16 + Math.random() * 14;
      const nearDog = this.world.dogs.find((d) => Math.hypot(d.x - this.player.x, d.z - this.player.z) < 18);
      if (nearDog) this.audio.playBark();
    }
  }

  private loop = (ts: number): void => {
    this.rafId = requestAnimationFrame(this.loop);

    // FPS Mode frame-pacing limiter (Battery 24 .. Ultra Extreme 120)
    const targetFps = FPS_PRESETS[this.settings.fpsMode].cap;
    if (this.started && ts - this.lastRenderTs < 1000 / targetFps - 1.5) {
      return;
    }
    this.lastRenderTs = ts;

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

    if (!this.started) {
      const a = this.elapsed * 0.14;
      this.camera.position.set(Math.cos(a) * 52, 18, Math.sin(a) * 52);
      this.camera.lookAt(8, 3, -6);
      this.npcs.update(
        dt, this.elapsed, this.state.timeOfDay, this.state.weather,
        0, 0, this.camera.position.x, this.camera.position.z, this.world.collidersBox,
      );
      this.weatherSys.update(
        dt, this.elapsed, this.state.timeOfDay, this.state.weather, 0, 0, this.scene,
        this.sunLight, this.hemiLight, this.skyUniforms, this.village.waterUniforms,
        this.village.windowGlowMat, this.village.nightLights, this.village.groundMat,
        this.village.roadMat, this.village.galiMat, this.village.flags,
      );
      this.village.updatePlots(this.world.plots, this.elapsed);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.hitStopTimer > 0) {
      this.hitStopTimer -= dt;
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (!this.paused) {
      this.combatCooldown = Math.max(0, this.combatCooldown - dt);
      this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);
      this.bumpCooldown = Math.max(0, this.bumpCooldown - dt);
      if (this.storyCutIn) {
        this.storyCutIn.timer -= Math.min(rawDt, 0.25);
        if (this.storyCutIn.timer <= 0) this.storyCutIn = null;
      }

      // Dynamic Village Distress Event ("Gunde pareshan kar rahe hain -> villager bhaag kar batata hai!")
      if (!this.activeDistress && !this.busyAction) {
        this.distressTimer -= Math.min(rawDt, 0.2);
        if (this.distressTimer <= 0) {
          this.distressTimer = 58 + Math.random() * 25;
          this.triggerDistressEvent();
        }
      } else if (this.activeDistress) {
        const bm = this.world.badmashSeeds.find((b) => b.id === this.activeDistress!.badmashId);
        if (!bm || bm.defeated) {
          this.activeDistress = null;
          this.village.alertBeacon.visible = false;
          this.village.messengerBeacon.visible = false;
        } else {
          this.activeDistress.x = bm.x;
          this.activeDistress.z = bm.z;
          this.village.alertBeacon.visible = true;
          this.village.alertBeacon.position.set(bm.x, 0, bm.z);
          this.village.alertBeacon.rotation.y += dt * 2.4;
          const sPulse = 1 + Math.sin(this.elapsed * 6) * 0.14;
          this.village.alertBeacon.scale.set(sPulse, 1, sPulse);

          if (this.activeDistress.phase === 'running') {
            const msgNpc = this.npcs.getNPCById(this.activeDistress.messengerId);
            if (msgNpc) {
              this.village.messengerBeacon.visible = true;
              this.village.messengerBeacon.position.set(msgNpc.x, Math.sin(this.elapsed * 7) * 0.12, msgNpc.z);
              this.village.messengerBeacon.rotation.y += dt * 3.0;
              if (Math.hypot(msgNpc.x - this.player.x, msgNpc.z - this.player.z) < 5.6) {
                this.activeDistress.phase = 'reported';
                this.village.messengerBeacon.visible = false;
                const alertLine = `Arre ${this.state.playerName} bhai, bachao! ${this.activeDistress.badmashName} ${this.activeDistress.locationName} par gaon walon ko pareshan kar raha hai! Jaldi chalo!`;
                this.activeDialogue = {
                  npcName: msgNpc.name,
                  role: 'MADAD KI PUKAAR!',
                  text: alertLine,
                  friendship: Math.min(100, msgNpc.friendship + 10),
                  seq: ++this.dialogueSeq,
                };
                this.npcs.setTalking(msgNpc.id, 6.0, this.elapsed);
                this.audio.speak(alertLine, msgNpc.gender);
                this.setWaypoint(bm.x, bm.z, `BACHAO: ${this.activeDistress.badmashName}`, true);
                this.showToast(`BACHAO! ${this.activeDistress.badmashName} @ ${this.activeDistress.locationName} (+₹${this.activeDistress.rewardRs})`, 'warn');
              }
            }
          }
        }
      } else {
        this.village.alertBeacon.visible = false;
        this.village.messengerBeacon.visible = false;
      }

      // Animate pooled 3D dust / spark / exhaust particles
      for (const p of this.dustParticles) {
        if (p.life <= 0) continue;
        p.life -= dt;
        if (p.life <= 0) {
          p.mesh.visible = false;
          continue;
        }
        p.vy -= 9.0 * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y = Math.max(0.08, p.mesh.position.y + p.vy * dt);
        p.mesh.position.z += p.vz * dt;
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(1, p.life * 2.1);
      }

      if (this.busyAction) {
        this.busyAction.timer += dt;
        if (this.busyAction.timer >= this.busyAction.duration) {
          const done = this.busyAction.onDone;
          this.busyAction = null;
          this.player.isBusy = false;
          done();
        }
      }

      this.state.timeOfDay += (dt / 26) * this.timeSpeed;
      if (this.state.timeOfDay >= 24) {
        this.state.timeOfDay -= 24;
        this.advanceToNextMorning();
      }
      if (this.state.timeOfDay >= 6 && this.state.timeOfDay < 6.1 && this.lastRoosterDay !== this.state.day) {
        this.lastRoosterDay = this.state.day;
        this.audio.playRooster();
      }

      if (this.state.autoWeather) {
        this.weatherTimer -= dt;
        if (this.weatherTimer <= 0) {
          this.weatherTimer = 80 + Math.random() * 60;
          const nextW = WEATHER_ORDER[Math.floor(Math.random() * WEATHER_ORDER.length)];
          this.state.weather = nextW;
          this.showToast(`Mausam badla: ${WEATHER_META[nextW].label}`, 'info');
        }
      }

      // Passive needs + stamina regen
      const decayMult = this.player.isMoving && !this.player.activeVehicle ? 1.4 : 0.7;
      this.state.stats.hunger -= dt * 0.2 * decayMult;
      this.state.stats.thirst -= dt * 0.26 * decayMult;
      this.state.stats.energy -= dt * (this.sprinting ? 0.42 : 0.14) * decayMult;
      this.state.stats.bladder -= dt * 0.22;
      this.state.stats.stamina += dt * (this.player.isMoving ? 3.2 : 12.0);
      this.clampStats();

      // Crops
      for (const p of this.world.plots) {
        if (p.owner === 'player' && (p.stage === 'sown' || p.stage === 'growing')) {
          if (this.state.weather === 'barish') p.watered = true;
          const gRate = p.watered ? 0.011 : 0.0025;
          p.growth = Math.min(1, p.growth + dt * gRate * this.timeSpeed);
          if (p.growth >= 1) p.stage = 'ready';
          else if (p.growth >= 0.35) p.stage = 'growing';
        }
      }

      // Auto dukan sales
      if (this.state.dukanOpen && this.state.dukanStock > 0) {
        this.dukanSaleTimer += dt;
        if (this.dukanSaleTimer >= 12) {
          this.dukanSaleTimer = 0;
          this.state.dukanStock--;
          const gain = 28 + Math.floor(Math.random() * 18);
          this.state.rupees += gain;
          this.state.dukanEarned += gain;
          this.showToast(`Apni Dukan pe bikri hui! +₹${gain}`, 'good');
          this.checkMissionEvent('dukan_sell');
        }
      }

      // Animate Apna Ghar Hinged Door, Windows, Roof Cutaway & Ceiling Fan!
      const inHome = this.world.isInsidePlayerHome(this.player.x, this.player.z);
      if (inHome && !this.lastEnteredHome) {
        this.lastEnteredHome = true;
        this.checkMissionEvent('enter_home');
      } else if (!inHome) {
        this.lastEnteredHome = false;
      }
      this.village.homeDoorPivot.rotation.y = THREE.MathUtils.lerp(
        this.village.homeDoorPivot.rotation.y,
        this.state.doorOpen ? Math.PI * 0.54 : 0,
        Math.min(1, dt * 8),
      );
      this.village.homeWinPivotL.rotation.y = THREE.MathUtils.lerp(
        this.village.homeWinPivotL.rotation.y,
        this.state.windowOpen ? -Math.PI * 0.58 : 0,
        Math.min(1, dt * 8),
      );
      this.village.homeWinPivotR.rotation.y = THREE.MathUtils.lerp(
        this.village.homeWinPivotR.rotation.y,
        this.state.windowOpen ? Math.PI * 0.58 : 0,
        Math.min(1, dt * 8),
      );
      this.village.homeRoofGroup.visible = !inHome;
      this.village.ceilingFan.rotation.y += dt * 7.5;
      this.village.homeInteriorLight.intensity = inHome || this.state.timeOfDay > 18 || this.state.timeOfDay < 6 ? 3.2 : 1.0;

      // Headlight Mode (AUTO / LOW / HIGH / OFF) + real SpotLight attached to driven vehicle!
      const autoOn = this.state.timeOfDay > 17.5 || this.state.timeOfDay < 6.5 || this.state.weather === 'barish' || this.state.weather === 'kohra';
      const hlMode = this.settings.headlightMode;
      const activeLightOn = hlMode === 'low' || hlMode === 'high' || (hlMode === 'auto' && autoOn);
      const isHigh = hlMode === 'high';
      this.village.vehicleMeshes.forEach((vm, id) => {
        const isDriven = this.player.activeVehicle?.id === id;
        const showBeam = isDriven ? activeLightOn : autoOn && this.state.timeOfDay > 18.5;
        const beam = vm.getObjectByName('headlight_beam') as THREE.Mesh | undefined;
        const glow = vm.getObjectByName('headlight_glow') as THREE.Mesh | undefined;
        if (beam) {
          beam.visible = showBeam;
          const bMat = beam.material as THREE.MeshBasicMaterial;
          bMat.opacity = isHigh ? 0.25 : 0.14;
          beam.scale.set(isHigh ? 1.25 : 1.0, isHigh ? 1.35 : 1.0, isHigh ? 1.2 : 1.0);
        }
        if (glow) {
          glow.visible = showBeam;
          const isDarkOrStorm = this.state.timeOfDay > 17.5 || this.state.timeOfDay < 6.4 || this.state.weather === 'barish' || this.state.weather === 'kohra';
          const dayFade = isDarkOrStorm ? 1.0 : 0.28;
          (glow.material as THREE.MeshBasicMaterial).opacity = (isHigh ? 0.42 : 0.26) * dayFade;
        }
      });

      if (this.player.activeVehicle && activeLightOn) {
        const av = this.player.activeVehicle;
        const fx = Math.sin(av.yaw);
        const fz = Math.cos(av.yaw);
        this.vehSpotLight.position.set(av.x + fx * 1.2, 1.35, av.z + fz * 1.2);
        this.vehSpotLight.target.position.set(av.x + fx * 14, 0.05, av.z + fz * 14);
        this.vehSpotLight.target.updateMatrixWorld();
        this.vehSpotLight.intensity = isHigh ? 52 : 28;
        this.vehSpotLight.distance = isHigh ? 36 : 22;
      } else {
        this.vehSpotLight.intensity = 0;
      }

      // Akhara punching bag sway & impact ring fade
      this.bagSwing *= Math.max(0, 1 - dt * 3.5);
      this.village.sparringBag.rotation.z = Math.sin(this.elapsed * 14) * this.bagSwing * 0.42;
      if (this.impactRingLife > 0) {
        this.impactRingLife = Math.max(0, this.impactRingLife - dt * 3.0);
        const s = 1 + (1 - this.impactRingLife) * 2.5;
        this.village.impactRing.scale.set(s, s, s);
        (this.village.impactRing.material as THREE.MeshBasicMaterial).opacity = this.impactRingLife * 0.85;
      }

      if (this.waypoint && Math.hypot(this.waypoint.x - this.player.x, this.waypoint.z - this.player.z) < 4.5) {
        this.showToast(`Pahunch gaye: ${this.waypoint.label}!`, 'good');
        this.clearWaypoint();
      }
      if (this.village.waypointMarker.visible) {
        this.village.waypointMarker.rotation.y += dt * 1.4;
      }

      // Player physics + exact seating + Boost + Steer Sensitivity + collisions!
      const stage = getLifeStage(this.state.ageYears);
      this.player.update(
        dt, this.elapsed, this.inputX, this.inputY, this.sprinting, stage,
        this.world, this.camera, inHome, this.state.doorOpen, this.village.vehicleMeshes,
        (kind, name, heavy, bx, bz) => {
          if (kind === 'badmash') {
            this.audio.playBump(true);
            this.impactRingLife = 0.9;
            this.village.impactRing.position.set(bx, 0.2, bz);
            this.spawnImpactBurst(bx, 1.1, bz, 0xf97316, 10);
            const ram = this.npcs.damageBadmashByName(name, this.player.x, this.player.z, 28, 1.8);
            this.addPopup('-28 TAKKAR!', '#fb923c', bx, 2.5, bz);
            this.haptic();
            if (ram.defeated && ram.hit) this.handleBadmashDefeat(ram.hit);
            return;
          }
          if (this.bumpCooldown <= 0) {
            this.bumpCooldown = 0.55;
            this.audio.playBump(heavy);
            this.spawnImpactBurst(bx, 0.7, bz, kind === 'wall' ? 0xd6bfa2 : 0xfef08a, heavy ? 7 : 4);
            if (kind === 'wall') {
              this.impactRingLife = 0.7;
              this.village.impactRing.position.set(bx, 0.25, bz);
              this.addPopup('THUD!', '#fdba74', bx, 1.9, bz);
            } else if (kind === 'npc') {
              this.npcs.dodgeNPCNear(this.player.x, this.player.z, 2.8);
              this.showToast(`${name.split(' ')[0]}: "Arre dekh ke chalo bhai!"`, 'funny');
            }
          }
        },
        this.boostPressed,
        this.settings.steerSensitivity,
        (isRun) => {
          this.currentSurface = this.world.getSurfaceAt(this.player.x, this.player.z, this.state.weather === 'barish');
          this.audio.playFootstep(this.currentSurface, isRun);
        },
        () => {
          this.spawnImpactBurst(this.player.x, 0.14, this.player.z, 0xcab394, 5);
        },
      );

      // Tire dust & Turbo Boost exhaust trail!
      if (this.player.activeVehicle && Math.abs(this.player.activeVehicle.speed) > 3.0) {
        this.exhaustAccum += dt;
        const rate = this.player.boosting ? 0.045 : 0.14;
        if (this.exhaustAccum >= rate) {
          this.exhaustAccum = 0;
          const v = this.player.activeVehicle;
          const rearX = v.x - Math.sin(v.yaw) * 1.05;
          const rearZ = v.z - Math.cos(v.yaw) * 1.05;
          this.spawnImpactBurst(rearX, 0.35, rearZ, this.player.boosting ? 0xf97316 : 0xc9b497, this.player.boosting ? 2 : 1);
        }
      }

      this.currentSurface = this.world.getSurfaceAt(this.player.x, this.player.z, this.state.weather === 'barish');
      if (this.player.activeVehicle) {
        this.audio.updateEngine(this.player.activeVehicle.kind, this.player.activeVehicle.speed / this.player.activeVehicle.maxSpeed);
      } else {
        this.audio.updateEngine(null, 0);
      }

      if (this.toast) {
        this.toast.timer -= dt;
        if (this.toast.timer <= 0) this.toast = null;
      }

      // Floating 3D popups lifetime
      this.floatingList = this.floatingList.filter((f) => {
        f.life -= dt;
        f.wy += dt * 1.3;
        return f.life > 0;
      });

      this.updateDogs(dt);
      this.npcs.update(
        dt, this.elapsed, this.state.timeOfDay, this.state.weather,
        this.player.x, this.player.z, this.camera.position.x, this.camera.position.z,
        this.world.collidersBox,
        (dmg, name, dirX, dirZ) => {
          if (this.player.blocking) {
            const chip = Math.max(2, Math.round(dmg * 0.3));
            this.state.stats.health = Math.max(1, this.state.stats.health - chip);
            this.player.applyKnockback(dirX, dirZ, 2.4);
            this.player.camShake = 0.22;
            this.audio.playBlock();
            this.spawnImpactBurst(this.player.x, 1.3, this.player.z, 0x38bdf8, 6);
            this.addPopup(`BLOCKED! -${chip}`, '#38bdf8', this.player.x, 2.35, this.player.z);
            this.showToast(`Badhiya Bachao! ${name} ka waar rok liya!`, 'good');
          } else {
            this.state.stats.health = Math.max(0, this.state.stats.health - dmg);
            this.damageFlash = 1.0;
            this.player.applyKnockback(dirX, dirZ, 5.8);
            this.player.camShake = 0.58;
            this.audio.playPunchHit();
            this.spawnImpactBurst(this.player.x, 1.25, this.player.z, 0xef4444, 8);
            this.addPopup(`-${dmg}`, '#ef4444', this.player.x, 2.35, this.player.z);
            this.showToast(`${name} ne maara! Block (Shield) ya Laat/Danda se jawab do!`, 'warn');
            this.haptic();

            // Knockout Recovery at Apna Ghar Charpai!
            if (this.state.stats.health <= 0) {
              const fee = Math.min(30, this.state.rupees);
              this.state.rupees -= fee;
              this.state.stats.health = 72;
              this.state.stats.stamina = 100;
              this.player.activeVehicle = null;
              this.player.x = PLAYER_HOME_POS.x - 1.2;
              this.player.z = PLAYER_HOME_POS.z + 2.0;
              this.player.yaw = 0;
              this.player.camYaw = Math.PI;
              this.player.knockX = 0;
              this.player.knockZ = 0;
              this.state.doorOpen = true;
              this.addPopup('BEHOSH! GHAR LAYE', '#facc15', this.player.x, 2.6, this.player.z);
              this.showToast(`Aap behosh ho gaye! Gaon walon ne Ghar Charpai par pahunchaya${fee > 0 ? ` (-₹${fee} dawai)` : ''}.`, 'warn');
              this.persist();
            }
          }
        },
        (name, text) => {
          if (!this.toast) {
            this.showToast(`${name}: "${text}"`, 'warn');
          }
        },
        this.activeDistress?.phase === 'running' ? this.activeDistress.messengerId : null,
      );
      this.weatherSys.update(
        dt, this.elapsed, this.state.timeOfDay, this.state.weather,
        this.player.x, this.player.z, this.scene,
        this.sunLight, this.hemiLight, this.skyUniforms, this.village.waterUniforms,
        this.village.windowGlowMat, this.village.nightLights, this.village.groundMat,
        this.village.roadMat, this.village.galiMat, this.village.flags,
      );
      this.village.updatePlots(this.world.plots, this.elapsed);
      this.lodTimer -= dt;
      if (this.lodTimer <= 0) {
        this.lodTimer = 0.25;
        const gm = this.settings.graphicsMode;
        const lodDist = gm === 'smooth' ? 75 : gm === 'balanced' ? 120 : gm === 'ultra' ? 175 : 240;
        this.village.updateLOD(this.player.x, this.player.z, lodDist, !inHome);
      }
      this.audio.updateAmbience(this.state.timeOfDay, this.state.weather, this.elapsed, inHome);

      this.saveAccum += dt;
      if (this.saveAccum >= 15) {
        this.saveAccum = 0;
        this.persist();
      }
    }

    this.renderer.render(this.scene, this.camera);

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.08) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  };

  private emitHud(): void {
    const stage = getLifeStage(this.state.ageYears);
    const nearVeh = this.player.activeVehicle ? null : this.findNearestVehicle(4.0);
    const nearbyInteract: InteractableDef | null = nearVeh
      ? {
          id: `act_veh_${nearVeh.id}`,
          label: `Drive ${nearVeh.name}`,
          sublabel: `${nearVeh.plate} • Ride & Horn`,
          icon: 'bike',
          kind: 'vehicle',
          x: nearVeh.x,
          z: nearVeh.z,
          radius: 4.5,
          vehicleId: nearVeh.id,
        }
      : this.findNearestInteractable();
    const nearbyNpc = nearbyInteract ? null : this.npcs.getNearestNPC(this.player.x, this.player.z, 4.9);
    const curM = STORY_MISSIONS[this.state.currentMissionIdx] || null;
    const inInterior = this.world.isInsidePlayerHome(this.player.x, this.player.z);

    // Project floating damage / XP popups onto screen %
    const floatingPopups: FloatingPopup[] = [];
    for (const f of this.floatingList) {
      const p = new THREE.Vector3(f.wx, f.wy, f.wz).project(this.camera);
      if (p.z < 1) {
        floatingPopups.push({
          id: f.id,
          text: f.text,
          color: f.color,
          sx: (p.x * 0.5 + 0.5) * 100,
          sy: (-p.y * 0.5 + 0.5) * 100,
          life: f.life,
        });
      }
    }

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
      xp: this.state.xp,
      level: this.state.level,
      houseLevel: this.state.houseLevel,
      married: this.state.married,
      spouseName: this.state.spouseName,
      childrenCount: this.state.childrenCount,
      hasCow: this.state.hasCow,
      hasDanda: this.state.hasDanda,
      dandaEquipped: this.player.dandaEquipped,
      onBicycle: this.player.activeVehicle?.kind === 'cycle',
      hasBicycle: this.state.hasBicycle,
      activeVehicle: this.player.activeVehicle
        ? {
            id: this.player.activeVehicle.id,
            kind: this.player.activeVehicle.kind,
            name: this.player.activeVehicle.name,
            plate: this.player.activeVehicle.plate,
            speedKmh: Math.round(Math.abs(this.player.activeVehicle.speed) * 3.1),
          }
        : null,
      boostFuel: this.player.boostFuel,
      boosting: this.player.boosting,
      headlightMode: this.settings.headlightMode,
      inInterior,
      doorOpen: this.state.doorOpen,
      windowOpen: this.state.windowOpen,
      dukanOpen: this.state.dukanOpen,
      dukanStock: this.state.dukanStock,
      dukanEarned: this.state.dukanEarned,
      karma: this.state.karma,
      friendsMade: this.state.friendsMade,
      totalHarvests: this.state.totalHarvests,
      badmashDefeated: this.state.badmashDefeated,
      houseCount: this.world.houses.length,
      npcCount: this.npcs.npcs.length,
      currentArea: this.world.getAreaName(this.player.x, this.player.z),
      currentSurface: this.currentSurface,
      stats: { ...this.state.stats },
      inventory: { ...this.state.inventory },
      nearbyInteract,
      nearbyNpc,
      nearbyBadmash: this.npcs.getNearestBadmash(this.player.x, this.player.z, 13),
      damageFlash: this.damageFlash,
      blocking: this.player.blocking,
      storyCutIn: this.storyCutIn
        ? { level: this.storyCutIn.level, title: this.storyCutIn.title, story: this.storyCutIn.story }
        : null,
      activeDistress: this.activeDistress ? { ...this.activeDistress } : null,
      busyAction: this.busyAction
        ? { label: this.busyAction.label, progress: Math.min(1, this.busyAction.timer / this.busyAction.duration) }
        : null,
      toast: this.toast ? { id: this.toast.id, text: this.toast.text, tone: this.toast.tone } : null,
      memories: [...this.state.memories],
      waypoint: this.waypoint,
      activeMission: curM
        ? {
            level: curM.level,
            title: curM.title,
            story: curM.story,
            objective: curM.objective,
            progress: this.state.missionProgress,
            goal: curM.goal,
            rewardRs: curM.rewardRs,
            waypoint: curM.waypoint,
          }
        : null,
      missionsDone: this.state.completedMissions.length,
      totalMissions: STORY_MISSIONS.length,
      timeSpeed: this.timeSpeed,
      autoWeather: this.state.autoWeather,
      muted: this.state.muted,
      speechEnabled: this.state.speechEnabled,
      fps: this.currentFps,
      playerX: this.player.x,
      playerZ: this.player.z,
      playerYaw: this.player.yaw,
      activeDialogue: this.activeDialogue,
      floatingPopups,
      settings: { ...this.settings, buttonLayout: { ...this.settings.buttonLayout } },
      shopMode: this.shopMode,
      plots: this.world.plots,
    });
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.audio.stopSpeech();
    this.renderer.dispose();
  }
}
