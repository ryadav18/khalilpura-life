import {
  CHAI_MENU,
  CROP_META,
  HAIR_COLORS,
  KIRANA_ITEMS,
  LIFE_STAGE_META,
  POKHAR_CENTER,
  SELL_PRICES,
  VEHICLE_PAINTS,
  VEHICLE_UPGRADE_COSTS,
  WARDROBE_OUTFITS,
  WEATHER_META,
  WORLD_HALF,
} from '../game/constants';
import type { GameEngine } from '../game/gameEngine';
import { STORY_MISSIONS } from '../game/missions';
import { VILLAGE_EVENT_CATALOG } from '../game/villageEvents';
import {
  BADGE_CATALOG,
  EMPIRE_CATALOG,
  FISH_PRICES,
  getTodayKey,
  LOGIN_STREAK_REWARDS,
  ROUTE_CONTRACTS,
  SKILL_CATALOG,
} from '../game/v9Progression';
import {
  BUTTON_LABELS,
  COLOR_PRESETS,
  FPS_PRESETS,
  GRAPHICS_PRESETS,
  type ButtonLayoutItem,
  type ColorMode,
  type CustomizableBtnId,
  type EffectsQuality,
  type FpsMode,
  type GameSettings,
  type GraphicsMode,
  type HeadlightMode,
  type SeasonSetting,
  type ShadowQuality,
} from '../game/settings';
import type { CropType, HudSnapshot, VehicleUpgrades, VillageEventId, WeatherType } from '../game/types';
import { ICONS } from './icons';

export class VillageHUD {
  private root: HTMLElement;
  private engine: GameEngine;
  private minimapCanvas: HTMLCanvasElement | null = null;
  private fullMapCanvas: HTMLCanvasElement | null = null;
  private lastSnap: HudSnapshot | null = null;
  private lastModalKey = '';
  private titleName = 'Raju Yadav';
  private settingsTab: 'graphics' | 'fps' | 'audio' | 'driving' | 'controls' = 'graphics';
  private kiranaTab: 'buy' | 'sell' | 'ledger' = 'buy';
  private missionTab: 'story' | 'daily' | 'history' = 'story';

  // TRUE independent multi-touch state (joystick + camera look + driving pedals work simultaneously!)
  private joyTouchId: number | null = null;
  private joyOrigin = { x: 0, y: 0 };
  private camTouchId: number | null = null;
  private camLast = { x: 0, y: 0 };
  private keys = new Set<string>();
  private mouseDrag = false;

  // Dedicated Driving Panel state
  private driveLeft = false;
  private driveRight = false;
  private driveGas = false;
  private driveBrake = false;
  private driveBoost = false;
  private driveActivePointers = new Map<number, 'left' | 'right' | 'gas' | 'brake' | 'boost'>();

  // Interactive Custom Button Layout Editor state
  private editingLayout = false;
  private draftLayout: Partial<Record<CustomizableBtnId, ButtonLayoutItem>> = {};
  private selectedBtnId: CustomizableBtnId = 'action';
  private dragBtn: { id: CustomizableBtnId; startX: number; startY: number; origDx: number; origDy: number } | null = null;
  private lastAppliedLayoutKey = '';

  // Typewriter voice dialogue state
  private lastDlgSeq = -1;
  private dlgTimer = 0;
  private lastAnimalKey = '';
  private lastMinimapTs = 0;
  private minimapZoom = 1.65;
  private mapZoom = 1.0;
  private mapPanX = 0;
  private mapPanZ = 0;
  private mapDrag: { x: number; y: number; panX: number; panZ: number } | null = null;
  private mapPinchDist: number | null = null;
  private hubTab: 'cricket' | 'fishing' | 'races' | 'empire' | 'skills' | 'yaadein' = 'cricket';
  private radialOpen = false;
  private lastToastId = -1;
  private lastTouchTs = performance.now();
  private lastCanvasFilter = 'none';
  // DOM selector cache (eliminates repeated querySelector overhead at high FPS!)
  private elCache: Record<string, HTMLElement | null> = {};

  private $el(sel: string): HTMLElement | null {
    if (sel in this.elCache) return this.elCache[sel];
    const found = this.root.querySelector(sel) as HTMLElement | null;
    if (found) this.elCache[sel] = found;
    return found;
  }

  constructor(root: HTMLElement, engine: GameEngine) {
    this.root = root;
    this.engine = engine;
    this.mountBase();
    this.bindInputs();
  }

