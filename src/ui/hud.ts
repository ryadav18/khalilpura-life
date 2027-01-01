import { CHAI_MENU, CROP_META, KIRANA_ITEMS, LIFE_STAGE_META, POKHAR_CENTER, WEATHER_META, WORLD_HALF } from '../game/constants';
import type { GameEngine } from '../game/gameEngine';
import { STORY_MISSIONS } from '../game/missions';
import type { CropType, HudSnapshot, WeatherType } from '../game/types';
import { ICONS } from './icons';

export class VillageHUD {
  private root: HTMLElement;
  private engine: GameEngine;
  private minimapCanvas: HTMLCanvasElement | null = null;
  private fullMapCanvas: HTMLCanvasElement | null = null;
  private lastSnap: HudSnapshot | null = null;
  private lastModalKey = '';
  private titleName = 'Raju Yadav';

  // TRUE independent multi-touch state (joystick + camera look simultaneously — zoom removed!)
  private joyTouchId: number | null = null;
  private joyOrigin = { x: 0, y: 0 };
  private camTouchId: number | null = null;
  private camLast = { x: 0, y: 0 };
  private keys = new Set<string>();
  private mouseDrag = false;

  // Typewriter voice dialogue state
  private lastDlgSeq = -1;
  private dlgTimer = 0;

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
        <div class="title-card">
          <div class="eyebrow">ARWAL • BIHAR • PIN 804426 • v3.0.0</div>
          <h1>Khalilpura: <span>Zindagi</span></h1>
          <p class="title-sub">
            Action & Realism Update — <b>Close Shoulder Camera</b>, <b>BR-56 Realistic Vehicles</b>, <b>12-Chapter Story + Full Kheti</b>, <b>Attacking Enemies & Boss Sheru</b> & <b>Solid Collisions!</b>
          </p>
          <div class="title-name-row">
            <label for="player-name-input">Aapka Naam</label>
            <input id="player-name-input" type="text" maxlength="20" value="Raju Yadav" placeholder="Apna naam likho..." />
          </div>
          <div class="title-actions">
            <button id="btn-continue" class="btn-primary" style="display:none">Jari Rakhein (Resume)</button>
            <button id="btn-new-life" class="btn-primary">Nayi Zindagi Shuru</button>
          </div>
          <div class="title-chips">
            <span>108 Houses</span>
            <span>340 Villagers</span>
            <span>Boss Sheru Pehalwan</span>
            <span>12 Story Chapters</span>
            <span>BR-56 Realistic</span>
            <span>Full Collisions</span>
          </div>
        </div>
      </div>

      <div id="game-hud" class="game-hud" style="display:none">
        <!-- Multi-touch camera look layer -->
        <div id="cam-zone" class="cam-zone"></div>

        <!-- Red screen damage vignette flash -->
        <div id="damage-vignette" class="damage-vignette"></div>

        <!-- Floating 3D-projected Damage / XP / ₹ Popups -->
        <div id="popup-layer" class="popup-layer"></div>

        <!-- Dramatic Story Chapter Cut-In Banner -->
        <div id="story-cutin" class="story-cutin" style="display:none">
          <div class="sci-eyebrow" id="sci-level">CHAPTER 1</div>
          <div class="sci-title" id="sci-title">Subah Ki Lalkaar</div>
          <div class="sci-text" id="sci-story">Story line</div>
        </div>

