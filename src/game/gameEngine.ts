import * as THREE from 'three';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import {
  CHAI_MENU,
  CROP_META,
  DAILY_MISSION_POOL,
  EXTRA_PLAYER_VEHICLES,
  getLifeStage,
  HAIR_COLORS,
  KIRANA_ITEMS,
  LIFE_STAGE_META,
  PLAYER_HOME_POS,
  SELL_PRICES,
  VEHICLE_PAINTS,
  VEHICLE_SPECS,
  VEHICLE_UPGRADE_COSTS,
  WARDROBE_OUTFITS,
  WEATHER_META,
} from './constants';
import { AnimalSystem } from './animalSystem';
import { VillageAudio } from './audio';
import { EconomyManager } from './economyManager';
import { InteriorManager } from './interiorManager';
import { STORY_MISSIONS } from './missions';
import { NPCSystem } from './npcSystem';
import { PlayerController } from './playerController';
import { createSkyDome } from './shaders';
import { clearSave, loadSave, writeSave } from './storage';
import { createTextureBundle } from './textures';
import { TrafficSystem } from './trafficSystem';
import { VehicleModelLoader, type VehicleVisualHandle } from './vehicleModelLoader';
import {
  COLOR_PRESETS,
  DEFAULT_SETTINGS,
  detectRecommendedSettings,
  FPS_PRESETS,
  GRAPHICS_PRESETS,
  type ButtonLayoutItem,
  type CustomizableBtnId,
  type GameSettings,
  type HeadlightMode,
} from './settings';
import type {
  AnimalCareAction,
  CropType,
  DailyMissionState,
  DistressEvent,
  FloatingPopup,
  GroundSurface,
  HudSnapshot,
  InteractableDef,
  SaveData,
  VehicleDef,
  VehicleHudItem,
  VehicleSaveEntry,
  VehicleUpgrades,
  VillageEventId,
  WeatherType,
} from './types';
import { buildKhalilpuraScene, buildVehicleMesh, type BuiltVillage } from './villageBuilder';
import { VILLAGE_EVENT_CATALOG, VillageEventManager } from './villageEvents';
import { WeatherSystem } from './weatherSystem';
import { generateKhalilpuraWorld, type WorldData } from './worldData';
import { PerfManager, SCRATCH } from './perfManager';
import { COLLECTIBLE_SPOTS, V9Atmosphere } from './v9Atmosphere';
import { MiniGameManager } from './miniGames';
import {
  BADGE_CATALOG,
  createDefaultV9Progress,
  EMPIRE_CATALOG,
  ENCOUNTER_TEMPLATES,
  FISH_PRICES,
  getTodayKey,
  LOGIN_STREAK_REWARDS,
  ROUTE_CONTRACTS,
  SKILL_CATALOG,
  type EmpireUpgradeId,
  type RandomEncounter,
  type SkillId,
} from './v9Progression';
import { PostFxPipeline } from './postFx';
import { createProceduralHDRISky } from './pbrTextures';
import { PLAYER_SSS_SUN_DIR } from './playerModelLoader';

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
  private animals: AnimalSystem;
  private vehicleLoader!: VehicleModelLoader;
  private vehicleHandles = new Map<string, VehicleVisualHandle>();
  private traffic!: TrafficSystem;
  private fuelEmptyToastCd = 0;
  private weatherSys: WeatherSystem;
  private perf = new PerfManager();
  private v9Fx = new V9Atmosphere();
  private miniGames = new MiniGameManager();
  private activeRace: { contractId: string; cpIdx: number; timeLeft: number } | null = null;
  private activeEncounter: RandomEncounter | null = null;
  private encounterTimer = 42;
  public photoMode = false;
  public photoFilter: 'none' | 'warm' | 'vintage' | 'vivid' | 'noir' = 'none';
  public torchOn = false;
  private loadedExistingSave = false;
  private economy = new EconomyManager();
  private interiors = new InteriorManager();
  private events = new VillageEventManager();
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
  private envRT: THREE.WebGLRenderTarget | null = null;
  private postFx!: PostFxPipeline;
  private lastCamYaw = 0;
  private hdriAccum = 0;
  private lastHdriPhase = '';
  private hdriGroundColor = new THREE.Color('#5a503a');

  // Input state (multi-touch independent!)
  public inputX = 0;
  public inputY = 0;
  public sprinting = false;
  public sprintLocked = false;
  public boostPressed = false;

  // Game state
  private started = false;
  private paused = false;
  private lifeComplete = false;
  private state: SaveData;
  private timeSpeed = 1;
  private busyAction: { label: string; duration: number; timer: number; onDone: () => void } | null = null;
  private toast: { id: number; text: string; tone: 'info' | 'good' | 'warn' | 'funny'; timer: number } | null = null;
  private toastQueue: Array<{ id: number; text: string; tone: 'info' | 'good' | 'warn' | 'funny' }> = [];
  private toastSeq = 0;
  private greetCheckAccum = 0;
  private greetGlobalCd = 6;
  private greetNpcCd = new Map<number, number>();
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
    this.loadedExistingSave = !!loaded;
    this.state = loaded ? this.migrateSave(loaded) : this.createFreshState(1, 'Raju Yadav');
    const v9Def = createDefaultV9Progress();
    this.state.v9 = {
      ...v9Def,
      ...(this.state.v9 || {}),
      skills: { ...v9Def.skills, ...(this.state.v9?.skills || {}) },
      fishInventory: { ...v9Def.fishInventory, ...(this.state.v9?.fishInventory || {}) },
      collectedIds: [...(this.state.v9?.collectedIds || [])],
      unlockedBadges: [...(this.state.v9?.unlockedBadges || [])],
      empire: [...(this.state.v9?.empire || [])],
    };
    const autoRec = !loaded?.settings ? detectRecommendedSettings() : {};
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...autoRec,
      ...(this.state.settings || {}),
      buttonLayout: { ...(this.state.settings?.buttonLayout || {}) },
    };
    this.audio.setMuted(this.state.muted);
    this.audio.setVolumes(this.settings.musicVolume, this.settings.ambienceVolume, this.settings.sfxVolume);
    this.audio.setSpeechEnabled(this.state.speechEnabled);
    this.syncPlotsFromSave();

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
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

    // Dynamic Procedural HDRI Sky baked to PMREM for crisp reflections on vehicles, tin roofs, glass & wet roads
    this.refreshHDRI(true);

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
    this.sunLight.shadow.radius = 3.2;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.035;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.postFx = new PostFxPipeline(this.renderer, this.scene, this.camera);

    const tex = createTextureBundle();
    this.village = buildKhalilpuraScene(this.world, tex);
    this.village.updateHouseLevel(this.state.houseLevel);
    this.village.updatePlots(this.world.plots, 0);
    this.updateDukanSign();
    this.scene.add(this.village.root);

    this.npcs = new NPCSystem(this.world.npcSeeds, this.world.badmashSeeds);
    this.scene.add(this.npcs.group);

    this.animals = new AnimalSystem(this.world, Math.min(4, this.renderer.capabilities.getMaxAnisotropy()));
    this.animals.importSave(this.state.animals);
    this.scene.add(this.animals.group);

    this.weatherSys = new WeatherSystem(this.village.smokeSources);
    this.scene.add(this.weatherSys.group);

    this.scene.add(this.v9Fx.group);
    this.v9Fx.syncCollectibles(this.state.v9!.collectedIds);
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });

    this.scene.add(this.interiors.group);
    this.scene.add(this.events.group);
    this.economy.seedSeq(this.state.transactions);
    this.ensureDailyMissions();
    this.registerEnterableDoors();
    this.initVehiclesAndTraffic(tex.headlightGlowMap);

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

    this.player = new PlayerController(
      this.state.playerPos.x,
      this.state.playerPos.z,
      getLifeStage(this.state.ageYears),
      Math.min(4, this.renderer.capabilities.getMaxAnisotropy()),
    );
    this.player.yaw = this.state.playerPos.yaw;
    this.player.camYaw = this.state.playerPos.yaw + Math.PI;
    this.applySavedOutfit();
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

  private registerEnterableDoors(): void {
    // Pick 4 distinct existing village houses (different tolas, never moving exteriors or Apna Ghar!)
    const picked = new Set<string>();
    const candidates = this.world.houses.filter((h) => !h.isPlayerHome && h.style !== 'dukan_front');
    let added = 0;
    for (const h of candidates) {
      if (added >= 4) break;
      if (picked.has(h.tola)) continue;
      picked.add(h.tola);
      const dx = Math.sin(h.rotation) * (h.d / 2 + 1.0);
      const dz = Math.cos(h.rotation) * (h.d / 2 + 1.0);
      this.world.interactables.push({
        id: `enter_house_${h.id}`,
        label: `Andar Jao: ${h.ownerName.split(' ')[0]} ka Ghar`,
        sublabel: `${h.tola} • Reusable Interior`,
        icon: 'home',
        kind: 'enter_house',
        x: h.x + dx,
        z: h.z + dz,
        radius: 3.1,
        interiorId: h.id,
      });
      added++;
    }
    // Add enterable shop doorway triggers beside existing Bazar & Apni Dukan!
    this.world.interactables.push(
      { id: 'enter_shop_kirana', label: 'Kisan Kirana (Andar)', sublabel: 'Dukan mein jakar kharido/becho', icon: 'shop', kind: 'enter_shop', x: 26.8, z: 12.2, radius: 2.8, interiorId: 'shop_kirana', shopKind: 'kirana' },
      { id: 'enter_shop_chai', label: 'Chai Stall (Andar)', sublabel: 'Dukan ke andar chai & gupshup', icon: 'chai', kind: 'enter_shop', x: 14.2, z: 12.2, radius: 2.8, interiorId: 'shop_chai', shopKind: 'chai' },
      { id: 'enter_shop_mydukan', label: 'Apni Dukan (Andar)', sublabel: 'Counter sambhalo aur hisab dekho', icon: 'store', kind: 'enter_shop', x: 20, z: -7.4, radius: 2.6, interiorId: 'shop_mydukan', shopKind: 'dukan_manage' },
    );
  }

  private ensureDailyMissions(): void {
    if (this.state.dailyMissionDay === this.state.day && this.state.dailyMissions && this.state.dailyMissions.length > 0) {
      return;
    }
    const startIdx = ((this.state.day - 1) * 3) % DAILY_MISSION_POOL.length;
    const picked: DailyMissionState[] = [];
    for (let i = 0; i < 3; i++) {
      const def = DAILY_MISSION_POOL[(startIdx + i) % DAILY_MISSION_POOL.length];
      picked.push({ ...def, progress: 0, completed: false });
    }
    this.state.dailyMissions = picked;
    this.state.dailyMissionDay = this.state.day;
  }

  private applySavedOutfit(): void {
    const out = this.state.outfit;
    if (!out) return;
    const oDef = WARDROBE_OUTFITS.find((o) => o.id === out.outfitId) ?? WARDROBE_OUTFITS[0];
    const hDef = HAIR_COLORS.find((h) => h.id === out.hairId) ?? HAIR_COLORS[0];
    this.player.setOutfit(oDef.top, oDef.bottom, hDef.hex);
  }

  private getEffectiveSeason(): 'vasant' | 'garmi' | 'barsat' | 'sardi' {
    if (this.settings.season && this.settings.season !== 'auto') return this.settings.season;
    const order: Array<'vasant' | 'garmi' | 'barsat' | 'sardi'> = ['vasant', 'garmi', 'barsat', 'sardi'];
    return order[Math.floor((this.state.day - 1) / 2) % 4];
  }

  public applyAutoSettings(): void {
    const rec = detectRecommendedSettings();
    const target: Partial<GameSettings> = Object.keys(rec).length > 0
      ? rec
      : { graphicsMode: 'balanced', shadowQuality: 'medium', effectsQuality: 'medium', fpsMode: 'ultra' };
    this.updateSettings(target);
    this.showToast(`Auto-detect applied: ${GRAPHICS_PRESETS[this.settings.graphicsMode].label}`, 'info');
  }

  private refreshHDRI(force = false): void {
    const t = this.state.timeOfDay;
    const isNight = t >= 19.3 || t < 5.2;
    const isDusk = (t >= 16.5 && t < 19.3) || (t >= 5.2 && t < 7.2);
    const phase = `${isNight ? 'N' : isDusk ? 'G' : 'D'}_${this.state.weather}`;
    if (!force && phase === this.lastHdriPhase) return;
    this.lastHdriPhase = phase;
    const nightAmt = isNight ? 1.0 : isDusk ? 0.35 : 0.0;
    const sunDir = (this.skyUniforms?.uSunDir?.value as THREE.Vector3) || SCRATCH.v3a.set(0.4, 0.7, 0.5).normalize();
    const topCol = (this.skyUniforms?.uTopColor?.value as THREE.Color) || new THREE.Color('#4a86d4');
    const horCol = (this.skyUniforms?.uHorizonColor?.value as THREE.Color) || new THREE.Color('#dce9f7');
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    let nextRT: THREE.WebGLRenderTarget | null = null;
    try {
      const hdriTex = createProceduralHDRISky(sunDir, topCol, horCol, this.hdriGroundColor, nightAmt);
      nextRT = pmrem.fromEquirectangular(hdriTex);
      hdriTex.dispose();
    } catch {
      const envScene = new THREE.Scene();
      const envGeo = new THREE.SphereGeometry(10, 12, 8);
      const envMat = new THREE.MeshBasicMaterial({ color: horCol, side: THREE.BackSide });
      envScene.add(new THREE.Mesh(envGeo, envMat));
      nextRT = pmrem.fromScene(envScene, 0.04);
      envGeo.dispose();
      envMat.dispose();
    } finally {
      pmrem.dispose();
    }
    if (nextRT) {
      if (this.envRT) this.envRT.dispose();
      this.envRT = nextRT;
      this.scene.environment = nextRT.texture;
      this.scene.environmentIntensity = isNight ? 0.28 : this.state.weather === 'barish' ? 0.52 : 0.58;
    }
  }

  public applySettings(): void {
    const g = GRAPHICS_PRESETS[this.settings.graphicsMode];
    const c = COLOR_PRESETS[this.settings.colorMode];
    const dpr = Math.min(window.devicePixelRatio || 1, g.pixelRatioCap);
    this.renderer.setPixelRatio(dpr);
    const sq = this.settings.shadowQuality ?? (g.shadows ? 'medium' : 'off');
    const shadowsOn = sq !== 'off' && g.shadows;
    const shadowRes = sq === 'low' ? 512 : sq === 'high' ? 2048 : sq === 'medium' ? 1024 : g.shadowSize;
    this.renderer.shadowMap.enabled = shadowsOn;
    this.sunLight.castShadow = shadowsOn;
    if (this.sunLight.shadow.mapSize.x !== shadowRes) {
      this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
    this.sunLight.shadow.camera.left = -g.shadowRange;
    this.sunLight.shadow.camera.right = g.shadowRange;
    this.sunLight.shadow.camera.top = g.shadowRange;
    this.sunLight.shadow.camera.bottom = -g.shadowRange;
    this.sunLight.shadow.camera.updateProjectionMatrix();
    if (this.village?.pokharReflector) {
      const dp = Math.hypot((this.player?.x ?? 0) - 96, (this.player?.z ?? 0) + 38);
      this.village.pokharReflector.visible =
        this.settings.graphicsMode === 'ultra_extreme' && !this.interiors.isInside() && dp < 105;
    }
    if (this.village && this.player) {
      const gm = this.settings.graphicsMode;
      const lodDist = gm === 'smooth' ? 68 : gm === 'balanced' ? 92 : gm === 'ultra' ? 118 : 148;
      this.village.updateLOD(this.player.x, this.player.z, lodDist, !this.interiors.isInside());
    }
    this.camera.far = g.farClip;
    this.camera.updateProjectionMatrix();
    this.renderer.toneMappingExposure = g.exposureBoost * c.exposure;
    this.postFx?.resize(window.innerWidth, window.innerHeight, dpr);
    // Remove expensive CSS filter pass on Android WebView (was crushing 144Hz phones to ~30 FPS!)
    this.canvasEl.style.filter = 'none';
    this.sunLight.color.set(c.sunTint);
    this.hemiLight.intensity = Math.max(0.45, this.hemiLight.intensity * c.hemiBoost);
    this.renderer.shadowMap.needsUpdate = true;
    const eq = this.settings.effectsQuality ?? 'high';
    const fxScale = eq === 'low' ? 0.45 : eq === 'medium' ? 0.72 : 1.0;
    this.weatherSys.setRainCap(Math.round(g.rainCount * fxScale));
    this.weatherSys.setEffectsQuality(eq);
    this.npcs.setHeroRigCap(g.heroRigs);
    this.player.camDist = this.settings.camDistance ?? 4.6;
    this.player.cameraSensitivity = this.settings.cameraSensitivity ?? 1.0;
    this.audio.setVolumes(this.settings.musicVolume ?? 0.35, this.settings.ambienceVolume ?? 0.75, this.settings.sfxVolume ?? 0.85);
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
      animals: s.animals ?? [],
      transactions: s.transactions ?? [],
      dailyMissions: s.dailyMissions ?? [],
      dailyMissionDay: s.dailyMissionDay ?? 0,
      missionHistory: s.missionHistory ?? [],
      outfit: s.outfit ?? { outfitId: 'default_stage', hairId: 'black', ownedOutfits: ['default_stage', 'school_blue'] },
      settings: {
        ...DEFAULT_SETTINGS,
        ...(s.settings || {}),
        buttonLayout: { ...(s.settings?.buttonLayout || {}) },
      },
      v9: {
        ...createDefaultV9Progress(),
        ...(s.v9 || {}),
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
        eggs: 0,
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
      animals: [],
      playerPos: { x: PLAYER_HOME_POS.x, z: PLAYER_HOME_POS.z - 8.2, yaw: Math.PI },
      memories: ['Khalilpura v9.0 mein naya safar shuru hua (PIN 804426, Arwal, Bihar)!'],
      autoWeather: true,
      muted: false,
      v9: createDefaultV9Progress(),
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
      this.events.stop();
      if (this.interiors.isInside()) {
        this.interiors.exit();
        this.player.templateBounds = null;
        this.player.y = 0;
        this.player.snapCamera();
      }
      this.ensureDailyMissions();
      this.hydrateVehiclesFromSave();
      this.player.applyStage(getLifeStage(this.state.ageYears));
      this.applySavedOutfit();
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
    this.floatingList.push({ id: ++this.popupSeq, text, color, wx, wy, wz, life: 1.05 });
    if (this.floatingList.length > 3) {
      this.floatingList.splice(0, this.floatingList.length - 3);
    }
  }

  private checkMissionEvent(eventKey: string): void {
    // 1) Progress matching Daily Missions (always active alongside Story Chapters!)
    if (this.state.dailyMissions) {
      for (const dm of this.state.dailyMissions) {
        if (dm.completed) continue;
        const matches =
          dm.eventKey === eventKey ||
          (dm.eventKey === 'market_buy' && (eventKey === 'chai_buy' || eventKey === 'kirana_buy')) ||
          (dm.eventKey === 'farm_any' && (eventKey === 'farm_plow' || eventKey === 'farm_sow' || eventKey === 'farm_water' || eventKey === 'harvest')) ||
          (dm.eventKey === 'visit_landmark' && (eventKey === 'pray' || eventKey === 'school_or_cricket' || eventKey === 'landmark_visit'));
        if (!matches) continue;
        dm.progress++;
        if (dm.progress >= dm.goal) {
          dm.completed = true;
          this.economy.credit(this.state, dm.rewardRs, `Daily: ${dm.title}`, 'mission', this.formatTime(this.state.timeOfDay));
          this.gainXp(dm.rewardXp);
          this.state.missionHistory = this.state.missionHistory ?? [];
          this.state.missionHistory.unshift(`Din ${this.state.day}: ${dm.title} (+₹${dm.rewardRs})`);
          if (this.state.missionHistory.length > 30) this.state.missionHistory.length = 30;
          this.audio.playMissionUp();
          this.showToast(`Daily Mission Poora: ${dm.title}! +₹${dm.rewardRs}`, 'good');
        }
      }
    }

    // 2) Story Chapter progression
    const m = STORY_MISSIONS[this.state.currentMissionIdx];
    if (!m || m.eventKey !== eventKey) return;
    this.state.missionProgress++;
    if (this.state.missionProgress >= m.goal) {
      this.state.completedMissions.push(m.id);
      this.economy.credit(this.state, m.rewardRs, `Chapter L${m.level}: ${m.title}`, 'mission', this.formatTime(this.state.timeOfDay));
      this.gainXp(m.rewardXp);
      this.state.missionHistory = this.state.missionHistory ?? [];
      this.state.missionHistory.unshift(`L${m.level} ${m.title} (+₹${m.rewardRs})`);
      if (this.state.missionHistory.length > 30) this.state.missionHistory.length = 30;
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
    this.npcs.endConversation();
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
    this.player.camPitch = THREE.MathUtils.clamp(this.player.camPitch + deltaPitch * sens, -0.82, 1.08);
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

  public toggleCrouch(): void {
    this.audio.unlock();
    if (this.player.activeVehicle || this.player.isSwimming) return;
    this.player.toggleCrouch();
    this.audio.playActionPop();
    this.emitHud();
  }

  public toggleProne(): void {
    this.audio.unlock();
    if (this.player.activeVehicle || this.player.isSwimming) return;
    this.player.toggleProne();
    this.audio.playActionPop();
    this.emitHud();
  }

  public toggleSprintLock(): void {
    this.audio.unlock();
    this.sprintLocked = !this.sprintLocked;
    this.audio.playActionPop();
    this.showToast(this.sprintLocked ? 'Sprint Lock ON!' : 'Sprint Lock OFF', 'info');
    this.emitHud();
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
  private vehicleDefaults = new Map<string, { x: number; z: number; yaw: number; color: number }>();

  private initVehiclesAndTraffic(headlightGlowMap?: THREE.Texture): void {
    // Add the 2 new parked village vehicles (Maruti Car & Chhota Hathi Pickup) on clear existing Pakki Sadak shoulders
    for (const ev of EXTRA_PLAYER_VEHICLES) {
      if (!this.world.vehicles.some((x) => x.id === ev.id)) {
        const vDef: VehicleDef = {
          id: ev.id,
          kind: ev.kind,
          name: ev.name,
          plate: ev.plate,
          x: ev.x,
          z: ev.z,
          yaw: ev.yaw,
          speed: 0,
          maxSpeed: ev.maxSpeed,
          accel: ev.accel,
          turnRate: ev.turnRate,
          color: ev.color,
          owned: ev.owned,
          buyPrice: ev.buyPrice,
        };
        this.world.vehicles.push(vDef);
        const fb = buildVehicleMesh(vDef, headlightGlowMap);
        fb.position.set(vDef.x, 0, vDef.z);
        fb.rotation.y = vDef.yaw;
        this.village.root.add(fb);
        this.village.vehicleMeshes.set(vDef.id, fb);
      }
    }

    for (const v of this.world.vehicles) {
      if (!this.vehicleDefaults.has(v.id)) {
        this.vehicleDefaults.set(v.id, { x: v.x, z: v.z, yaw: v.yaw, color: v.color });
      }
    }

    // Initialize specs & hydrate saved customization / ownership / fuel / condition / position
    this.hydrateVehiclesFromSave();

    // Shared GLB loader + async upgrade of all 6 player vehicles (with fallback mesh kept until ready!)
    this.vehicleLoader = new VehicleModelLoader(headlightGlowMap);
    for (const v of this.world.vehicles) {
      void this.vehicleLoader.instantiate(v.kind, v.color, v.plate, true).then((handle) => {
        if (!handle) return;
        const oldGroup = this.village.vehicleMeshes.get(v.id);
        if (oldGroup) {
          this.village.root.remove(oldGroup);
        }
        handle.root.position.set(v.x, 0, v.z);
        handle.root.rotation.y = v.yaw;
        this.village.root.add(handle.root);
        this.village.vehicleMeshes.set(v.id, handle.root);
        this.vehicleHandles.set(v.id, handle);
      });
    }

    // Lightweight AI traffic fleet strictly following existing road lanes
    this.traffic = new TrafficSystem(this.scene, this.vehicleLoader);
  }

  private hydrateVehiclesFromSave(): void {
    const savedMap = this.state.vehicles || {};
    for (const v of this.world.vehicles) {
      const spec = VEHICLE_SPECS[v.kind];
      const saved = savedMap[v.id];
      const def = this.vehicleDefaults.get(v.id);
      v.usesFuel = spec.usesFuel;
      v.maxFuel = spec.maxFuel;
      v.wheelRadius = spec.wheelRadius;
      v.colliderRadius = spec.colliderRadius;
      v.mass = spec.mass;
      v.buyPrice = spec.buyPrice;
      v.owned = saved ? saved.owned : spec.buyPrice === 0;
      v.fuel = saved ? Math.max(0, Math.min(spec.maxFuel, saved.fuel)) : spec.maxFuel;
      v.condition = saved ? Math.max(5, Math.min(100, saved.condition)) : 100;
      v.color = saved?.color ?? def?.color ?? v.color;
      v.speed = 0;
      v.upgrades = saved?.upgrades
        ? { engine: saved.upgrades.engine || 0, brakes: saved.upgrades.brakes || 0, tank: saved.upgrades.tank || 0, body: saved.upgrades.body || 0 }
        : { engine: 0, brakes: 0, tank: 0, body: 0 };
      if (saved && saved.x !== undefined && saved.z !== undefined) {
        v.x = saved.x;
        v.z = saved.z;
        v.yaw = saved.yaw ?? v.yaw;
      } else if (def) {
        v.x = def.x;
        v.z = def.z;
        v.yaw = def.yaw;
      }
      const vm = this.village.vehicleMeshes.get(v.id);
      if (vm) {
        vm.position.set(v.x, 0, v.z);
        vm.rotation.y = v.yaw;
      }
      this.vehicleHandles.get(v.id)?.setPaint(v.color);
    }
  }

  private exportVehiclesToSave(): Record<string, VehicleSaveEntry> {
    const out: Record<string, VehicleSaveEntry> = {};
    for (const v of this.world.vehicles) {
      out[v.id] = {
        owned: v.owned ?? true,
        color: v.color,
        fuel: Math.round((v.fuel ?? 100) * 10) / 10,
        condition: Math.round((v.condition ?? 100) * 10) / 10,
        x: Math.round(v.x * 100) / 100,
        z: Math.round(v.z * 100) / 100,
        yaw: Math.round(v.yaw * 1000) / 1000,
        upgrades: { ...(v.upgrades ?? { engine: 0, brakes: 0, tank: 0, body: 0 }) },
      };
    }
    return out;
  }

  public getGarageVehicles(): VehicleHudItem[] {
    return this.world.vehicles.map((v) => {
      const spec = VEHICLE_SPECS[v.kind];
      const upg = v.upgrades ?? { engine: 0, brakes: 0, tank: 0, body: 0 };
      return {
        id: v.id,
        kind: v.kind,
        name: v.name,
        hindiType: spec.hindiType,
        plate: v.plate,
        owned: v.owned ?? spec.buyPrice === 0,
        buyPrice: spec.buyPrice,
        color: v.color,
        usesFuel: v.usesFuel ?? spec.usesFuel,
        fuel: Math.round(v.fuel ?? spec.maxFuel),
        maxFuel: v.maxFuel ?? spec.maxFuel,
        condition: Math.round(v.condition ?? 100),
        maxSpeedKmh: Math.round(v.maxSpeed * (1 + upg.engine * 0.12) * 3.1),
        upgrades: { ...upg },
        isActive: this.player.activeVehicle?.id === v.id,
        distM: Math.round(Math.hypot(v.x - this.player.x, v.z - this.player.z)),
      };
    });
  }

  public buyVehicle(id: string): void {
    const v = this.world.vehicles.find((x) => x.id === id);
    if (!v || v.owned) return;
    const price = v.buyPrice ?? VEHICLE_SPECS[v.kind].buyPrice;
    if (!this.economy.spend(this.state, price, `${v.name} kharidi`, 'vehicle', this.formatTime(this.state.timeOfDay))) {
      this.showToast(`₹${price} chahiye ${v.name} kharidne ke liye!`, 'warn');
      return;
    }
    v.owned = true;
    v.fuel = v.maxFuel ?? 100;
    v.condition = 100;
    this.audio.playCollectChime();
    this.gainXp(60);
    this.showToast(`Badhai ho! ${v.name} (${v.plate}) ab aapki hai!`, 'good');
    this.persist();
    this.emitHud();
  }

  public summonAndDriveVehicle(id: string): void {
    const v = this.world.vehicles.find((x) => x.id === id);
    if (!v) return;
    if (!v.owned) {
      this.showToast(`Pehle ${v.name} kharido (₹${v.buyPrice ?? 0})!`, 'warn');
      return;
    }
    if (this.interiors.isInside()) this.exitTemplateInterior();
    const safe = this.player.findSafeExitPos(
      { ...v, x: this.player.x, z: this.player.z, yaw: this.player.yaw },
      this.world,
      this.state.doorOpen,
    );
    v.x = safe.x;
    v.z = safe.z;
    v.yaw = this.player.yaw;
    v.speed = 0;
    const vm = this.village.vehicleMeshes.get(v.id);
    if (vm) {
      vm.position.set(v.x, 0, v.z);
      vm.rotation.y = v.yaw;
    }
    this.player.activeVehicle = v;
    this.player.x = v.x;
    this.player.z = v.z;
    this.player.blocking = false;
    this.shopMode = null;
    this.audio.playHorn(v.kind);
    this.showToast(`${v.name} ready! Drive safely.`, 'good');
    this.checkMissionEvent('drive_vehicle');
    this.persist();
    this.emitHud();
  }

  public paintVehicle(id: string, hex: number): void {
    const v = this.world.vehicles.find((x) => x.id === id);
    if (!v || !v.owned) return;
    const paintName = VEHICLE_PAINTS.find((p) => p.hex === hex)?.label ?? 'Naya Rang';
    if (!this.economy.spend(this.state, 25, `${v.name} paint (${paintName})`, 'vehicle', this.formatTime(this.state.timeOfDay))) {
      this.showToast('Paint ke liye ₹25 chahiye!', 'warn');
      return;
    }
    v.color = hex;
    this.vehicleHandles.get(v.id)?.setPaint(hex);
    this.audio.playActionPop();
    this.showToast(`${v.name} ka rang badla: ${paintName}!`, 'good');
    this.persist();
    this.emitHud();
  }

  public upgradeVehicle(id: string, stat: keyof VehicleUpgrades): void {
    const v = this.world.vehicles.find((x) => x.id === id);
    if (!v || !v.owned) return;
    if (!v.upgrades) v.upgrades = { engine: 0, brakes: 0, tank: 0, body: 0 };
    const curLvl = v.upgrades[stat] || 0;
    if (curLvl >= 3) {
      this.showToast('Max upgrade (Level 3) ho chuka hai!', 'info');
      return;
    }
    const cost = VEHICLE_UPGRADE_COSTS[curLvl] ?? 200;
    if (!this.economy.spend(this.state, cost, `${v.name} ${stat} L${curLvl + 1}`, 'vehicle', this.formatTime(this.state.timeOfDay))) {
      this.showToast(`Upgrade ke liye ₹${cost} chahiye!`, 'warn');
      return;
    }
    v.upgrades[stat] = curLvl + 1;
    this.audio.playRepair();
    this.gainXp(25);
    this.showToast(`${v.name}: ${stat.toUpperCase()} Level ${curLvl + 1} upgraded!`, 'good');
    this.persist();
    this.emitHud();
  }

  public refuelVehicle(id: string, full: boolean): void {
    const v = this.world.vehicles.find((x) => x.id === id);
    if (!v || !v.owned) return;
    const spec = VEHICLE_SPECS[v.kind];
    if (!spec.usesFuel) {
      this.showToast('Hero Cycle ko petrol nahi chahiye!', 'info');
      return;
    }
    const maxF = v.maxFuel ?? spec.maxFuel;
    const curF = v.fuel ?? maxF;
    if (curF >= maxF - 1) {
      this.showToast(`${v.name} ki tanki pehle se full hai!`, 'info');
      return;
    }
    const addAmt = full ? maxF - curF : Math.min(35, maxF - curF);
    const cost = full ? Math.max(20, Math.round(addAmt * 0.9)) : 40;
    if (!this.economy.spend(this.state, cost, full ? `${v.name} full tank` : `${v.name} jerrycan`, 'vehicle', this.formatTime(this.state.timeOfDay))) {
      this.showToast(`Fuel ke liye ₹${cost} chahiye!`, 'warn');
      return;
    }
    v.fuel = Math.min(maxF, curF + addAmt);
    this.audio.playRefuel();
    this.showToast(`${v.name} fuel: ${Math.round(v.fuel)}% (-₹${cost})`, 'good');
    this.persist();
    this.emitHud();
  }

  public repairVehicle(id: string): void {
    const v = this.world.vehicles.find((x) => x.id === id);
    if (!v || !v.owned) return;
    const curC = v.condition ?? 100;
    if (curC >= 99) {
      this.showToast(`${v.name} bilkul fit hai (100%)!`, 'info');
      return;
    }
    const cost = Math.max(20, Math.round((100 - curC) * 0.7));
    if (!this.economy.spend(this.state, cost, `${v.name} repair`, 'vehicle', this.formatTime(this.state.timeOfDay))) {
      this.showToast(`Repair ke liye ₹${cost} chahiye!`, 'warn');
      return;
    }
    v.condition = 100;
    this.audio.playRepair();
    this.showToast(`${v.name} mechanic repair done (100% Fit, -₹${cost})!`, 'good');
    this.persist();
    this.emitHud();
  }

  public petrolShiftJob(): void {
    this.shopMode = null;
    this.runBusy('Bhagwati Petroleum (NH Link) delivery shift...', 2.2, () => {
      const wage = this.state.ageYears < 16 ? 50 : 95;
      this.economy.credit(this.state, wage, 'Bhagwati Petroleum shift', 'shop', this.formatTime(this.state.timeOfDay));
      this.gainXp(22);
      this.state.stats.energy -= 18;
      this.audio.playCoin();
      this.clampStats();
      this.showToast(`Kamai ho gayi! +₹${wage} (Bhagwati Petroleum)`, 'good');
      this.persist();
    });
  }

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
      const safe = this.player.findSafeExitPos(v, this.world, this.state.doorOpen);
      this.player.x = safe.x;
      this.player.z = safe.z;
      this.player.activeVehicle = null;
      this.audio.updateEngine(null, 0);
      this.showToast(`${v.name} se utar gaye.`, 'info');
      this.persist();
      this.emitHud();
      return;
    }
    const v = this.findNearestVehicle(5.2);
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
        this.showToast('Kisi gaadi ke paas jao ya Garage (G) kholo!', 'info');
      }
      return;
    }
    if (!v.owned) {
      this.shopMode = 'garage';
      this.showToast(`${v.name} kharidne ke liye Garage khula (₹${v.buyPrice ?? 0})!`, 'info');
      this.emitHud();
      return;
    }
    this.player.activeVehicle = v;
    this.player.blocking = false;
    this.player.x = v.x;
    this.player.z = v.z;
    this.audio.playHorn(v.kind);
    this.haptic();
    const fPct = Math.round(v.fuel ?? 100);
    const msg =
      v.usesFuel && fPct <= 10
        ? `${v.name} start — Fuel LOW (${fPct}%)! Petrol pump jao.`
        : `${v.name} (${v.plate}) start!`;
    this.showToast(msg, v.usesFuel && fPct <= 10 ? 'warn' : 'good');
    this.checkMissionEvent('drive_vehicle');
    this.emitHud();
  }

  public ringBell(): void {
    this.audio.unlock();
    if (this.player.activeVehicle) {
      const v = this.player.activeVehicle;
      this.audio.playHorn(v.kind);
      const moved = this.npcs.scatterNPCsOnHorn(v.x, v.z, 10.5);
      this.animals.scatterFromHorn(v.x, v.z, 12.5);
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
    const clean = text.trim();
    if (!clean) return;
    // Deduplicate against currently displayed or already queued capsule message
    if (this.toast && this.toast.text === clean) return;
    if (this.toastQueue.some((q) => q.text === clean)) return;
    if (!this.toast) {
      this.toast = { id: ++this.toastSeq, text: clean, tone, timer: 2.8 };
      return;
    }
    if (this.toastQueue.length >= 4) this.toastQueue.shift();
    this.toastQueue.push({ id: ++this.toastSeq, text: clean, tone });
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
      const text = this.npcs.talkTo(npc, this.state.timeOfDay, this.state.weather);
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
        this.shopMode = 'petrol';
        this.emitHud();
        break;
      case 'cow':
        this.interactAnimal('cow_0', 'milk');
        break;
      case 'upgrade_home':
        this.upgradeHouse();
        break;
      case 'enter_house': {
        const h = this.world.houses.find((hh) => hh.id === act.interiorId);
        if (!h) break;
        const spawn = this.interiors.enter({
          id: h.id,
          title: `${h.ownerName} ka Ghar`,
          kind: 'house',
          ownerName: h.ownerName,
          returnX: this.player.x,
          returnZ: this.player.z,
          returnYaw: this.player.yaw,
        });
        this.player.activeVehicle = null;
        this.player.templateBounds = { originY: this.interiors.getOriginY(), halfW: 4.6, halfD: 3.8 };
        this.player.x = spawn.spawnX;
        this.player.y = this.interiors.getOriginY();
        this.player.z = spawn.spawnZ;
        this.player.yaw = spawn.spawnYaw;
        this.player.camYaw = Math.PI;
        this.player.snapCamera();
        this.audio.playDoorCreak(true);
        this.showToast(`${h.ownerName} ke ghar mein swagat hai!`, 'info');
        this.checkMissionEvent('enter_interior');
        this.emitHud();
        break;
      }
      case 'enter_shop': {
        this.player.activeVehicle = null;
        const spawn = this.interiors.enter({
          id: act.interiorId || 'shop_kirana',
          title: act.label,
          kind: 'shop',
          shopKind: act.shopKind ?? 'kirana',
          ownerName: act.shopKind === 'chai' ? 'Chaiwale Bhaiya' : act.shopKind === 'dukan_manage' ? this.state.playerName : 'Kirana Sethji',
          returnX: this.player.x,
          returnZ: this.player.z,
          returnYaw: this.player.yaw,
        });
        this.player.templateBounds = { originY: this.interiors.getOriginY(), halfW: 4.6, halfD: 3.8 };
        this.player.x = spawn.spawnX;
        this.player.y = this.interiors.getOriginY();
        this.player.z = spawn.spawnZ;
        this.player.yaw = spawn.spawnYaw;
        this.player.camYaw = Math.PI;
        this.player.snapCamera();
        this.audio.playDoorCreak(true);
        this.showToast(`${act.label}: Counter par jakar baat ya kharidari karo!`, 'info');
        this.checkMissionEvent('enter_interior');
        this.emitHud();
        break;
      }
      case 'interior_exit':
        this.exitTemplateInterior();
        break;
      case 'interior_bed':
        this.runBusy('Charpai par aaram kar rahe hain...', 1.5, () => {
          this.state.stats.energy = Math.min(100, this.state.stats.energy + 36);
          this.state.stats.health = Math.min(100, this.state.stats.health + 14);
          this.state.stats.happiness = Math.min(100, this.state.stats.happiness + 10);
          this.clampStats();
          this.showToast('Bahut achhi neend/aaram mila! (+Energy)', 'good');
        });
        break;
      case 'interior_chair':
        this.runBusy('Kursi par baith kar gupshup...', 1.2, () => {
          this.state.stats.energy = Math.min(100, this.state.stats.energy + 18);
          this.state.stats.happiness = Math.min(100, this.state.stats.happiness + 16);
          this.clampStats();
          this.showToast('Baith kar thodi thakaan utri!', 'good');
        });
        break;
      case 'interior_kitchen':
        this.runBusy('Rasoi se ghar ka khana aur paani...', 1.4, () => {
          this.state.stats.hunger = Math.min(100, this.state.stats.hunger + 35);
          this.state.stats.thirst = Math.min(100, this.state.stats.thirst + 38);
          this.state.stats.happiness = Math.min(100, this.state.stats.happiness + 12);
          this.clampStats();
          this.audio.playActionPop();
          this.showToast('Garam dal-roti aur thanda paani mila!', 'good');
        });
        break;
      case 'interior_shopkeeper':
        this.shopMode = act.shopKind ?? 'kirana';
        this.emitHud();
        break;
    }
  }

  public exitTemplateInterior(): void {
    const prev = this.interiors.exit();
    if (!prev) return;
    this.player.templateBounds = null;
    this.player.x = prev.returnX;
    this.player.y = 0;
    this.player.z = prev.returnZ;
    this.player.yaw = prev.returnYaw;
    this.player.snapCamera();
    this.audio.playDoorCreak(false);
    this.showToast('Khalilpura gaon mein wapas aa gaye!', 'info');
    this.emitHud();
  }

  public interactAnimal(animalId: string, action: AnimalCareAction): void {
    this.audio.unlock();
    const res = this.animals.performCare(animalId, action, this.state.day, this.state.timeOfDay);
    if (!res.ok) {
      this.showToast(res.message, res.tone);
      this.emitHud();
      return;
    }
    if (res.milkGain) this.state.inventory.milk += res.milkGain;
    if (res.eggGain) this.state.inventory.eggs = (this.state.inventory.eggs ?? 0) + res.eggGain;
    if (res.rupeesGain) this.economy.credit(this.state, res.rupeesGain, `${action === 'milk' ? 'Doodh' : 'Ande'} bikri`, 'animal', this.formatTime(this.state.timeOfDay));
    if (res.xpGain) this.gainXp(res.xpGain);
    if (res.karmaGain) this.state.karma += res.karmaGain;
    if (res.happinessGain) this.state.stats.happiness = Math.min(100, this.state.stats.happiness + res.happinessGain);
    if (action === 'water') this.audio.playWaterSplash();
    else if (action === 'milk' || action === 'egg') this.audio.playCollectChime();
    else if (res.rupeesGain) this.audio.playCoin();
    else this.audio.playActionPop();
    const ent = this.animals.animals.find((a) => a.id === animalId);
    if (ent) {
      this.audio.playAnimalSound(ent.species, 2.0);
      this.addPopup(
        action === 'milk' ? '+2 Milk' : action === 'egg' ? `+${res.eggGain} Anda` : action === 'water' ? '+Paani' : action === 'pet' ? '+Pyar' : '+Chara',
        res.rupeesGain ? '#facc15' : '#86efac',
        ent.x,
        ent.species === 'cow' || ent.species === 'buffalo' ? 2.1 : 1.1,
        ent.z,
      );
    }
    this.clampStats();
    this.showToast(res.message, res.tone);
    this.checkMissionEvent('animal_care');
    this.persist();
    this.emitHud();
  }

  public sellInventoryItem(itemKey: keyof typeof SELL_PRICES): void {
    const qty = itemKey === 'eggs' ? (this.state.inventory.eggs ?? 0) : this.state.inventory[itemKey];
    if (qty <= 0) {
      this.showToast(`Bechne ke liye ${SELL_PRICES[itemKey].label} nahi hai!`, 'warn');
      return;
    }
    const price = SELL_PRICES[itemKey].price;
    if (itemKey === 'eggs') this.state.inventory.eggs = qty - 1;
    else this.state.inventory[itemKey] = qty - 1;
    this.economy.credit(this.state, price, `Becha: ${SELL_PRICES[itemKey].label}`, 'shop', this.formatTime(this.state.timeOfDay));
    this.gainXp(10);
    this.audio.playCoin();
    this.showToast(`${SELL_PRICES[itemKey].label} becha! +₹${price}`, 'good');
    this.persist();
    this.emitHud();
  }

  public useInventoryItem(itemKey: 'litti' | 'sattu' | 'milk' | 'eggs'): void {
    const qty = itemKey === 'eggs' ? (this.state.inventory.eggs ?? 0) : this.state.inventory[itemKey];
    if (qty <= 0) {
      this.showToast('Ye cheez bag mein nahi hai!', 'warn');
      return;
    }
    if (itemKey === 'eggs') {
      this.state.inventory.eggs = qty - 1;
      this.state.stats.hunger += 28;
      this.state.stats.health += 10;
      this.state.stats.energy += 18;
    } else if (itemKey === 'milk') {
      this.state.inventory.milk--;
      this.state.stats.thirst += 28;
      this.state.stats.health += 14;
      this.state.stats.energy += 20;
    } else if (itemKey === 'litti') {
      this.state.inventory.litti--;
      this.state.stats.hunger += 48;
      this.state.stats.happiness += 18;
    } else {
      this.state.inventory.sattu--;
      this.state.stats.hunger += 26;
      this.state.stats.thirst += 42;
    }
    this.clampStats();
    this.audio.playActionPop();
    this.showToast(`Swadisht ${itemKey}! Sehat aur energy badh gayi.`, 'good');
    this.persist();
    this.emitHud();
  }

  public selectOutfit(outfitId: string): void {
    const def = WARDROBE_OUTFITS.find((o) => o.id === outfitId);
    if (!def) return;
    const outfit = (this.state.outfit ??= { outfitId: 'default_stage', hairId: 'black', ownedOutfits: ['default_stage', 'school_blue'] });
    if (!outfit.ownedOutfits.includes(outfitId) && def.cost > 0) {
      if (!this.economy.spend(this.state, def.cost, `Wardrobe: ${def.label}`, 'wardrobe', this.formatTime(this.state.timeOfDay))) {
        this.showToast(`Is poshak ke liye ₹${def.cost} chahiye!`, 'warn');
        return;
      }
      outfit.ownedOutfits.push(outfitId);
      this.audio.playCoin();
    } else {
      this.audio.playActionPop();
    }
    outfit.outfitId = outfitId;
    this.applySavedOutfit();
    this.showToast(`Nayi poshak pehni: ${def.label}!`, 'good');
    this.persist();
    this.emitHud();
  }

  public selectHair(hairId: string): void {
    const def = HAIR_COLORS.find((h) => h.id === hairId);
    if (!def) return;
    const outfit = (this.state.outfit ??= { outfitId: 'default_stage', hairId: 'black', ownedOutfits: ['default_stage', 'school_blue'] });
    outfit.hairId = hairId;
    this.applySavedOutfit();
    this.audio.playActionPop();
    this.showToast(`Baal ka rang badla: ${def.label}`, 'good');
    this.persist();
    this.emitHud();
  }

  public startVillageEvent(id: VillageEventId): void {
    const def = this.events.start(id);
    if (!def) return;
    this.economy.credit(this.state, def.rewardRs, `Utsav: ${def.title}`, 'event', this.formatTime(this.state.timeOfDay));
    this.state.karma += def.karmaGain;
    this.state.stats.happiness = Math.min(100, this.state.stats.happiness + def.happyGain);
    this.audio.playTempleBell();
    this.setWaypoint(def.x, def.z, def.title, true);
    this.addMemory(`${def.title} shuru hua!`);
    this.showToast(`${def.title} shuru! +₹${def.rewardRs}, +${def.karmaGain} Karma`, 'good');
    this.shopMode = null;
    this.persist();
    this.emitHud();
  }

  public enterShopInterior(shopKind: 'kirana' | 'chai' | 'dukan_manage'): void {
    this.audio.unlock();
    this.shopMode = null;
    this.player.activeVehicle = null;
    const title = shopKind === 'chai' ? 'Chai Stall (Andar)' : shopKind === 'dukan_manage' ? 'Apni Dukan (Andar)' : 'Kisan Kirana (Andar)';
    const ownerName = shopKind === 'chai' ? 'Chaiwale Bhaiya' : shopKind === 'dukan_manage' ? this.state.playerName : 'Kirana Sethji';
    const spawn = this.interiors.enter({
      id: `shop_${shopKind}`,
      title,
      kind: 'shop',
      shopKind,
      ownerName,
      returnX: this.player.x,
      returnZ: this.player.z,
      returnYaw: this.player.yaw,
    });
    this.player.templateBounds = { originY: this.interiors.getOriginY(), halfW: 4.6, halfD: 3.8 };
    this.player.x = spawn.spawnX;
    this.player.y = this.interiors.getOriginY();
    this.player.z = spawn.spawnZ;
    this.player.yaw = spawn.spawnYaw;
    this.player.camYaw = Math.PI;
    this.player.snapCamera();
    this.audio.playDoorCreak(true);
    this.showToast(`${title}: Counter par jakar baat ya kharidari karo!`, 'info');
    this.checkMissionEvent('enter_interior');
    this.emitHud();
  }

  public stopVillageEvent(): void {
    const cur = this.events.getActive();
    this.events.stop();
    if (cur && this.waypoint && this.waypoint.label === cur.title) {
      this.clearWaypoint();
    }
    this.showToast('Gaon ka utsav samapt kiya gaya.', 'info');
    this.emitHud();
  }

  public familyAction(kind: 'talk' | 'eat' | 'rest'): void {
    const member = this.state.married ? this.state.spouseName : 'Maa & Baba';
    if (kind === 'talk') {
      this.state.stats.happiness = Math.min(100, this.state.stats.happiness + 18);
      this.state.karma += 5;
      this.audio.playActionPop();
      this.showToast(`${member}: "Khush raho aur apna khayal rakho!" (+Khushi)`, 'good');
      this.checkMissionEvent('talk_npc');
    } else if (kind === 'eat') {
      this.state.stats.hunger = Math.min(100, this.state.stats.hunger + 42);
      this.state.stats.thirst = Math.min(100, this.state.stats.thirst + 32);
      this.state.stats.happiness = Math.min(100, this.state.stats.happiness + 20);
      this.clampStats();
      this.showToast(`${member} ke saath garam dal-chawal khaya!`, 'good');
    } else {
      this.state.stats.energy = Math.min(100, this.state.stats.energy + 35);
      this.state.stats.health = Math.min(100, this.state.stats.health + 12);
      this.clampStats();
      this.showToast('Parivar ke saath ghar par aaram kiya!', 'good');
    }
    this.persist();
    this.emitHud();
  }

  private upgradeHouse(): void {
    if (this.state.houseLevel >= 3) {
      this.showToast('Aapka ghar pehle se hi Shandar 2-Story Solar Villa hai!', 'good');
      return;
    }
    const cost = this.state.houseLevel === 1 ? 450 : 1200;
    if (!this.economy.spend(this.state, cost, `Ghar Upgrade L${this.state.houseLevel + 1}`, 'home', this.formatTime(this.state.timeOfDay))) {
      this.showToast(`Ghar Upgrade ke liye ₹${cost} chahiye (abhi ₹${this.state.rupees}).`, 'warn');
      return;
    }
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
    if (!this.economy.spend(this.state, item.price, `Chai Stall: ${item.name}`, 'shop', this.formatTime(this.state.timeOfDay))) {
      this.showToast(`₹${item.price} chahiye!`, 'warn');
      return;
    }
    this.state.stats.hunger += item.hunger;
    this.state.stats.thirst += item.thirst;
    this.state.stats.energy += item.energy;
    this.state.stats.happiness += item.happy;
    this.state.stats.stamina = 100;
    this.clampStats();
    this.audio.playCoin();
    this.showToast(`${item.name} liya! Ekdum swadisht!`, 'good');
    this.checkMissionEvent('chai_buy');
    this.persist();
    this.emitHud();
  }

  public buyKiranaItem(itemId: string): void {
    const item = KIRANA_ITEMS.find((m) => m.id === itemId);
    if (!item) return;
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
    if (!this.economy.spend(this.state, item.price, `Kirana: ${item.name}`, 'shop', this.formatTime(this.state.timeOfDay))) {
      this.showToast(`₹${item.price} chahiye!`, 'warn');
      return;
    }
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
    this.checkMissionEvent('kirana_buy');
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
    if (!this.economy.spend(this.state, 50, 'Apni Dukan restock', 'dukan', this.formatTime(this.state.timeOfDay))) {
      this.showToast('Restock ke liye ₹50 chahiye.', 'warn');
      return;
    }
    this.state.dukanStock += 8;
    this.audio.playCoin();
    this.showToast('Dukan mein +8 stock aa gaya!', 'good');
    this.persist();
    this.emitHud();
  }

  public serveOneCustomer(): void {
    if (this.state.dukanStock <= 0) {
      this.showToast('Stock khatam! Restock karo.', 'warn');
      return;
    }
    this.state.dukanStock--;
    const earn = 35 + Math.floor(Math.random() * 25);
    this.economy.credit(this.state, earn, 'Apni Dukan bikri', 'dukan', this.formatTime(this.state.timeOfDay));
    this.state.dukanEarned += earn;
    this.gainXp(18);
    this.audio.playCoin();
    this.showToast(`Grahak ko samaan becha! +₹${earn}`, 'good');
    this.checkMissionEvent('dukan_sell');
    this.persist();
    this.emitHud();
  }

  public proposeShaadi(): void {
    if (this.state.ageYears < 20) {
      this.showToast('Shaadi ke liye age 20+ honi chahiye!', 'warn');
      return;
    }
    if (this.state.married) {
      if (this.state.childrenCount < 4 && this.economy.spend(this.state, 150, 'Parivar kharcha', 'home', this.formatTime(this.state.timeOfDay))) {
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
    if (!this.economy.spend(this.state, 300, 'Shaadi utsav', 'event', this.formatTime(this.state.timeOfDay))) {
      this.showToast('Shaadi ke liye ₹300 chahiye!', 'warn');
      return;
    }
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
        this.state.inventory[plot.crop] += 2;
        this.economy.credit(this.state, Math.round(meta.sellPrice * 0.5), `Fasal bonus: ${meta.label}`, 'farm', this.formatTime(this.state.timeOfDay));
        this.state.totalHarvests++;
        this.gainXp(35);
        this.audio.playCollectChime();
        this.showToast(`Fasal kaat li! +2 ${meta.label} bag mein (Kirana pe becho!)`, 'good');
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
    if (this.state.inventory.seeds <= 0) {
      if (!this.economy.spend(this.state, meta.seedCost, `Beej: ${meta.label}`, 'farm', this.formatTime(this.state.timeOfDay))) {
        this.showToast(`₹${meta.seedCost} ya Beej pack chahiye!`, 'warn');
        return;
      }
    } else {
      this.state.inventory.seeds--;
    }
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
    this.ensureDailyMissions();
    const oldStage = getLifeStage(this.state.ageYears);
    this.state.ageYears = Math.min(82, this.state.ageYears + 1);
    const newStage = getLifeStage(this.state.ageYears);
    if (oldStage !== newStage) {
      this.addMemory(`Naya daur: ${LIFE_STAGE_META[newStage].label}!`);
      this.showToast(`Zindagi ka naya daur: ${LIFE_STAGE_META[newStage].label}!`, 'good');
    }
    // Weather-dependent crop growth!
    const w = this.state.weather;
    for (const p of this.world.plots) {
      if (p.owner !== 'player') continue;
      if (p.stage === 'sown' || p.stage === 'growing') {
        const gain =
          w === 'barish' ? 0.65 :
          w === 'kohra' ? (p.watered ? 0.50 : 0.35) :
          w === 'aandhi' ? (p.watered ? 0.38 : 0.14) :
          p.watered ? 0.52 : 0.22;
        p.growth = Math.min(1, p.growth + gain);
        p.stage = p.growth >= 1 ? 'ready' : 'growing';
        p.watered = w === 'barish';
      }
    }
    if (this.state.hasCow) {
      this.economy.credit(this.state, 20, 'Ghar ki Gaay (Daily)', 'animal', '06:12');
    }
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
    const list = this.interiors.isInside() ? this.interiors.getInteractables() : this.world.interactables;
    let best: InteractableDef | null = null;
    let bestD = Infinity;
    for (const act of list) {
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
    this.state.animals = this.animals.exportSave();
    this.state.vehicles = this.exportVehiclesToSave();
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
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.postFx?.resize(w, h, this.renderer.getPixelRatio());
  };

  private shadowAccum = 0;

  private syncEnvAndPostParams(): { rainAmt: number; nightAmt: number } {
    const sunDir = this.skyUniforms?.uSunDir?.value as THREE.Vector3 | undefined;
    if (sunDir) {
      this.village.sssSunDirUniform.value.copy(sunDir).normalize();
      PLAYER_SSS_SUN_DIR.value.copy(sunDir).normalize();
    }
    const fog = this.scene.fog as THREE.FogExp2 | null;
    if (fog && this.village.volFogUniforms) {
      this.village.volFogUniforms.uVolFogColor.value.copy(fog.color);
      this.village.volFogUniforms.uVolFogDensity.value =
        this.state.weather === 'kohra' ? 0.011 : this.state.weather === 'aandhi' ? 0.0085 : this.state.weather === 'barish' ? 0.0058 : 0.0018;
      this.village.volFogUniforms.uVolFogHeight.value =
        this.state.weather === 'kohra' ? 18.0 : this.state.weather === 'barish' ? 14.0 : 9.5;
    }
    const t = this.state.timeOfDay;
    const nightAmt = t >= 19.3 || t < 5.2 ? 1.0 : t >= 17.5 ? (t - 17.5) / 1.8 : t < 6.5 ? (6.5 - t) / 1.3 : 0.0;
    const rainAmt = this.state.weather === 'barish' ? 1.0 : this.state.weather === 'aandhi' ? 0.6 : 0.0;
    return { rainAmt, nightAmt };
  }

  private renderFrame(motionBlurAmount: number): void {
    const { rainAmt, nightAmt } = this.syncEnvAndPostParams();
    const g = GRAPHICS_PRESETS[this.settings.graphicsMode];
    const c = COLOR_PRESETS[this.settings.colorMode];
    this.postFx.render(this.scene, this.camera, {
      graphicsMode: this.settings.graphicsMode,
      colorMode: this.settings.colorMode,
      rainAmount: rainAmt,
      nightAmount: nightAmt,
      lightningFlash: this.weatherSys.getLightningFlash(),
      motionBlurAmount,
      timeSec: this.elapsed,
      exposureBoost: g.exposureBoost * c.exposure,
    });
  }

  private loop = (ts: number): void => {
    this.rafId = requestAnimationFrame(this.loop);

    // FPS Mode frame-pacing limiter (Battery 24 .. Max Smooth 144)
    // ultra_120 / ultra_144 run directly on native hardware VSync with ZERO skipped frames!
    const targetFps = FPS_PRESETS[this.settings.fpsMode].cap;
    if (this.started && targetFps < 120) {
      const interval = 1000 / targetFps;
      if (ts - this.lastRenderTs < interval * 0.78) {
        return;
      }
    }
    this.lastRenderTs = ts;

    const rawDt = (ts - this.lastTs) / 1000;
    this.lastTs = ts;
    const dt = Math.min(rawDt > 0 ? rawDt : 0.008, 0.05);
    this.elapsed += dt;

    // Live GPU wind uniforms (zero CPU cost!)
    this.village.foliageUniforms.uTime.value = this.elapsed;
    const windTarget =
      this.state.weather === 'aandhi'
        ? 3.2
        : this.state.weather === 'barish'
          ? 2.1
          : this.state.weather === 'badal'
            ? 1.25
            : this.state.weather === 'kohra'
              ? 0.55
              : 0.95;
    this.village.foliageUniforms.uWind.value = THREE.MathUtils.lerp(
      this.village.foliageUniforms.uWind.value,
      windTarget,
      Math.min(1, dt * 1.8),
    );

    // Throttled dynamic HDRI sky re-bake when time-of-day phase or weather shifts (~every 6s check)
    this.hdriAccum += dt;
    if (this.hdriAccum >= 6.0) {
      this.hdriAccum = 0;
      this.refreshHDRI(false);
    }

    // Smooth shadow-map refresh cadence (~9 Hz) gives locked 60 FPS headroom while keeping shadows crisp!
    this.shadowAccum += dt;
    if (this.shadowAccum >= 0.11) {
      this.shadowAccum = 0;
      this.renderer.shadowMap.needsUpdate = true;
    }

    this.fpsAccum += rawDt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    // Adaptive Dynamic Resolution Scaling (keeps high-refresh phones silky locked!)
    const drsRatio = this.perf.tick(
      rawDt,
      targetFps,
      GRAPHICS_PRESETS[this.settings.graphicsMode].pixelRatioCap,
      this.started,
    );
    if (drsRatio !== null && Math.abs(this.renderer.getPixelRatio() - drsRatio) >= 0.05) {
      this.renderer.setPixelRatio(drsRatio);
      this.renderer.setSize(window.innerWidth, window.innerHeight, false);
      this.postFx?.resize(window.innerWidth, window.innerHeight, drsRatio);
    }

    if (!this.started) {
      const a = this.elapsed * 0.14;
      this.camera.position.set(Math.cos(a) * 52, 18, Math.sin(a) * 52);
      this.camera.lookAt(8, 3, -6);
      this.npcs.update(
        dt, this.elapsed, this.state.timeOfDay, this.state.weather,
        0, 0, this.camera.position.x, this.camera.position.z, this.world.collidersBox,
      );
      this.animals.update(
        dt, this.elapsed, this.state.day, this.state.timeOfDay, this.state.weather,
        this.camera.position.x, this.camera.position.z, false,
        this.npcs.npcs, this.world.vehicles,
        () => {},
      );
      this.traffic?.update(
        dt, this.camera.position.x, this.camera.position.z, false,
        this.npcs.npcs, this.state.timeOfDay > 18.0 || this.state.timeOfDay < 6.5,
      );
      this.v9Fx.update(dt, this.elapsed, this.state.timeOfDay, this.state.weather, 0, 0, this.settings.effectsQuality ?? 'high');
      this.weatherSys.update(
        dt, this.elapsed, this.state.timeOfDay, this.state.weather, 0, 0, this.scene,
        this.sunLight, this.hemiLight, this.skyUniforms, this.village.waterUniforms,
        this.village.windowGlowMat, this.village.nightLights, this.village.groundMat,
        this.village.roadMat, this.village.galiMat, this.village.flags, this.village.bulbGlowMat,
        this.getEffectiveSeason(),
      );
      this.village.updatePlots(this.world.plots, this.elapsed);
      this.renderFrame(0);
      return;
    }

    if (this.hitStopTimer > 0) {
      this.hitStopTimer -= dt;
      this.renderFrame(0.18);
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
      const isDarkOrStorm = this.state.timeOfDay > 17.5 || this.state.timeOfDay < 6.4 || this.state.weather === 'barish' || this.state.weather === 'kohra';
      this.village.vehicleMeshes.forEach((vm, id) => {
        const isDriven = this.player.activeVehicle?.id === id;
        const showBeam = isDriven ? activeLightOn : autoOn && this.state.timeOfDay > 18.5;
        const vh = this.vehicleHandles.get(id);
        if (vh) {
          vh.setLights(
            showBeam,
            isDriven && isHigh,
            isDarkOrStorm,
            isDriven && this.player.lastVehicleBraking,
            isDriven && this.player.lastVehicleReversing,
          );
          return;
        }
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
      } else if (this.torchOn) {
        const fx = Math.sin(this.player.yaw);
        const fz = Math.cos(this.player.yaw);
        this.vehSpotLight.position.set(this.player.x + fx * 0.6, this.player.y + 1.55, this.player.z + fz * 0.6);
        this.vehSpotLight.target.position.set(this.player.x + fx * 11, this.player.y + 0.1, this.player.z + fz * 11);
        this.vehSpotLight.target.updateMatrixWorld();
        this.vehSpotLight.intensity = 34;
        this.vehSpotLight.distance = 22;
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

      // Phase 7: Update AI Village Traffic strictly on existing roads with collision avoidance
      this.fuelEmptyToastCd = Math.max(0, this.fuelEmptyToastCd - dt);
      this.traffic.update(
        dt,
        this.player.x,
        this.player.z,
        !!this.player.activeVehicle,
        this.npcs.npcs,
        autoOn && this.state.timeOfDay > 18.0,
        (kind, volScale) => this.audio.playHorn(kind, volScale),
      );
      const trafficColliders = this.traffic.agents.map((a) => ({
        x: a.x,
        z: a.z,
        r: a.colliderRadius,
        yaw: a.yaw,
        kind: a.kind,
        name: a.name,
      }));

      // Player physics + exact seating + OBB vehicle collision + swim + stairs + crouch/prone!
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
            this.spawnImpactBurst(bx, 0.7, bz, kind === 'wall' ? 0xd6bfa2 : kind === 'vehicle' ? 0xf97316 : 0xfef08a, heavy ? 7 : 4);
            if (kind === 'wall') {
              this.impactRingLife = 0.7;
              this.village.impactRing.position.set(bx, 0.25, bz);
              this.addPopup('THUD!', '#fdba74', bx, 1.9, bz);
            } else if (kind === 'vehicle') {
              this.impactRingLife = 0.75;
              this.village.impactRing.position.set(bx, 0.25, bz);
              this.addPopup('TAKKAR!', '#fb923c', bx, 2.0, bz);
              this.showToast(`${name} se takkar! Side hokar chalo.`, 'warn');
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
        trafficColliders,
        this.vehicleHandles,
        this.state.weather === 'barish',
        (veh) => {
          if (this.fuelEmptyToastCd <= 0) {
            this.fuelEmptyToastCd = 6.0;
            this.audio.playEngineStall();
            this.showToast(`${veh.name} ka fuel khatam! Garage (G) se Jerrycan lo ya Bhagwati Petroleum jao!`, 'warn');
          }
        },
        this.settings.joySensitivity ?? 1.0,
        this.sprintLocked,
        this.settings.camDistance ?? 4.6,
        () => {
          this.audio.playSwimSplash();
          this.v9Fx.spawnSwimRipple(this.player.x, this.player.z);
          this.spawnImpactBurst(this.player.x, 0.12, this.player.z, 0xdbeafe, 4);
        },
      );

      // Tire dust, damaged engine smoke & Turbo Boost exhaust trail!
      if (this.player.activeVehicle && (Math.abs(this.player.activeVehicle.speed) > 3.0 || (this.player.activeVehicle.condition ?? 100) < 40)) {
        this.exhaustAccum += dt;
        const damaged = (this.player.activeVehicle.condition ?? 100) < 40;
        const rate = this.player.boosting ? 0.045 : damaged ? 0.18 : 0.14;
        if (this.exhaustAccum >= rate) {
          this.exhaustAccum = 0;
          const v = this.player.activeVehicle;
          const rearX = v.x - Math.sin(v.yaw) * 1.05;
          const rearZ = v.z - Math.cos(v.yaw) * 1.05;
          const col = this.player.boosting ? 0xf97316 : damaged ? 0x475569 : 0xc9b497;
          this.spawnImpactBurst(rearX, damaged ? 0.85 : 0.35, rearZ, col, this.player.boosting ? 2 : 1);
        }
      }

      this.currentSurface = this.world.getSurfaceAt(this.player.x, this.player.z, this.state.weather === 'barish');
      if (this.player.activeVehicle) {
        const av = this.player.activeVehicle;
        const hasFuel = !av.usesFuel || (av.fuel ?? 100) > 0.15;
        this.audio.updateEngine(hasFuel ? av.kind : null, av.speed / Math.max(1, av.maxSpeed));
      } else {
        this.audio.updateEngine(null, 0);
      }

      // Single Capsule FIFO Queue: show next message cleanly one after another (paused while storyCutIn/dialogue open!)
      if (!this.storyCutIn && !this.activeDialogue) {
        if (this.toast) {
          this.toast.timer -= dt;
          if (this.toast.timer <= 0) {
            this.toast = null;
          }
        }
        if (!this.toast && this.toastQueue.length > 0) {
          const next = this.toastQueue.shift()!;
          this.toast = { ...next, timer: this.toastQueue.length > 0 ? 2.2 : 2.8 };
        }
      }

      // Floating 3D popups lifetime
      this.floatingList = this.floatingList.filter((f) => {
        f.life -= dt;
        f.wy += dt * 1.3;
        return f.life > 0;
      });

      this.interiors.update(dt, this.elapsed);
      if (this.events.update(dt, this.elapsed)) {
        this.showToast('Gaon ka utsav samapt hua. Agli baar phir manayenge!', 'info');
      }
      const inAnyInterior = inHome || this.interiors.isInside();
      this.animals.update(
        dt, this.elapsed, this.state.day, this.state.timeOfDay, this.state.weather,
        this.player.x, this.player.z, inAnyInterior,
        this.npcs.npcs, this.world.vehicles,
        (species, dist) => this.audio.playAnimalSound(species, dist),
      );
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
        this.world.vehicles,
      );

      // Proximity Villager Voice Greetings (gaon suna-suna na lage!)
      this.greetGlobalCd = Math.max(0, this.greetGlobalCd - dt);
      this.greetCheckAccum += dt;
      if (
        this.greetCheckAccum >= 0.7 &&
        this.greetGlobalCd <= 0 &&
        !inAnyInterior &&
        !this.player.activeVehicle &&
        !this.player.isSwimming &&
        !this.activeDialogue &&
        !this.storyCutIn &&
        this.state.timeOfDay >= 6 &&
        this.state.timeOfDay < 21
      ) {
        this.greetCheckAccum = 0;
        let closestNpc: typeof this.npcs.npcs[number] | null = null;
        let bestD = 5.6;
        for (const n of this.npcs.npcs) {
          const prev = this.greetNpcCd.get(n.id) ?? -999;
          if (this.elapsed - prev < 36) continue;
          const d = Math.hypot(n.x - this.player.x, n.z - this.player.z);
          if (d < bestD) {
            bestD = d;
            closestNpc = n;
          }
        }
        if (closestNpc) {
          this.greetGlobalCd = 11 + Math.random() * 5;
          this.greetNpcCd.set(closestNpc.id, this.elapsed);
          const greetings =
            closestNpc.age < 15
              ? ['Arre bhaiya namaste!', 'Kheloge kya?', 'Pranam bhaiya!']
              : closestNpc.age >= 55
                ? ['Khush raho beta!', 'Ram Ram babua!', 'Aao baithe, kaise ho?']
                : closestNpc.role === 'shopkeeper'
                  ? ['Aaiye chai pee lo!', 'Taaza samosa bana hai!']
                  : ['Ram Ram bhai!', 'Namaste ji!', 'Kaise ho, sab theek?'];
          const line = greetings[Math.floor(Math.random() * greetings.length)];
          const shortName = closestNpc.name.split(' ')[0];
          if (this.state.speechEnabled && !this.state.muted) {
            this.audio.speak(line, closestNpc.gender);
          } else if (!this.state.muted) {
            this.audio.playVoicePhrase(closestNpc.gender, closestNpc.age, 3, 0.72);
          }
          this.showToast(`${shortName}: "${line}"`, 'info');
        }
      }

      this.weatherSys.update(
        dt, this.elapsed, this.state.timeOfDay, this.state.weather,
        this.player.x, this.player.z, this.scene,
        this.sunLight, this.hemiLight, this.skyUniforms, this.village.waterUniforms,
        this.village.windowGlowMat, this.village.nightLights, this.village.groundMat,
        this.village.roadMat, this.village.galiMat, this.village.flags, this.village.bulbGlowMat,
        this.getEffectiveSeason(),
        () => this.audio.playThunder(),
      );
      this.v9Fx.update(dt, this.elapsed, this.state.timeOfDay, this.state.weather, this.player.x, this.player.z, this.settings.effectsQuality ?? 'high');
      this.miniGames.update(dt);
      this.updateV9Gameplay(dt);
      this.village.updatePlots(this.world.plots, this.elapsed);
      this.lodTimer -= dt;
      if (this.lodTimer <= 0) {
        this.lodTimer = 0.25;
        const gm = this.settings.graphicsMode;
        const lodDist = gm === 'smooth' ? 68 : gm === 'balanced' ? 92 : gm === 'ultra' ? 118 : 148;
        this.village.updateLOD(this.player.x, this.player.z, lodDist, !inAnyInterior);
        if (this.village.pokharReflector) {
          const dp = Math.hypot(this.player.x - 96, this.player.z + 38);
          this.village.pokharReflector.visible = gm === 'ultra_extreme' && !inAnyInterior && dp < 105;
        }
      }
      this.audio.updateAmbience(this.state.timeOfDay, this.state.weather, this.elapsed, inAnyInterior, this.player.x, this.player.z);

      this.saveAccum += dt;
      if (this.saveAccum >= 15) {
        this.saveAccum = 0;
        this.persist();
      }
    }

    // Velocity-aware radial Motion Blur (fast camera whip + speeding vehicle/sprint!)
    const camYawDelta = Math.abs(Math.atan2(Math.sin(this.player.camYaw - this.lastCamYaw), Math.cos(this.player.camYaw - this.lastCamYaw)));
    this.lastCamYaw = this.player.camYaw;
    const turnBlur = Math.min(0.65, (camYawDelta / Math.max(dt, 0.008)) * 0.065);
    const vehSpd = Math.abs(this.player.activeVehicle?.speed || 0);
    const speedBlur = this.player.activeVehicle
      ? Math.min(0.8, Math.max(0, (vehSpd - 6) / 18) + (this.boostPressed ? 0.25 : 0))
      : this.sprinting || this.sprintLocked
        ? Math.min(0.24, Math.hypot(this.inputX, this.inputY) * 0.16)
        : 0;
    const motionBlurAmount = this.paused || this.photoMode ? 0 : Math.min(1, Math.max(turnBlur, speedBlur));
    this.renderFrame(motionBlurAmount);

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.12) {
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
      const p = SCRATCH.v3b.set(f.wx, f.wy, f.wz).project(this.camera);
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
            fuel: Math.round(this.player.activeVehicle.fuel ?? 100),
            maxFuel: this.player.activeVehicle.maxFuel ?? 100,
            usesFuel: this.player.activeVehicle.usesFuel ?? VEHICLE_SPECS[this.player.activeVehicle.kind].usesFuel,
            condition: Math.round(this.player.activeVehicle.condition ?? 100),
            gear: this.player.activeVehicle.speed < -0.25 ? 'R' : Math.abs(this.player.activeVehicle.speed) < 0.25 ? 'N' : 'D',
            reversing: this.player.activeVehicle.speed < -0.25,
          }
        : null,
      garageVehicles: this.getGarageVehicles(),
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
      currentArea: this.interiors.getActive()?.title ?? this.world.getAreaName(this.player.x, this.player.z),
      currentSurface: this.interiors.isInside() ? 'interior' : this.currentSurface,
      inTemplateInterior: this.interiors.isInside(),
      interiorTitle: this.interiors.getActive()?.title,
      stats: { ...this.state.stats },
      inventory: { ...this.state.inventory },
      nearbyInteract,
      nearbyNpc: this.interiors.isInside() ? null : nearbyNpc,
      nearbyAnimal: inInterior || this.interiors.isInside() ? null : this.animals.getNearbyAnimal(this.player.x, this.player.z, this.state.day, this.state.timeOfDay),
      nearbyBadmash: this.interiors.isInside() ? null : this.npcs.getNearestBadmash(this.player.x, this.player.z, 13),
      damageFlash: this.damageFlash,
      blocking: this.player.blocking,
      storyCutIn: this.storyCutIn
        ? { level: this.storyCutIn.level, title: this.storyCutIn.title, story: this.storyCutIn.story }
        : null,
      activeDistress: this.activeDistress ? { ...this.activeDistress } : null,
      activeEvent: this.events.getActive(),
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
      dailyMissions: this.state.dailyMissions ? this.state.dailyMissions.map((d) => ({ ...d })) : [],
      missionHistory: this.state.missionHistory ? [...this.state.missionHistory] : [],
      transactions: this.state.transactions ? [...this.state.transactions] : [],
      outfit: this.state.outfit ? { ...this.state.outfit, ownedOutfits: [...this.state.outfit.ownedOutfits] } : undefined,
      missionsDone: this.state.completedMissions.length,
      totalMissions: STORY_MISSIONS.length,
      timeSpeed: this.timeSpeed,
      autoWeather: this.state.autoWeather,
      muted: this.state.muted,
      speechEnabled: this.state.speechEnabled,
      fps: this.currentFps,
      stance: this.player.stance,
      isSwimming: this.player.isSwimming,
      sprintLocked: this.sprintLocked,
      trafficDots: this.traffic ? this.traffic.agents.map((a) => ({ x: a.x, z: a.z })) : [],
      collectibleDots: COLLECTIBLE_SPOTS.filter((c) => !this.state.v9?.collectedIds.includes(c.id)).map((c) => ({ x: c.x, z: c.z })),
      v9: this.state.v9
        ? {
            ...this.state.v9,
            skills: { ...this.state.v9.skills },
            fishInventory: { ...this.state.v9.fishInventory },
            collectedIds: [...this.state.v9.collectedIds],
            unlockedBadges: [...this.state.v9.unlockedBadges],
            empire: [...this.state.v9.empire],
          }
        : undefined,
      activeRace: this.activeRace
        ? (() => {
            const rc = ROUTE_CONTRACTS.find((r) => r.id === this.activeRace!.contractId);
            if (!rc) return null;
            const cp = rc.checkpoints[this.activeRace!.cpIdx];
            return {
              id: rc.id,
              kind: rc.kind,
              title: rc.title,
              cpIdx: this.activeRace!.cpIdx,
              cpTotal: rc.checkpoints.length,
              cpLabel: cp?.label || 'Finish',
              timeLeft: this.activeRace!.timeLeft,
            };
          })()
        : null,
      activeEncounter: this.activeEncounter ? { ...this.activeEncounter } : null,
      photoMode: this.photoMode,
      photoFilter: this.photoFilter,
      coolModeSuggested: this.perf.coolModeSuggested,
      drsScale: this.perf.drsMultiplier,
      torchOn: this.torchOn,
      cricket: { ...this.miniGames.cricket },
      fishing: { ...this.miniGames.fishing },
      akhara: { ...this.miniGames.akhara },
      hasSave: this.loadedExistingSave,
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

  private updateV9Gameplay(dt: number): void {
    if (!this.state.v9) this.state.v9 = createDefaultV9Progress();
    const v9 = this.state.v9;

    // 1. Pickup nearby hidden "Purani Yaadein" collectible shards (25 across existing map!)
    for (let i = 0; i < COLLECTIBLE_SPOTS.length; i++) {
      const sp = COLLECTIBLE_SPOTS[i];
      if (v9.collectedIds.includes(sp.id)) continue;
      if (Math.hypot(this.player.x - sp.x, this.player.z - sp.z) < 2.35) {
        v9.collectedIds.push(sp.id);
        this.v9Fx.syncCollectibles(v9.collectedIds);
        this.state.rupees += sp.rewardRs;
        this.gainXp(35);
        this.audio.playCoin();
        this.spawnImpactBurst(sp.x, 1.2, sp.z, 0xfacc15, 10);
        this.addPopup(`+₹${sp.rewardRs} YAAD!`, '#fde047', sp.x, 2.3, sp.z);
        this.showToast(`Mili: ${sp.label} (${v9.collectedIds.length}/25) +₹${sp.rewardRs}`, 'good');
        this.evaluateBadges();
        this.persist();
      }
    }

    // 3. Active Time-Trial Race / Delivery Contract checkpoint progression
    if (this.activeRace) {
      const rc = ROUTE_CONTRACTS.find((r) => r.id === this.activeRace!.contractId);
      if (rc) {
        this.activeRace.timeLeft -= dt;
        const cp = rc.checkpoints[this.activeRace.cpIdx];
        if (cp) {
          this.v9Fx.setCheckpoint(cp.x, cp.z, rc.kind === 'race' ? 0x38bdf8 : 0x4ade80);
          if (Math.hypot(this.player.x - cp.x, this.player.z - cp.z) < 7.2) {
            this.audio.playCoin();
            this.activeRace.cpIdx++;
            if (this.activeRace.cpIdx >= rc.checkpoints.length) {
              const bonus = Math.max(0, Math.round(this.activeRace.timeLeft * 2));
              const total = rc.rewardRs + bonus;
              const elapsedSec = Math.round(rc.timeLimitSec - this.activeRace.timeLeft);
              this.economy.credit(this.state, total, `${rc.title}`, 'mission', this.formatTime(this.state.timeOfDay));
              this.gainXp(90);
              if (rc.kind === 'race') {
                v9.racesWon++;
                if (v9.bestRaceSec === null || elapsedSec < v9.bestRaceSec) v9.bestRaceSec = elapsedSec;
              } else {
                v9.deliveriesDone++;
              }
              this.v9Fx.setCheckpoint(null, null);
              this.activeRace = null;
              this.clearWaypoint();
              this.v9Fx.spawnFestivalBurst(this.player.x, this.player.z, 0x38bdf8);
              this.showToast(`${rc.title} Poora! +₹${total} (${elapsedSec}s)`, 'good');
              this.evaluateBadges();
              this.persist();
            } else {
              const nxt = rc.checkpoints[this.activeRace.cpIdx];
              this.v9Fx.setCheckpoint(nxt.x, nxt.z, rc.kind === 'race' ? 0x38bdf8 : 0x4ade80);
              this.setWaypoint(nxt.x, nxt.z, nxt.label, true);
              this.showToast(`Checkpoint! Agla: ${nxt.label}`, 'info');
            }
          }
        }
        if (this.activeRace && this.activeRace.timeLeft <= 0) {
          this.activeRace = null;
          this.v9Fx.setCheckpoint(null, null);
          this.clearWaypoint();
          this.showToast('Time khatam! Hub se dobara Race/Delivery start karo.', 'warn');
        }
      }
    }

    // 4. Random Live Village Encounters (Power Cut, Cow Block, Puncture, Baraat!)
    if (!this.activeEncounter) {
      this.encounterTimer -= dt;
      if (this.encounterTimer <= 0) {
        this.encounterTimer = 95 + Math.random() * 45;
        const tpl = ENCOUNTER_TEMPLATES[Math.floor(Math.random() * ENCOUNTER_TEMPLATES.length)];
        this.activeEncounter = { ...tpl, timer: 90 };
        this.showToast(`GAON EVENT: ${tpl.title} (Hub se Help / Go!)`, 'info');
        if (tpl.id === 'baraat') this.v9Fx.spawnFestivalBurst(tpl.x, tpl.z, 0xf472b6);
      }
    } else {
      this.activeEncounter.timer -= dt;
      if (Math.hypot(this.player.x - this.activeEncounter.x, this.player.z - this.activeEncounter.z) < 6.0) {
        this.helpActiveEncounter();
      } else if (this.activeEncounter.timer <= 0) {
        this.activeEncounter = null;
      }
    }
  }

  public evaluateBadges(): void {
    const v9 = this.state.v9!;
    for (const b of BADGE_CATALOG) {
      if (v9.unlockedBadges.includes(b.id)) continue;
      if (b.check(v9, { harvests: this.state.totalHarvests, badmash: this.state.badmashDefeated, level: this.state.level })) {
        v9.unlockedBadges.push(b.id);
        this.gainXp(40);
        this.showToast(`BADGE UNLOCKED: ${b.label}!`, 'good');
      }
    }
  }

  public claimLoginStreak(): void {
    const v9 = this.state.v9!;
    const today = getTodayKey();
    if (v9.lastLoginDate === today) {
      this.showToast(`Aaj ka Day ${v9.loginStreak} bonus pehle hi le liya!`, 'info');
      return;
    }
    v9.loginStreak = (v9.loginStreak % 7) + 1;
    v9.lastLoginDate = today;
    const reward = LOGIN_STREAK_REWARDS[v9.loginStreak - 1] || LOGIN_STREAK_REWARDS[0];
    this.economy.credit(this.state, reward.rs, `Daily Streak Day ${v9.loginStreak}`, 'mission', this.formatTime(this.state.timeOfDay));
    this.audio.playMissionUp();
    this.showToast(reward.note, 'good');
    this.persist();
    this.emitHud();
  }

  public upgradeSkill(id: SkillId): void {
    const v9 = this.state.v9!;
    const meta = SKILL_CATALOG.find((s) => s.id === id);
    if (!meta) return;
    const cur = v9.skills[id] || 0;
    if (cur >= meta.maxLvl) {
      this.showToast(`${meta.label} MAX level par hai!`, 'info');
      return;
    }
    const cost = meta.baseCost + cur * 55;
    if (this.state.rupees < cost) {
      this.showToast(`₹${cost} chahiye ${meta.label} upgrade ke liye!`, 'warn');
      return;
    }
    this.state.rupees -= cost;
    v9.skills[id] = cur + 1;
    this.audio.playMissionUp();
    this.showToast(`${meta.label} Level ${cur + 1}!`, 'good');
    this.persist();
    this.emitHud();
  }

  public buyEmpireUpgrade(id: EmpireUpgradeId): void {
    const v9 = this.state.v9!;
    if (v9.empire.includes(id)) {
      this.showToast('Ye upgrade pehle se aapke paas hai!', 'info');
      return;
    }
    const meta = EMPIRE_CATALOG.find((e) => e.id === id);
    if (!meta) return;
    if (this.state.rupees < meta.cost) {
      this.showToast(`${meta.label} ke liye ₹${meta.cost} chahiye!`, 'warn');
      return;
    }
    this.state.rupees -= meta.cost;
    v9.empire.push(id);
    if (id === 'home_balcony') {
      this.state.houseLevel = Math.max(this.state.houseLevel, 3);
      this.village.updateHouseLevel(this.state.houseLevel);
    }
    this.gainXp(80);
    this.audio.playMissionUp();
    this.showToast(`Khareeda: ${meta.label}! (${meta.perk})`, 'good');
    this.evaluateBadges();
    this.persist();
    this.emitHud();
  }

  public startRouteContract(contractId: string): void {
    const rc = ROUTE_CONTRACTS.find((r) => r.id === contractId);
    if (!rc) return;
    this.activeRace = { contractId: rc.id, cpIdx: 0, timeLeft: rc.timeLimitSec };
    const cp0 = rc.checkpoints[0];
    this.v9Fx.setCheckpoint(cp0.x, cp0.z, rc.kind === 'race' ? 0x38bdf8 : 0x4ade80);
    this.setWaypoint(cp0.x, cp0.z, cp0.label, true);
    this.shopMode = null;
    this.showToast(`${rc.title} SHURU! Pehla checkpoint: ${cp0.label}`, 'good');
    this.emitHud();
  }

  public cancelRouteContract(): void {
    this.activeRace = null;
    this.v9Fx.setCheckpoint(null, null);
    this.clearWaypoint();
    this.showToast('Race / Delivery cancel ho gayi.', 'info');
    this.emitHud();
  }

  public buyFishingRod(): void {
    const v9 = this.state.v9!;
    if (v9.hasFishingRod) return;
    if (this.state.rupees < 95) {
      this.showToast('Bansi (Fishing Rod) ke liye ₹95 chahiye!', 'warn');
      return;
    }
    this.state.rupees -= 95;
    v9.hasFishingRod = true;
    this.audio.playActionPop();
    this.showToast('Bamboo Bansi kharidi! Ab Pokhar se machhli pakdo!', 'good');
    this.persist();
    this.emitHud();
  }

  public castFishingLine(): void {
    const v9 = this.state.v9!;
    if (!v9.hasFishingRod) {
      this.showToast('Pehle Fishing Rod (₹95) kharido!', 'warn');
      return;
    }
    this.miniGames.castLine();
    this.audio.playSwimSplash();
    this.v9Fx.spawnSwimRipple(60, -38);
    this.emitHud();
  }

  public reelFishingLine(): void {
    const res = this.miniGames.reelFish();
    const v9 = this.state.v9!;
    if (res.ok && res.species) {
      v9.fishInventory[res.species]++;
      v9.fishCaught++;
      this.gainXp(25);
      this.audio.playCoin();
      this.showToast(res.msg, 'good');
      this.evaluateBadges();
      this.persist();
    } else {
      this.showToast(res.msg, 'warn');
    }
    this.emitHud();
  }

  public sellAllFish(): void {
    const v9 = this.state.v9!;
    const fi = v9.fishInventory;
    const bargainMult = 1 + (v9.skills.bargain || 0) * 0.07;
    const raw =
      fi.rohu * FISH_PRICES.rohu +
      fi.katla * FISH_PRICES.katla +
      fi.mangur * FISH_PRICES.mangur +
      fi.golden * FISH_PRICES.golden;
    if (raw <= 0) {
      this.showToast('Bechne ke liye koi machhli nahi hai!', 'warn');
      return;
    }
    const earn = Math.round(raw * bargainMult);
    fi.rohu = fi.katla = fi.mangur = fi.golden = 0;
    v9.fishEarned += earn;
    this.economy.credit(this.state, earn, 'Pokhar Machhli Bikri', 'shop', this.formatTime(this.state.timeOfDay));
    this.audio.playCoin();
    this.showToast(`Machhli bech kar +₹${earn} kamaye!`, 'good');
    this.persist();
    this.emitHud();
  }

  public startCricketMatch(): void {
    this.miniGames.startCricket();
    this.audio.playActionPop();
    this.emitHud();
  }

  public swingCricketBat(): void {
    const res = this.miniGames.swingCricket();
    const v9 = this.state.v9!;
    if (res.runs >= 4) this.audio.playCoin();
    else this.audio.playDandaHit();
    if (res.finished) {
      v9.cricketHighScore = Math.max(v9.cricketHighScore, this.miniGames.cricket.runs);
      if (res.won) {
        v9.cricketWins++;
        this.economy.credit(this.state, 120, 'Gali Cricket Trophy', 'mission', this.formatTime(this.state.timeOfDay));
        this.gainXp(65);
        this.v9Fx.spawnFestivalBurst(this.player.x, this.player.z, 0xfacc15);
        this.showToast(res.msg, 'good');
        this.evaluateBadges();
      } else {
        this.showToast(res.msg, 'warn');
      }
      this.persist();
    }
    this.emitHud();
  }

  public startAkharaRound(round = 1): void {
    this.miniGames.startAkhara(round);
    this.audio.playDandaSwing();
    this.emitHud();
  }

  public akharaMove(kind: 'mukka' | 'danda' | 'block' | 'finisher'): void {
    const v9 = this.state.v9!;
    const res = this.miniGames.akharaAction(kind, v9.skills.combat || 0);
    if (kind === 'block') this.audio.playBlock();
    else if (kind === 'finisher' || kind === 'danda') this.audio.playDandaHit();
    else this.audio.playPunchHit();
    if (res.finished && res.won) {
      v9.akharaWins++;
      const prize = 90 + this.miniGames.akhara.round * 50;
      this.economy.credit(this.state, prize, `Akhara Round ${this.miniGames.akhara.round}`, 'mission', this.formatTime(this.state.timeOfDay));
      this.gainXp(70);
      this.showToast(`${res.msg} +₹${prize}!`, 'good');
      this.evaluateBadges();
      this.persist();
    } else if (res.finished) {
      this.showToast(res.msg, 'warn');
    }
    this.emitHud();
  }

  public triggerFestivalAction(kind: 'chhath' | 'holi' | 'diwali' | 'mela'): void {
    const v9 = this.state.v9!;
    v9.festivalsPlayed++;
    this.state.stats.happiness = Math.min(100, this.state.stats.happiness + 18);
    this.state.karma += 12;
    this.gainXp(45);
    const col = kind === 'chhath' ? 0xfb923c : kind === 'holi' ? 0xf472b6 : kind === 'diwali' ? 0xfacc15 : 0x38bdf8;
    const msgMap = {
      chhath: 'Chhath Ghat par Arghya & Diya arpan kiya! Jai Chhathi Maiya!',
      holi: 'Holi Hai!! Rang-gulal khel kar sabko khush kiya!',
      diwali: 'Shubh Diwali! Patakhe aur diyon se gaon jagmaga utha!',
      mela: 'Gaon Mela balloon-shoot & jalebi khayi! +₹50 lucky prize!',
    };
    if (kind === 'mela') this.state.rupees += 50;
    this.v9Fx.spawnFestivalBurst(this.player.x, this.player.z, col);
    this.audio.playMissionUp();
    this.showToast(msgMap[kind], 'good');
    this.evaluateBadges();
    this.persist();
    this.emitHud();
  }

  public helpActiveEncounter(): void {
    if (!this.activeEncounter) return;
    const enc = this.activeEncounter;
    this.activeEncounter = null;
    this.state.v9!.encountersHelped++;
    this.state.karma += 15;
    this.economy.credit(this.state, enc.rewardRs, enc.title, 'mission', this.formatTime(this.state.timeOfDay));
    this.gainXp(45);
    this.v9Fx.spawnFestivalBurst(this.player.x, this.player.z, 0x4ade80);
    this.audio.playMissionUp();
    this.showToast(`Shabash! ${enc.title} poora kiya! +₹${enc.rewardRs}`, 'good');
    this.persist();
    this.emitHud();
  }

  public togglePhotoMode(): void {
    this.photoMode = !this.photoMode;
    this.shopMode = null;
    this.showToast(this.photoMode ? 'Photo Mode ON — Camera ghumao & screenshot lo!' : 'Photo Mode OFF', 'info');
    this.emitHud();
  }

  public setPhotoFilter(f: 'none' | 'warm' | 'vintage' | 'vivid' | 'noir'): void {
    this.photoFilter = f;
    this.emitHud();
  }

  public toggleTorch(): void {
    this.torchOn = !this.torchOn;
    this.audio.playActionPop();
    this.showToast(this.torchOn ? 'Haath ki Torch ON!' : 'Torch OFF', 'info');
    this.emitHud();
  }

  public triggerQuickEmote(kind: 'namaste' | 'dance' | 'chai'): void {
    this.audio.unlock();
    if (kind === 'namaste') {
      this.audio.playActionPop();
      this.addPopup('PRANAM!', '#fde047', this.player.x, 2.3, this.player.z);
      this.showToast('Sabko Namaste bola! (+5 Karma)', 'good');
      this.state.karma += 5;
    } else if (kind === 'dance') {
      this.audio.playMissionUp();
      this.v9Fx.spawnFestivalBurst(this.player.x, this.player.z, 0xf472b6);
      this.state.stats.happiness = Math.min(100, this.state.stats.happiness + 10);
      this.showToast('Desi Bhojpuri Beat pe Naach! (+10 Khushi)', 'funny');
    } else if (kind === 'chai') {
      if (this.state.rupees >= 10) {
        this.state.rupees -= 10;
        this.state.stats.energy = Math.min(100, this.state.stats.energy + 30);
        this.state.stats.thirst = Math.min(100, this.state.stats.thirst + 22);
        this.audio.playActionPop();
        this.showToast('Garama-garam Chai pi (-₹10)! Energy +30!', 'good');
      } else {
        this.showToast('Chai ke liye ₹10 chahiye!', 'warn');
      }
    }
    this.emitHud();
  }

  public applyCoolSmoothMode(): void {
    this.perf.dismissCoolPrompt();
    this.updateSettings({ graphicsMode: 'balanced', shadowQuality: 'low', effectsQuality: 'medium', fpsMode: 'ultra' });
    this.showToast('Cool Smooth Mode ON — Phone thanda & lag-free!', 'good');
  }

  public dismissCoolModePrompt(): void {
    this.perf.dismissCoolPrompt();
    this.emitHud();
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.audio.stopSpeech();
    this.player.dispose();
    this.npcs.dispose();
    this.animals.dispose();
    this.traffic?.dispose();
    this.vehicleHandles.forEach((h) => h.dispose());
    this.vehicleHandles.clear();
    this.vehicleLoader?.dispose();
    this.interiors.dispose();
    this.events.dispose();
    this.weatherSys.dispose();
    this.v9Fx.dispose();
    if (this.envRT) {
      this.scene.environment = null;
      this.envRT.dispose();
      this.envRT = null;
    }
    this.postFx?.dispose();
    this.renderer.dispose();
  }
}
