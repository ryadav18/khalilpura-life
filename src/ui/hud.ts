import { CHAI_MENU, CROP_META, KIRANA_ITEMS, LIFE_STAGE_META, POKHAR_CENTER, WEATHER_META, WORLD_HALF } from '../game/constants';
import type { GameEngine } from '../game/gameEngine';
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
  private joyTouchId: number | null = null;
  private joyOrigin = { x: 0, y: 0 };
  private camTouchId: number | null = null;
  private camLast = { x: 0, y: 0 };
  private pinchDist: number | null = null;
  private keys = new Set<string>();
  private mouseDrag = false;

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
          <div class="eyebrow">ARWAL • BIHAR • PIN 804426</div>
          <h1>Khalilpura: <span>Zindagi</span></h1>
          <p class="title-sub">
            Open-world 3D human life journey — <b>108 ghar</b>, <b>340 log</b>, brick galis, Pokhar reflections, Kheti, Dukan, Mausam & full Bachpan se Budhapa!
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
            <span>Day / Night</span>
            <span>5 Weather Modes</span>
            <span>Offline APK</span>
          </div>
        </div>
      </div>

      <div id="game-hud" class="game-hud" style="display:none">
        <!-- Fullscreen camera touch pad (behind HUD buttons) -->
        <div id="cam-zone" class="cam-zone"></div>

        <!-- Top Left: Player & Needs -->
        <div class="hud-tl">
          <div class="profile-pill" id="btn-open-life" role="button" aria-label="Life panel">
            <div class="avatar-dot" id="hud-stage-badge">B</div>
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
            <div class="need-item" id="need-happiness"><span>Khushi</span><div class="nbar"><i id="bar-happiness"></i></div></div>
          </div>
          <div class="area-pill" id="hud-area">Apna Ghar • Purab Tola</div>
        </div>

        <!-- Top Center: Clock, Weather & Toast -->
        <div class="hud-tc">
          <div class="clock-pill" id="btn-open-mausam" role="button" aria-label="Time and weather">
            <span id="hud-w-icon" class="mini-icon">${ICONS.sun}</span>
            <span id="hud-clock">Day 1 • 7:30 AM • Subah</span>
            <span id="hud-weather-tag" class="w-tag">Sunny</span>
          </div>
          <div id="hud-waypoint-pill" class="waypoint-pill" style="display:none">
            <span id="hud-wp-text">Waypoints</span>
            <button id="btn-clear-wp" aria-label="Clear waypoint">${ICONS.close}</button>
          </div>
          <div id="hud-toast" class="hud-toast" style="display:none"></div>
        </div>

        <!-- Top Right: Interactive Minimap + Controls -->
        <div class="hud-tr">
          <div class="tr-btns">
            <button id="btn-mute" class="icon-btn" title="Audio Mute">${ICONS.volume}</button>
            <button id="btn-life-quick" class="icon-btn" title="Zindagi & Family">${ICONS.user}</button>
            <button id="btn-pause" class="icon-btn" title="Pause">${ICONS.pause}</button>
          </div>
          <div class="minimap-wrap" id="btn-open-map" role="button" aria-label="Open village map">
            <canvas id="minimap-canvas" width="128" height="128"></canvas>
            <div class="minimap-label">${ICONS.map} Map</div>
          </div>
          <div class="fps-tag" id="hud-fps">108 Ghar • 340 Log • 60 FPS</div>
        </div>

        <!-- Busy Action Progress Bar -->
        <div id="busy-overlay" class="busy-overlay" style="display:none">
          <div class="busy-label" id="busy-label">Kaam chal raha hai...</div>
          <div class="busy-track"><div class="busy-fill" id="busy-fill"></div></div>
        </div>

        <!-- NPC Dialogue Bubble -->
        <div id="dialogue-box" class="dialogue-box" style="display:none">
          <div class="dlg-head">
            <strong id="dlg-name">Ramesh</strong>
            <span id="dlg-role">FARMER</span>
            <button id="btn-dlg-close">${ICONS.close}</button>
          </div>
          <p id="dlg-text">Pranam!</p>
          <div class="dlg-foot">Dosti: <b id="dlg-friend">25%</b></div>
        </div>

        <!-- Bottom Left: Virtual Joystick -->
        <div id="joy-zone" class="joy-zone">
          <div class="joy-base" id="joy-base">
            <div class="joy-knob" id="joy-knob"></div>
          </div>
        </div>

        <!-- Bottom Right: Context Action + Cycle / Jump / Sprint -->
        <div class="controls-br">
          <div class="secondary-btns">
            <button id="btn-cycle" class="ctrl-round" title="Cycle">${ICONS.bike}<span>Cycle</span></button>
            <button id="btn-bell" class="ctrl-round" title="Cycle Bell">${ICONS.bell}<span>Bell</span></button>
            <button id="btn-jump" class="ctrl-round" title="Jump">${ICONS.jump}<span>Jump</span></button>
          </div>
          <button id="btn-action" class="action-btn">
            <span id="act-icon" class="act-icon">${ICONS.talk}</span>
            <span id="act-label" class="act-label">Explore</span>
            <span id="act-sub" class="act-sub">Pass jao</span>
          </button>
        </div>

        <!-- Dynamic Modal Drawer -->
        <div id="modal-backdrop" class="modal-backdrop" style="display:none">
          <div id="modal-card" class="modal-card"></div>
        </div>

        <!-- Life Journey Complete Summary -->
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
    this.root.querySelector('#btn-new-life')!.addEventListener('click', () => {
      this.engine.startGame(true, this.titleName);
    });

    this.root.querySelector('#btn-mute')!.addEventListener('click', () => this.engine.toggleMute());
    this.root.querySelector('#btn-pause')!.addEventListener('click', () => this.engine.setPaused(true));
    this.root.querySelector('#btn-open-life')!.addEventListener('click', () => this.engine.setShopMode('life_panel'));
    this.root.querySelector('#btn-life-quick')!.addEventListener('click', () => this.engine.setShopMode('life_panel'));
    this.root.querySelector('#btn-open-mausam')!.addEventListener('click', () => this.engine.setShopMode('mausam'));
    this.root.querySelector('#btn-open-map')!.addEventListener('click', () => this.engine.setShopMode('map'));
    this.root.querySelector('#btn-clear-wp')!.addEventListener('click', () => this.engine.clearWaypoint());
    this.root.querySelector('#btn-dlg-close')!.addEventListener('click', () => this.engine.closeDialogue());

    this.root.querySelector('#btn-action')!.addEventListener('click', () => this.engine.triggerInteract());
    this.root.querySelector('#btn-cycle')!.addEventListener('click', () => this.engine.toggleBicycle());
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

    const resetJoy = () => {
      this.joyTouchId = null;
      this.engine.inputX = 0;
      this.engine.inputY = 0;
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
    joyZone.addEventListener('touchend', resetJoy);
    joyZone.addEventListener('touchcancel', resetJoy);

    // Camera orbit & pinch zoom on right/background touch zone
    camZone.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length === 2) {
          this.pinchDist = Math.hypot(
            e.touches[0].clientX - e.touches[1].clientX,
            e.touches[0].clientY - e.touches[1].clientY,
          );
          return;
        }
        const t = e.changedTouches[0];
        this.camTouchId = t.identifier;
        this.camLast = { x: t.clientX, y: t.clientY };
        this.engine.audio.unlock();
      },
      { passive: true },
    );

    camZone.addEventListener(
      'touchmove',
      (e) => {
        if (e.touches.length === 2 && this.pinchDist !== null) {
          const d = Math.hypot(
            e.touches[0].clientX - e.touches[1].clientX,
            e.touches[0].clientY - e.touches[1].clientY,
          );
          this.engine.zoomCamera((this.pinchDist - d) * 0.04);
          this.pinchDist = d;
          return;
        }
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === this.camTouchId) {
            const dx = t.clientX - this.camLast.x;
            const dy = t.clientY - this.camLast.y;
            this.camLast = { x: t.clientX, y: t.clientY };
            this.engine.orbitCamera(dx * 0.0065, dy * 0.0045);
          }
        }
      },
      { passive: true },
    );
    camZone.addEventListener('touchend', () => {
      this.camTouchId = null;
      this.pinchDist = null;
    });

    // Desktop Mouse Drag + Wheel Zoom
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
      this.engine.orbitCamera(dx * 0.006, dy * 0.004);
    });
    window.addEventListener('mouseup', () => (this.mouseDrag = false));
    camZone.addEventListener('wheel', (e) => this.engine.zoomCamera(e.deltaY * 0.012), { passive: true });

    // Keyboard controls for desktop play & testing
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
    };

    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      this.keys.add(e.code);
      syncKeys();
      if (e.code === 'KeyE') this.engine.triggerInteract();
      else if (e.code === 'Space') this.engine.triggerJump();
      else if (e.code === 'KeyF') this.engine.toggleBicycle();
      else if (e.code === 'KeyB') this.engine.ringBell();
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

    // Top-left stats
    (this.root.querySelector('#hud-stage-badge') as HTMLElement).textContent = snap.lifeStage[0].toUpperCase();
    (this.root.querySelector('#hud-name') as HTMLElement).textContent = snap.playerName;
    (this.root.querySelector('#hud-money') as HTMLElement).textContent = `₹${snap.rupees}`;
    (this.root.querySelector('#hud-age-meta') as HTMLElement).textContent = `Age ${snap.ageYears} • ${snap.lifeStageLabel.split(' ')[0]} • G${snap.generation}`;
    (this.root.querySelector('#hud-area') as HTMLElement).textContent = snap.currentArea;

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
    setBar('happiness');

    // Clock & weather
    const wIconEl = this.root.querySelector('#hud-w-icon') as HTMLElement;
    wIconEl.innerHTML =
      snap.weather === 'barish' ? ICONS.rain : snap.weather === 'badal' ? ICONS.cloud : snap.weather === 'aandhi' ? ICONS.wind : ICONS.sun;
    (this.root.querySelector('#hud-clock') as HTMLElement).textContent = `Day ${snap.day} • ${snap.timeFormatted} • ${snap.timePhase}`;
    (this.root.querySelector('#hud-weather-tag') as HTMLElement).textContent = snap.weatherLabel;

    // Mute button icon
    (this.root.querySelector('#btn-mute') as HTMLElement).innerHTML = snap.muted ? ICONS.mute : ICONS.volume;

    // FPS & counts
    (this.root.querySelector('#hud-fps') as HTMLElement).textContent = `${snap.houseCount} Ghar • ${snap.npcCount} Log • ${snap.fps} FPS`;

    // Waypoint pill
    const wpPill = this.root.querySelector('#hud-waypoint-pill') as HTMLElement;
    if (snap.waypoint) {
      wpPill.style.display = 'flex';
      const dist = Math.round(Math.hypot(snap.waypoint.x - snap.playerX, snap.waypoint.z - snap.playerZ));
      (this.root.querySelector('#hud-wp-text') as HTMLElement).textContent = `${snap.waypoint.label} • ${dist}m`;
    } else {
      wpPill.style.display = 'none';
    }

    // Toast
    const toastEl = this.root.querySelector('#hud-toast') as HTMLElement;
    if (snap.toast) {
      toastEl.style.display = 'block';
      toastEl.textContent = snap.toast.text;
      toastEl.className = `hud-toast tone-${snap.toast.tone}`;
    } else {
      toastEl.style.display = 'none';
    }

    // Busy progress
    const busyEl = this.root.querySelector('#busy-overlay') as HTMLElement;
    if (snap.busyAction) {
      busyEl.style.display = 'block';
      (this.root.querySelector('#busy-label') as HTMLElement).textContent = snap.busyAction.label;
      (this.root.querySelector('#busy-fill') as HTMLElement).style.width = `${Math.round(snap.busyAction.progress * 100)}%`;
    } else {
      busyEl.style.display = 'none';
    }

    // Dialogue box
    const dlgEl = this.root.querySelector('#dialogue-box') as HTMLElement;
    if (snap.activeDialogue) {
      dlgEl.style.display = 'block';
      (this.root.querySelector('#dlg-name') as HTMLElement).textContent = snap.activeDialogue.npcName;
      (this.root.querySelector('#dlg-role') as HTMLElement).textContent = snap.activeDialogue.role;
      (this.root.querySelector('#dlg-text') as HTMLElement).textContent = snap.activeDialogue.text;
      (this.root.querySelector('#dlg-friend') as HTMLElement).textContent = `${snap.activeDialogue.friendship}%`;
    } else {
      dlgEl.style.display = 'none';
    }

    // Context action button
    const actBtn = this.root.querySelector('#btn-action') as HTMLElement;
    const actIcon = this.root.querySelector('#act-icon') as HTMLElement;
    const actLabel = this.root.querySelector('#act-label') as HTMLElement;
    const actSub = this.root.querySelector('#act-sub') as HTMLElement;
    if (snap.nearbyInteract) {
      actBtn.classList.add('ready');
      actIcon.innerHTML = ICONS[snap.nearbyInteract.icon] || ICONS.talk;
      actLabel.textContent = snap.nearbyInteract.label;
      actSub.textContent = snap.nearbyInteract.sublabel;
    } else if (snap.nearbyNpc) {
      actBtn.classList.add('ready');
      actIcon.innerHTML = ICONS.talk;
      actLabel.textContent = `Baat: ${snap.nearbyNpc.name.split(' ')[0]}`;
      actSub.textContent = snap.nearbyNpc.activity;
    } else {
      actBtn.classList.remove('ready');
      actIcon.innerHTML = ICONS.talk;
      actLabel.textContent = 'Ghoomo';
      actSub.textContent = 'Kisi jagah jao';
    }

    // Cycle button highlight
    this.root.querySelector('#btn-cycle')!.classList.toggle('active', snap.onBicycle);

    // Draw Minimap
    if (this.minimapCanvas) this.drawMap(this.minimapCanvas, snap, 128, false);

    // Render Modals only when state changes (keeps clicks responsive!)
    const modalKey = `${snap.paused}_${snap.shopMode}_${snap.rupees}_${snap.dukanStock}_${snap.dukanOpen}_${snap.married}_${snap.childrenCount}_${snap.houseLevel}_${snap.weather}_${snap.timeSpeed}_${snap.autoWeather}_${snap.timePhase}`;
    if (modalKey !== this.lastModalKey) {
      this.lastModalKey = modalKey;
      this.renderModal(snap);
    }
    if (this.fullMapCanvas && snap.shopMode === 'map') {
      this.drawMap(this.fullMapCanvas, snap, 300, true);
    }

    // Life journey complete summary
    const sumBackdrop = this.root.querySelector('#summary-modal') as HTMLElement;
    if (snap.lifeComplete && sumBackdrop.style.display === 'none') {
      sumBackdrop.style.display = 'flex';
      const sc = this.root.querySelector('#summary-card') as HTMLElement;
      sc.innerHTML = `
        <div class="modal-head"><h2>Ek Shandaar Zindagi Poori Hui!</h2></div>
        <p style="margin:6px 0 12px;opacity:.9">
          <b>${snap.playerName}</b> (Generation ${snap.generation}) ne Khalilpura, Arwal me <b>${snap.ageYears} saal</b> ki yaadgaar zindagi jee!
        </p>
        <div class="stats-grid">
          <div><b>₹${snap.rupees}</b><span>Daulat</span></div>
          <div><b>Level ${snap.houseLevel}</b><span>Apna Ghar</span></div>
          <div><b>${snap.totalHarvests}</b><span>Fasal Kaati</span></div>
          <div><b>${snap.karma}</b><span>Karma Score</span></div>
          <div><b>${snap.friendsMade}</b><span>Dost</span></div>
          <div><b>${snap.childrenCount}</b><span>Bachche</span></div>
        </div>
        <div style="margin-top:14px;display:flex;gap:10px;justify-content:center">
          <button class="btn-primary" id="btn-next-gen">Nayi Peedhi Shuru (Gen ${snap.generation + 1})</button>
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
        <div class="modal-head"><h2>Game Ruka Hua Hai</h2><button class="icon-btn" id="m-close">${ICONS.close}</button></div>
        <div class="modal-list">
          <button class="btn-primary" id="p-resume">Wapas Khele (Resume)</button>
          <button class="btn-secondary" id="p-save-new">Nayi Zindagi Start</button>
          <button class="btn-secondary" id="p-controls">Controls Guide</button>
        </div>
        <p class="hint-text">Mobile: Left thumb Joystick • Right drag Camera • Pinch Zoom • Tap Action button!<br/>PC: WASD move • Mouse drag look • E interact • Space jump • F Cycle • M Map</p>
      `;
      card.querySelector('#m-close')!.addEventListener('click', () => this.engine.setPaused(false));
      card.querySelector('#p-resume')!.addEventListener('click', () => this.engine.setPaused(false));
      card.querySelector('#p-save-new')!.addEventListener('click', () => this.engine.startGame(true, snap.playerName));
      card.querySelector('#p-controls')!.addEventListener('click', () => this.engine.showToast('Joystick se chalo, E / Action button se kaam karo!', 'info'));
      return;
    }

    if (!snap.shopMode) {
      backdrop.style.display = 'none';
      this.fullMapCanvas = null;
      return;
    }

    backdrop.style.display = 'flex';

    if (snap.shopMode === 'chai') {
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
      card.querySelectorAll('[data-chai]').forEach((el) =>
        el.addEventListener('click', () => this.engine.buyChaiItem(el.getAttribute('data-chai')!)),
      );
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
      card.querySelectorAll('[data-kirana]').forEach((el) =>
        el.addEventListener('click', () => this.engine.buyKiranaItem(el.getAttribute('data-kirana')!)),
      );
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
                <div><strong>${CROP_META[c].label}</strong><span>Sell Price: ₹${CROP_META[c].sellPrice} • Arwal Seasonal Crop</span></div>
                <b class="price-tag">${snap.inventory.seeds > 0 ? '1 Pack' : `₹${CROP_META[c].seedCost}`}</b>
              </button>`,
            )
            .join('')}
        </div>
      `;
      card.querySelector('#m-close')!.addEventListener('click', () => this.engine.setShopMode(null));
      card.querySelectorAll('[data-crop]').forEach((el) =>
        el.addEventListener('click', () => this.engine.plantCrop(el.getAttribute('data-crop') as CropType)),
      );
    } else if (snap.shopMode === 'mausam') {
      card.innerHTML = `
        <div class="modal-head"><h2>Mausam & Samay Control</h2><button class="icon-btn" id="m-close">${ICONS.close}</button></div>
        <div class="sec-title">Weather (Mausam)</div>
        <div class="chip-grid">
          ${(['dhoop', 'badal', 'barish', 'kohra', 'aandhi'] as WeatherType[])
            .map(
              (w) => `<button class="chip-btn ${snap.weather === w ? 'active' : ''}" data-w="${w}">${WEATHER_META[w].short}<br/><small>${WEATHER_META[w].hindi}</small></button>`,
            )
            .join('')}
        </div>
        <div class="sec-title" style="margin-top:12px">Day-Night Cycle (Subah / Dopahar / Shaam / Raat)</div>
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
      card.querySelectorAll('[data-w]').forEach((el) =>
        el.addEventListener('click', () => this.engine.setWeather(el.getAttribute('data-w') as WeatherType)),
      );
      card.querySelectorAll('[data-t]').forEach((el) =>
        el.addEventListener('click', () => this.engine.setTimeOfDay(Number(el.getAttribute('data-t')))),
      );
      card.querySelectorAll('[data-s]').forEach((el) =>
        el.addEventListener('click', () => this.engine.setTimeSpeed(Number(el.getAttribute('data-s')))),
      );
      card.querySelector('#w-auto')!.addEventListener('click', () => this.engine.setAutoWeather(!snap.autoWeather));
    } else if (snap.shopMode === 'life_panel') {
      const stageMeta = LIFE_STAGE_META[snap.lifeStage];
      card.innerHTML = `
        <div class="modal-head"><h2>${snap.playerName} • Zindagi Safar</h2><button class="icon-btn" id="m-close">${ICONS.close}</button></div>
        <div class="bal-line"><b>${stageMeta.label}</b> • Age ${snap.ageYears} • Generation ${snap.generation}</div>
        <p class="hint-text" style="margin-top:0">${stageMeta.desc}</p>
        <div class="stats-grid">
          <div><b>₹${snap.rupees}</b><span>Rupaye</span></div>
          <div><b>Level ${snap.houseLevel}</b><span>Apna Ghar</span></div>
          <div><b>${Math.round(snap.stats.education)}%</b><span>Padhai</span></div>
          <div><b>${snap.karma}</b><span>Karma</span></div>
          <div><b>${snap.totalHarvests}</b><span>Harvests</span></div>
          <div><b>${snap.friendsMade}</b><span>Dost</span></div>
        </div>
        <div class="sec-title" style="margin-top:10px">Parivar & Milestones</div>
        <div class="bal-line">
          ${snap.married ? `Patni: <b>${snap.spouseName}</b> • Bachche: <b>${snap.childrenCount}</b>` : 'Abhi Kunware (Unmarried) — age 20+ & ₹300 par Shaadi!'}
        </div>
        <div class="modal-list">
          <button class="btn-primary" id="lp-shaadi">${snap.married ? 'Naya Bachcha / Parivar Badhao (₹150)' : 'Shaadi Karo (Age 20+ • ₹300)'}</button>
          <button class="btn-secondary" id="lp-age">Agla Saal (+1 Age / Next Day)</button>
        </div>
        <div class="sec-title" style="margin-top:10px">Inventory</div>
        <div class="bal-line">Litti: ${snap.inventory.litti} • Sattu: ${snap.inventory.sattu} • Milk: ${snap.inventory.milk} • Beej: ${snap.inventory.seeds} • Dhaan: ${snap.inventory.dhaan} • Gehun: ${snap.inventory.gehun} • Sarson: ${snap.inventory.sarson}</div>
        <div class="sec-title" style="margin-top:10px">Yaadein (Memories)</div>
        <ul class="memory-list">${snap.memories.slice(0, 6).map((m) => `<li>${m}</li>`).join('')}</ul>
      `;
      card.querySelector('#m-close')!.addEventListener('click', () => this.engine.setShopMode(null));
      card.querySelector('#lp-shaadi')!.addEventListener('click', () => this.engine.proposeShaadi());
      card.querySelector('#lp-age')!.addEventListener('click', () => this.engine.advanceAgeManual());
    } else if (snap.shopMode === 'map') {
      const places = [
        { name: 'Apna Ghar & Charpai', x: -24, z: 16 },
        { name: 'Home Shauchalaya (Toilet)', x: -27.5, z: 31 },
        { name: 'Chai & Kirana Bazar', x: 20, z: 10 },
        { name: 'Apni Dukan', x: 20, z: -9 },
        { name: 'Khalilpura Chowk & Peepal', x: -2, z: 4 },
        { name: 'Kisan Khet (Farm Plots)', x: -146, z: 36 },
        { name: 'Khet Kinara (Open Shauch)', x: -136, z: 70 },
        { name: 'Pokhar Ghat & Devi Mandir', x: 52, z: -32 },
        { name: 'Prathamik Vidyalaya', x: -24, z: -60 },
        { name: 'Khalilpura Masjid', x: 24, z: -60 },
        { name: 'Samudayik Bhawan (024)', x: -18, z: -12 },
        { name: 'Bhagwati Petroleum', x: -148, z: -10 },
      ];
      card.innerHTML = `
        <div class="modal-head"><h2>Khalilpura Gaon Map (Arwal)</h2><button class="icon-btn" id="m-close">${ICONS.close}</button></div>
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
          this.engine.teleportTo(p.x, p.z, p.name);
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

    // Farm Plots
    for (const p of this.engine.world.plots) {
      ctx.fillStyle = p.owner === 'player' ? (p.stage === 'ready' ? '#f2c12e' : '#8b633c') : '#77a344';
      const x = toX(p.x - p.w / 2);
      const y = toY(p.z - p.d / 2);
      const w = (p.w / (WORLD_HALF * 2)) * size;
      const h = (p.d / (WORLD_HALF * 2)) * size;
      ctx.fillRect(x, y, w, h);
    }

    // Roads & Galis
    for (const r of this.engine.world.roads) {
      ctx.strokeStyle = r.kind === 'pakki' ? '#9e9c96' : '#c98a5f';
      ctx.lineWidth = r.kind === 'pakki' ? (detailed ? 5 : 3) : detailed ? 2.6 : 1.5;
      ctx.beginPath();
      ctx.moveTo(toX(r.x1), toY(r.z1));
      ctx.lineTo(toX(r.x2), toY(r.z2));
      ctx.stroke();
    }

    // Khalilpura Pokhar
    ctx.fillStyle = '#257c85';
    ctx.beginPath();
    ctx.ellipse(
      toX(POKHAR_CENTER.x),
      toY(POKHAR_CENTER.z),
      (POKHAR_CENTER.rx / (WORLD_HALF * 2)) * size,
      (POKHAR_CENTER.rz / (WORLD_HALF * 2)) * size,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    // All 108 Houses!
    for (const h of this.engine.world.houses) {
      ctx.fillStyle = h.isPlayerHome ? '#ffcf48' : '#b85b3b';
      const s = detailed ? 4.2 : 2.1;
      ctx.fillRect(toX(h.x) - s / 2, toY(h.z) - s / 2, s, s);
    }

    // Landmarks markers on full map
    if (detailed) {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 9px sans-serif';
      for (const lm of this.engine.world.landmarks) {
        if (lm.kind === 'chowk') continue;
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.arc(toX(lm.x), toY(lm.z), 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Live Villager Dots (sampled on minimap, full on detailed map)
    ctx.fillStyle = 'rgba(255,244,210,0.65)';
    const step = detailed ? 2 : 5;
    for (let i = 0; i < this.engine.world.npcSeeds.length; i += step) {
      const n = this.engine.world.npcSeeds[i];
      ctx.fillRect(toX(n.x), toY(n.z), 1.4, 1.4);
    }

    // Waypoint beacon
    if (snap.waypoint) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(toX(snap.waypoint.x), toY(snap.waypoint.z), detailed ? 7 : 4.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Player directional triangle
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