        <!-- Top Left: Profile, Needs & Mission Tracker -->
        <div class="hud-tl">
          <div class="profile-pill" id="btn-open-life" role="button" aria-label="Life panel">
            <div class="avatar-dot" id="hud-stage-badge">L1</div>
            <div class="profile-info">
              <div class="profile-top">
                <strong id="hud-name">Raju</strong>
                <span id="hud-money" class="money-tag">₹250</span>
              </div>
              <div class="profile-meta" id="hud-age-meta">Age 8 • Bachpan</div>
            </div>
          </div>
          <div class="needs-strip">
            <div class="need-item" id="need-hunger"><span>Bhookh</span><div class="nbar"><i id="bar-hunger"></i></div></div>
            <div class="need-item" id="need-energy"><span>Neend</span><div class="nbar"><i id="bar-energy"></i></div></div>
            <div class="need-item" id="need-thirst"><span>Pyaas</span><div class="nbar"><i id="bar-thirst"></i></div></div>
            <div class="need-item" id="need-hygiene"><span>Safai</span><div class="nbar"><i id="bar-hygiene"></i></div></div>
            <div class="need-item" id="need-bladder"><span>Shauch</span><div class="nbar"><i id="bar-bladder"></i></div></div>
            <div class="need-item" id="need-health"><span>Sehat</span><div class="nbar"><i id="bar-health"></i></div></div>
          </div>
          <button id="btn-heal" class="heal-pill" style="display:none">${ICONS.heal} <span id="lbl-heal">Chai/Litti Heal</span></button>
          <div class="area-pill" id="hud-area">Apna Ghar • grass</div>
          <button id="btn-mission-pill" class="mission-pill">
            <span class="mini-icon">${ICONS.target}</span>
            <div class="mission-copy">
              <strong id="hud-m-title">L1: Subah Ki Lalkaar</strong>
              <span id="hud-m-obj">Chapa-kal par haath-muh dho (0/1)</span>
            </div>
          </button>
        </div>

        <!-- Top Center: Clock, Weather, Speedo & Toast -->
        <div class="hud-tc">
          <div class="clock-pill" id="btn-open-mausam" role="button" aria-label="Time and weather">
            <span id="hud-w-icon" class="mini-icon">${ICONS.sun}</span>
            <span id="hud-clock">Day 1 • 7:30 AM • Subah</span>
            <span id="hud-weather-tag" class="w-tag">Sunny</span>
          </div>
          <div id="hud-speedo" class="speedo-pill" style="display:none">0 km/h</div>
          <div id="hud-badmash-bar" class="badmash-bar" style="display:none">
            <span id="bm-name">Kallu Badmash</span>
            <div class="bm-track"><i id="bm-fill"></i></div>
          </div>
          <div id="hud-waypoint-pill" class="waypoint-pill" style="display:none">
            <span id="hud-wp-text">Waypoint</span>
            <button id="btn-clear-wp" aria-label="Clear waypoint">${ICONS.close}</button>
          </div>
        </div>

        <div id="hud-toast" class="hud-toast" style="display:none"></div>

        <!-- Top Right: Audio/Voice/Life/Pause + Minimap -->
        <div class="hud-tr">
          <div class="tr-btns">
            <button id="btn-speech" class="icon-btn" title="Voice Dialogue ON/OFF">${ICONS.mic}</button>
            <button id="btn-mute" class="icon-btn" title="Audio Mute">${ICONS.volume}</button>
            <button id="btn-life-quick" class="icon-btn" title="Zindagi & Family">${ICONS.user}</button>
            <button id="btn-pause" class="icon-btn" title="Pause">${ICONS.pause}</button>
          </div>
          <div class="minimap-wrap" id="btn-open-map" role="button" aria-label="Open village map">
            <canvas id="minimap-canvas" width="128" height="128"></canvas>
            <div class="minimap-label">${ICONS.map} Map</div>
          </div>
          <div class="fps-tag" id="hud-fps">108 Ghar • 340 Log</div>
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

        <!-- Bottom Left: Multi-touch Virtual Joystick -->
        <div id="joy-zone" class="joy-zone">
          <div class="joy-base" id="joy-base">
            <div class="joy-knob" id="joy-knob"></div>
          </div>
        </div>