  private mountBase(): void {
    this.root.innerHTML = `
      <div id="title-screen" class="title-screen">
        <div class="title-bg" style="background-image:url('./splash.jpg')"></div>
        <div class="title-scrim"></div>
        <div class="title-card v9-title-card">
          <div class="title-logo-wrap">
            <img src="./icon.png" alt="Khalilpura Zindagi Emblem" class="title-logo-img" />
          </div>
          <div class="eyebrow">ARWAL • BIHAR • PIN 804426 • v9.1.0</div>
          <h1>Khalilpura: <span>Zindagi</span></h1>
          <p class="title-sub">
            Realistic Bihar Open-World — <b>60 FPS Distance Culling</b>, <b>Real Crouch &amp; Crawl</b>, <b>Villager Voices</b>, <b>Landscape Lock</b> &amp; <b>Capsule Alerts!</b>
          </p>
          <div class="title-name-row">
            <label for="player-name-input">Aapka Naam</label>
            <input id="player-name-input" type="text" maxlength="20" value="Raju Yadav" placeholder="Apna naam likho..." />
          </div>
          <div class="title-actions">
            <button id="btn-continue" class="btn-primary btn-gold-glow" style="display:none">Jari Rakhein (Resume)</button>
            <button id="btn-new-life" class="btn-primary">Nayi Zindagi Shuru</button>
          </div>
          <div class="title-load-bar"><i class="title-load-fill"></i></div>
          <div class="title-chips">
            <span>640m Village</span>
            <span>60 FPS Culling</span>
            <span>Crouch &amp; Crawl</span>
            <span>Villager Voices</span>
            <span>Landscape Lock</span>
            <span>Capsule Queue</span>
          </div>
        </div>
      </div>

      <div id="game-hud" class="game-hud" style="display:none">
        <!-- Multi-touch camera look layer -->
        <div id="cam-zone" class="cam-zone"></div>

        <!-- Zero-cost Weather Screen-Edge FX & Underwater Swimming Tint -->
        <div id="weather-edge-fx" class="weather-edge-fx"></div>
        <div id="underwater-tint" class="underwater-tint"></div>

        <!-- Red damage vignette & Boost speed-lines -->
        <div id="damage-vignette" class="damage-vignette"></div>
        <div id="speed-lines" class="speed-lines"></div>

        <!-- Floating 3D-projected Damage / XP / ₹ Popups -->
        <div id="popup-layer" class="popup-layer"></div>

        <!-- Dramatic Story Chapter Cut-In Banner -->
        <div id="story-cutin" class="story-cutin" style="display:none">
          <div class="sci-eyebrow" id="sci-level">CHAPTER 1</div>
          <div class="sci-title" id="sci-title">Subah Ki Lalkaar</div>
          <div class="sci-text" id="sci-story">Story line</div>
        </div>

        <!-- Top Left: Sleek Open-UI Profile, Needs & Mission Pill (each individually adjustable!) -->
        <div class="hud-tl">
          <div class="profile-pill cust-btn" data-ctrl="profile" id="btn-open-life" role="button" aria-label="Life panel">
            <div class="avatar-dot" id="hud-stage-badge">L1</div>
            <div class="profile-info">
              <div class="profile-top">
                <strong id="hud-name">Raju</strong>
                <span id="hud-money" class="money-tag">₹250</span>
              </div>
              <div class="profile-meta" id="hud-age-meta">Age 8 • Bachpan</div>
            </div>
          </div>
          <div class="needs-strip cust-btn" data-ctrl="stats">
            <div class="need-item" id="need-hunger"><span>Bhookh</span><div class="nbar"><i id="bar-hunger"></i></div></div>
            <div class="need-item" id="need-energy"><span>Neend</span><div class="nbar"><i id="bar-energy"></i></div></div>
            <div class="need-item" id="need-thirst"><span>Pyaas</span><div class="nbar"><i id="bar-thirst"></i></div></div>
            <div class="need-item" id="need-hygiene"><span>Safai</span><div class="nbar"><i id="bar-hygiene"></i></div></div>
            <div class="need-item" id="need-bladder"><span>Shauch</span><div class="nbar"><i id="bar-bladder"></i></div></div>
            <div class="need-item" id="need-health"><span>Sehat</span><div class="nbar"><i id="bar-health"></i></div></div>
          </div>
          <button id="btn-heal" class="heal-pill cust-btn" data-ctrl="heal" style="display:none">${ICONS.heal} <span id="lbl-heal">Chai/Litti Heal</span></button>
          <div class="area-pill cust-btn" data-ctrl="area" id="hud-area">Apna Ghar • grass</div>
          <button id="btn-mission-pill" class="mission-pill cust-btn" data-ctrl="mission">
            <span class="mini-icon">${ICONS.target}</span>
            <div class="mission-copy">
              <strong id="hud-m-title">L1: Subah Ki Lalkaar</strong>
              <span id="hud-m-obj">Chapa-kal par haath-muh dho (0/1)</span>
            </div>
          </button>
        </div>

        <!-- Top Center: Compass Bar, Clock, Weather, Race/Encounter/Cool Mode Guards -->
        <div class="hud-tc">
          <div id="compass-bar" class="compass-bar">
            <span id="compass-dir">N</span>
            <span class="compass-sep">•</span>
            <span id="compass-wp">Khalilpura</span>
          </div>
          <div class="clock-pill cust-btn" data-ctrl="clock" id="btn-open-mausam" role="button" aria-label="Time and weather">
            <span id="hud-w-icon" class="mini-icon">${ICONS.sun}</span>
            <span id="hud-clock">Day 1 • 7:30 AM • Subah</span>
            <span id="hud-weather-tag" class="w-tag">Sunny</span>
          </div>
          <div id="hud-speedo" class="speedo-pill cust-btn" data-ctrl="speedo" style="display:none">0 km/h</div>
          <div id="race-pill" class="race-pill" style="display:none">
            <span id="race-pill-txt">Race</span>
            <button type="button" id="btn-race-cancel" aria-label="Cancel race">✕</button>
          </div>
          <div id="enc-pill" class="enc-pill" style="display:none" role="button">
            <span id="enc-pill-txt">Event!</span>
          </div>
          <div id="cool-pill" class="cool-pill" style="display:none">
            <span>Phone warm? Smooth</span>
            <button type="button" id="btn-cool-on">On</button>
            <button type="button" id="btn-cool-x">✕</button>
          </div>
          <div id="hud-distress-pill" class="distress-pill cust-btn" data-ctrl="distress" style="display:none" role="button">
            <span class="mini-icon">${ICONS.alert}</span>
            <span id="distress-text">BACHAO!</span>
          </div>
          <div id="hud-badmash-bar" class="badmash-bar cust-btn" data-ctrl="boss_bar" style="display:none">
            <span id="bm-name">Kallu Badmash</span>
            <div class="bm-track"><i id="bm-fill"></i></div>
          </div>
          <div id="hud-waypoint-pill" class="waypoint-pill cust-btn" data-ctrl="waypoint" style="display:none">
            <span id="hud-wp-text">Waypoint</span>
            <button id="btn-clear-wp" aria-label="Clear waypoint">${ICONS.close}</button>
          </div>
        </div>

        <!-- Photo Mode Bottom Bar -->
        <div id="photo-bar" class="photo-bar" style="display:none">
          <div class="photo-filters">
            <button type="button" class="photo-chip" data-pf="none">Normal</button>
            <button type="button" class="photo-chip" data-pf="warm">Golden</button>
            <button type="button" class="photo-chip" data-pf="vintage">Vintage</button>
            <button type="button" class="photo-chip" data-pf="vivid">Vivid</button>
            <button type="button" class="photo-chip" data-pf="noir">B&amp;W</button>
          </div>
          <button type="button" class="btn-primary photo-exit" id="btn-photo-exit">Exit Photo</button>
        </div>

        <!-- Floating Quick Action Radial Wheel -->
        <div id="radial-menu" class="radial-menu" style="display:none">
          <button type="button" class="radial-item" data-rad="hub"><b>★</b><span>Hub</span></button>
          <button type="button" class="radial-item" data-rad="photo"><b>◉</b><span>Photo</span></button>
          <button type="button" class="radial-item" data-rad="torch"><b>☼</b><span>Torch</span></button>
          <button type="button" class="radial-item" data-rad="namaste"><b>✦</b><span>Pranam</span></button>
          <button type="button" class="radial-item" data-rad="dance"><b>♪</b><span>Naach</span></button>
          <button type="button" class="radial-item" data-rad="chai"><b>♨</b><span>Chai ₹10</span></button>
        </div>

        <!-- Toast pinned safely at bottom-center -->
        <div id="hud-toast" class="hud-toast" style="display:none"></div>

        <!-- Top Right: Radial/Hub + Audio/Voice/Settings/Life/Pause + Minimap + Live Preset Badge -->
        <div class="hud-tr">
          <div class="tr-btns">
            <button id="btn-radial" class="icon-btn accent-hub" title="Hub, Cricket, Fishing, Photo & Emotes">★</button>
            <button id="btn-speech" class="icon-btn cust-btn" data-ctrl="btn_speech" title="Voice Dialogue ON/OFF">${ICONS.mic}</button>
            <button id="btn-mute" class="icon-btn cust-btn" data-ctrl="btn_mute" title="Audio Mute">${ICONS.volume}</button>
            <button id="btn-settings" class="icon-btn accent-gear cust-btn" data-ctrl="btn_settings" title="Graphics, FPS, Color & Buttons">${ICONS.gear}</button>
            <button id="btn-life-quick" class="icon-btn cust-btn" data-ctrl="btn_life" title="Zindagi & Family">${ICONS.user}</button>
            <button id="btn-pause" class="icon-btn cust-btn" data-ctrl="btn_pause" title="Pause">${ICONS.pause}</button>
          </div>
          <div class="minimap-wrap cust-btn" data-ctrl="minimap" id="btn-open-map" role="button" aria-label="Open village map">
            <canvas id="minimap-canvas" width="128" height="128"></canvas>
            <div class="mini-zoom-col">
              <button type="button" class="map-zoom-btn" id="btn-minimap-zin" aria-label="Zoom in minimap">+</button>
              <button type="button" class="map-zoom-btn" id="btn-minimap-zout" aria-label="Zoom out minimap">−</button>
            </div>
            <div class="minimap-label">${ICONS.map} Map</div>
          </div>
          <div class="fps-tag cust-btn" data-ctrl="fps_tag" id="hud-fps">Ultra • 60/144 FPS</div>
        </div>

        <!-- Busy Progress Bar -->
        <div id="busy-overlay" class="busy-overlay" style="display:none">
          <div class="busy-label" id="busy-label">Kaam chal raha hai...</div>
          <div class="busy-track"><div class="busy-fill" id="busy-fill"></div></div>
        </div>

        <!-- Talking Voice Typewriter Dialogue Box -->
        <div id="dialogue-box" class="dialogue-box" style="display:none">
          <div class="dlg-head">
            <strong id="dlg-name">Ramesh</strong>
            <span id="dlg-role">FARMER</span>
            <button id="btn-dlg-voice" title="Repeat voice">${ICONS.mic}</button>
            <button id="btn-dlg-close">${ICONS.close}</button>
          </div>
          <p id="dlg-text">Pranam!</p>
          <div class="dlg-foot">Dosti: <b id="dlg-friend">25%</b> • <span id="dlg-speak-ind">Bol rahe hain...</span></div>
        </div>

        <!-- Phase 4 Contextual Village Animal Care Card -->
        <div id="animal-card" class="animal-card" style="display:none">
          <div class="ani-head">
            <strong id="ani-name">Gauri</strong>
            <span id="ani-meta">Desi Gaay • Char raha hai</span>
          </div>
          <div class="ani-meters">
            <div class="ani-meter"><span>Chara</span><div class="ani-track"><div class="ani-fill" id="ani-hunger" style="background:#84cc16;width:80%"></div></div></div>
            <div class="ani-meter"><span>Paani</span><div class="ani-track"><div class="ani-fill" id="ani-thirst" style="background:#38bdf8;width:75%"></div></div></div>
            <div class="ani-meter"><span>Khushi</span><div class="ani-track"><div class="ani-fill" id="ani-happy" style="background:#facc15;width:85%"></div></div></div>
          </div>
          <div class="ani-actions" id="ani-actions"></div>
        </div>

        <!-- Bottom Left: Multi-touch Virtual Joystick (draggable!) -->
        <div id="joy-zone" class="joy-zone cust-btn" data-ctrl="joy">
          <div class="joy-base" id="joy-base">
            <div class="joy-knob" id="joy-knob"></div>
          </div>
        </div>

        <!-- Bottom Right: On-Foot Combat (Danda/Mukka/Laat/Block), Stances, Sprint Lock, Vehicle, Jump & Action -->
        <div class="controls-br" id="foot-controls">
          <div class="combat-col" id="combat-col">
            <button id="btn-danda" class="ctrl-round combat cust-btn" data-ctrl="danda" title="Lathi / Danda (K)">${ICONS.stick}<span>Danda</span></button>
            <button id="btn-punch" class="ctrl-round combat cust-btn" data-ctrl="punch" title="Mukka 3-Hit Combo (J)">${ICONS.fist}<span>Mukka</span></button>
            <button id="btn-kick" class="ctrl-round combat cust-btn" data-ctrl="kick" title="Laat / Kick (U)">${ICONS.kick}<span>Laat</span></button>
            <button id="btn-block" class="ctrl-round guard cust-btn" data-ctrl="block" title="Bachao / Block (Q or L)">${ICONS.shield}<span>Bachao</span></button>
          </div>
          <div class="secondary-btns">
            <button id="btn-sprint-lock" class="ctrl-round cust-btn" data-ctrl="sprint_lock" title="Sprint Lock (R)">${ICONS.sprintLock}<span>RunLk</span></button>
            <button id="btn-crouch" class="ctrl-round cust-btn" data-ctrl="crouch" title="Crouch (C)">${ICONS.crouch}<span>Crouch</span></button>
            <button id="btn-prone" class="ctrl-round cust-btn" data-ctrl="prone" title="Prone (Z)">${ICONS.prone}<span>Prone</span></button>
            <button id="btn-cycle" class="ctrl-round cust-btn" data-ctrl="ride" title="Ride / Exit Vehicle (F)">${ICONS.bike}<span id="lbl-veh">Ride</span></button>
            <button id="btn-bell" class="ctrl-round cust-btn" data-ctrl="horn" title="Horn / Bell (B)">${ICONS.bell}<span id="lbl-horn">Horn</span></button>
            <button id="btn-jump" class="ctrl-round cust-btn" data-ctrl="jump" title="Jump (Space)">${ICONS.jump}<span>Jump</span></button>
          </div>
          <button id="btn-action" class="action-btn cust-btn" data-ctrl="action">
            <span id="act-icon" class="act-icon">${ICONS.talk}</span>
            <span id="act-label" class="act-label">Explore</span>
            <span id="act-sub" class="act-sub">Pass jao</span>
          </button>
        </div>

        <!-- Dedicated Vehicle Driving Control Panel (EVERY button individually adjustable!) -->
        <div id="drive-panel" class="drive-panel" style="display:none">
          <div id="drive-steer-group" class="drive-steer">
            <button id="btn-drv-left" class="drv-btn steer cust-btn" data-ctrl="drv_left" title="Steer Left (A)">${ICONS.arrowL}<span>Left</span></button>
            <button id="btn-drv-right" class="drv-btn steer cust-btn" data-ctrl="drv_right" title="Steer Right (D)">${ICONS.arrowR}<span>Right</span></button>
          </div>
          <div id="drive-pedals-group" class="drive-pedals">
            <div class="drv-top-utils">
              <button id="btn-drv-light" class="drv-util cust-btn" data-ctrl="drv_light" title="Headlight Mode (L)">${ICONS.lamp}<span id="lbl-drv-light">AUTO</span></button>
              <button id="btn-drv-horn" class="drv-util cust-btn" data-ctrl="drv_horn" title="Horn (B)">${ICONS.bell}<span>Horn</span></button>
              <button id="btn-drv-garage" class="drv-util cust-btn" data-ctrl="drv_garage" title="Garage & Fuel (G)">${ICONS.bike}<span>Garage</span></button>
              <button id="btn-drv-exit" class="drv-util exit cust-btn" data-ctrl="drv_exit" title="Exit Vehicle (F)">${ICONS.close}<span>Exit</span></button>
            </div>
            <div class="drv-boost-row">
              <button id="btn-drv-boost" class="drv-btn boost cust-btn" data-ctrl="drv_boost" title="Nitro Boost (Shift)">
                ${ICONS.bolt}<span>BOOST</span>
                <div class="boost-track"><i id="boost-fill"></i></div>
              </button>
            </div>
            <div class="drv-ud-row">
              <button id="btn-drv-brake" class="drv-btn brake cust-btn" data-ctrl="drv_brake" title="Brake / Reverse (S)">${ICONS.arrowD}<span>Brake</span></button>
              <button id="btn-drv-gas" class="drv-btn gas cust-btn" data-ctrl="drv_gas" title="Accelerator / Up (W)">${ICONS.arrowU}<span>Race</span></button>
            </div>
          </div>
        </div>

        <!-- Live Custom Button & Full HUD Layout Editor Toolbar -->
        <div id="layout-editor-bar" class="layout-editor-bar" style="display:none">
          <div class="leb-title">Drag Any Element • <select id="leb-select" class="leb-select"></select></div>
          <div class="leb-sliders">
            <label>Size <b id="leb-scale-val">100%</b> <input id="leb-scale" type="range" min="50" max="180" value="100" /></label>
            <label>Opacity <b id="leb-op-val">100%</b> <input id="leb-opacity" type="range" min="25" max="100" value="100" /></label>
          </div>
          <div class="leb-actions">
            <button id="leb-reset-one" class="mini-btn">Reset One</button>
            <button id="leb-reset" class="mini-btn">Reset All</button>
            <button id="leb-cancel" class="mini-btn">Cancel</button>
            <button id="leb-save" class="mini-btn go">Save Layout</button>
          </div>
        </div>

        <!-- Modals -->
        <div id="modal-backdrop" class="modal-backdrop" style="display:none">
          <div id="modal-card" class="modal-card"></div>
        </div>

        <div id="summary-modal" class="modal-backdrop" style="display:none">
          <div class="modal-card summary-card" id="summary-card"></div>
        </div>
      </div>
    `;

    this.minimapCanvas = this.root.querySelector('#minimap-canvas');

    const nameInput = this.root.querySelector('#player-name-input') as HTMLInputElement;
    nameInput.addEventListener('input', () => {
      this.titleName = nameInput.value;
    });

    const btnCont = this.root.querySelector('#btn-continue') as HTMLButtonElement;
    if (this.engine.hasExistingSave()) {
      btnCont.style.display = 'inline-flex';
      btnCont.addEventListener('click', () => this.engine.startGame(false));
    }
    this.root.querySelector('#btn-new-life')!.addEventListener('click', () => this.engine.startGame(true, this.titleName));

    this.root.querySelector('#btn-speech')!.addEventListener('click', () => this.engine.toggleSpeech());
    this.root.querySelector('#btn-mute')!.addEventListener('click', () => this.engine.toggleMute());
    this.root.querySelector('#btn-settings')!.addEventListener('click', () => this.engine.setShopMode('settings'));
    this.root.querySelector('#btn-pause')!.addEventListener('click', () => this.engine.setPaused(true));
    this.root.querySelector('#btn-open-life')!.addEventListener('click', () => this.engine.setShopMode('life_panel'));
    this.root.querySelector('#btn-life-quick')!.addEventListener('click', () => this.engine.setShopMode('life_panel'));
    this.root.querySelector('#btn-open-mausam')!.addEventListener('click', () => this.engine.setShopMode('mausam'));
    this.root.querySelector('#btn-open-map')!.addEventListener('click', () => this.engine.setShopMode('map'));
    const bindMiniZoom = (sel: string, factor: number) => {
      this.root.querySelector(sel)?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.minimapZoom = Math.max(1.0, Math.min(4.2, +(this.minimapZoom * factor).toFixed(2)));
        if (this.minimapCanvas && this.lastSnap) {
          this.drawMap(this.minimapCanvas, this.lastSnap, 128, false);
        }
      });
    };
    bindMiniZoom('#btn-minimap-zin', 1.3);
    bindMiniZoom('#btn-minimap-zout', 1 / 1.3);

    // v9 Radial Quick Wheel, Hub, Photo Mode, Cool Guard & Idle Auto-Fade Wake
    const wakeHud = () => {
      this.lastTouchTs = performance.now();
      this.$el('#game-hud')?.classList.remove('hud-idle');
    };
    window.addEventListener('pointerdown', wakeHud, { passive: true });
    window.addEventListener('keydown', wakeHud, { passive: true });

    this.$el('#btn-radial')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.radialOpen = !this.radialOpen;
      const rm = this.$el('#radial-menu');
      if (rm) rm.style.display = this.radialOpen ? 'grid' : 'none';
    });
    this.root.querySelectorAll('[data-rad]').forEach((el) => {
      el.addEventListener('click', () => {
        const act = el.getAttribute('data-rad');
        this.radialOpen = false;
        const rm = this.$el('#radial-menu');
        if (rm) rm.style.display = 'none';
        if (act === 'hub') this.engine.setShopMode('hub');
        else if (act === 'photo') this.engine.togglePhotoMode();
        else if (act === 'torch') this.engine.toggleTorch();
        else if (act === 'namaste' || act === 'dance' || act === 'chai') this.engine.triggerQuickEmote(act);
      });
    });
    this.$el('#btn-race-cancel')?.addEventListener('click', () => this.engine.cancelRouteContract());
    this.$el('#enc-pill')?.addEventListener('click', () => {
      const enc = this.lastSnap?.activeEncounter;
      if (enc) this.engine.setWaypoint(enc.x, enc.z, enc.title);
    });
    this.$el('#btn-cool-on')?.addEventListener('click', () => this.engine.applyCoolSmoothMode());
    this.$el('#btn-cool-x')?.addEventListener('click', () => this.engine.dismissCoolModePrompt());
    this.$el('#btn-photo-exit')?.addEventListener('click', () => this.engine.togglePhotoMode());
    this.root.querySelectorAll('[data-pf]').forEach((el) => {
      el.addEventListener('click', () => {
        const f = el.getAttribute('data-pf') as 'none' | 'warm' | 'vintage' | 'vivid' | 'noir';
        this.engine.setPhotoFilter(f);
      });
    });
    this.root.querySelector('#btn-mission-pill')!.addEventListener('click', () => this.engine.setShopMode('missions'));
    this.root.querySelector('#btn-clear-wp')!.addEventListener('click', () => this.engine.clearWaypoint());
    this.root.querySelector('#btn-heal')!.addEventListener('click', () => this.engine.quickHeal());
    this.root.querySelector('#hud-distress-pill')!.addEventListener('click', () => {
      const d = this.lastSnap?.activeDistress;
      if (d) {
        this.engine.setWaypoint(d.x, d.z, `BACHAO: ${d.badmashName}`);
        this.engine.showToast(`Rasta set: ${d.badmashName} (${d.locationName})`, 'warn');
      }
    });
    this.root.querySelector('#btn-dlg-close')!.addEventListener('click', () => this.engine.closeDialogue());
    this.root.querySelector('#btn-dlg-voice')!.addEventListener('click', () => {
      if (this.lastSnap?.activeDialogue) {
        this.engine.audio.speak(this.lastSnap.activeDialogue.text, 'M');
      }
    });

    const bindTap = (sel: string, fn: () => void) => {
      const el = this.root.querySelector(sel) as HTMLElement | null;
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        if (this.editingLayout) return;
        e.preventDefault();
        e.stopPropagation();
        fn();
      });
    };

    bindTap('#btn-action', () => this.engine.triggerInteract());
    bindTap('#btn-punch', () => this.engine.triggerAttack('punch'));
    bindTap('#btn-danda', () => this.engine.triggerAttack('danda'));
    bindTap('#btn-kick', () => this.engine.triggerAttack('kick'));

    const btnBlock = this.root.querySelector('#btn-block') as HTMLElement;
    const startBlock = (e: Event) => {
      if (this.editingLayout) return;
      e.preventDefault();
      this.engine.setBlocking(true);
    };
    const endBlock = () => this.engine.setBlocking(false);
    btnBlock.addEventListener('pointerdown', startBlock);
    btnBlock.addEventListener('pointerup', endBlock);
    btnBlock.addEventListener('pointercancel', endBlock);
    btnBlock.addEventListener('pointerleave', endBlock);

    bindTap('#btn-cycle', () => this.engine.toggleNearestVehicle());
    bindTap('#btn-bell', () => this.engine.ringBell());
    bindTap('#btn-jump', () => this.engine.triggerJump());
    bindTap('#btn-crouch', () => this.engine.toggleCrouch());
    bindTap('#btn-prone', () => this.engine.toggleProne());
    bindTap('#btn-sprint-lock', () => this.engine.toggleSprintLock());

    // Dedicated Driving Panel buttons (multi-touch pointer safe!)
    const syncDriveInput = () => {
      if (!this.lastSnap?.activeVehicle) return;
      this.engine.inputX = (this.driveRight ? 1 : 0) - (this.driveLeft ? 1 : 0);
      this.engine.inputY = (this.driveGas ? 1 : 0) - (this.driveBrake ? 1 : 0);
      this.engine.boostPressed = this.driveBoost;
    };
    const bindDriveHold = (sel: string, role: 'left' | 'right' | 'gas' | 'brake' | 'boost') => {
      const el = this.root.querySelector(sel) as HTMLElement;
      const setRole = (on: boolean) => {
        if (role === 'left') this.driveLeft = on;
        else if (role === 'right') this.driveRight = on;
        else if (role === 'gas') this.driveGas = on;
        else if (role === 'brake') this.driveBrake = on;
        else this.driveBoost = on;
        el.classList.toggle('held', on);
        syncDriveInput();
      };
      el.addEventListener('pointerdown', (e) => {
        if (this.editingLayout) return;
        e.preventDefault();
        this.engine.audio.unlock();
        this.driveActivePointers.set(e.pointerId, role);
        el.setPointerCapture?.(e.pointerId);
        setRole(true);
      });
      const release = (e: PointerEvent) => {
        if (this.driveActivePointers.get(e.pointerId) === role) {
          this.driveActivePointers.delete(e.pointerId);
          setRole(false);
        }
      };
      el.addEventListener('pointerup', release);
      el.addEventListener('pointercancel', release);
    };
    bindDriveHold('#btn-drv-left', 'left');
    bindDriveHold('#btn-drv-right', 'right');
    bindDriveHold('#btn-drv-gas', 'gas');
    bindDriveHold('#btn-drv-brake', 'brake');
    bindDriveHold('#btn-drv-boost', 'boost');

    this.root.querySelector('#btn-drv-light')!.addEventListener('click', () => {
      if (!this.editingLayout) this.engine.cycleHeadlightMode();
    });
    this.root.querySelector('#btn-drv-horn')!.addEventListener('click', () => {
      if (!this.editingLayout) this.engine.ringBell();
    });
    this.root.querySelector('#btn-drv-garage')?.addEventListener('click', () => {
      if (!this.editingLayout) this.engine.setShopMode('garage');
    });
    this.root.querySelector('#btn-drv-exit')!.addEventListener('click', () => {
      if (!this.editingLayout) {
        this.driveLeft = this.driveRight = this.driveGas = this.driveBrake = this.driveBoost = false;
        this.engine.boostPressed = false;
        this.engine.toggleNearestVehicle();
      }
    });

    // Suppress normal HUD button clicks anywhere outside toolbar while arranging elements
    this.root.addEventListener(
      'click',
      (e) => {
        if (this.editingLayout && !(e.target as HTMLElement)?.closest('#layout-editor-bar')) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      true,
    );

    // Layout editor toolbar controls (ALL 35 individual buttons & HUD widgets!)
    const selEl = this.root.querySelector('#leb-select') as HTMLSelectElement;
    (Object.keys(BUTTON_LABELS) as CustomizableBtnId[]).forEach((id) => {
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = BUTTON_LABELS[id];
      selEl.appendChild(opt);
    });
    selEl.addEventListener('change', () => {
      this.selectedBtnId = selEl.value as CustomizableBtnId;
      this.highlightSelectedCtrl();
      this.syncEditorSliders();
    });

    const scaleSlider = this.root.querySelector('#leb-scale') as HTMLInputElement;
    const opSlider = this.root.querySelector('#leb-opacity') as HTMLInputElement;
    scaleSlider.addEventListener('input', () => {
      const cur = this.getDraftItem(this.selectedBtnId);
      cur.scale = Number(scaleSlider.value) / 100;
      (this.root.querySelector('#leb-scale-val') as HTMLElement).textContent = `${scaleSlider.value}%`;
      this.applyLayoutStyles(this.draftLayout);
    });
    opSlider.addEventListener('input', () => {
      const cur = this.getDraftItem(this.selectedBtnId);
      cur.opacity = Number(opSlider.value) / 100;
      (this.root.querySelector('#leb-op-val') as HTMLElement).textContent = `${opSlider.value}%`;
      this.applyLayoutStyles(this.draftLayout);
    });
    this.root.querySelector('#leb-reset-one')!.addEventListener('click', () => {
      delete this.draftLayout[this.selectedBtnId];
      this.applyLayoutStyles(this.draftLayout);
      this.syncEditorSliders();
    });
    this.root.querySelector('#leb-save')!.addEventListener('click', () => {
      this.engine.saveButtonLayout({ ...this.draftLayout });
      this.exitLayoutEditor();
    });
    this.root.querySelector('#leb-reset')!.addEventListener('click', () => {
      this.draftLayout = {};
      this.applyLayoutStyles(this.draftLayout);
      this.syncEditorSliders();
    });
    this.root.querySelector('#leb-cancel')!.addEventListener('click', () => {
      if (this.lastSnap) this.applyLayoutStyles(this.lastSnap.settings.buttonLayout);
      this.exitLayoutEditor();
    });

    // Drag-to-reposition bindings for every .cust-btn (35 individual widgets & buttons!)
    this.root.querySelectorAll('.cust-btn').forEach((el) => {
      const htmlEl = el as HTMLElement;
      const id = htmlEl.dataset.ctrl as CustomizableBtnId;
      htmlEl.addEventListener(
        'pointerdown',
        (e) => {
          if (!this.editingLayout) return;
          e.preventDefault();
          e.stopPropagation();
          this.selectedBtnId = id;
          const item = this.getDraftItem(id);
          this.dragBtn = { id, startX: e.clientX, startY: e.clientY, origDx: item.dx, origDy: item.dy };
          htmlEl.setPointerCapture?.(e.pointerId);
          this.highlightSelectedCtrl();
          this.syncEditorSliders();
        },
        true,
      );
      htmlEl.addEventListener(
        'pointermove',
        (e) => {
          if (!this.editingLayout || !this.dragBtn || this.dragBtn.id !== id) return;
          e.preventDefault();
          const item = this.getDraftItem(id);
          item.dx = Math.round(this.dragBtn.origDx + (e.clientX - this.dragBtn.startX));
          item.dy = Math.round(this.dragBtn.origDy + (e.clientY - this.dragBtn.startY));
          this.applyLayoutStyles(this.draftLayout);
        },
        true,
      );
      htmlEl.addEventListener(
        'pointerup',
        () => {
          if (this.dragBtn?.id === id) this.dragBtn = null;
        },
        true,
      );
    });

    this.root.querySelector('#modal-backdrop')!.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) this.engine.setShopMode(null);
    });
  }

  private highlightSelectedCtrl(): void {
    this.root.querySelectorAll('.cust-btn').forEach((n) => {
      const match = (n as HTMLElement).dataset.ctrl === this.selectedBtnId;
      n.classList.toggle('selected-edit', match);
    });
  }

  private getDraftItem(id: CustomizableBtnId): ButtonLayoutItem {
    if (!this.draftLayout[id]) {
      this.draftLayout[id] = { dx: 0, dy: 0, scale: 1, opacity: 1 };
    }
    return this.draftLayout[id]!;
  }

  private syncEditorSliders(): void {
    const selEl = this.root.querySelector('#leb-select') as HTMLSelectElement | null;
    if (selEl) selEl.value = this.selectedBtnId;
    const item = this.getDraftItem(this.selectedBtnId);
    const scPct = Math.round(item.scale * 100);
    const opPct = Math.round(item.opacity * 100);
    (this.root.querySelector('#leb-scale') as HTMLInputElement).value = `${scPct}`;
    (this.root.querySelector('#leb-opacity') as HTMLInputElement).value = `${opPct}`;
    const scVal = this.root.querySelector('#leb-scale-val') as HTMLElement | null;
    const opVal = this.root.querySelector('#leb-op-val') as HTMLElement | null;
    if (scVal) scVal.textContent = `${scPct}%`;
    if (opVal) opVal.textContent = `${opPct}%`;
  }

  public enterLayoutEditor(): void {
    if (!this.lastSnap) return;
    this.engine.setShopMode(null);
    this.editingLayout = true;
    this.draftLayout = JSON.parse(JSON.stringify(this.lastSnap.settings.buttonLayout || {}));
    this.root.querySelector('#game-hud')!.classList.add('editing-layout');
    (this.root.querySelector('#layout-editor-bar') as HTMLElement).style.display = 'flex';
    // Show both foot & driving groups AND optional pills so user can arrange every single item!
    (this.root.querySelector('#foot-controls') as HTMLElement).style.display = 'flex';
    (this.root.querySelector('#joy-zone') as HTMLElement).style.display = 'flex';
    (this.root.querySelector('#drive-panel') as HTMLElement).style.display = 'block';
    ['#btn-heal', '#hud-speedo', '#hud-distress-pill', '#hud-badmash-bar', '#hud-waypoint-pill'].forEach((s) => {
      this.root.querySelector(s)?.classList.add('edit-preview');
    });
    this.selectedBtnId = 'profile';
    this.highlightSelectedCtrl();
    this.syncEditorSliders();
  }

  private exitLayoutEditor(): void {
    this.editingLayout = false;
    this.dragBtn = null;
    this.root.querySelector('#game-hud')!.classList.remove('editing-layout');
    this.root.querySelectorAll('.cust-btn').forEach((n) => n.classList.remove('selected-edit'));
    this.root.querySelectorAll('.edit-preview').forEach((n) => n.classList.remove('edit-preview'));
    (this.root.querySelector('#layout-editor-bar') as HTMLElement).style.display = 'none';
  }

  private applyLayoutStyles(layout: Partial<Record<CustomizableBtnId, ButtonLayoutItem>>): void {
    this.root.querySelectorAll('.cust-btn').forEach((el) => {
      const htmlEl = el as HTMLElement;
      const id = htmlEl.dataset.ctrl as CustomizableBtnId;
      const cfg = layout[id];
      if (cfg) {
        htmlEl.style.transform = `translate(${cfg.dx}px, ${cfg.dy}px) scale(${cfg.scale})`;
        htmlEl.style.opacity = `${cfg.opacity}`;
      } else {
        htmlEl.style.transform = '';
        htmlEl.style.opacity = '';
      }
    });
  }

  private bindInputs(): void {
    const joyZone = this.root.querySelector('#joy-zone') as HTMLElement;
    const joyBase = this.root.querySelector('#joy-base') as HTMLElement;
    const joyKnob = this.root.querySelector('#joy-knob') as HTMLElement;
    const camZone = this.root.querySelector('#cam-zone') as HTMLElement;

    const endJoyByTouches = (e: TouchEvent) => {
      let match = false;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === this.joyTouchId) match = true;
      }
      if (!match) return;
      this.joyTouchId = null;
      this.engine.inputX = 0;
      this.engine.inputY = 0;
      this.engine.sprinting = false;
      joyKnob.style.transform = 'translate(0px, 0px)';
      joyBase.classList.remove('active');
    };

    joyZone.addEventListener(
      'touchstart',
      (e) => {
        if (this.editingLayout || this.joyTouchId !== null) return;
        const t = e.changedTouches[0];
        this.joyTouchId = t.identifier;
        const rect = joyBase.getBoundingClientRect();
        this.joyOrigin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        joyBase.classList.add('active');
        this.engine.audio.unlock();
        e.preventDefault();
      },
      { passive: false },
    );

    joyZone.addEventListener(
      'touchmove',
      (e) => {
        if (this.editingLayout) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === this.joyTouchId) {
            const dx = t.clientX - this.joyOrigin.x;
            const dy = t.clientY - this.joyOrigin.y;
            const maxR = 44;
            const dist = Math.hypot(dx, dy);
            const cl = Math.min(dist, maxR);
            const ang = Math.atan2(dy, dx);
            const kx = Math.cos(ang) * cl;
            const ky = Math.sin(ang) * cl;
            joyKnob.style.transform = `translate(${kx}px, ${ky}px)`;
            this.engine.inputX = kx / maxR;
            this.engine.inputY = -ky / maxR;
            this.engine.sprinting = dist > maxR * 0.85;
            e.preventDefault();
          }
        }
      },
      { passive: false },
    );
    joyZone.addEventListener('touchend', endJoyByTouches);
    joyZone.addEventListener('touchcancel', endJoyByTouches);

    // Camera multi-touch orbit (zoom removed!)
    camZone.addEventListener(
      'touchstart',
      (e) => {
        if (this.editingLayout) return;
        this.engine.audio.unlock();
        if (this.camTouchId === null) {
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            if (t.identifier !== this.joyTouchId) {
              this.camTouchId = t.identifier;
              this.camLast = { x: t.clientX, y: t.clientY };
              break;
            }
          }
        }
      },
      { passive: true },
    );

    camZone.addEventListener(
      'touchmove',
      (e) => {
        if (this.editingLayout) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === this.camTouchId) {
            const dx = t.clientX - this.camLast.x;
            const dy = t.clientY - this.camLast.y;
            this.camLast = { x: t.clientX, y: t.clientY };
            this.engine.orbitCamera(dx * 0.007, dy * 0.0038);
          }
        }
      },
      { passive: true },
    );

    const endCamByTouches = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === this.camTouchId) this.camTouchId = null;
      }
    };
    camZone.addEventListener('touchend', endCamByTouches);
    camZone.addEventListener('touchcancel', endCamByTouches);

    // Desktop Mouse Drag (no wheel zoom!)
    camZone.addEventListener('mousedown', (e) => {
      if (this.editingLayout) return;
      this.mouseDrag = true;
      this.camLast = { x: e.clientX, y: e.clientY };
      this.engine.audio.unlock();
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.mouseDrag || this.editingLayout) return;
      const dx = e.clientX - this.camLast.x;
      const dy = e.clientY - this.camLast.y;
      this.camLast = { x: e.clientX, y: e.clientY };
      this.engine.orbitCamera(dx * 0.006, dy * 0.0035);
    });
    window.addEventListener('mouseup', () => (this.mouseDrag = false));

    // Keyboard controls
    const syncKeys = () => {
      if (this.joyTouchId !== null || this.driveActivePointers.size > 0) return;
      let ix = 0;
      let iy = 0;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ix -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ix += 1;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) iy += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) iy -= 1;
      this.engine.inputX = ix;
      this.engine.inputY = iy;
      const shift = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
      this.engine.sprinting = shift;
      this.engine.boostPressed = shift;
      if (!this.lastSnap?.activeVehicle) {
        this.engine.setBlocking(this.keys.has('KeyQ') || this.keys.has('KeyL'));
      }
    };

    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || this.editingLayout) return;
      this.keys.add(e.code);
      syncKeys();
      if (e.code === 'KeyE') this.engine.triggerInteract();
      else if (e.code === 'Space') this.engine.triggerJump();
      else if (e.code === 'KeyF') this.engine.toggleNearestVehicle();
      else if (e.code === 'KeyB') this.engine.ringBell();
      else if (e.code === 'KeyJ') this.engine.triggerAttack('punch');
      else if (e.code === 'KeyK') this.engine.triggerAttack('danda');
      else if (e.code === 'KeyU') this.engine.triggerAttack('kick');
      else if (e.code === 'KeyC') this.engine.toggleCrouch();
      else if (e.code === 'KeyZ') this.engine.toggleProne();
      else if (e.code === 'KeyR') this.engine.toggleSprintLock();
      else if (e.code === 'KeyL' && this.lastSnap?.activeVehicle) this.engine.cycleHeadlightMode();
      else if (e.code === 'KeyH') this.engine.quickHeal();
      else if (e.code === 'KeyM') this.engine.setShopMode(this.lastSnap?.shopMode === 'map' ? null : 'map');
      else if (e.code === 'KeyG') this.engine.setShopMode(this.lastSnap?.shopMode === 'garage' ? null : 'garage');
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      syncKeys();
    });
  }

  public update(snap: HudSnapshot): void {
    this.lastSnap = snap;
    const titleEl = this.root.querySelector('#title-screen') as HTMLElement;
    const hudEl = this.root.querySelector('#game-hud') as HTMLElement;
    titleEl.style.display = snap.started ? 'none' : 'flex';
    hudEl.style.display = snap.started ? 'block' : 'none';
    if (!snap.started) return;

    // Apply saved custom button layout whenever it changes (outside active editor drag)
    if (!this.editingLayout) {
      const lKey = JSON.stringify(snap.settings.buttonLayout || {});
      if (lKey !== this.lastAppliedLayoutKey) {
        this.lastAppliedLayoutKey = lKey;
        this.applyLayoutStyles(snap.settings.buttonLayout || {});
      }
    }

    (this.root.querySelector('#hud-stage-badge') as HTMLElement).textContent = `L${snap.level}`;
    (this.root.querySelector('#hud-name') as HTMLElement).textContent = snap.playerName;
    (this.root.querySelector('#hud-money') as HTMLElement).textContent = `₹${snap.rupees}`;
    (this.root.querySelector('#hud-age-meta') as HTMLElement).textContent = `Age ${snap.ageYears} • ${snap.lifeStageLabel.split(' ')[0]} • ${snap.xp} XP`;
    (this.root.querySelector('#hud-area') as HTMLElement).textContent = snap.isSwimming
      ? `${snap.currentArea} • SWIMMING`
      : `${snap.currentArea} • ${snap.currentSurface}`;

    // Mission Tracker Pill
    const mPill = this.root.querySelector('#btn-mission-pill') as HTMLElement;
    mPill.style.display = 'flex';
    if (snap.activeMission) {
      (this.root.querySelector('#hud-m-title') as HTMLElement).textContent = `L${snap.activeMission.level}: ${snap.activeMission.title}`;
      (this.root.querySelector('#hud-m-obj') as HTMLElement).textContent = `${snap.activeMission.objective} (${snap.activeMission.progress}/${snap.activeMission.goal})`;
    } else {
      (this.root.querySelector('#hud-m-title') as HTMLElement).textContent = `Sabhi ${snap.totalMissions} Missions Poore!`;
      (this.root.querySelector('#hud-m-obj') as HTMLElement).textContent = 'Khalilpura Ka Hero • Free Play';
    }

    const setBar = (key: keyof typeof snap.stats) => {
      const val = Math.round(snap.stats[key]);
      const bar = this.root.querySelector(`#bar-${key}`) as HTMLElement;
      const box = this.root.querySelector(`#need-${key}`) as HTMLElement;
      if (bar) {
        bar.style.width = `${val}%`;
        bar.className = val < 22 ? 'crit' : val < 45 ? 'low' : 'ok';
      }
      if (box) box.classList.toggle('alert', val < 22);
    };
    setBar('hunger');
    setBar('energy');
    setBar('thirst');
    setBar('hygiene');
    setBar('bladder');
    setBar('health');

    // Clock & Weather
    const wIconEl = this.root.querySelector('#hud-w-icon') as HTMLElement;
    wIconEl.innerHTML = snap.weather === 'barish' ? ICONS.rain : snap.weather === 'badal' ? ICONS.cloud : snap.weather === 'aandhi' ? ICONS.wind : ICONS.sun;
    (this.root.querySelector('#hud-clock') as HTMLElement).textContent = `Day ${snap.day} • ${snap.timeFormatted} • ${snap.timePhase}`;
    (this.root.querySelector('#hud-weather-tag') as HTMLElement).textContent = snap.weatherLabel;

    // Vehicle Speedo, Gear, Fuel, Condition & Speed-Lines FX
    const spEl = this.root.querySelector('#hud-speedo') as HTMLElement;
    const speedLines = this.root.querySelector('#speed-lines') as HTMLElement;
    if (snap.activeVehicle) {
      const av = snap.activeVehicle;
      const fuelPct = Math.round((av.fuel / Math.max(1, av.maxFuel)) * 100);
      const condPct = Math.round(av.condition);
      const fuelCol = fuelPct <= 18 ? '#f87171' : fuelPct <= 40 ? '#facc15' : '#4ade80';
      const condCol = condPct <= 35 ? '#f87171' : condPct <= 65 ? '#facc15' : '#38bdf8';
      spEl.style.display = 'block';
      spEl.innerHTML = `<span class="speedo-bar">
        <span class="speedo-gear ${av.reversing ? 'rev' : ''}">${av.gear}</span>
        <b>${av.speedKmh} km/h</b>${snap.boosting ? ' ⚡' : ''}
        <span>${av.name}</span>
        ${av.usesFuel ? `<span class="speedo-mini">⛽<span class="speedo-track"><i style="width:${fuelPct}%;background:${fuelCol}"></i></span>${fuelPct}%</span>` : ''}
        <span class="speedo-mini">🔧<span class="speedo-track"><i style="width:${condPct}%;background:${condCol}"></i></span>${condPct}%</span>
      </span>`;
      speedLines.style.opacity = snap.boosting ? '0.68' : av.speedKmh > 65 ? '0.28' : '0';
    } else {
      spEl.style.display = 'none';
      speedLines.style.opacity = '0';
    }

    // Distress Rescue Alert Pill
    const dPill = this.root.querySelector('#hud-distress-pill') as HTMLElement;
    if (snap.activeDistress) {
      dPill.style.display = 'flex';
      (this.root.querySelector('#distress-text') as HTMLElement).textContent =
        snap.activeDistress.phase === 'running'
          ? `${snap.activeDistress.messengerName} madad ke liye bhaag raha hai!`
          : `BACHAO! ${snap.activeDistress.badmashName} @ ${snap.activeDistress.locationName}`;
    } else {
      dPill.style.display = 'none';
    }

    // Damage Vignette Flash
    (this.root.querySelector('#damage-vignette') as HTMLElement).style.opacity = `${Math.min(0.85, snap.damageFlash * 0.85)}`;

    // Dramatic Story Chapter Cut-In Banner
    const sciEl = this.root.querySelector('#story-cutin') as HTMLElement;
    if (snap.storyCutIn) {
      sciEl.style.display = 'block';
      (this.root.querySelector('#sci-level') as HTMLElement).textContent = `CHAPTER ${snap.storyCutIn.level} / ${snap.totalMissions}`;
      (this.root.querySelector('#sci-title') as HTMLElement).textContent = snap.storyCutIn.title;
      (this.root.querySelector('#sci-story') as HTMLElement).textContent = snap.storyCutIn.story;
    } else {
      sciEl.style.display = 'none';
    }

    // Quick Heal pill
    const healBtn = this.root.querySelector('#btn-heal') as HTMLElement;
    if (snap.stats.health < 75) {
      healBtn.style.display = 'inline-flex';
      const lbl = snap.inventory.litti > 0 ? `Heal: Litti (${snap.inventory.litti})` : snap.inventory.sattu > 0 ? `Heal: Sattu (${snap.inventory.sattu})` : 'Chai Heal (₹25)';
      (this.root.querySelector('#lbl-heal') as HTMLElement).textContent = lbl;
    } else {
      healBtn.style.display = 'none';
    }

    // Badmash / Boss HP alert bar
    const bmEl = this.root.querySelector('#hud-badmash-bar') as HTMLElement;
    if (snap.nearbyBadmash) {
      bmEl.style.display = 'block';
      bmEl.classList.toggle('boss', !!snap.nearbyBadmash.isBoss);
      const cleanName = snap.nearbyBadmash.name.replace(/\s*\(BOSS\)/i, '');
      (this.root.querySelector('#bm-name') as HTMLElement).textContent = `${snap.nearbyBadmash.isBoss ? 'BOSS • ' : ''}${cleanName} (${snap.nearbyBadmash.hp}/${snap.nearbyBadmash.maxHp})`;
      (this.root.querySelector('#bm-fill') as HTMLElement).style.width = `${Math.round((snap.nearbyBadmash.hp / snap.nearbyBadmash.maxHp) * 100)}%`;
    } else {
      bmEl.style.display = 'none';
    }

    (this.root.querySelector('#btn-mute') as HTMLElement).innerHTML = snap.muted ? ICONS.mute : ICONS.volume;
    this.root.querySelector('#btn-speech')!.classList.toggle('active-chip', snap.speechEnabled);
    const gLbl = GRAPHICS_PRESETS[snap.settings.graphicsMode].label;
    const fpsCap = FPS_PRESETS[snap.settings.fpsMode].cap;
    const drsPct = Math.round((snap.drsScale ?? 1) * 100);
    const fpsEl = this.$el('#hud-fps');
    if (fpsEl) fpsEl.textContent = `${gLbl} • ${snap.fps}/${fpsCap} FPS${drsPct < 98 ? ` • DRS ${drsPct}%` : ''}`;

    // v9 Top Compass Bar (heading + active waypoint distance!)
    const deg = (((-snap.playerYaw + Math.PI) * 180) / Math.PI + 360) % 360;
    const cardinals = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const cDir = cardinals[Math.round(deg / 45) % 8];
    const cdEl = this.$el('#compass-dir');
    if (cdEl) cdEl.textContent = `${cDir} ${Math.round(deg)}°`;
    const cwEl = this.$el('#compass-wp');
    if (cwEl) {
      if (snap.waypoint) {
        const wd = Math.round(Math.hypot(snap.waypoint.x - snap.playerX, snap.waypoint.z - snap.playerZ));
        cwEl.textContent = `${snap.waypoint.label} • ${wd}m`;
      } else {
        cwEl.textContent = snap.currentArea;
      }
    }

    // Weather Screen-Edge FX & Underwater Swimming Tint (zero WebGL cost!)
    const wfx = this.$el('#weather-edge-fx');
    if (wfx) {
      wfx.classList.toggle('rain-on', snap.weather === 'barish' && !snap.inInterior);
      wfx.classList.toggle('wind-on', snap.weather === 'aandhi' && !snap.inInterior);
    }
    const uwt = this.$el('#underwater-tint');
    if (uwt) uwt.classList.toggle('on', !!snap.isSwimming);

    // Photo Mode UI hide + filter toggle (ONLY applied in Photo Mode!)
    const gameHud = this.$el('#game-hud');
    const photoOn = !!snap.photoMode;
    gameHud?.classList.toggle('photo-active', photoOn);
    const pBar = this.$el('#photo-bar');
    if (pBar) pBar.style.display = photoOn ? 'flex' : 'none';
    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
    if (canvas) {
      const f = photoOn ? (snap.photoFilter ?? 'none') : 'none';
      if (f !== this.lastCanvasFilter) {
        this.lastCanvasFilter = f;
        canvas.style.filter =
          f === 'warm'
            ? 'sepia(0.28) saturate(1.28) brightness(1.04)'
            : f === 'vintage'
              ? 'sepia(0.55) contrast(0.95) brightness(0.96)'
              : f === 'vivid'
                ? 'saturate(1.42) contrast(1.08)'
                : f === 'noir'
                  ? 'grayscale(1) contrast(1.18)'
                  : 'none';
      }
    }

    // Active Race / Delivery Pill
    const rPill = this.$el('#race-pill');
    if (rPill) {
      if (snap.activeRace) {
        rPill.style.display = 'inline-flex';
        const rTxt = this.$el('#race-pill-txt');
        if (rTxt) {
          rTxt.textContent = `${snap.activeRace.title} • CP ${snap.activeRace.cpIdx + 1}/${snap.activeRace.cpTotal} • ${Math.max(0, Math.ceil(snap.activeRace.timeLeft))}s`;
        }
      } else {
        rPill.style.display = 'none';
      }
    }

    // Random Village Encounter Pill
    const ePill = this.$el('#enc-pill');
    if (ePill) {
      if (snap.activeEncounter) {
        ePill.style.display = 'inline-flex';
        const eTxt = this.$el('#enc-pill-txt');
        if (eTxt) eTxt.textContent = `${snap.activeEncounter.title} (+₹${snap.activeEncounter.rewardRs})`;
      } else {
        ePill.style.display = 'none';
      }
    }

    // Thermal Cool Smooth Mode suggestion pill
    const cPill = this.$el('#cool-pill');
    if (cPill) cPill.style.display = snap.coolModeSuggested ? 'inline-flex' : 'none';

    // Gentle auto-fade when player idles >5.5s (never fades during modal/edit/photo!)
    if (!this.editingLayout && !snap.shopMode && !snap.paused && !photoOn && !this.radialOpen) {
      if (performance.now() - this.lastTouchTs > 5500) {
        gameHud?.classList.add('hud-idle');
      }
    } else {
      gameHud?.classList.remove('hud-idle');
    }

    // Live oscillating Cricket & Fishing timing needles (zero modal re-render!)
    if (snap.shopMode === 'hub') {
      const cn = this.root.querySelector('#cricket-needle') as HTMLElement | null;
      if (cn && snap.cricket) cn.style.left = `${snap.cricket.cursor}%`;
      const fn = this.root.querySelector('#fish-needle') as HTMLElement | null;
      if (fn && snap.fishing) fn.style.left = `${snap.fishing.reelCursor}%`;
    }

    // Waypoint
    const wpPill = this.root.querySelector('#hud-waypoint-pill') as HTMLElement;
    if (snap.waypoint) {
      wpPill.style.display = 'flex';
      const dist = Math.round(Math.hypot(snap.waypoint.x - snap.playerX, snap.waypoint.z - snap.playerZ));
      (this.root.querySelector('#hud-wp-text') as HTMLElement).textContent = `${snap.waypoint.label} • ${dist}m`;
    } else {
      wpPill.style.display = 'none';
    }

    // Single Capsule Message Queue (suppressed cleanly during Story Cut-In & active Dialogue)
    const toastEl = this.$el('#hud-toast');
    if (toastEl) {
      if (snap.toast && !snap.storyCutIn && !snap.activeDialogue) {
        if (snap.toast.id !== this.lastToastId) {
          this.lastToastId = snap.toast.id;
          toastEl.textContent = snap.toast.text;
          toastEl.className = `hud-toast tone-${snap.toast.tone}`;
          // Force CSS keyframe restart cleanly for the next capsule in queue
          void toastEl.offsetWidth;
          toastEl.className = `hud-toast tone-${snap.toast.tone} capsule-enter`;
        }
        toastEl.style.display = 'inline-flex';
      } else {
        toastEl.style.display = 'none';
      }
    }

    // Floating Damage / XP Popups
    (this.root.querySelector('#popup-layer') as HTMLElement).innerHTML = snap.floatingPopups
      .map((f) => `<div class="float-pop" style="left:${f.sx}%;top:${f.sy}%;color:${f.color};opacity:${Math.min(1, f.life * 1.4)}">${f.text}</div>`)
      .join('');

    // Busy bar
    const busyEl = this.root.querySelector('#busy-overlay') as HTMLElement;
    if (snap.busyAction) {
      busyEl.style.display = 'block';
      (this.root.querySelector('#busy-label') as HTMLElement).textContent = snap.busyAction.label;
      (this.root.querySelector('#busy-fill') as HTMLElement).style.width = `${Math.round(snap.busyAction.progress * 100)}%`;
    } else {
      busyEl.style.display = 'none';
    }

    // Typewriter Voice Dialogue Box
    const dlgEl = this.root.querySelector('#dialogue-box') as HTMLElement;
    if (snap.activeDialogue) {
      dlgEl.style.display = 'block';
      if (this.lastDlgSeq !== snap.activeDialogue.seq) {
        this.lastDlgSeq = snap.activeDialogue.seq;
        this.dlgTimer = 0;
      }
      this.dlgTimer += 0.08;
      const full = snap.activeDialogue.text;
      const chars = Math.min(full.length, Math.floor(this.dlgTimer * 26));
      (this.root.querySelector('#dlg-name') as HTMLElement).textContent = snap.activeDialogue.npcName;
      (this.root.querySelector('#dlg-role') as HTMLElement).textContent = snap.activeDialogue.role;
      (this.root.querySelector('#dlg-text') as HTMLElement).textContent = full.slice(0, chars);
      (this.root.querySelector('#dlg-friend') as HTMLElement).textContent = `${snap.activeDialogue.friendship}%`;
      (this.root.querySelector('#dlg-speak-ind') as HTMLElement).textContent = chars < full.length ? 'Bol rahe hain...' : 'Poora suna';
    } else {
      dlgEl.style.display = 'none';
    }

    // Switch between Dedicated Driving Panel vs On-Foot Controls (unless editing layout!)
    if (!this.editingLayout) {
      const driving = !!snap.activeVehicle;
      const useButtons = driving && snap.settings.driveMode === 'buttons';
      (this.root.querySelector('#foot-controls') as HTMLElement).style.display = driving ? 'none' : 'flex';
      (this.root.querySelector('#joy-zone') as HTMLElement).style.display = useButtons ? 'none' : 'flex';
      (this.root.querySelector('#drive-panel') as HTMLElement).style.display = driving ? 'block' : 'none';
      (this.root.querySelector('#drive-steer-group') as HTMLElement).style.display = useButtons ? 'flex' : 'none';
    }

    // Driving panel live values
    (this.root.querySelector('#boost-fill') as HTMLElement).style.width = `${Math.round(snap.boostFuel)}%`;
    (this.root.querySelector('#lbl-drv-light') as HTMLElement).textContent = snap.headlightMode.toUpperCase();
    this.root.querySelector('#btn-drv-light')!.classList.toggle('active-util', snap.headlightMode !== 'off');

    // On-foot Action Buttons states
    this.root.querySelector('#btn-danda')!.classList.toggle('active', snap.dandaEquipped);
    this.root.querySelector('#btn-block')!.classList.toggle('active', snap.blocking);
    this.root.querySelector('#btn-crouch')?.classList.toggle('stance-on', snap.stance === 'crouch');
    this.root.querySelector('#btn-prone')?.classList.toggle('stance-on', snap.stance === 'prone');
    this.root.querySelector('#btn-sprint-lock')?.classList.toggle('sprint-on', !!snap.sprintLocked);
    this.root.querySelector('#btn-cycle')!.classList.toggle('active', !!snap.activeVehicle);
    (this.root.querySelector('#lbl-veh') as HTMLElement).textContent = snap.activeVehicle ? 'Exit' : 'Ride';
    (this.root.querySelector('#lbl-horn') as HTMLElement).textContent = snap.activeVehicle?.kind === 'cycle' ? 'Bell' : 'Horn';

    const actBtn = this.root.querySelector('#btn-action') as HTMLElement;
    const actIcon = this.root.querySelector('#act-icon') as HTMLElement;
    const actLabel = this.root.querySelector('#act-label') as HTMLElement;
    const actSub = this.root.querySelector('#act-sub') as HTMLElement;
    if (snap.nearbyInteract) {
      actBtn.classList.add('ready');
      actIcon.innerHTML = ICONS[snap.nearbyInteract.icon] || ICONS.talk;
      actLabel.textContent =
        snap.nearbyInteract.kind === 'door_toggle'
          ? snap.doorOpen
            ? 'Darwaza Band'
            : 'Darwaza Kholo'
          : snap.nearbyInteract.kind === 'window_toggle'
            ? snap.windowOpen
              ? 'Khidki Band'
              : 'Khidki Kholo'
            : snap.nearbyInteract.label;
      actSub.textContent = snap.nearbyInteract.sublabel;
    } else if (snap.nearbyNpc) {
      actBtn.classList.add('ready');
      actIcon.innerHTML = ICONS.talk;
      actLabel.textContent = `Baat: ${snap.nearbyNpc.name.split(' ')[0]}`;
      actSub.textContent = `${snap.nearbyNpc.role.toUpperCase()} • Namaste`;
    } else {
      actBtn.classList.remove('ready');
      actIcon.innerHTML = ICONS.talk;
      actLabel.textContent = 'Ghoomo';
      actSub.textContent = 'Pass jao';
    }

    // Phase 4 Contextual Village Animal Care Card
    const aniCard = this.root.querySelector('#animal-card') as HTMLElement;
    const ani = snap.nearbyAnimal;
    if (ani && !snap.activeDialogue && !snap.shopMode && !snap.paused && snap.started) {
      aniCard.style.display = 'block';
      (this.root.querySelector('#ani-name') as HTMLElement).textContent = ani.name;
      (this.root.querySelector('#ani-meta') as HTMLElement).textContent = `${ani.hindiSpecies} • ${ani.stateLabel}`;
      (this.root.querySelector('#ani-hunger') as HTMLElement).style.width = `${ani.hunger}%`;
      (this.root.querySelector('#ani-thirst') as HTMLElement).style.width = `${ani.thirst}%`;
      (this.root.querySelector('#ani-happy') as HTMLElement).style.width = `${ani.happiness}%`;
      const aKey = `${ani.id}_${ani.canMilk ? 1 : 0}_${ani.eggsAvailable}_${ani.actions.join(',')}`;
      if (aKey !== this.lastAnimalKey) {
        this.lastAnimalKey = aKey;
        const wrap = this.root.querySelector('#ani-actions') as HTMLElement;
        wrap.innerHTML = '';
        const isBird = ani.species === 'chicken' || ani.species === 'rooster';
        for (const ac of ani.actions) {
          const b = document.createElement('button');
          b.className = 'ani-btn';
          if (ac === 'feed') b.textContent = isBird ? 'Daana Do' : 'Chara Do';
          else if (ac === 'water') b.textContent = 'Paani Do';
          else if (ac === 'pet') b.textContent = 'Pyar Karo';
          else if (ac === 'milk') {
            b.textContent = ani.canMilk ? 'Doodh Doho' : 'Doodh (Wait)';
            if (ani.canMilk) b.classList.add('ready');
          } else if (ac === 'egg') {
            b.textContent = ani.eggsAvailable > 0 ? `Ande (${ani.eggsAvailable})` : 'Anda (0)';
            if (ani.eggsAvailable > 0) b.classList.add('ready');
          }
          b.addEventListener('click', (ev) => {
            ev.stopPropagation();
            this.engine.interactAnimal(ani.id, ac);
          });
          wrap.appendChild(b);
        }
      }
    } else {
      aniCard.style.display = 'none';
      this.lastAnimalKey = '';
    }

    const nowMs = performance.now();
    if (this.minimapCanvas && nowMs - this.lastMinimapTs >= 220) {
      this.lastMinimapTs = nowMs;
      this.drawMap(this.minimapCanvas, snap, 128, false);
    }

    const p5Key = `${this.kiranaTab}_${this.missionTab}_${snap.inTemplateInterior ? 1 : 0}_${snap.karma}_${Math.round(snap.stats.happiness)}_${snap.outfit?.outfitId ?? ''}_${snap.outfit?.hairId ?? ''}_${snap.activeEvent?.id ?? ''}_${snap.inventory.dhaan}_${snap.inventory.gehun}_${snap.inventory.sarson}_${snap.inventory.makka}_${snap.inventory.milk}_${snap.inventory.eggs ?? 0}_${snap.inventory.litti}_${snap.inventory.sattu}_${snap.transactions?.length ?? 0}_${snap.dailyMissions?.map((d) => `${d.progress}${d.completed ? 1 : 0}`).join('') ?? ''}`;
    const vKey = `${snap.activeVehicle?.id ?? ''}_${snap.garageVehicles?.map((v) => `${v.owned ? 1 : 0}:${v.color}:${v.fuel}:${v.condition}:${v.upgrades.engine}${v.upgrades.brakes}${v.upgrades.tank}${v.upgrades.body}`).join('|') ?? ''}`;
    const sKey = `${snap.settings.graphicsMode}_${snap.settings.fpsMode}_${snap.settings.colorMode}_${snap.settings.shadowQuality ?? ''}_${snap.settings.effectsQuality ?? ''}_${snap.settings.season ?? ''}_${Math.round((snap.settings.musicVolume ?? 0.35) * 100)}_${Math.round((snap.settings.ambienceVolume ?? 0.75) * 100)}_${Math.round((snap.settings.sfxVolume ?? 0.85) * 100)}_${snap.muted ? 1 : 0}_${snap.settings.driveMode}_${snap.settings.steerSensitivity}_${snap.settings.cameraSensitivity}_${snap.settings.joySensitivity ?? 1.0}_${snap.settings.camDistance ?? 4.6}_${snap.settings.headlightMode}_${this.settingsTab}`;
    const v9Key = `${this.hubTab}_${snap.cricket?.active ? 1 : 0}:${snap.cricket?.ballsLeft ?? 0}:${snap.cricket?.runs ?? 0}:${snap.cricket?.finished ? 1 : 0}_${snap.fishing?.phase ?? ''}:${snap.v9?.fishCaught ?? 0}:${snap.v9?.hasFishingRod ? 1 : 0}_${snap.akhara?.active ? 1 : 0}:${snap.akhara?.playerHp ?? 0}:${snap.akhara?.oppHp ?? 0}_${snap.v9?.collectedIds.length ?? 0}_${snap.v9?.unlockedBadges.length ?? 0}_${snap.v9?.empire.length ?? 0}_${snap.v9?.loginStreak ?? 0}_${Object.values(snap.v9?.skills || {}).join('')}`;
    const modalKey = `${snap.paused}_${snap.shopMode}_${snap.rupees}_${snap.dukanStock}_${snap.dukanOpen}_${snap.married}_${snap.childrenCount}_${snap.houseLevel}_${snap.weather}_${snap.timeSpeed}_${snap.autoWeather}_${snap.timePhase}_${snap.missionsDone}_${snap.level}_${sKey}_${p5Key}_${vKey}_${v9Key}`;
    if (modalKey !== this.lastModalKey) {
      this.lastModalKey = modalKey;
      this.renderModal(snap);
    }
    if (this.fullMapCanvas && snap.shopMode === 'map') {
      this.drawMap(this.fullMapCanvas, snap, 320, true);
    }

    const sumBackdrop = this.root.querySelector('#summary-modal') as HTMLElement;
    if (snap.lifeComplete && sumBackdrop.style.display === 'none') {
      sumBackdrop.style.display = 'flex';
      const sc = this.root.querySelector('#summary-card') as HTMLElement;
      sc.innerHTML = `
        <div class="modal-head"><h2>Ek Shandaar Zindagi Poori Hui!</h2></div>
        <p style="margin:6px 0 12px;opacity:.9"><b>${snap.playerName}</b> (Gen ${snap.generation}) — ${snap.ageYears} saal in Khalilpura!</p>
        <div class="stats-grid">
          <div><b>₹${snap.rupees}</b><span>Daulat</span></div>
          <div><b>Level ${snap.level}</b><span>Hero Level</span></div>
          <div><b>${snap.missionsDone}/${snap.totalMissions}</b><span>Missions</span></div>
          <div><b>${snap.badmashDefeated}</b><span>Badmash Haraye</span></div>
          <div><b>${snap.totalHarvests}</b><span>Fasal</span></div>
          <div><b>${snap.karma}</b><span>Karma</span></div>
        </div>
        <div style="margin-top:14px;display:flex;gap:10px;justify-content:center">
          <button class="btn-primary" id="btn-next-gen">Nayi Peedhi Shuru</button>
        </div>
      `;
      sc.querySelector('#btn-next-gen')!.addEventListener('click', () => {
        sumBackdrop.style.display = 'none';
        this.engine.startNextGeneration();
      });
    }
  }

  private renderModal(snap: HudSnapshot): void {
    const backdrop = this.root.querySelector('#modal-backdrop') as HTMLElement;
    const card = this.root.querySelector('#modal-card') as HTMLElement;

    if (snap.paused) {
      backdrop.style.display = 'flex';
      card.innerHTML = `
        <div class="modal-head"><h2>Khalilpura: Zindagi — Paused</h2><button class="icon-btn" id="m-close">${ICONS.close}</button></div>
        <div class="modal-list">
          <button class="btn-primary" id="p-resume">Wapas Khele (Resume)</button>
          ${snap.inTemplateInterior ? `<button class="btn-secondary" id="p-exit-room">Bahar Niklo (${snap.interiorTitle ?? 'Room'})</button>` : ''}
          <button class="btn-secondary" id="p-garage">Vehicles & Garage (${snap.garageVehicles?.length ?? 6} • Fuel/Paint)</button>
          <button class="btn-secondary" id="p-bag">Bag & Hisab (Inventory • ₹${snap.rupees})</button>
          <button class="btn-secondary" id="p-wardrobe">Kapde & Baal (Wardrobe)</button>
          <button class="btn-secondary" id="p-events">Gaon Ke Utsav (Events)</button>
          <button class="btn-secondary" id="p-missions">Missions: Story (${snap.missionsDone}/${snap.totalMissions}) & Daily</button>
          <button class="btn-secondary" id="p-settings">Graphics, FPS & Custom Buttons</button>
          <button class="btn-secondary" id="p-save-new">Nayi Zindagi Start</button>
        </div>
        <p class="hint-text">On-Foot: Joystick + Camera Drag • Danda(K) / Mukka(J) / Laat(U) / Jump-Slam(Space+Attack) / Bachao(Q)<br/>Driving: Left/Right + Gas/Brake/Reverse + Boost(Shift) + Light(L) + Horn(B) + Garage(G)!</p>
      `;
      card.querySelector('#m-close')!.addEventListener('click', () => this.engine.setPaused(false));
      card.querySelector('#p-resume')!.addEventListener('click', () => this.engine.setPaused(false));
      card.querySelector('#p-exit-room')?.addEventListener('click', () => {
        this.engine.setPaused(false);
        this.engine.exitTemplateInterior();
      });
      card.querySelector('#p-garage')!.addEventListener('click', () => {
        this.engine.setPaused(false);
        this.engine.setShopMode('garage');
      });
      card.querySelector('#p-bag')!.addEventListener('click', () => {
        this.engine.setPaused(false);
        this.engine.setShopMode('inventory');
      });
      card.querySelector('#p-wardrobe')!.addEventListener('click', () => {
        this.engine.setPaused(false);
        this.engine.setShopMode('wardrobe');
      });
      card.querySelector('#p-events')!.addEventListener('click', () => {
        this.engine.setPaused(false);
        this.engine.setShopMode('events');
      });
      card.querySelector('#p-settings')!.addEventListener('click', () => {
        this.engine.setPaused(false);
        this.engine.setShopMode('settings');
      });
      card.querySelector('#p-missions')!.addEventListener('click', () => {
        this.engine.setPaused(false);
        this.engine.setShopMode('missions');
      });
      card.querySelector('#p-save-new')!.addEventListener('click', () => this.engine.startGame(true, snap.playerName));
      return;
    }

    if (!snap.shopMode) {
      backdrop.style.display = 'none';
      this.fullMapCanvas = null;
      return;
    }
    backdrop.style.display = 'flex';

    if (snap.shopMode === 'settings') {
      const s: GameSettings = snap.settings;
      const gKeys: GraphicsMode[] = ['smooth', 'balanced', 'ultra', 'ultra_extreme'];
      const fKeys: FpsMode[] = ['battery', 'medium', 'high', 'ultra', 'extreme', 'extreme_plus', 'ultra_120', 'ultra_144'];
      const cKeys: ColorMode[] = ['classic', 'colorful', 'realistic', 'soft', 'movie'];
      const hKeys: HeadlightMode[] = ['auto', 'low', 'high', 'off'];

      const sqKeys: ShadowQuality[] = ['off', 'low', 'medium', 'high'];
      const eqKeys: EffectsQuality[] = ['low', 'medium', 'high'];
      const musPct = Math.round((s.musicVolume ?? 0.35) * 100);
      const ambPct = Math.round((s.ambienceVolume ?? 0.75) * 100);
      const sfxPct = Math.round((s.sfxVolume ?? 0.85) * 100);

      const bodyHtml =
        this.settingsTab === 'graphics'
          ? `<div class="sec-title">Graphics Quality (Low / Medium / High)</div>
             <div class="set-grid">
               ${gKeys
                 .map(
                   (k) => `<button class="chip-btn tall ${s.graphicsMode === k ? 'active' : ''}" data-gfx="${k}">
                     <b>${GRAPHICS_PRESETS[k].label}</b><small>${GRAPHICS_PRESETS[k].desc}</small>
                   </button>`,
                 )
                 .join('')}
             </div>
             <div class="sec-title" style="margin-top:10px">Shadow Quality</div>
             <div class="chip-grid">
               ${sqKeys.map((k) => `<button class="chip-btn ${(s.shadowQuality ?? 'medium') === k ? 'active' : ''}" data-sq="${k}">${k.toUpperCase()}</button>`).join('')}
             </div>
             <div class="sec-title" style="margin-top:10px">Effects Quality (Rain, Dust, Fireflies)</div>
             <div class="chip-grid">
               ${eqKeys.map((k) => `<button class="chip-btn ${(s.effectsQuality ?? 'high') === k ? 'active' : ''}" data-eq="${k}">${k.toUpperCase()}</button>`).join('')}
             </div>
             <button class="btn-secondary" style="width:100%;margin-top:10px" id="btn-auto-gfx">Auto-Detect Best for This Device</button>`
          : this.settingsTab === 'fps'
            ? `<div class="sec-title">Frame Rate (FPS Cap)</div>
               <div class="chip-grid">
                 ${fKeys
                   .map((k) => `<button class="chip-btn ${s.fpsMode === k ? 'active' : ''}" data-fps="${k}">${FPS_PRESETS[k].label}</button>`)
                   .join('')}
               </div>
               <div class="sec-title" style="margin-top:12px">Colour Mode (5 Presets)</div>
               <div class="chip-grid">
                 ${cKeys
                   .map(
                     (k) => `<button class="chip-btn color-chip ${s.colorMode === k ? 'active' : ''}" data-col="${k}">
                       <i class="swatch sw-${k}"></i>${COLOR_PRESETS[k].label}
                     </button>`,
                   )
                   .join('')}
               </div>`
            : this.settingsTab === 'audio'
              ? `<div class="sec-title">Bansuri Music Volume: <b>${musPct}%</b></div>
                 <input id="rng-vol-music" class="wide-range" type="range" min="0" max="100" step="5" value="${musPct}" />
                 <div class="sec-title" style="margin-top:12px">Village Ambience (Birds, Bazar, Pokhar, Mandir, Masjid): <b>${ambPct}%</b></div>
                 <input id="rng-vol-amb" class="wide-range" type="range" min="0" max="100" step="5" value="${ambPct}" />
                 <div class="sec-title" style="margin-top:12px">SFX (Footsteps, Animals, Horn, Vehicles, Chimes): <b>${sfxPct}%</b></div>
                 <input id="rng-vol-sfx" class="wide-range" type="range" min="0" max="100" step="5" value="${sfxPct}" />
                 <button class="btn-secondary" style="width:100%;margin-top:14px" id="btn-mute-all">${snap.muted ? 'Unmute All Sound' : 'Mute All Sound'}</button>`
              : this.settingsTab === 'driving'
                ? `<div class="sec-title">Steering Style</div>
                   <div class="chip-grid">
                     <button class="chip-btn ${s.driveMode === 'buttons' ? 'active' : ''}" data-dm="buttons">Left/Right + Gas/Brake</button>
                     <button class="chip-btn ${s.driveMode === 'joystick' ? 'active' : ''}" data-dm="joystick">Virtual Joystick</button>
                   </div>
                   <div class="sec-title" style="margin-top:12px">Steering Sensitivity: <b>${s.steerSensitivity.toFixed(1)}x</b></div>
                   <input id="rng-sens" class="wide-range" type="range" min="0.6" max="1.6" step="0.1" value="${s.steerSensitivity}" />
                   <div class="sec-title" style="margin-top:12px">Vehicle Headlight Mode</div>
                   <div class="chip-grid">
                     ${hKeys.map((k) => `<button class="chip-btn ${s.headlightMode === k ? 'active' : ''}" data-hl="${k}">${k.toUpperCase()}</button>`).join('')}
                   </div>`
                : `<div class="sec-title">Camera Sensitivity: <b>${(s.cameraSensitivity ?? 1.0).toFixed(1)}x</b></div>
                   <input id="rng-cam-sens" class="wide-range" type="range" min="0.5" max="1.8" step="0.1" value="${s.cameraSensitivity ?? 1.0}" />
                   <div class="sec-title" style="margin-top:10px">TPP View Distance: <b>${(s.camDistance ?? 4.6).toFixed(1)}m</b></div>
                   <input id="rng-cam-dist" class="wide-range" type="range" min="2.8" max="9.0" step="0.2" value="${s.camDistance ?? 4.6}" />
                   <div class="sec-title" style="margin-top:10px">Joystick Speed Controller: <b>${(s.joySensitivity ?? 1.0).toFixed(1)}x</b></div>
                   <input id="rng-joy-sens" class="wide-range" type="range" min="0.5" max="1.6" step="0.1" value="${s.joySensitivity ?? 1.0}" />
                   <div class="sec-title" style="margin-top:14px">Custom HUD Layout Editor</div>
                   <div class="modal-list">
                     <button class="btn-primary" id="btn-open-cust">Customize Buttons (Drag, Resize & Save)</button>
                     <button class="btn-secondary" id="btn-reset-cust">Reset Default Button Positions</button>
                   </div>
                   <div class="sec-title" style="margin-top:14px">Live Action Event</div>
                   <button class="btn-secondary" style="width:100%" id="btn-test-rescue">Gaon Ki Madad (Trigger Distress Event)</button>`;

      card.innerHTML = `
        <div class="modal-head"><h2>Settings • Khalilpura: Zindagi</h2><button class="icon-btn" id="m-close">${ICONS.close}</button></div>
        <div class="tab-bar">
          <button class="${this.settingsTab === 'graphics' ? 'active' : ''}" data-stab="graphics">Graphics</button>
          <button class="${this.settingsTab === 'fps' ? 'active' : ''}" data-stab="fps">FPS/Color</button>
          <button class="${this.settingsTab === 'audio' ? 'active' : ''}" data-stab="audio">Audio</button>
          <button class="${this.settingsTab === 'driving' ? 'active' : ''}" data-stab="driving">Driving</button>
          <button class="${this.settingsTab === 'controls' ? 'active' : ''}" data-stab="controls">Controls</button>
        </div>
        ${bodyHtml}
      `;
      card.querySelector('#m-close')!.addEventListener('click', () => this.engine.setShopMode(null));
      card.querySelectorAll('[data-stab]').forEach((el) =>
        el.addEventListener('click', () => {
          this.settingsTab = el.getAttribute('data-stab') as typeof this.settingsTab;
          this.renderModal(snap);
        }),
      );
      card.querySelectorAll('[data-gfx]').forEach((el) =>
        el.addEventListener('click', () => this.engine.updateSettings({ graphicsMode: el.getAttribute('data-gfx') as GraphicsMode })),
      );
      card.querySelectorAll('[data-sq]').forEach((el) =>
        el.addEventListener('click', () => this.engine.updateSettings({ shadowQuality: el.getAttribute('data-sq') as ShadowQuality })),
      );
      card.querySelectorAll('[data-eq]').forEach((el) =>
        el.addEventListener('click', () => this.engine.updateSettings({ effectsQuality: el.getAttribute('data-eq') as EffectsQuality })),
      );
      card.querySelector('#btn-auto-gfx')?.addEventListener('click', () => this.engine.applyAutoSettings());
      card.querySelectorAll('[data-fps]').forEach((el) =>
        el.addEventListener('click', () => this.engine.updateSettings({ fpsMode: el.getAttribute('data-fps') as FpsMode })),
      );
      card.querySelectorAll('[data-col]').forEach((el) =>
        el.addEventListener('click', () => this.engine.updateSettings({ colorMode: el.getAttribute('data-col') as ColorMode })),
      );
      card.querySelector('#rng-vol-music')?.addEventListener('input', (e) => {
        this.engine.updateSettings({ musicVolume: Number((e.target as HTMLInputElement).value) / 100 });
      });
      card.querySelector('#rng-vol-amb')?.addEventListener('input', (e) => {
        this.engine.updateSettings({ ambienceVolume: Number((e.target as HTMLInputElement).value) / 100 });
      });
      card.querySelector('#rng-vol-sfx')?.addEventListener('input', (e) => {
        this.engine.updateSettings({ sfxVolume: Number((e.target as HTMLInputElement).value) / 100 });
      });
      card.querySelector('#btn-mute-all')?.addEventListener('click', () => this.engine.toggleMute());
      card.querySelectorAll('[data-dm]').forEach((el) =>
        el.addEventListener('click', () => this.engine.updateSettings({ driveMode: el.getAttribute('data-dm') as 'buttons' | 'joystick' })),
      );
      card.querySelectorAll('[data-hl]').forEach((el) =>
        el.addEventListener('click', () => this.engine.updateSettings({ headlightMode: el.getAttribute('data-hl') as HeadlightMode })),
      );
      card.querySelector('#rng-sens')?.addEventListener('input', (e) => {
        this.engine.updateSettings({ steerSensitivity: Number((e.target as HTMLInputElement).value) });
      });
      card.querySelector('#rng-cam-sens')?.addEventListener('input', (e) => {
        this.engine.updateSettings({ cameraSensitivity: Number((e.target as HTMLInputElement).value) });
      });
      card.querySelector('#rng-cam-dist')?.addEventListener('input', (e) => {
        this.engine.updateSettings({ camDistance: Number((e.target as HTMLInputElement).value) });
      });
      card.querySelector('#rng-joy-sens')?.addEventListener('input', (e) => {
        this.engine.updateSettings({ joySensitivity: Number((e.target as HTMLInputElement).value) });
      });
      card.querySelector('#btn-open-cust')?.addEventListener('click', () => this.enterLayoutEditor());
      card.querySelector('#btn-reset-cust')?.addEventListener('click', () => this.engine.resetButtonLayout());
      card.querySelector('#btn-test-rescue')?.addEventListener('click', () => {
        this.engine.triggerDistressEvent();
        this.engine.setShopMode(null);
      });
    } else if (snap.shopMode === 'missions') {
      const dmList = snap.dailyMissions ?? [];
      const hist = snap.missionHistory ?? [];
      const body =
        this.missionTab === 'story'
          ? STORY_MISSIONS.map((m, idx) => {
              const done = idx < snap.missionsDone;
              const cur = snap.activeMission?.level === m.level;
              return `<div class="shop-row ${cur ? 'mission-cur' : done ? 'mission-done' : ''}">
                <div>
                  <strong>L${m.level}: ${m.title} ${done ? '✓' : cur ? '(ACTIVE)' : ''}</strong>
                  <span>${m.story}</span><br/>
                  <span style="color:var(--gold)">Goal: ${m.objective} • Reward: ₹${m.rewardRs} + ${m.rewardXp} XP</span>
                </div>
                <button class="mini-btn go" data-mwp="${idx}">${done ? 'Done' : 'Guide'}</button>
              </div>`;
            }).join('')
          : this.missionTab === 'daily'
            ? (dmList.length > 0
                ? dmList.map((d) => `<div class="shop-row ${d.completed ? 'mission-done' : 'mission-cur'}">
                    <div>
                      <strong>${d.title} ${d.completed ? '✓' : `(${d.progress}/${d.goal})`}</strong>
                      <span>${d.hindiDesc}</span><br/>
                      <span style="color:var(--gold)">Reward: ₹${d.rewardRs} + ${d.rewardXp} XP</span>
                    </div>
                    <b class="price-tag">${d.completed ? 'Done' : 'Active'}</b>
                  </div>`).join('')
                : `<p class="hint-text">Agla din shuru hone par naye mission milenge.</p>`)
            : (hist.length > 0
                ? hist.map((h) => `<div class="shop-row"><div><strong>✓ ${h}</strong></div></div>`).join('')
                : `<p class="hint-text">Abhi koi mission itihas nahi hai.</p>`);

      card.innerHTML = `
        <div class="modal-head"><h2>Missions & Utsav (${snap.missionsDone}/${snap.totalMissions})</h2><button class="icon-btn" id="m-close">${ICONS.close}</button></div>
        <div class="tab-bar">
          <button class="${this.missionTab === 'story' ? 'active' : ''}" data-mtab="story">Story</button>
          <button class="${this.missionTab === 'daily' ? 'active' : ''}" data-mtab="daily">Aaj Ke (${dmList.filter((d) => !d.completed).length})</button>
          <button class="${this.missionTab === 'history' ? 'active' : ''}" data-mtab="history">Itihas</button>
        </div>
        <div class="shop-items">${body}</div>
      `;
      card.querySelector('#m-close')!.addEventListener('click', () => this.engine.setShopMode(null));
      card.querySelectorAll('[data-mtab]').forEach((el) =>
        el.addEventListener('click', () => {
          this.missionTab = el.getAttribute('data-mtab') as typeof this.missionTab;
          this.renderModal(snap);
        }),
      );
      card.querySelectorAll('[data-mwp]').forEach((el) =>
        el.addEventListener('click', () => {
          const m = STORY_MISSIONS[Number(el.getAttribute('data-mwp'))];
          this.engine.setWaypoint(m.waypoint.x, m.waypoint.z, m.waypoint.label);
          this.engine.setShopMode(null);
        }),
      );
    } else if (snap.shopMode === 'chai') {
      card.innerHTML = `
        <div class="modal-head"><h2>Khalilpura Chai & Samosa Stall</h2><button class="icon-btn" id="m-close">${ICONS.close}</button></div>
        <div class="bal-line">Aapke paas: <b>₹${snap.rupees}</b></div>
        <div class="shop-items">
          ${CHAI_MENU.map(
            (m) => `<button class="shop-row" data-chai="${m.id}">
              <div><strong>${m.name}</strong><span>Bhookh ${m.hunger >= 0 ? '+' : ''}${m.hunger} • Pyaas ${m.thirst >= 0 ? '+' : ''}${m.thirst} • Khushi +${m.happy}</span></div>
              <b class="price-tag">₹${m.price}</b>
            </button>`,
          ).join('')}
        </div>
      `;
      card.querySelector('#m-close')!.addEventListener('click', () => this.engine.setShopMode(null));
      card.querySelectorAll('[data-chai]').forEach((el) => el.addEventListener('click', () => this.engine.buyChaiItem(el.getAttribute('data-chai')!)));
    } else if (snap.shopMode === 'kirana') {
      const sellKeys = Object.keys(SELL_PRICES) as Array<keyof typeof SELL_PRICES>;
      const txs = snap.transactions ?? [];
      const body =
        this.kiranaTab === 'buy'
          ? KIRANA_ITEMS.map(
              (m) => `<button class="shop-row" data-kirana="${m.id}">
                <div><strong>${m.name}</strong><span>${m.desc}</span></div>
                <b class="price-tag">₹${m.price}</b>
              </button>`,
            ).join('')
          : this.kiranaTab === 'sell'
            ? sellKeys.map((k) => {
                const qty = k === 'eggs' ? (snap.inventory.eggs ?? 0) : snap.inventory[k];
                return `<button class="shop-row" data-sell="${k}" ${qty <= 0 ? 'disabled style="opacity:.5"' : ''}>
                  <div><strong>${SELL_PRICES[k].label}</strong><span>Bag mein: <b>${qty}</b></span></div>
                  <b class="price-tag">+₹${SELL_PRICES[k].price}</b>
                </button>`;
              }).join('')
            : (txs.length > 0
                ? txs.slice(0, 15).map((t) => `<div class="shop-row">
                    <div><strong>${t.label}</strong><span>Din ${t.day} • ${t.time}</span></div>
                    <b class="price-tag" style="color:${t.amount >= 0 ? '#86efac' : '#fca5a5'}">${t.amount >= 0 ? '+' : ''}₹${t.amount}</b>
                  </div>`).join('')
                : `<p class="hint-text">Abhi koi len-den (transaction) nahi hua hai.</p>`);

      card.innerHTML = `
        <div class="modal-head"><h2>Kisan Kirana Dukan</h2><button class="icon-btn" id="m-close">${ICONS.close}</button></div>
        <div class="bal-line">Wallet: <b>₹${snap.rupees}</b> • Dukan mein Kharido, Becho aur Hisab dekho</div>
        <div class="tab-bar">
          <button class="${this.kiranaTab === 'buy' ? 'active' : ''}" data-ktab="buy">Kharido (Buy)</button>
          <button class="${this.kiranaTab === 'sell' ? 'active' : ''}" data-ktab="sell">Becho (Sell)</button>
          <button class="${this.kiranaTab === 'ledger' ? 'active' : ''}" data-ktab="ledger">Hisab</button>
        </div>
        <div class="shop-items">${body}</div>
        <div style="margin-top:8px;display:flex;gap:8px">
          ${snap.inTemplateInterior
            ? `<button class="btn-secondary" style="width:100%" id="k-exit-shop">Darwaza: Bahar Niklo</button>`
            : `<button class="btn-secondary" style="width:100%" id="k-enter-shop">Dukan Ke Andar Jao (Interior)</button>`}
        </div>
      `;
      card.querySelector('#m-close')!.addEventListener('click', () => this.engine.setShopMode(null));
      card.querySelector('#k-enter-shop')?.addEventListener('click', () => this.engine.enterShopInterior('kirana'));
      card.querySelector('#k-exit-shop')?.addEventListener('click', () => {
        this.engine.setShopMode(null);
        this.engine.exitTemplateInterior();
      });
      card.querySelectorAll('[data-ktab]').forEach((el) =>
        el.addEventListener('click', () => {
          this.kiranaTab = el.getAttribute('data-ktab') as typeof this.kiranaTab;
          this.renderModal(snap);
        }),
      );
      card.querySelectorAll('[data-kirana]').forEach((el) => el.addEventListener('click', () => this.engine.buyKiranaItem(el.getAttribute('data-kirana')!)));
      card.querySelectorAll('[data-sell]').forEach((el) => el.addEventListener('click', () => this.engine.sellInventoryItem(el.getAttribute('data-sell') as keyof typeof SELL_PRICES)));
    } else if (snap.shopMode === 'dukan_manage') {
      card.innerHTML = `
        <div class="modal-head"><h2>Apni Dukan Manager</h2><button class="icon-btn" id="m-close">${ICONS.close}</button></div>
        <div class="stats-grid">
          <div><b>${snap.dukanOpen ? 'KHULI' : 'BAND'}</b><span>Status</span></div>
          <div><b>${snap.dukanStock}</b><span>Stock</span></div>
          <div><b>₹${snap.dukanEarned}</b><span>Kul Kamai</span></div>
        </div>
        <div class="modal-list" style="margin-top:12px">
          <button class="btn-primary" id="dk-serve">Grahak Ko Becho (+₹35–60)</button>
          <button class="btn-secondary" id="dk-toggle">${snap.dukanOpen ? 'Dukan Band Karo' : 'Dukan Kholo (Auto Sale ON)'}</button>
          <button class="btn-secondary" id="dk-restock">Stock Lao (+8 items • ₹50)</button>
        </div>
      `;
      card.querySelector('#m-close')!.addEventListener('click', () => this.engine.setShopMode(null));
      card.querySelector('#dk-serve')!.addEventListener('click', () => this.engine.serveOneCustomer());
      card.querySelector('#dk-toggle')!.addEventListener('click', () => this.engine.toggleDukan());
      card.querySelector('#dk-restock')!.addEventListener('click', () => this.engine.restockDukan());
    } else if (snap.shopMode === 'farm_seed') {
      card.innerHTML = `
        <div class="modal-head"><h2>Beej Chuno (Select Crop)</h2><button class="icon-btn" id="m-close">${ICONS.close}</button></div>
        <div class="bal-line">Beej Pack: <b>${snap.inventory.seeds}</b> • ₹${snap.rupees}</div>
        <div class="shop-items">
          ${(Object.keys(CROP_META) as CropType[])
            .map(
              (c) => `<button class="shop-row" data-crop="${c}">
                <div><strong>${CROP_META[c].label}</strong><span>Sell Price: ₹${CROP_META[c].sellPrice}</span></div>
                <b class="price-tag">${snap.inventory.seeds > 0 ? '1 Pack' : `₹${CROP_META[c].seedCost}`}</b>
              </button>`,
            )
            .join('')}
        </div>
      `;
      card.querySelector('#m-close')!.addEventListener('click', () => this.engine.setShopMode(null));
      card.querySelectorAll('[data-crop]').forEach((el) => el.addEventListener('click', () => this.engine.plantCrop(el.getAttribute('data-crop') as CropType)));
    } else if (snap.shopMode === 'mausam') {
      card.innerHTML = `
        <div class="modal-head"><h2>Mausam & Samay Control</h2><button class="icon-btn" id="m-close">${ICONS.close}</button></div>
        <div class="sec-title">Weather (Mausam)</div>
        <div class="chip-grid">
          ${(['dhoop', 'badal', 'barish', 'kohra', 'aandhi'] as WeatherType[])
            .map((w) => `<button class="chip-btn ${snap.weather === w ? 'active' : ''}" data-w="${w}">${WEATHER_META[w].short}<br/><small>${WEATHER_META[w].hindi}</small></button>`)
            .join('')}
        </div>
        <div class="sec-title" style="margin-top:12px">Day-Night Cycle</div>
        <div class="chip-grid">
          <button class="chip-btn ${snap.timePhase === 'Subah' ? 'active' : ''}" data-t="6.5">Subah<br/><small>6:30 AM</small></button>
          <button class="chip-btn ${snap.timePhase === 'Dopahar' ? 'active' : ''}" data-t="12.5">Dopahar<br/><small>12:30 PM</small></button>
          <button class="chip-btn ${snap.timePhase === 'Shaam' ? 'active' : ''}" data-t="17.75">Shaam<br/><small>5:45 PM</small></button>
          <button class="chip-btn ${snap.timePhase === 'Raat' ? 'active' : ''}" data-t="21.5">Raat<br/><small>9:30 PM</small></button>
        </div>
        <div class="sec-title" style="margin-top:12px">Clock Speed & Auto Weather</div>
        <div class="chip-grid">
          <button class="chip-btn ${snap.timeSpeed === 1 ? 'active' : ''}" data-s="1">1x</button>
          <button class="chip-btn ${snap.timeSpeed === 5 ? 'active' : ''}" data-s="5">5x</button>
          <button class="chip-btn ${snap.timeSpeed === 20 ? 'active' : ''}" data-s="20">20x</button>
          <button class="chip-btn ${snap.autoWeather ? 'active' : ''}" id="w-auto">Auto</button>
        </div>
        <div class="sec-title" style="margin-top:12px">Season (Ritu)</div>
        <div class="chip-grid">
          ${(['auto', 'vasant', 'garmi', 'barsat', 'sardi'] as SeasonSetting[])
            .map((se) => `<button class="chip-btn ${(snap.settings.season ?? 'auto') === se ? 'active' : ''}" data-season="${se}">${se.toUpperCase()}</button>`)
            .join('')}
        </div>
      `;
      card.querySelector('#m-close')!.addEventListener('click', () => this.engine.setShopMode(null));
      card.querySelectorAll('[data-w]').forEach((el) => el.addEventListener('click', () => this.engine.setWeather(el.getAttribute('data-w') as WeatherType)));
      card.querySelectorAll('[data-t]').forEach((el) => el.addEventListener('click', () => this.engine.setTimeOfDay(Number(el.getAttribute('data-t')))));
      card.querySelectorAll('[data-s]').forEach((el) => el.addEventListener('click', () => this.engine.setTimeSpeed(Number(el.getAttribute('data-s')))));
      card.querySelector('#w-auto')!.addEventListener('click', () => this.engine.setAutoWeather(!snap.autoWeather));
      card.querySelectorAll('[data-season]').forEach((el) => el.addEventListener('click', () => this.engine.updateSettings({ season: el.getAttribute('data-season') as SeasonSetting })));
    } else if (snap.shopMode === 'life_panel') {
      const stageMeta = LIFE_STAGE_META[snap.lifeStage];
      card.innerHTML = `
        <div class="modal-head"><h2>${snap.playerName} • Level ${snap.level}</h2><button class="icon-btn" id="m-close">${ICONS.close}</button></div>
        <div class="bal-line"><b>${stageMeta.label}</b> • Age ${snap.ageYears} • Wallet <b>₹${snap.rupees}</b></div>
        <div class="stats-grid">
          <div><b>₹${snap.rupees}</b><span>Rupaye</span></div>
          <div><b>L${snap.houseLevel}</b><span>Apna Ghar</span></div>
          <div><b>${snap.missionsDone}/${snap.totalMissions}</b><span>Missions</span></div>
          <div><b>${snap.badmashDefeated}</b><span>Fight Wins</span></div>
          <div><b>${snap.karma}</b><span>Karma</span></div>
          <div><b>${snap.friendsMade}</b><span>Dost</span></div>
        </div>
        <div class="sec-title" style="margin-top:10px">Parivar & Dainik Jeevan (${snap.married ? snap.spouseName : 'Maa & Baba'})</div>
        <div class="chip-grid">
          <button class="chip-btn" id="fam-talk">Saath Baat</button>
          <button class="chip-btn" id="fam-eat">Saath Khana</button>
          <button class="chip-btn" id="fam-rest">Ghar Aaram</button>
        </div>
        <div class="modal-list" style="margin-top:10px">
          <div style="display:flex;gap:6px">
            <button class="btn-secondary" style="flex:1" id="lp-bag">Bag & Hisab</button>
            <button class="btn-secondary" style="flex:1" id="lp-wardrobe">Kapde / Baal</button>
            <button class="btn-secondary" style="flex:1" id="lp-events">Gaon Utsav</button>
          </div>
          <button class="btn-primary" id="lp-shaadi">${snap.married ? `Parivar Badhao (${snap.childrenCount} bachche)` : 'Shaadi Karo (Age 20+ • ₹300)'}</button>
          <button class="btn-secondary" id="lp-missions">Story & Daily Missions Dekho</button>
          <button class="btn-secondary" id="lp-age">Agla Saal (+1 Age)</button>
        </div>
      `;
      card.querySelector('#m-close')!.addEventListener('click', () => this.engine.setShopMode(null));
      card.querySelector('#fam-talk')!.addEventListener('click', () => this.engine.familyAction('talk'));
      card.querySelector('#fam-eat')!.addEventListener('click', () => this.engine.familyAction('eat'));
      card.querySelector('#fam-rest')!.addEventListener('click', () => this.engine.familyAction('rest'));
      card.querySelector('#lp-bag')!.addEventListener('click', () => this.engine.setShopMode('inventory'));
      card.querySelector('#lp-wardrobe')!.addEventListener('click', () => this.engine.setShopMode('wardrobe'));
      card.querySelector('#lp-events')!.addEventListener('click', () => this.engine.setShopMode('events'));
      card.querySelector('#lp-shaadi')!.addEventListener('click', () => this.engine.proposeShaadi());
      card.querySelector('#lp-missions')!.addEventListener('click', () => this.engine.setShopMode('missions'));
      card.querySelector('#lp-age')!.addEventListener('click', () => this.engine.advanceAgeManual());
    } else if (snap.shopMode === 'inventory') {
      const inv = snap.inventory;
      const eggs = inv.eggs ?? 0;
      const txs = snap.transactions ?? [];
      card.innerHTML = `
        <div class="modal-head"><h2>Bag & Hisab (Inventory)</h2><button class="icon-btn" id="m-close">${ICONS.close}</button></div>
        <div class="bal-line">Wallet: <b>₹${snap.rupees}</b> • Beej Pack: <b>${inv.seeds}</b> • Dukan Stock: <b>${snap.dukanStock}</b></div>
        <div class="shop-items">
          ${(['dhaan', 'gehun', 'sarson', 'makka'] as CropType[]).map((k) => `
            <div class="shop-row">
              <div><strong>${SELL_PRICES[k].label}</strong><span>Matra: <b>${inv[k]}</b></span></div>
              <button class="mini-btn go" data-inv-sell="${k}" ${inv[k] <= 0 ? 'disabled style="opacity:.45"' : ''}>Becho ₹${SELL_PRICES[k].price}</button>
            </div>`).join('')}
          <div class="shop-row">
            <div><strong>Taaza Doodh (Milk)</strong><span>Matra: <b>${inv.milk}</b></span></div>
            <div style="display:flex;gap:4px">
              <button class="mini-btn" data-inv-use="milk" ${inv.milk <= 0 ? 'disabled style="opacity:.45"' : ''}>Piyo</button>
              <button class="mini-btn go" data-inv-sell="milk" ${inv.milk <= 0 ? 'disabled style="opacity:.45"' : ''}>₹${SELL_PRICES.milk.price}</button>
            </div>
          </div>
          <div class="shop-row">
            <div><strong>Desi Ande (Eggs)</strong><span>Matra: <b>${eggs}</b></span></div>
            <div style="display:flex;gap:4px">
              <button class="mini-btn" data-inv-use="eggs" ${eggs <= 0 ? 'disabled style="opacity:.45"' : ''}>Khao</button>
              <button class="mini-btn go" data-inv-sell="eggs" ${eggs <= 0 ? 'disabled style="opacity:.45"' : ''}>₹${SELL_PRICES.eggs.price}</button>
            </div>
          </div>
          <div class="shop-row">
            <div><strong>Litti-Chokha Pack</strong><span>Matra: <b>${inv.litti}</b></span></div>
            <button class="mini-btn" data-inv-use="litti" ${inv.litti <= 0 ? 'disabled style="opacity:.45"' : ''}>Khao</button>
          </div>
          <div class="shop-row">
            <div><strong>Sattu Packet</strong><span>Matra: <b>${inv.sattu}</b></span></div>
            <button class="mini-btn" data-inv-use="sattu" ${inv.sattu <= 0 ? 'disabled style="opacity:.45"' : ''}>Piyo</button>
          </div>
        </div>
        ${txs.length > 0 ? `<div class="sec-title" style="margin-top:8px">Haal Ke Len-Den</div>
        <div class="shop-items" style="max-height:90px">
          ${txs.slice(0, 6).map((t) => `<div class="shop-row"><div><strong>${t.label}</strong><span>Din ${t.day}</span></div><b class="price-tag" style="color:${t.amount >= 0 ? '#86efac' : '#fca5a5'}">${t.amount >= 0 ? '+' : ''}₹${t.amount}</b></div>`).join('')}
        </div>` : ''}
      `;
      card.querySelector('#m-close')!.addEventListener('click', () => this.engine.setShopMode(null));
      card.querySelectorAll('[data-inv-sell]').forEach((el) => el.addEventListener('click', () => this.engine.sellInventoryItem(el.getAttribute('data-inv-sell') as keyof typeof SELL_PRICES)));
      card.querySelectorAll('[data-inv-use]').forEach((el) => el.addEventListener('click', () => this.engine.useInventoryItem(el.getAttribute('data-inv-use') as 'litti' | 'sattu' | 'milk' | 'eggs')));
    } else if (snap.shopMode === 'wardrobe') {
      const outfit = snap.outfit ?? { outfitId: 'default_stage', hairId: 'black', ownedOutfits: ['default_stage', 'school_blue'] };
      const stageOutfits = WARDROBE_OUTFITS.filter((o) => o.stages.includes(snap.lifeStage));
      card.innerHTML = `
        <div class="modal-head"><h2>Kapde & Baal (Wardrobe)</h2><button class="icon-btn" id="m-close">${ICONS.close}</button></div>
        <div class="bal-line">Stage: <b>${LIFE_STAGE_META[snap.lifeStage].label}</b> • Wallet: <b>₹${snap.rupees}</b></div>
        <div class="sec-title">Poshak Chuno (Outfits)</div>
        <div class="shop-items" style="max-height:190px">
          ${stageOutfits.map((o) => {
            const owned = o.cost === 0 || outfit.ownedOutfits.includes(o.id);
            const active = outfit.outfitId === o.id;
            return `<button class="shop-row ${active ? 'mission-cur' : ''}" data-outfit="${o.id}">
              <div><strong>${o.label} ${active ? '✓' : ''}</strong><span>${o.hindi}</span></div>
              <b class="price-tag">${active ? 'Pehna Hai' : owned ? 'Pehno' : `₹${o.cost}`}</b>
            </button>`;
          }).join('')}
        </div>
        <div class="sec-title" style="margin-top:10px">Baal Ka Rang (Hair Style Tone)</div>
        <div class="chip-grid">
          ${HAIR_COLORS.map((h) => `<button class="chip-btn ${outfit.hairId === h.id ? 'active' : ''}" data-hair="${h.id}">${h.label}</button>`).join('')}
        </div>
      `;
      card.querySelector('#m-close')!.addEventListener('click', () => this.engine.setShopMode(null));
      card.querySelectorAll('[data-outfit]').forEach((el) => el.addEventListener('click', () => this.engine.selectOutfit(el.getAttribute('data-outfit')!)));
      card.querySelectorAll('[data-hair]').forEach((el) => el.addEventListener('click', () => this.engine.selectHair(el.getAttribute('data-hair')!)));
    } else if (snap.shopMode === 'events') {
      const actEv = snap.activeEvent;
      card.innerHTML = `
        <div class="modal-head"><h2>Gaon Ke Utsav (Village Events)</h2><button class="icon-btn" id="m-close">${ICONS.close}</button></div>
        <div class="bal-line">${actEv ? `Abhi Chal Raha: <b>${actEv.title}</b> (${Math.max(1, Math.round(actEv.remainingSec))}s bache)` : 'Koi bhi tyohaar/utsaav chuno aur gaon mein raunak badhao!'}</div>
        <div class="shop-items">
          ${VILLAGE_EVENT_CATALOG.map((e) => {
            const isCur = actEv?.id === e.id;
            return `<div class="shop-row ${isCur ? 'mission-cur' : ''}">
              <div>
                <strong>${e.title} ${isCur ? '(LIVE)' : ''}</strong>
                <span>${e.hindiDesc}</span><br/>
                <span style="color:var(--gold)">Utsav Upahar: +₹${e.rewardRs} • +${e.karmaGain} Karma</span>
              </div>
              <button class="mini-btn go" data-ev="${e.id}">${isCur ? 'Band' : 'Shuru'}</button>
            </div>`;
          }).join('')}
        </div>
      `;
      card.querySelector('#m-close')!.addEventListener('click', () => this.engine.setShopMode(null));
      card.querySelectorAll('[data-ev]').forEach((el) =>
        el.addEventListener('click', () => {
          const id = el.getAttribute('data-ev') as VillageEventId;
          if (actEv?.id === id) this.engine.stopVillageEvent();
          else this.engine.startVillageEvent(id);
        }),
      );
    } else if (snap.shopMode === 'map') {
      const places: Array<{ name: string; x: number; z: number; yaw?: number }> = [
        { name: 'Apna Ghar (Door)', x: -24, z: 16.5, yaw: 0 },
        { name: 'Splendor Bike', x: -16.5, z: 8.8, yaw: Math.PI },
        { name: 'Auto BR-56', x: 11, z: 3.5, yaw: -Math.PI / 2 },
        { name: 'Kisan Tractor', x: -134, z: 16, yaw: Math.PI },
        { name: 'Sheru Boss (Chowk)', x: 22, z: 2, yaw: Math.PI / 2 },
        { name: 'Badmash Mod', x: -58, z: 2.5, yaw: Math.PI / 2 },
        { name: 'Akhara Training', x: -36, z: -56, yaw: Math.PI },
        { name: 'Chai & Kirana Bazar', x: 20, z: 10 },
        { name: 'Apni Dukan', x: 20, z: -9 },
        { name: 'Khalilpura Chowk', x: -2, z: 4 },
        { name: 'Kisan Khet', x: -146, z: 36 },
        { name: 'Pokhar & Mandir', x: 60, z: -38 },
        { name: 'Vidyalaya School', x: -24, z: -60 },
        { name: 'Khalilpura Masjid', x: 24, z: -60 },
        { name: 'Samudayik Bhawan', x: -18, z: -12 },
        { name: 'Bhagwati Petrol', x: -148, z: -10 },
      ];
      card.innerHTML = `
        <div class="modal-head"><h2>Khalilpura 640m Map</h2><button class="icon-btn" id="m-close">${ICONS.close}</button></div>
        <div class="full-map-toolbar">
          <div class="full-map-zoom-btns">
            <button type="button" class="map-zoom-btn" id="btn-map-zout" aria-label="Zoom out map">−</button>
            <span class="map-zoom-readout" id="lbl-map-zoom">${this.mapZoom.toFixed(1)}x</span>
            <button type="button" class="map-zoom-btn" id="btn-map-zin" aria-label="Zoom in map">+</button>
            <button type="button" class="map-zoom-btn" id="btn-map-center" aria-label="Center map on player">⊙</button>
          </div>
          <span style="font-size:10px;opacity:.75">Drag / Pinch to Pan &amp; Zoom</span>
        </div>
        <div class="fullmap-layout">
          <canvas id="full-map-canvas" width="320" height="320"></canvas>
          <div class="place-list">
            ${places
              .map(
                (p, i) => `<div class="place-row">
                  <span>${p.name}</span>
                  <div>
                    <button class="mini-btn" data-wp="${i}">Guide</button>
                    <button class="mini-btn go" data-go="${i}">Go</button>
                  </div>
                </div>`,
              )
              .join('')}
          </div>
        </div>
        <div class="map-legend-row">
          <span><i class="map-dot" style="background:#ff3b30;border:1px solid #fff"></i>Aap</span>
          <span><i class="map-dot" style="background:#ffcf48"></i>Apna Ghar</span>
          <span><i class="map-dot" style="background:#c45a3a"></i>Ghar</span>
          <span><i class="map-dot" style="background:#2f8e99"></i>Pokhar</span>
          <span><i class="map-dot" style="background:#2e6f31"></i>Ped</span>
          <span><i class="map-dot" style="background:#38bdf8"></i>Gadi</span>
          <span><i class="map-dot" style="background:#fb923c"></i>Traffic</span>
        </div>
      `;
      this.fullMapCanvas = card.querySelector('#full-map-canvas');
      const syncZoomLbl = () => {
        const zl = card.querySelector('#lbl-map-zoom') as HTMLElement | null;
        if (zl) zl.textContent = `${this.mapZoom.toFixed(1)}x`;
        if (this.fullMapCanvas && this.lastSnap) {
          this.drawMap(this.fullMapCanvas, this.lastSnap, 320, true);
        }
      };
      const clampPan = () => {
        const maxPan = WORLD_HALF * Math.max(0, 1 - 1 / this.mapZoom) + 20;
        this.mapPanX = Math.max(-maxPan, Math.min(maxPan, this.mapPanX));
        this.mapPanZ = Math.max(-maxPan, Math.min(maxPan, this.mapPanZ));
      };
      card.querySelector('#btn-map-zin')!.addEventListener('click', () => {
        this.mapZoom = Math.min(5.0, +(this.mapZoom * 1.35).toFixed(2));
        clampPan();
        syncZoomLbl();
      });
      card.querySelector('#btn-map-zout')!.addEventListener('click', () => {
        this.mapZoom = Math.max(1.0, +(this.mapZoom / 1.35).toFixed(2));
        clampPan();
        syncZoomLbl();
      });
      card.querySelector('#btn-map-center')!.addEventListener('click', () => {
        if (this.lastSnap) {
          this.mapPanX = this.lastSnap.playerX;
          this.mapPanZ = this.lastSnap.playerZ;
        } else {
          this.mapPanX = 0;
          this.mapPanZ = 0;
        }
        this.mapZoom = Math.max(2.0, this.mapZoom);
        clampPan();
        syncZoomLbl();
      });
      if (this.fullMapCanvas) {
        const mc = this.fullMapCanvas;
        mc.addEventListener('wheel', (e) => {
          e.preventDefault();
          this.mapZoom = Math.max(1.0, Math.min(5.0, +(this.mapZoom * (e.deltaY < 0 ? 1.18 : 1 / 1.18)).toFixed(2)));
          clampPan();
          syncZoomLbl();
        }, { passive: false });
        mc.addEventListener('pointerdown', (e) => {
          this.mapDrag = { x: e.clientX, y: e.clientY, panX: this.mapPanX, panZ: this.mapPanZ };
          mc.setPointerCapture?.(e.pointerId);
        });
        mc.addEventListener('pointermove', (e) => {
          if (!this.mapDrag) return;
          const worldSpan = (WORLD_HALF * 2) / this.mapZoom;
          const rect = mc.getBoundingClientRect();
          const scale = worldSpan / Math.max(1, rect.width);
          this.mapPanX = this.mapDrag.panX - (e.clientX - this.mapDrag.x) * scale;
          this.mapPanZ = this.mapDrag.panZ - (e.clientY - this.mapDrag.y) * scale;
          clampPan();
          if (this.lastSnap) this.drawMap(mc, this.lastSnap, 320, true);
        });
        const stopDrag = () => { this.mapDrag = null; };
        mc.addEventListener('pointerup', stopDrag);
        mc.addEventListener('pointercancel', stopDrag);
        mc.addEventListener('touchmove', (e) => {
          if (e.touches.length === 2) {
            e.preventDefault();
            const d = Math.hypot(
              e.touches[0].clientX - e.touches[1].clientX,
              e.touches[0].clientY - e.touches[1].clientY,
            );
            if (this.mapPinchDist && this.mapPinchDist > 8) {
              this.mapZoom = Math.max(1.0, Math.min(5.0, +(this.mapZoom * (d / this.mapPinchDist)).toFixed(2)));
              clampPan();
              syncZoomLbl();
            }
            this.mapPinchDist = d;
          }
        }, { passive: false });
        mc.addEventListener('touchend', () => { this.mapPinchDist = null; });
      }
      card.querySelector('#m-close')!.addEventListener('click', () => this.engine.setShopMode(null));
      card.querySelectorAll('[data-wp]').forEach((el) =>
        el.addEventListener('click', () => {
          const p = places[Number(el.getAttribute('data-wp'))];
          this.engine.setWaypoint(p.x, p.z, p.name);
          this.engine.setShopMode(null);
        }),
      );
      card.querySelectorAll('[data-go]').forEach((el) =>
        el.addEventListener('click', () => {
          const p = places[Number(el.getAttribute('data-go'))];
          this.engine.teleportTo(p.x, p.z, p.name, p.yaw);
        }),
      );
    } else if (snap.shopMode === 'garage') {
      const list = snap.garageVehicles || [];
      card.innerHTML = `
        <div class="modal-head"><h2>Gaon Garage & Showroom • ₹${snap.rupees}</h2><button class="icon-btn" id="m-close">${ICONS.close}</button></div>
        <p class="hint-text" style="margin:0 0 8px">6 Vehicles: Select, Buy, Paint (₹25), Refuel/Jerrycan (₹40), Repair & Upgrades!</p>
        <div class="garage-grid">
          ${list
            .map((v) => {
              const upgLabels: Array<[keyof VehicleUpgrades, string]> = [
                ['engine', 'Engine'],
                ['brakes', 'Brakes'],
                ['tank', 'Tank'],
                ['body', 'Body'],
              ];
              return `<div class="veh-card ${v.isActive ? 'active' : ''}">
                <div class="veh-card-head">
                  <div>
                    <strong>${v.name} ${v.isActive ? '• DRIVING' : ''}</strong>
                    <span>${v.hindiType} • ${v.plate} • ${v.distM}m door</span>
                  </div>
                  <b class="price-tag">${v.owned ? 'OWNED' : `₹${v.buyPrice}`}</b>
                </div>
                <div class="veh-stats-row">
                  <span>Speed: <b>${v.maxSpeedKmh} km/h</b></span>
                  ${v.usesFuel ? `<span>⛽ Fuel: <b>${v.fuel}%</b></span>` : '<span>Pedal (No Fuel)</span>'}
                  <span>🔧 Cond: <b>${v.condition}%</b></span>
                </div>
                ${
                  v.owned
                    ? `<div class="paint-row">
                         <span style="font-size:11px;opacity:.8">Rang (₹25):</span>
                         ${VEHICLE_PAINTS.map(
                           (p) =>
                             `<button class="paint-dot ${v.color === p.hex ? 'active' : ''}" style="background:${p.css}" title="${p.label}" data-paint="${v.id}:${p.hex}"></button>`,
                         ).join('')}
                       </div>
                       <div class="upg-row">
                         ${upgLabels
                           .map(([k, lbl]) => {
                             const lvl = v.upgrades[k] || 0;
                             const cost = VEHICLE_UPGRADE_COSTS[lvl];
                             return `<button class="mini-btn" ${lvl >= 3 ? 'disabled' : ''} data-upg="${v.id}:${k}">${lbl} L${lvl}${lvl < 3 ? ` (₹${cost})` : ' MAX'}</button>`;
                           })
                           .join('')}
                       </div>
                       <div class="veh-actions">
                         <button class="mini-btn go" data-drive="${v.id}">${v.isActive ? 'Continue Drive' : 'Bulao & Chalao'}</button>
                         ${v.usesFuel && v.fuel < v.maxFuel - 1 ? `<button class="mini-btn" data-jerry="${v.id}">Jerrycan +35% (₹40)</button>` : ''}
                         ${v.condition < 99 ? `<button class="mini-btn" data-rep="${v.id}">Repair (₹${Math.max(20, Math.round((100 - v.condition) * 0.7))})</button>` : ''}
                       </div>`
                    : `<div class="veh-actions">
                         <button class="mini-btn go" data-buy="${v.id}">Kharido • ₹${v.buyPrice}</button>
                       </div>`
                }
              </div>`;
            })
            .join('')}
        </div>
      `;
      card.querySelector('#m-close')!.addEventListener('click', () => this.engine.setShopMode(null));
      card.querySelectorAll('[data-buy]').forEach((el) =>
        el.addEventListener('click', () => this.engine.buyVehicle(el.getAttribute('data-buy')!)),
      );
      card.querySelectorAll('[data-drive]').forEach((el) =>
        el.addEventListener('click', () => this.engine.summonAndDriveVehicle(el.getAttribute('data-drive')!)),
      );
      card.querySelectorAll('[data-jerry]').forEach((el) =>
        el.addEventListener('click', () => this.engine.refuelVehicle(el.getAttribute('data-jerry')!, false)),
      );
      card.querySelectorAll('[data-rep]').forEach((el) =>
        el.addEventListener('click', () => this.engine.repairVehicle(el.getAttribute('data-rep')!)),
      );
      card.querySelectorAll('[data-paint]').forEach((el) =>
        el.addEventListener('click', () => {
          const [id, hexStr] = el.getAttribute('data-paint')!.split(':');
          this.engine.paintVehicle(id, Number(hexStr));
        }),
      );
      card.querySelectorAll('[data-upg]').forEach((el) =>
        el.addEventListener('click', () => {
          const [id, stat] = el.getAttribute('data-upg')!.split(':');
          this.engine.upgradeVehicle(id, stat as keyof VehicleUpgrades);
        }),
      );
    } else if (snap.shopMode === 'petrol') {
      const list = (snap.garageVehicles || []).filter((v) => v.owned);
      const cur = snap.activeVehicle ? list.find((x) => x.id === snap.activeVehicle!.id) : list.find((x) => x.usesFuel);
      card.innerHTML = `
        <div class="modal-head"><h2>Bhagwati Petroleum (NH Link) • ₹${snap.rupees}</h2><button class="icon-btn" id="m-close">${ICONS.close}</button></div>
        <p class="hint-text" style="margin:0 0 10px">Fuel, Mechanic Repair, ya Delivery Shift karke kamai karo!</p>
        <div class="modal-list">
          ${
            cur && cur.usesFuel
              ? cur.fuel < cur.maxFuel - 1
                ? `<button class="btn-primary" id="pet-refuel">Full Tank: ${cur.name} (${cur.fuel}% → 100%)</button>`
                : `<button class="btn-secondary" disabled>Tank Full: ${cur.name} (100%)</button>`
              : ''
          }
          ${
            cur && cur.condition < 99
              ? `<button class="btn-secondary" id="pet-repair">Mechanic Repair: ${cur.name} (${cur.condition}% → 100%)</button>`
              : ''
          }
          <button class="btn-secondary" id="pet-job">Delivery Shift Kaam (+₹${snap.ageYears < 16 ? 50 : 95})</button>
          <button class="btn-secondary" id="pet-garage">Vehicles & Garage Kholo (All 6)</button>
        </div>
      `;
      card.querySelector('#m-close')!.addEventListener('click', () => this.engine.setShopMode(null));
      card.querySelector('#pet-refuel')?.addEventListener('click', () => cur && this.engine.refuelVehicle(cur.id, true));
      card.querySelector('#pet-repair')?.addEventListener('click', () => cur && this.engine.repairVehicle(cur.id));
      card.querySelector('#pet-job')?.addEventListener('click', () => this.engine.petrolShiftJob());
      card.querySelector('#pet-garage')?.addEventListener('click', () => this.engine.setShopMode('garage'));
    } else if (snap.shopMode === 'hub') {
      const v9 = snap.v9;
      const cr = snap.cricket;
      const fs = snap.fishing;
      const ak = snap.akhara;
      const todayKey = getTodayKey();
      const streakClaimed = v9?.lastLoginDate === todayKey;
      const fi = v9?.fishInventory || { rohu: 0, katla: 0, mangur: 0, golden: 0 };
      const totalFishVal =
        fi.rohu * FISH_PRICES.rohu +
        fi.katla * FISH_PRICES.katla +
        fi.mangur * FISH_PRICES.mangur +
        fi.golden * FISH_PRICES.golden;

      let hubBody = '';
      if (this.hubTab === 'cricket') {
        hubBody = `
          <div class="hub-box">
            <h3>Gali Cricket Over Match (Prize ₹120)</h3>
            <p class="hint-text">Target: <b>${cr?.target ?? 14}</b> • Runs: <b>${cr?.runs ?? 0}/${cr?.wickets ?? 0}</b> • Balls Left: <b>${cr?.ballsLeft ?? 6}</b></p>
            <div class="timing-bar">
              <div class="timing-green"></div>
              <div class="timing-needle" id="cricket-needle" style="left:${cr?.cursor ?? 50}%"></div>
            </div>
            <p class="hint-text" style="margin:6px 0"><b>${cr?.lastOutcome ?? 'Ready?'}</b></p>
            <div class="veh-actions">
              ${cr?.active && !cr.finished ? `<button class="btn-primary" id="btn-cr-hit">HIT SHOT!</button>` : `<button class="btn-primary" id="btn-cr-start">Start Match</button>`}
            </div>
          </div>
          <div class="hub-box" style="margin-top:10px">
            <h3>Akhara 3-Round Championship</h3>
            <p class="hint-text">${ak?.active ? `Round ${ak.round} vs <b>${ak.oppName}</b> • You ${ak.playerHp} HP vs ${ak.oppHp} HP • Combo <b>${ak.combo}x</b>` : 'Desi Pehalwan se 3-Round muqabla & Trophy jeeto!'}</p>
            <p class="hint-text" style="margin:4px 0">${ak?.lastOutcome ?? ''}</p>
            <div class="veh-actions">
              ${
                ak?.active && !ak.finished
                  ? `<button class="mini-btn" id="ak-mukka">Mukka</button>
                     <button class="mini-btn" id="ak-danda">Lathi</button>
                     <button class="mini-btn" id="ak-block">Block</button>
                     <button class="mini-btn go" id="ak-fin">Finisher (3x)</button>`
                  : `<button class="mini-btn go" id="ak-start-1">R1 (₹140)</button>
                     <button class="mini-btn go" id="ak-start-2">R2 (₹190)</button>
                     <button class="mini-btn go" id="ak-start-3">R3 (₹240)</button>`
              }
            </div>
          </div>`;
      } else if (this.hubTab === 'fishing') {
        hubBody = `
          <div class="hub-box">
            <h3>Pokhar Machhli Shikar</h3>
            <p class="hint-text">Caught: <b>${v9?.fishCaught ?? 0}</b> • Bag Value: <b>₹${totalFishVal}</b> (Rohu:${fi.rohu} Katla:${fi.katla} Mangur:${fi.mangur} Golden:${fi.golden})</p>
            ${
              fs?.phase === 'bite'
                ? `<div class="timing-bar"><div class="timing-green wide"></div><div class="timing-needle" id="fish-needle" style="left:${fs.reelCursor}%"></div></div>`
                : ''
            }
            <p class="hint-text" style="margin:6px 0"><b>${fs?.lastMsg ?? 'Pokhar par bansi daalo!'}</b></p>
            <div class="veh-actions">
              ${!v9?.hasFishingRod ? `<button class="btn-primary" id="btn-fish-rod">Buy Bansi (₹95)</button>` : fs?.phase === 'bite' ? `<button class="btn-primary" id="btn-fish-reel">KHEENCHO!</button>` : `<button class="btn-primary" id="btn-fish-cast">Cast Line</button>`}
              <button class="btn-secondary" id="btn-fish-sell">Sell All (₹${totalFishVal})</button>
            </div>
          </div>`;
      } else if (this.hubTab === 'races') {
        hubBody = `
          <div class="modal-list">
            ${ROUTE_CONTRACTS.map(
              (rc) => `<div class="shop-row">
                <div>
                  <strong>${rc.kind === 'race' ? 'RACE' : 'DELIVERY'}: ${rc.title}</strong>
                  <span>${rc.desc} • ${rc.timeLimitSec}s • Reward ₹${rc.rewardRs}+</span>
                </div>
                <button class="mini-btn go" data-race="${rc.id}">Start</button>
              </div>`,
            ).join('')}
          </div>`;
      } else if (this.hubTab === 'empire') {
        hubBody = `
          <div class="modal-list">
            ${EMPIRE_CATALOG.map((em) => {
              const owned = !!v9?.empire.includes(em.id);
              return `<div class="shop-row ${owned ? 'mission-done' : ''}">
                <div>
                  <strong>${em.group === 'home' ? 'GHAR' : 'DUKAN'}: ${em.label} ${owned ? '✓' : ''}</strong>
                  <span>${em.perk}</span>
                </div>
                ${owned ? '<span class="mini-tag">OWNED</span>' : `<button class="mini-btn go" data-emp="${em.id}">₹${em.cost}</button>`}
              </div>`;
            }).join('')}
          </div>`;
      } else if (this.hubTab === 'skills') {
        hubBody = `
          <div class="hub-box" style="margin-bottom:8px">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
              <span><b>7-Day Login Streak:</b> Day ${v9?.loginStreak ?? 0}/7</span>
              <button class="mini-btn ${streakClaimed ? '' : 'go'}" id="btn-claim-streak">${streakClaimed ? 'Claimed ✓' : `Claim ₹${LOGIN_STREAK_REWARDS[((v9?.loginStreak ?? 0) % 7)].rs}`}</button>
            </div>
          </div>
          <div class="sec-title">Skill Tree (XP Upgrades)</div>
          <div class="modal-list">
            ${SKILL_CATALOG.map((sk) => {
              const lvl = v9?.skills[sk.id] ?? 0;
              const cost = sk.baseCost + lvl * 55;
              return `<div class="shop-row">
                <div><strong>${sk.label} (L${lvl}/${sk.maxLvl})</strong><span>${sk.desc}</span></div>
                ${lvl >= sk.maxLvl ? '<span class="mini-tag">MAX</span>' : `<button class="mini-btn go" data-sk="${sk.id}">₹${cost}</button>`}
              </div>`;
            }).join('')}
          </div>
          <div class="sec-title" style="margin-top:10px">Badges (${v9?.unlockedBadges.length ?? 0}/${BADGE_CATALOG.length})</div>
          <div class="badge-grid">
            ${BADGE_CATALOG.map((b) => `<div class="badge-chip ${v9?.unlockedBadges.includes(b.id) ? 'on' : ''}"><b>${b.label}</b><span>${b.desc}</span></div>`).join('')}
          </div>`;
      } else {
        hubBody = `
          <div class="hub-box" style="margin-bottom:10px">
            <h3>25 Hidden Purani Yaadein</h3>
            <p class="hint-text">Collected: <b>${v9?.collectedIds.length ?? 0}/25</b> (Gold dots Map par dikhte hain!)</p>
            <div class="busy-track"><div class="busy-fill" style="width:${Math.round(((v9?.collectedIds.length ?? 0) / 25) * 100)}%"></div></div>
          </div>
          <div class="sec-title">Interactive Gaon Utsav &amp; Mela</div>
          <div class="set-grid">
            <button class="chip-btn tall" data-fest="chhath"><b>Chhath Puja</b><span>Pokhar arghya &amp; diyas</span></button>
            <button class="chip-btn tall" data-fest="holi"><b>Holi Gulal</b><span>Colors burst &amp; khushi</span></button>
            <button class="chip-btn tall" data-fest="diwali"><b>Diwali Patakhe</b><span>Lights &amp; sparks</span></button>
            <button class="chip-btn tall" data-fest="mela"><b>Gaon Mela</b><span>Balloon shoot (+₹50)</span></button>
          </div>`;
      }

      card.innerHTML = `
        <div class="modal-head"><h2>Khalilpura Hub • ₹${snap.rupees}</h2><button class="icon-btn" id="m-close">${ICONS.close}</button></div>
        <div class="hub-tabs">
          <button class="${this.hubTab === 'cricket' ? 'active' : ''}" data-ht="cricket">Cricket</button>
          <button class="${this.hubTab === 'fishing' ? 'active' : ''}" data-ht="fishing">Fishing</button>
          <button class="${this.hubTab === 'races' ? 'active' : ''}" data-ht="races">Races</button>
          <button class="${this.hubTab === 'empire' ? 'active' : ''}" data-ht="empire">Empire</button>
          <button class="${this.hubTab === 'skills' ? 'active' : ''}" data-ht="skills">Skills</button>
          <button class="${this.hubTab === 'yaadein' ? 'active' : ''}" data-ht="yaadein">Utsav</button>
        </div>
        ${hubBody}
      `;
      card.querySelector('#m-close')!.addEventListener('click', () => this.engine.setShopMode(null));
      card.querySelectorAll('[data-ht]').forEach((el) =>
        el.addEventListener('click', () => {
          this.hubTab = el.getAttribute('data-ht') as typeof this.hubTab;
          this.renderModal(snap);
        }),
      );
      card.querySelector('#btn-cr-start')?.addEventListener('click', () => this.engine.startCricketMatch());
      card.querySelector('#btn-cr-hit')?.addEventListener('click', () => this.engine.swingCricketBat());
      card.querySelector('#ak-start-1')?.addEventListener('click', () => this.engine.startAkharaRound(1));
      card.querySelector('#ak-start-2')?.addEventListener('click', () => this.engine.startAkharaRound(2));
      card.querySelector('#ak-start-3')?.addEventListener('click', () => this.engine.startAkharaRound(3));
      card.querySelector('#ak-mukka')?.addEventListener('click', () => this.engine.akharaMove('mukka'));
      card.querySelector('#ak-danda')?.addEventListener('click', () => this.engine.akharaMove('danda'));
      card.querySelector('#ak-block')?.addEventListener('click', () => this.engine.akharaMove('block'));
      card.querySelector('#ak-fin')?.addEventListener('click', () => this.engine.akharaMove('finisher'));
      card.querySelector('#btn-fish-rod')?.addEventListener('click', () => this.engine.buyFishingRod());
      card.querySelector('#btn-fish-cast')?.addEventListener('click', () => this.engine.castFishingLine());
      card.querySelector('#btn-fish-reel')?.addEventListener('click', () => this.engine.reelFishingLine());
      card.querySelector('#btn-fish-sell')?.addEventListener('click', () => this.engine.sellAllFish());
      card.querySelectorAll('[data-race]').forEach((el) =>
        el.addEventListener('click', () => this.engine.startRouteContract(el.getAttribute('data-race')!)),
      );
      card.querySelectorAll('[data-emp]').forEach((el) =>
        el.addEventListener('click', () => this.engine.buyEmpireUpgrade(el.getAttribute('data-emp') as never)),
      );
      card.querySelectorAll('[data-sk]').forEach((el) =>
        el.addEventListener('click', () => this.engine.upgradeSkill(el.getAttribute('data-sk') as never)),
      );
      card.querySelector('#btn-claim-streak')?.addEventListener('click', () => this.engine.claimLoginStreak());
      card.querySelectorAll('[data-fest]').forEach((el) =>
        el.addEventListener('click', () => this.engine.triggerFestivalAction(el.getAttribute('data-fest') as never)),
      );
    }
  }

  private drawMap(canvas: HTMLCanvasElement, snap: HudSnapshot, size: number, detailed: boolean): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const zoom = detailed ? this.mapZoom : this.minimapZoom;
    const cxWorld = detailed ? this.mapPanX : snap.playerX;
    const czWorld = detailed ? this.mapPanZ : snap.playerZ;
    const pxPerM = (size / (WORLD_HALF * 2)) * zoom;
    const half = size * 0.5;
    const toX = (wx: number) => half + (wx - cxWorld) * pxPerM;
    const toY = (wz: number) => half + (wz - czWorld) * pxPerM;

    // 1. Lush village lawn base
    ctx.fillStyle = '#486b34';
    ctx.fillRect(0, 0, size, size);

    // Subtle cricket-lawn border grid when zoomed in
    if (zoom >= 1.5) {
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      for (let g = -WORLD_HALF; g <= WORLD_HALF; g += 80) {
        const gx = toX(g);
        const gz = toY(g);
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, size);
        ctx.moveTo(0, gz);
        ctx.lineTo(size, gz);
        ctx.stroke();
      }
    }

    // 2. Farmland plots
    for (const p of this.engine.world.plots) {
      const pw = Math.max(2, p.w * pxPerM);
      const pd = Math.max(2, p.d * pxPerM);
      ctx.fillStyle = p.owner === 'player' ? (p.stage === 'ready' ? '#eab308' : '#8b5e34') : '#65963a';
      ctx.fillRect(toX(p.x) - pw / 2, toY(p.z) - pd / 2, pw, pd);
      ctx.strokeStyle = 'rgba(30,45,20,0.45)';
      ctx.lineWidth = 0.7;
      ctx.strokeRect(toX(p.x) - pw / 2, toY(p.z) - pd / 2, pw, pd);
    }

    // 3. Pakki Sadak & Kharanja Galis (outlined curbs for realistic street map readability!)
    for (const r of this.engine.world.roads) {
      const wBase = r.kind === 'pakki' ? Math.max(3.2, 9.2 * pxPerM) : Math.max(1.8, 4.2 * pxPerM);
      ctx.lineCap = 'round';
      ctx.strokeStyle = r.kind === 'pakki' ? 'rgba(28,28,28,0.65)' : 'rgba(105,62,32,0.55)';
      ctx.lineWidth = wBase + 1.4;
      ctx.beginPath();
      ctx.moveTo(toX(r.x1), toY(r.z1));
      ctx.lineTo(toX(r.x2), toY(r.z2));
      ctx.stroke();

      ctx.strokeStyle = r.kind === 'pakki' ? '#9c9ea3' : '#d29364';
      ctx.lineWidth = wBase;
      ctx.beginPath();
      ctx.moveTo(toX(r.x1), toY(r.z1));
      ctx.lineTo(toX(r.x2), toY(r.z2));
      ctx.stroke();
    }

    // 4. Pokhar / Talab (sandy bank, layered water & west concrete ghat steps!)
    const pkx = toX(POKHAR_CENTER.x);
    const pky = toY(POKHAR_CENTER.z);
    const prx = POKHAR_CENTER.rx * pxPerM;
    const pry = POKHAR_CENTER.rz * pxPerM;
    ctx.fillStyle = '#9c835d';
    ctx.beginPath();
    ctx.ellipse(pkx, pky, prx * 1.1, pry * 1.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1f7f92';
    ctx.beginPath();
    ctx.ellipse(pkx, pky, prx, pry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#38a3b8';
    ctx.beginPath();
    ctx.ellipse(pkx, pky, prx * 0.65, pry * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
    // West ghat concrete stair strip
    ctx.fillStyle = '#d6d3d1';
    ctx.fillRect(pkx - prx * 0.99, pky - 6.5 * pxPerM, Math.max(2, 5.5 * pxPerM), Math.max(3, 13 * pxPerM));

    // 5. Real Rotated House Structures (all 108 houses scaled & rotated accurately!)
    for (const h of this.engine.world.houses) {
      const hx = toX(h.x);
      const hy = toY(h.z);
      if (hx < -24 || hx > size + 24 || hy < -24 || hy > size + 24) continue;
      const hw = Math.max(2.6, h.w * pxPerM);
      const hd = Math.max(2.6, h.d * pxPerM);
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(-h.rotation);
      ctx.fillStyle = h.isPlayerHome ? '#facc15' : h.roofType === 'dhalai' ? '#cbd5e1' : h.roofType === 'tin' ? '#94a3b8' : '#b85b3b';
      ctx.strokeStyle = h.isPlayerHome ? '#78350f' : 'rgba(28,16,10,0.68)';
      ctx.lineWidth = h.isPlayerHome ? 1.5 : 0.7;
      ctx.fillRect(-hw / 2, -hd / 2, hw, hd);
      ctx.strokeRect(-hw / 2, -hd / 2, hw, hd);
      ctx.restore();
    }

    // 6. Village Landmarks
    for (const lm of this.engine.world.landmarks) {
      if (lm.kind === 'pokhar') continue;
      const lx = toX(lm.x);
      const ly = toY(lm.z);
      if (lx < -28 || lx > size + 28 || ly < -28 || ly > size + 28) continue;
      const lw = Math.max(3.5, lm.w * pxPerM);
      const ld = Math.max(3.5, lm.d * pxPerM);
      ctx.fillStyle = lm.kind === 'mandir' ? '#f97316' : lm.kind === 'masjid' ? '#10b981' : lm.kind === 'vidyalaya' ? '#fde047' : lm.kind === 'petrol' ? '#ef4444' : '#e2e8f0';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.9;
      ctx.fillRect(lx - lw / 2, ly - ld / 2, lw, ld);
      ctx.strokeRect(lx - lw / 2, ly - ld / 2, lw, ld);
      if (detailed && zoom >= 1.2) {
        ctx.fillStyle = '#fff8e7';
        ctx.font = 'bold 8px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(lm.name.split(' ')[0], lx, ly - ld / 2 - 2);
      }
    }

    // 7. Trees (layered canopy dots!)
    for (const t of this.engine.world.trees) {
      const tx = toX(t.x);
      const ty = toY(t.z);
      if (tx < -8 || tx > size + 8 || ty < -8 || ty > size + 8) continue;
      const tr = Math.max(1.3, (2.2 * (t.scale || 1)) * pxPerM);
      ctx.fillStyle = t.kind === 'bamboo' ? '#3d8b40' : t.kind === 'palm' ? '#4f8f32' : '#1e5b24';
      ctx.beginPath();
      ctx.arc(tx, ty, Math.min(6.5, tr), 0, Math.PI * 2);
      ctx.fill();
    }

    // 8. Parked Vehicles (cyan) & Moving AI Traffic (orange)
    for (const v of this.engine.world.vehicles) {
      const vx = toX(v.x);
      const vy = toY(v.z);
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#082f49';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(vx, vy, detailed ? 3.2 : 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    if (snap.trafficDots) {
      for (const td of snap.trafficDots) {
        const vx = toX(td.x);
        const vy = toY(td.z);
        ctx.fillStyle = '#fb923c';
        ctx.strokeStyle = '#431407';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(vx, vy, detailed ? 2.9 : 1.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // 8b. Hidden Purani Yaadein Collectibles (gold dots!)
    if (snap.collectibleDots) {
      for (const cd of snap.collectibleDots) {
        const cx = toX(cd.x);
        const cy = toY(cd.z);
        if (cx < -6 || cx > size + 6 || cy < -6 || cy > size + 6) continue;
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#713f12';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(cx, cy, detailed ? 2.8 : 1.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // 9. Badmash markers (red / gold boss)
    for (const bm of this.engine.world.badmashSeeds) {
      if (bm.defeated) continue;
      ctx.fillStyle = bm.isBoss ? '#facc15' : '#ef4444';
      ctx.beginPath();
      ctx.arc(toX(bm.x), toY(bm.z), detailed ? 3.8 : 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // 10. Waypoint beacon ring
    if (snap.waypoint) {
      const wx = toX(snap.waypoint.x);
      const wy = toY(snap.waypoint.z);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(wx, wy, detailed ? 7.5 : 5.0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 11. High-Visibility Glowing Player Direction Arrow + Sight Cone!
    const px = toX(snap.playerX);
    const py = toY(snap.playerZ);
    const arrowLen = detailed ? 10.5 : 8.5;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-snap.playerYaw + Math.PI);

    // Subtle viewing direction cone
    ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, arrowLen * 2.1, -Math.PI * 0.68, -Math.PI * 0.32);
    ctx.closePath();
    ctx.fill();

    // Soft halo behind arrow
    ctx.fillStyle = 'rgba(239, 68, 68, 0.38)';
    ctx.beginPath();
    ctx.arc(0, 0, arrowLen * 1.05, 0, Math.PI * 2);
    ctx.fill();

    // Crisp white-bordered directional arrow pointing forward
    ctx.fillStyle = '#ff2d20';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.0;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -arrowLen);
    ctx.lineTo(arrowLen * 0.72, arrowLen * 0.65);
    ctx.lineTo(0, arrowLen * 0.22);
    ctx.lineTo(-arrowLen * 0.72, arrowLen * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