        <!-- Bottom Right: Combat (Danda/Mukka/Block), Vehicle (Ride/Horn), Jump & Context Action -->
        <div class="controls-br">
          <div class="combat-col" id="combat-col">
            <button id="btn-danda" class="ctrl-round combat" title="Danda Stick (K)">${ICONS.stick}<span>Danda</span></button>
            <button id="btn-punch" class="ctrl-round combat" title="Mukka Punch (J)">${ICONS.fist}<span>Mukka</span></button>
            <button id="btn-block" class="ctrl-round guard" title="Bachao / Block (Q or L)">${ICONS.shield}<span>Bachao</span></button>
          </div>
          <div class="secondary-btns">
            <button id="btn-cycle" class="ctrl-round" title="Ride / Exit Vehicle (F)">${ICONS.bike}<span id="lbl-veh">Ride</span></button>
            <button id="btn-bell" class="ctrl-round" title="Horn / Bell (B)">${ICONS.bell}<span id="lbl-horn">Horn</span></button>
            <button id="btn-jump" class="ctrl-round" title="Jump (Space)">${ICONS.jump}<span>Jump</span></button>
          </div>
          <button id="btn-action" class="action-btn">
            <span id="act-icon" class="act-icon">${ICONS.talk}</span>
            <span id="act-label" class="act-label">Explore</span>
            <span id="act-sub" class="act-sub">Pass jao</span>
          </button>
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
    this.root.querySelector('#btn-pause')!.addEventListener('click', () => this.engine.setPaused(true));
    this.root.querySelector('#btn-open-life')!.addEventListener('click', () => this.engine.setShopMode('life_panel'));
    this.root.querySelector('#btn-life-quick')!.addEventListener('click', () => this.engine.setShopMode('life_panel'));
    this.root.querySelector('#btn-open-mausam')!.addEventListener('click', () => this.engine.setShopMode('mausam'));
    this.root.querySelector('#btn-open-map')!.addEventListener('click', () => this.engine.setShopMode('map'));
    this.root.querySelector('#btn-mission-pill')!.addEventListener('click', () => this.engine.setShopMode('missions'));
    this.root.querySelector('#btn-clear-wp')!.addEventListener('click', () => this.engine.clearWaypoint());
    this.root.querySelector('#btn-heal')!.addEventListener('click', () => this.engine.quickHeal());
    this.root.querySelector('#btn-dlg-close')!.addEventListener('click', () => this.engine.closeDialogue());
    this.root.querySelector('#btn-dlg-voice')!.addEventListener('click', () => {
      if (this.lastSnap?.activeDialogue) {
        this.engine.audio.speak(this.lastSnap.activeDialogue.text, 'M');
      }
    });

    this.root.querySelector('#btn-action')!.addEventListener('click', () => this.engine.triggerInteract());
    this.root.querySelector('#btn-punch')!.addEventListener('click', () => this.engine.triggerAttack('punch'));
    this.root.querySelector('#btn-danda')!.addEventListener('click', () => this.engine.triggerAttack('danda'));

    const btnBlock = this.root.querySelector('#btn-block') as HTMLElement;
    const startBlock = (e: Event) => {
      e.preventDefault();
      this.engine.setBlocking(true);
    };
    const endBlock = () => this.engine.setBlocking(false);
    btnBlock.addEventListener('touchstart', startBlock, { passive: false });
    btnBlock.addEventListener('touchend', endBlock);
    btnBlock.addEventListener('touchcancel', endBlock);
    btnBlock.addEventListener('mousedown', startBlock);
    window.addEventListener('mouseup', endBlock);

    this.root.querySelector('#btn-cycle')!.addEventListener('click', () => this.engine.toggleNearestVehicle());
    this.root.querySelector('#btn-bell')!.addEventListener('click', () => this.engine.ringBell());
    this.root.querySelector('#btn-jump')!.addEventListener('click', () => this.engine.triggerJump());

    this.root.querySelector('#modal-backdrop')!.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) this.engine.setShopMode(null);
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
        if (this.joyTouchId !== null) return;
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

    // Camera multi-touch orbit (never blocks joystick touch — zoom completely removed!)
    camZone.addEventListener(
      'touchstart',
      (e) => {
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
        if (e.changedTouches[i].identifier === this.camTouchId) {
          this.camTouchId = null;
        }
      }
    };
    camZone.addEventListener('touchend', endCamByTouches);
    camZone.addEventListener('touchcancel', endCamByTouches);

    // Desktop Mouse Drag (no wheel zoom!)
    camZone.addEventListener('mousedown', (e) => {
      this.mouseDrag = true;
      this.camLast = { x: e.clientX, y: e.clientY };
      this.engine.audio.unlock();
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.mouseDrag) return;
      const dx = e.clientX - this.camLast.x;
      const dy = e.clientY - this.camLast.y;
      this.camLast = { x: e.clientX, y: e.clientY };
      this.engine.orbitCamera(dx * 0.006, dy * 0.0035);
    });
    window.addEventListener('mouseup', () => (this.mouseDrag = false));

    // Keyboard controls
    const syncKeys = () => {
      if (this.joyTouchId !== null) return;
      let ix = 0;
      let iy = 0;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ix -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ix += 1;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) iy += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) iy -= 1;
      this.engine.inputX = ix;
      this.engine.inputY = iy;
      this.engine.sprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
      this.engine.setBlocking(this.keys.has('KeyQ') || this.keys.has('KeyL'));
    };

    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      this.keys.add(e.code);
      syncKeys();
      if (e.code === 'KeyE') this.engine.triggerInteract();
      else if (e.code === 'Space') this.engine.triggerJump();
      else if (e.code === 'KeyF') this.engine.toggleNearestVehicle();
      else if (e.code === 'KeyB') this.engine.ringBell();
      else if (e.code === 'KeyJ') this.engine.triggerAttack('punch');
      else if (e.code === 'KeyK') this.engine.triggerAttack('danda');
      else if (e.code === 'KeyH') this.engine.quickHeal();
      else if (e.code === 'KeyM') this.engine.setShopMode(this.lastSnap?.shopMode === 'map' ? null : 'map');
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

    (this.root.querySelector('#hud-stage-badge') as HTMLElement).textContent = `L${snap.level}`;
    (this.root.querySelector('#hud-name') as HTMLElement).textContent = snap.playerName;
    (this.root.querySelector('#hud-money') as HTMLElement).textContent = `₹${snap.rupees}`;
    (this.root.querySelector('#hud-age-meta') as HTMLElement).textContent = `Age ${snap.ageYears} • ${snap.lifeStageLabel.split(' ')[0]} • ${snap.xp} XP`;
    (this.root.querySelector('#hud-area') as HTMLElement).textContent = `${snap.currentArea} • ${snap.currentSurface}`;

    // Mission Tracker Pill
    const mPill = this.root.querySelector('#btn-mission-pill') as HTMLElement;
    if (snap.activeMission) {
      mPill.style.display = 'flex';
      (this.root.querySelector('#hud-m-title') as HTMLElement).textContent = `L${snap.activeMission.level}: ${snap.activeMission.title}`;
      (this.root.querySelector('#hud-m-obj') as HTMLElement).textContent = `${snap.activeMission.objective} (${snap.activeMission.progress}/${snap.activeMission.goal})`;
    } else {
      mPill.style.display = 'flex';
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

    // Vehicle Speedo
    const spEl = this.root.querySelector('#hud-speedo') as HTMLElement;
    if (snap.activeVehicle) {
      spEl.style.display = 'block';
      spEl.textContent = `${snap.activeVehicle.name} (${snap.activeVehicle.plate}) • ${snap.activeVehicle.speedKmh} km/h`;
    } else {
      spEl.style.display = 'none';
    }

    // Damage Vignette Flash
    const vigEl = this.root.querySelector('#damage-vignette') as HTMLElement;
    vigEl.style.opacity = `${Math.min(0.85, snap.damageFlash * 0.85)}`;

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

    // Quick Heal pill (shows when HP < 75%)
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
    (this.root.querySelector('#hud-fps') as HTMLElement).textContent = `${snap.houseCount} Ghar • ${snap.npcCount} Log • ${snap.fps} FPS`;

    // Waypoint
    const wpPill = this.root.querySelector('#hud-waypoint-pill') as HTMLElement;
    if (snap.waypoint) {
      wpPill.style.display = 'flex';
      const dist = Math.round(Math.hypot(snap.waypoint.x - snap.playerX, snap.waypoint.z - snap.playerZ));
      (this.root.querySelector('#hud-wp-text') as HTMLElement).textContent = `${snap.waypoint.label} • ${dist}m`;
    } else {
      wpPill.style.display = 'none';
    }

    // Toast (suppressed briefly during Story Cut-In so they never overlap)
    const toastEl = this.root.querySelector('#hud-toast') as HTMLElement;
    if (snap.toast && !snap.storyCutIn) {
      toastEl.style.display = 'block';
      toastEl.textContent = snap.toast.text;
      toastEl.className = `hud-toast tone-${snap.toast.tone}`;
    } else {
      toastEl.style.display = 'none';
    }

    // Floating Damage / XP Popups
    const popLayer = this.root.querySelector('#popup-layer') as HTMLElement;
    popLayer.innerHTML = snap.floatingPopups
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

    // Action Buttons visibility & states
    const combatCol = this.root.querySelector('#combat-col') as HTMLElement;
    combatCol.style.display = snap.activeVehicle ? 'none' : 'flex';
    this.root.querySelector('#btn-danda')!.classList.toggle('active', snap.dandaEquipped);
    this.root.querySelector('#btn-block')!.classList.toggle('active', snap.blocking);
    this.root.querySelector('#btn-cycle')!.classList.toggle('active', !!snap.activeVehicle);
    (this.root.querySelector('#lbl-veh') as HTMLElement).textContent = snap.activeVehicle ? 'Exit' : 'Ride';
    (this.root.querySelector('#lbl-horn') as HTMLElement).textContent = snap.activeVehicle?.kind === 'cycle' ? 'Bell' : 'Horn';

    const actBtn = this.root.querySelector('#btn-action') as HTMLElement;
    const actIcon = this.root.querySelector('#act-icon') as HTMLElement;
    const actLabel = this.root.querySelector('#act-label') as HTMLElement;
    const actSub = this.root.querySelector('#act-sub') as HTMLElement;
    if (snap.activeVehicle) {
      actBtn.classList.add('ready');
      actIcon.innerHTML = ICONS.bike;
      actLabel.textContent = 'Utar Jao';
      actSub.textContent = snap.activeVehicle.name;
    } else if (snap.nearbyInteract) {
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
      actSub.textContent = 'Voice chat';
    } else {
      actBtn.classList.remove('ready');
      actIcon.innerHTML = ICONS.talk;
      actLabel.textContent = 'Ghoomo';
      actSub.textContent = 'Pass jao';
    }

    if (this.minimapCanvas) this.drawMap(this.minimapCanvas, snap, 128, false);

    const modalKey = `${snap.paused}_${snap.shopMode}_${snap.rupees}_${snap.dukanStock}_${snap.dukanOpen}_${snap.married}_${snap.childrenCount}_${snap.houseLevel}_${snap.weather}_${snap.timeSpeed}_${snap.autoWeather}_${snap.timePhase}_${snap.missionsDone}_${snap.level}`;
    if (modalKey !== this.lastModalKey) {
      this.lastModalKey = modalKey;
      this.renderModal(snap);
    }
    if (this.fullMapCanvas && snap.shopMode === 'map') {
      this.drawMap(this.fullMapCanvas, snap, 300, true);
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
        <div class="modal-head"><h2>Khalilpura v3.0.0 — Paused</h2><button class="icon-btn" id="m-close">${ICONS.close}</button></div>
        <div class="modal-list">
          <button class="btn-primary" id="p-resume">Wapas Khele (Resume)</button>
          <button class="btn-secondary" id="p-missions">Story Chapters (${snap.missionsDone}/${snap.totalMissions})</button>
          <button class="btn-secondary" id="p-save-new">Nayi Zindagi Start</button>
        </div>
        <p class="hint-text">Mobile Multi-Touch: Left thumb Joystick • Right thumb drag Camera • Mukka / Danda / Bachao (Hold Block!) / Ride / Horn / Heal!<br/>PC: WASD move • Mouse drag • E interact • F Vehicle • J Mukka • K Danda • Q/L Block • H Heal • B Horn • M Map</p>
      `;
      card.querySelector('#m-close')!.addEventListener('click', () => this.engine.setPaused(false));
      card.querySelector('#p-resume')!.addEventListener('click', () => this.engine.setPaused(false));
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

    if (snap.shopMode === 'missions') {
      card.innerHTML = `
        <div class="modal-head"><h2>Khalilpura Ki Kahani (${snap.missionsDone}/${snap.totalMissions})</h2><button class="icon-btn" id="m-close">${ICONS.close}</button></div>
        <div class="shop-items">
          ${STORY_MISSIONS.map((m, idx) => {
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
          }).join('')}
        </div>
      `;
      card.querySelector('#m-close')!.addEventListener('click', () => this.engine.setShopMode(null));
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
      card.innerHTML = `
        <div class="modal-head"><h2>Kisan Kirana Dukan</h2><button class="icon-btn" id="m-close">${ICONS.close}</button></div>
        <div class="bal-line">Aapke paas: <b>₹${snap.rupees}</b></div>
        <div class="shop-items">
          ${KIRANA_ITEMS.map(
            (m) => `<button class="shop-row" data-kirana="${m.id}">
              <div><strong>${m.name}</strong><span>${m.desc}</span></div>
              <b class="price-tag">₹${m.price}</b>
            </button>`,
          ).join('')}
        </div>
      `;
      card.querySelector('#m-close')!.addEventListener('click', () => this.engine.setShopMode(null));
      card.querySelectorAll('[data-kirana]').forEach((el) => el.addEventListener('click', () => this.engine.buyKiranaItem(el.getAttribute('data-kirana')!)));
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
      `;
      card.querySelector('#m-close')!.addEventListener('click', () => this.engine.setShopMode(null));
      card.querySelectorAll('[data-w]').forEach((el) => el.addEventListener('click', () => this.engine.setWeather(el.getAttribute('data-w') as WeatherType)));
      card.querySelectorAll('[data-t]').forEach((el) => el.addEventListener('click', () => this.engine.setTimeOfDay(Number(el.getAttribute('data-t')))));
      card.querySelectorAll('[data-s]').forEach((el) => el.addEventListener('click', () => this.engine.setTimeSpeed(Number(el.getAttribute('data-s')))));
      card.querySelector('#w-auto')!.addEventListener('click', () => this.engine.setAutoWeather(!snap.autoWeather));
    } else if (snap.shopMode === 'life_panel') {
      const stageMeta = LIFE_STAGE_META[snap.lifeStage];
      card.innerHTML = `
        <div class="modal-head"><h2>${snap.playerName} • Level ${snap.level}</h2><button class="icon-btn" id="m-close">${ICONS.close}</button></div>
        <div class="bal-line"><b>${stageMeta.label}</b> • Age ${snap.ageYears} • Stamina ${Math.round(snap.stats.stamina)}%</div>
        <div class="stats-grid">
          <div><b>₹${snap.rupees}</b><span>Rupaye</span></div>
          <div><b>L${snap.houseLevel}</b><span>Apna Ghar</span></div>
          <div><b>${snap.missionsDone}/${snap.totalMissions}</b><span>Missions</span></div>
          <div><b>${snap.badmashDefeated}</b><span>Fight Wins</span></div>
          <div><b>${snap.karma}</b><span>Karma</span></div>
          <div><b>${snap.friendsMade}</b><span>Dost</span></div>
        </div>
        <div class="modal-list" style="margin-top:10px">
          <button class="btn-primary" id="lp-shaadi">${snap.married ? `Parivar Badhao (${snap.childrenCount} bachche)` : 'Shaadi Karo (Age 20+ • ₹300)'}</button>
          <button class="btn-secondary" id="lp-missions">Story Missions Dekho</button>
          <button class="btn-secondary" id="lp-age">Agla Saal (+1 Age)</button>
        </div>
      `;
      card.querySelector('#m-close')!.addEventListener('click', () => this.engine.setShopMode(null));
      card.querySelector('#lp-shaadi')!.addEventListener('click', () => this.engine.proposeShaadi());
      card.querySelector('#lp-missions')!.addEventListener('click', () => this.engine.setShopMode('missions'));
      card.querySelector('#lp-age')!.addEventListener('click', () => this.engine.advanceAgeManual());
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
        { name: 'Pokhar & Mandir', x: 52, z: -32 },
        { name: 'Vidyalaya School', x: -24, z: -60 },
        { name: 'Khalilpura Masjid', x: 24, z: -60 },
        { name: 'Samudayik Bhawan', x: -18, z: -12 },
        { name: 'Bhagwati Petrol', x: -148, z: -10 },
      ];
      card.innerHTML = `
        <div class="modal-head"><h2>Khalilpura Map (Vehicles & Places)</h2><button class="icon-btn" id="m-close">${ICONS.close}</button></div>
        <div class="fullmap-layout">
          <canvas id="full-map-canvas" width="300" height="300"></canvas>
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
      `;
      this.fullMapCanvas = card.querySelector('#full-map-canvas');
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
    }
  }

  private drawMap(canvas: HTMLCanvasElement, snap: HudSnapshot, size: number, detailed: boolean): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const toX = (wx: number) => ((wx + WORLD_HALF) / (WORLD_HALF * 2)) * size;
    const toY = (wz: number) => ((wz + WORLD_HALF) / (WORLD_HALF * 2)) * size;

    ctx.fillStyle = '#4e6c38';
    ctx.fillRect(0, 0, size, size);

    for (const p of this.engine.world.plots) {
      ctx.fillStyle = p.owner === 'player' ? (p.stage === 'ready' ? '#f2c12e' : '#8b633c') : '#77a344';
      ctx.fillRect(toX(p.x - p.w / 2), toY(p.z - p.d / 2), (p.w / (WORLD_HALF * 2)) * size, (p.d / (WORLD_HALF * 2)) * size);
    }
    for (const r of this.engine.world.roads) {
      ctx.strokeStyle = r.kind === 'pakki' ? '#9e9c96' : '#c98a5f';
      ctx.lineWidth = r.kind === 'pakki' ? (detailed ? 5 : 3) : detailed ? 2.6 : 1.5;
      ctx.beginPath();
      ctx.moveTo(toX(r.x1), toY(r.z1));
      ctx.lineTo(toX(r.x2), toY(r.z2));
      ctx.stroke();
    }
    ctx.fillStyle = '#257c85';
    ctx.beginPath();
    ctx.ellipse(
      toX(POKHAR_CENTER.x),
      toY(POKHAR_CENTER.z),
      (POKHAR_CENTER.rx / (WORLD_HALF * 2)) * size,
      (POKHAR_CENTER.rz / (WORLD_HALF * 2)) * size,
      0, 0, Math.PI * 2,
    );
    ctx.fill();

    for (const h of this.engine.world.houses) {
      ctx.fillStyle = h.isPlayerHome ? '#ffcf48' : '#b85b3b';
      const s = detailed ? 4.2 : 2.1;
      ctx.fillRect(toX(h.x) - s / 2, toY(h.z) - s / 2, s, s);
    }

    // Vehicle markers (cyan dots!)
    for (const v of this.engine.world.vehicles) {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(toX(v.x), toY(v.z), detailed ? 3.2 : 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Badmash markers (red!)
    for (const bm of this.engine.world.badmashSeeds) {
      if (bm.defeated) continue;
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(toX(bm.x), toY(bm.z), detailed ? 3.4 : 2.0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (snap.waypoint) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(toX(snap.waypoint.x), toY(snap.waypoint.z), detailed ? 7 : 4.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    const px = toX(snap.playerX);
    const py = toY(snap.playerZ);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-snap.playerYaw + Math.PI);
    ctx.fillStyle = '#ff3b30';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -5.5);
    ctx.lineTo(4.2, 4.5);
    ctx.lineTo(-4.2, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
