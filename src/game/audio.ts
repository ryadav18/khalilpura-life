import type { AnimalSpecies, GroundSurface, VehicleKind } from './types';

/**
 * Procedural Web Audio & Speech Synthesizer for Khalilpura v2.0.0.
 * Realistic 5-surface footsteps, vehicle engines, horns, combat foley,
 * door/window sounds, dog barks, and Hindi/Indian-English talking voice.
 */
export class VillageAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private marketGain: GainNode | null = null;
  private waterGain: GainNode | null = null;
  private engOsc: OscillatorNode | null = null;
  private engSub: OscillatorNode | null = null;
  private engGain: GainNode | null = null;
  private engFilter: BiquadFilterNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private muted = false;
  private musicVol = 0.35;
  private ambienceVol = 0.75;
  private sfxVol = 0.85;
  private speechEnabled = true;
  private unlocked = false;
  private lastBirdTime = 0;
  private lastKoelTime = 0;
  private lastCrowTime = 0;
  private lastBellTime = 0;
  private lastMosqueTime = 0;
  private lastMusicTime = 0;
  private lastCricketTime = 0;
  private lastThunderTime = 0;
  private lastStepTime = 0;
  private footToggle = false;
  private voices: SpeechSynthesisVoice[] = [];

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.55, this.ctx.currentTime, 0.08);
    }
    if (m) this.stopSpeech();
  }

  public setVolumes(music: number, ambience: number, sfx: number): void {
    this.musicVol = Math.max(0, Math.min(1, Number.isFinite(music) ? music : 0.35));
    this.ambienceVol = Math.max(0, Math.min(1, Number.isFinite(ambience) ? ambience : 0.75));
    this.sfxVol = Math.max(0, Math.min(1, Number.isFinite(sfx) ? sfx : 0.85));
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.musicGain?.gain.setTargetAtTime(this.musicVol, now, 0.08);
    this.ambienceGain?.gain.setTargetAtTime(this.ambienceVol, now, 0.08);
    this.sfxGain?.gain.setTargetAtTime(this.sfxVol, now, 0.08);
  }

  public setSpeechEnabled(v: boolean): void {
    this.speechEnabled = v;
    if (!v) this.stopSpeech();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.55;
      this.masterGain.connect(this.ctx.destination);

      // 3 independent volume buses: Music, Ambience, SFX
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicVol;
      this.musicGain.connect(this.masterGain);

      this.ambienceGain = this.ctx.createGain();
      this.ambienceGain.gain.value = this.ambienceVol;
      this.ambienceGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVol;
      this.sfxGain.connect(this.masterGain);

      this.noiseBuf = this.createNoiseBuffer(2.5);

      // Rain bed -> ambience bus
      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = this.noiseBuf;
      rainSrc.loop = true;
      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1750;
      rainFilter.Q.value = 0.55;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;
      rainSrc.connect(rainFilter).connect(this.rainGain).connect(this.ambienceGain);
      rainSrc.start();

      // Wind bed -> ambience bus
      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = this.noiseBuf;
      windSrc.loop = true;
      const windFilter = this.ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 340;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.02;
      windSrc.connect(windFilter).connect(this.windGain).connect(this.ambienceGain);
      windSrc.start();

      // Soft Bazar / market murmur bed -> ambience bus (fades in near Chowk/Bazar!)
      const mktSrc = this.ctx.createBufferSource();
      mktSrc.buffer = this.noiseBuf;
      mktSrc.loop = true;
      const mktFilter = this.ctx.createBiquadFilter();
      mktFilter.type = 'bandpass';
      mktFilter.frequency.value = 580;
      mktFilter.Q.value = 1.2;
      this.marketGain = this.ctx.createGain();
      this.marketGain.gain.value = 0;
      mktSrc.connect(mktFilter).connect(this.marketGain).connect(this.ambienceGain);
      mktSrc.start();

      // Gentle Pokhar shore water lapping bed -> ambience bus (fades in near Pokhar!)
      const watSrc = this.ctx.createBufferSource();
      watSrc.buffer = this.noiseBuf;
      watSrc.loop = true;
      const watFilter = this.ctx.createBiquadFilter();
      watFilter.type = 'bandpass';
      watFilter.frequency.value = 920;
      watFilter.Q.value = 0.9;
      this.waterGain = this.ctx.createGain();
      this.waterGain.gain.value = 0;
      watSrc.connect(watFilter).connect(this.waterGain).connect(this.ambienceGain);
      watSrc.start();

      // Smooth warm vehicle engine oscillator -> sfx bus
      this.engOsc = this.ctx.createOscillator();
      this.engSub = this.ctx.createOscillator();
      this.engOsc.type = 'triangle';
      this.engSub.type = 'sine';
      this.engOsc.frequency.value = 52;
      this.engSub.frequency.value = 26;
      this.engFilter = this.ctx.createBiquadFilter();
      this.engFilter.type = 'lowpass';
      this.engFilter.frequency.value = 180;
      this.engFilter.Q.value = 0.8;
      this.engGain = this.ctx.createGain();
      this.engGain.gain.value = 0;
      this.engOsc.connect(this.engFilter);
      this.engSub.connect(this.engFilter);
      this.engFilter.connect(this.engGain).connect(this.sfxGain);
      this.engOsc.start();
      this.engSub.start();

      // Load TTS voices for talking dialogues
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const loadVoices = () => {
          this.voices = window.speechSynthesis.getVoices();
        };
        loadVoices();
        window.speechSynthesis.onvoiceschanged = loadVoices;
      }

      this.unlocked = true;
    } catch {
      // Audio unavailable — game continues safely without crashing
    }
  }

  private createNoiseBuffer(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.06 * white) / 1.06;
      data[i] = white * 0.65 + last * 0.7;
    }
    return buf;
  }

  public updateAmbience(
    timeOfDay: number,
    weather: string,
    nowSec: number,
    inInterior = false,
    playerX = 0,
    playerZ = 0,
  ): void {
    if (!this.ctx || !this.rainGain || !this.windGain || this.muted || this.ctx.state !== 'running') return;
    const isRain = weather === 'barish';
    const isWind = weather === 'aandhi';
    const isDay = timeOfDay >= 6 && timeOfDay < 18.2;
    const isNight = timeOfDay >= 19 || timeOfDay < 5.2;
    const damp = inInterior ? 0.35 : 1.0;
    const breeze = Math.sin(nowSec * 0.35) * 0.012 + Math.sin(nowSec * 0.17) * 0.008;

    this.rainGain.gain.setTargetAtTime((isRain ? 0.30 : 0) * damp, this.ctx.currentTime, 0.45);
    this.windGain.gain.setTargetAtTime((isWind ? 0.25 : isRain ? 0.095 : Math.max(0.014, 0.032 + breeze)) * damp, this.ctx.currentTime, 0.45);

    // Distance-based Bazar & Gaon chatter murmur (richer near Chowk/Bazar 12,4, softly present across village lanes!)
    const dBazar = Math.hypot(playerX - 12, playerZ - 4);
    const bazarBoost = Math.max(0, 1 - dBazar / 60) * 0.068;
    const laneMurmur = isDay && !isRain && !inInterior ? 0.022 + Math.sin(nowSec * 0.42) * 0.008 : 0;
    const mktVol = isDay && !isRain && !inInterior ? Math.max(laneMurmur, bazarBoost) : 0;
    this.marketGain?.gain.setTargetAtTime(mktVol, this.ctx.currentTime, 0.45);

    // Distance-based Pokhar lapping water near (96, -38) edge
    const dPokhar = Math.max(0, Math.hypot(playerX - 96, playerZ + 38) - 28);
    const lapPulse = 0.72 + Math.sin(nowSec * 0.8) * 0.28;
    const watVol = !inInterior ? Math.max(0, 1 - dPokhar / 42) * 0.065 * lapPulse : 0;
    this.waterGain?.gain.setTargetAtTime(watVol, this.ctx.currentTime, 0.4);

    // Subtle distant villager vocal chatter bursts during daytime so village feels lived-in!
    if (isDay && !isRain && !inInterior && Math.random() < 0.008) {
      const distFactor = dBazar < 45 ? 0.85 : 0.45;
      this.playVoicePhrase(Math.random() < 0.45 ? 'F' : 'M', Math.random() < 0.2 ? 10 : Math.random() < 0.25 ? 65 : 34, 2 + Math.floor(Math.random() * 2), 0.35 * distFactor);
    }

    if (isDay && !isRain && !inInterior && nowSec - this.lastBirdTime > 4 + Math.random() * 6) {
      this.lastBirdTime = nowSec;
      this.playBirdChirp();
    }
    if (timeOfDay >= 5.3 && timeOfDay < 11.5 && !isRain && !inInterior && nowSec - this.lastKoelTime > 18 + Math.random() * 14) {
      this.lastKoelTime = nowSec;
      this.playKoelSong();
    }
    if (isDay && !isRain && !inInterior && nowSec - this.lastCrowTime > 26 + Math.random() * 18) {
      this.lastCrowTime = nowSec;
      this.playCrowCaw();
    }

    // Respectful Devi Asthan Mandir distant bell near (46, -24.5) or dawn/dusk aarti
    const dMandir = Math.hypot(playerX - 46, playerZ + 24.5);
    const mandirTime = (timeOfDay >= 5.8 && timeOfDay < 8.0) || (timeOfDay >= 17.5 && timeOfDay < 19.6);
    if ((mandirTime || dMandir < 32) && !isRain && nowSec - this.lastBellTime > (dMandir < 24 ? 18 : 42) + Math.random() * 18) {
      this.lastBellTime = nowSec;
      this.playTempleBellDistant(dMandir < 28 ? 1.0 : 0.65);
    }

    // Respectful calm Masjid courtyard ambience chime near (24, -63) during dawn/dusk
    const dMasjid = Math.hypot(playerX - 24, playerZ + 63);
    const masjidTime = (timeOfDay >= 5.0 && timeOfDay < 6.4) || (timeOfDay >= 17.6 && timeOfDay < 19.2);
    if ((masjidTime || dMasjid < 28) && !isRain && nowSec - this.lastMosqueTime > 48 + Math.random() * 24) {
      this.lastMosqueTime = nowSec;
      this.playMosqueCalmAmbience(dMasjid < 28 ? 1.0 : 0.6);
    }

    if (isNight && !isRain && nowSec - this.lastCricketTime > 1.8 + Math.random() * 2.5) {
      this.lastCricketTime = nowSec;
      this.playCricket();
    }
    if (isRain && nowSec - this.lastThunderTime > 14 + Math.random() * 20) {
      this.lastThunderTime = nowSec;
      this.playThunder();
    }

    // Gentle procedural folk flute (Bansuri) phrase on Music bus
    if (this.musicVol > 0.02 && !isWind && nowSec - this.lastMusicTime > 15 + Math.random() * 12) {
      this.lastMusicTime = nowSec;
      this.playBansuriPhrase(isNight);
    }
  }

  public updateEngine(kind: VehicleKind | null, speedRatio: number): void {
    if (!this.ctx || !this.engOsc || !this.engSub || !this.engGain || !this.engFilter) return;
    const now = this.ctx.currentTime;
    if (!kind || kind === 'cycle' || this.muted || this.ctx.state !== 'running') {
      this.engGain.gain.setTargetAtTime(0, now, 0.14);
      return;
    }
    const r = Math.min(1, Math.max(0, Math.abs(speedRatio)));
    if (kind === 'bike') {
      // Silky gentle twin-cylinder motorcycle purr (easy on ears!)
      this.engOsc.frequency.setTargetAtTime(56 + r * 72, now, 0.08);
      this.engSub.frequency.setTargetAtTime(28 + r * 36, now, 0.08);
      this.engFilter.frequency.setTargetAtTime(160 + r * 240, now, 0.1);
      this.engGain.gain.setTargetAtTime(0.028 + r * 0.042, now, 0.12);
    } else if (kind === 'auto') {
      // Soft mellow auto-rickshaw hum (zero harsh buzz)
      this.engOsc.frequency.setTargetAtTime(64 + r * 58, now, 0.08);
      this.engSub.frequency.setTargetAtTime(32 + r * 29, now, 0.08);
      this.engFilter.frequency.setTargetAtTime(190 + r * 210, now, 0.1);
      this.engGain.gain.setTargetAtTime(0.025 + r * 0.036, now, 0.12);
    } else if (kind === 'car') {
      // Smooth warm 4-cylinder village car hum
      this.engOsc.frequency.setTargetAtTime(50 + r * 66, now, 0.08);
      this.engSub.frequency.setTargetAtTime(25 + r * 33, now, 0.08);
      this.engFilter.frequency.setTargetAtTime(170 + r * 230, now, 0.1);
      this.engGain.gain.setTargetAtTime(0.026 + r * 0.038, now, 0.12);
    } else if (kind === 'pickup') {
      // Sturdy mini-truck diesel chug (Chhota Hathi)
      this.engOsc.frequency.setTargetAtTime(42 + r * 48, now, 0.09);
      this.engSub.frequency.setTargetAtTime(21 + r * 24, now, 0.09);
      this.engFilter.frequency.setTargetAtTime(140 + r * 180, now, 0.12);
      this.engGain.gain.setTargetAtTime(0.036 + r * 0.048, now, 0.12);
    } else {
      // Warm deep muffled Kisan Tractor diesel rumble
      this.engOsc.frequency.setTargetAtTime(36 + r * 38, now, 0.09);
      this.engSub.frequency.setTargetAtTime(18 + r * 19, now, 0.09);
      this.engFilter.frequency.setTargetAtTime(125 + r * 150, now, 0.12);
      this.engGain.gain.setTargetAtTime(0.045 + r * 0.055, now, 0.12);
    }
  }

  /**
   * Multi-layered realistic surface footsteps for pakki road, brick gali, soil, grass, water puddles & home interior!
   */
  public playFootstep(surface: GroundSurface, sprinting = false): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuf || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const gap = sprinting ? 0.24 : 0.34;
    if (now - this.lastStepTime < gap) return;
    this.lastStepTime = now;
    this.footToggle = !this.footToggle;
    const pitchJit = this.footToggle ? 1.0 : 0.92;
    const vol = sprinting ? 1.25 : 0.9;

    if (surface === 'water') {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1100 * pitchJit, now);
      bp.frequency.exponentialRampToValueAtTime(2900, now + 0.11);
      bp.Q.value = 1.6;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.16 * vol, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      src.connect(bp).connect(g).connect((this.sfxGain ?? this.masterGain));
      src.start(now, Math.random() * 1.2, 0.17);
      return;
    }

    const thump = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thump.type = 'sine';
    const fStart = surface === 'pakki' ? 140 : surface === 'interior' ? 175 : surface === 'gali' ? 128 : 88;
    thump.frequency.setValueAtTime(fStart * pitchJit, now);
    thump.frequency.exponentialRampToValueAtTime(38, now + 0.065);
    tg.gain.setValueAtTime((surface === 'grass' ? 0.055 : 0.085) * vol, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    thump.connect(tg).connect((this.sfxGain ?? this.masterGain));
    thump.start(now);
    thump.stop(now + 0.08);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    if (surface === 'pakki') {
      f.frequency.value = 2400 * pitchJit;
      f.Q.value = 2.6;
    } else if (surface === 'gali') {
      f.frequency.value = 1480 * pitchJit;
      f.Q.value = 2.1;
    } else if (surface === 'interior') {
      f.frequency.value = 1950 * pitchJit;
      f.Q.value = 3.2;
    } else if (surface === 'soil') {
      f.frequency.value = 820 * pitchJit;
      f.Q.value = 0.9;
    } else {
      f.frequency.value = 1050 * pitchJit;
      f.Q.value = 0.7;
    }
    const ng = this.ctx.createGain();
    const dur = surface === 'soil' || surface === 'grass' ? 0.11 : 0.055;
    const peak = surface === 'pakki' || surface === 'gali' ? 0.075 : surface === 'interior' ? 0.065 : 0.095;
    ng.gain.setValueAtTime(peak * vol, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(f).connect(ng).connect((this.sfxGain ?? this.masterGain));
    src.start(now, Math.random() * 1.6, dur + 0.02);

    if (surface === 'interior') {
      const echo = this.ctx.createOscillator();
      const eg = this.ctx.createGain();
      echo.type = 'triangle';
      echo.frequency.setValueAtTime(220 * pitchJit, now + 0.065);
      echo.frequency.exponentialRampToValueAtTime(110, now + 0.11);
      eg.gain.setValueAtTime(0.018 * vol, now + 0.065);
      eg.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      echo.connect(eg).connect((this.sfxGain ?? this.masterGain));
      echo.start(now + 0.065);
      echo.stop(now + 0.13);
    }
  }

  public playHorn(kind: VehicleKind, volScale = 1.0): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    if (kind === 'cycle') {
      this.playCycleBell();
      return;
    }
    const now = this.ctx.currentTime;
    // Warm pleasant harmonic dual-tone horn!
    const freqs =
      kind === 'bike'
        ? [520, 655]
        : kind === 'auto'
          ? [415, 523]
          : kind === 'car'
            ? [392, 494]
            : kind === 'pickup'
              ? [311, 392]
              : [260, 328];
    const dur = kind === 'tractor' ? 0.34 : kind === 'pickup' ? 0.28 : 0.18;
    const peak = 0.075 * Math.max(0.1, Math.min(1, volScale));
    for (const freq of freqs) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = kind === 'tractor' || kind === 'pickup' ? 680 : 1150;
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.025);
      g.gain.setValueAtTime(peak, now + dur - 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(lp).connect(g).connect((this.sfxGain ?? this.masterGain));
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }
  }

  public playRefuel(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [220, 277, 330, 440].forEach((f, i) => {
      const t = now + i * 0.09;
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f * 0.9, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.15, t + 0.08);
      g.gain.setValueAtTime(0.06, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(g).connect(this.sfxGain ?? this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  public playRepair(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [920, 1180].forEach((f, i) => {
      const t = now + i * 0.12;
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, t + 0.08);
      g.gain.setValueAtTime(0.075, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(g).connect(this.sfxGain ?? this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.13);
    });
  }

  public playEngineStall(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [130, 96, 68].forEach((f, i) => {
      const t = now + i * 0.14;
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sawtooth';
      const lp = this.ctx!.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 320;
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.65, t + 0.11);
      g.gain.setValueAtTime(0.055, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      osc.connect(lp).connect(g).connect(this.sfxGain ?? this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.14);
    });
  }

  public playBump(heavy = false): void {
    if (!this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(heavy ? 115 : 145, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + (heavy ? 0.18 : 0.09));
    g.gain.setValueAtTime(heavy ? 0.24 : 0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.2 : 0.1));
    osc.connect(g).connect((this.sfxGain ?? this.masterGain));
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playBlock(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(460, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.09);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g).connect((this.sfxGain ?? this.masterGain));
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playPunchSwing(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuf || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(420, now);
    bp.frequency.exponentialRampToValueAtTime(160, now + 0.12);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    src.connect(bp).connect(g).connect((this.sfxGain ?? this.masterGain));
    src.start(now, Math.random(), 0.14);
  }

  public playPunchHit(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuf || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(155, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(g).connect((this.sfxGain ?? this.masterGain));
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playDandaSwing(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuf || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(680, now);
    bp.frequency.exponentialRampToValueAtTime(220, now + 0.18);
    bp.Q.value = 1.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.19, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    src.connect(bp).connect(g).connect((this.sfxGain ?? this.masterGain));
    src.start(now, Math.random(), 0.22);
  }

  public playDandaHit(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    // Woody bamboo thwack!
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.11);
    g.gain.setValueAtTime(0.34, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(g).connect((this.sfxGain ?? this.masterGain));
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playDoorCreak(open: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(open ? 185 : 275, now);
    osc.frequency.linearRampToValueAtTime(open ? 290 : 155, now + 0.22);
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 540;
    f.Q.value = 4.0;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.075, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(f).connect(g).connect((this.sfxGain ?? this.masterGain));
    osc.start(now);
    osc.stop(now + 0.28);
  }

  public playWindowLatch(open: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(open ? 520 : 410, now);
    osc.frequency.exponentialRampToValueAtTime(open ? 780 : 280, now + 0.09);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g).connect((this.sfxGain ?? this.masterGain));
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playBark(volume = 1): void {
    if (!this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;
    const v = Math.max(0, Math.min(1.2, volume));
    if (v <= 0.02) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.14);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 680;
    bp.Q.value = 2.0;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.07 * v, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(bp).connect(g).connect((this.sfxGain ?? this.masterGain));
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playMissionUp(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      const t = now + i * 0.1;
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.value = n;
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(g).connect((this.sfxGain ?? this.masterGain!));
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  /**
   * Speaks Hinglish dialogue aloud using device TTS (hi-IN / en-IN preferred!)
   * with a tiny soft vocal pop fallback so voices always feel alive.
   */
  public speak(text: string, gender: 'M' | 'F' = 'M', onEnd?: () => void): void {
    if (this.muted || !this.speechEnabled) {
      onEnd?.();
      return;
    }
    this.stopSpeech();
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window && this.voices.length > 0) {
        const utter = new SpeechSynthesisUtterance(text);
        const hiVoice = this.voices.find((v) => v.lang.toLowerCase().startsWith('hi'));
        const inVoice = this.voices.find((v) => v.lang.toLowerCase().includes('in'));
        if (hiVoice) utter.voice = hiVoice;
        else if (inVoice) utter.voice = inVoice;
        utter.lang = hiVoice?.lang || inVoice?.lang || 'en-IN';
        utter.pitch = gender === 'F' ? 1.24 : 0.94;
        utter.rate = 0.98;
        utter.volume = 0.95;
        if (onEnd) utter.onend = onEnd;
        window.speechSynthesis.speak(utter);
        return;
      }
    } catch {
      // Fallback below
    }
    // Always audible warm human formant voice cadence fallback (works 100% offline in Android WebView!)
    this.playVoicePhrase(gender, 32, Math.min(7, Math.max(3, Math.ceil(text.length / 10))), 0.95);
    onEnd?.();
  }

  public stopSpeech(): void {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore
    }
  }

  /**
   * Warm formant-synthesized human vocal phrase (child / woman / man / elder pitch)
   * used for proximity village chatter and TTS-unavailable Android WebView fallback.
   */
  public playVoicePhrase(gender: 'M' | 'F' = 'M', age = 32, syllables = 3, volScale = 0.7): void {
    if (!this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;
    const baseFreq = age < 15 ? 295 : gender === 'F' ? (age > 55 ? 205 : 235) : age > 55 ? 118 : 142;
    const bus = this.sfxGain ?? this.masterGain;
    let t = this.ctx.currentTime;
    const count = Math.max(1, Math.min(8, syllables));
    for (let i = 0; i < count; i++) {
      const dur = 0.08 + Math.random() * 0.075;
      const osc = this.ctx.createOscillator();
      const f1 = this.ctx.createBiquadFilter();
      const f2 = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      const pitch = baseFreq * (0.9 + Math.random() * 0.24) * (i === count - 1 ? 0.92 : 1.0);
      osc.frequency.setValueAtTime(pitch, t);
      osc.frequency.exponentialRampToValueAtTime(pitch * (0.94 + Math.random() * 0.14), t + dur);

      f1.type = 'bandpass';
      f1.frequency.setValueAtTime(480 + Math.random() * 280, t);
      f1.Q.value = 3.2;

      f2.type = 'bandpass';
      f2.frequency.setValueAtTime(1250 + Math.random() * 750, t);
      f2.Q.value = 4.0;

      const peak = 0.042 * volScale * (i === 0 ? 1.05 : 0.85 + Math.random() * 0.25);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.018);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);

      osc.connect(f1).connect(f2).connect(g).connect(bus);
      osc.start(t);
      osc.stop(t + dur + 0.015);
      t += dur + 0.025 + Math.random() * 0.04;
    }
  }

  public playVoiceSyllable(gender: 'M' | 'F' = 'M'): void {
    if (!this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    const base = gender === 'F' ? 255 : 155;
    osc.frequency.setValueAtTime(base + Math.random() * 55, now);
    g.gain.setValueAtTime(0.025, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(g).connect((this.sfxGain ?? this.masterGain));
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public playBirdChirp(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.14;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      const f = 2200 + Math.random() * 1400;
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.45, t + 0.06);
      osc.frequency.exponentialRampToValueAtTime(f * 0.9, t + 0.11);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.03, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(g).connect((this.ambienceGain ?? this.masterGain));
      osc.start(t);
      osc.stop(t + 0.13);
    }
  }

  public playCricket(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 3850 + Math.random() * 450;
    g.gain.setValueAtTime(0.001, now);
    for (let i = 0; i < 4; i++) {
      const t = now + i * 0.06;
      g.gain.linearRampToValueAtTime(0.014, t + 0.015);
      g.gain.linearRampToValueAtTime(0.001, t + 0.045);
    }
    osc.connect(g).connect((this.ambienceGain ?? this.masterGain));
    osc.start(now);
    osc.stop(now + 0.28);
  }

  public playThunder(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuf) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(190, now);
    f.frequency.exponentialRampToValueAtTime(55, now + 2.2);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.3, now + 0.14);
    g.gain.exponentialRampToValueAtTime(0.001, now + 2.3);
    src.connect(f).connect(g).connect((this.ambienceGain ?? this.masterGain));
    src.start(now);
  }

  public playCycleBell(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.13;
      const osc = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc2.type = 'triangle';
      osc.frequency.value = 1980;
      osc2.frequency.value = 3960;
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(g);
      osc2.connect(g);
      g.connect((this.sfxGain ?? this.masterGain));
      osc.start(t);
      osc2.start(t);
      osc.stop(t + 0.26);
      osc2.stop(t + 0.26);
    }
  }

  public playCoin(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [880, 1320].forEach((n, i) => {
      const t = now + i * 0.08;
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = n;
      g.gain.setValueAtTime(0.1, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g).connect((this.sfxGain ?? this.masterGain!));
      osc.start(t);
      osc.stop(t + 0.19);
    });
  }

  public playTempleBell(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [528, 1056, 1584].forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      g.gain.setValueAtTime(0.16 / (idx + 1), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.6);
      osc.connect(g).connect((this.sfxGain ?? this.masterGain!));
      osc.start(now);
      osc.stop(now + 1.7);
    });
  }

  public playWaterSplash(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuf || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(900, now);
    f.frequency.exponentialRampToValueAtTime(2200, now + 0.45);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    src.connect(f).connect(g).connect((this.sfxGain ?? this.masterGain));
    src.start(now);
  }

  public playRooster(volume = 1): void {
    if (!this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;
    const v = Math.max(0, Math.min(1.2, volume));
    if (v <= 0.02) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(560, now);
    osc.frequency.linearRampToValueAtTime(940, now + 0.16);
    osc.frequency.linearRampToValueAtTime(720, now + 0.34);
    osc.frequency.linearRampToValueAtTime(1080, now + 0.56);
    osc.frequency.linearRampToValueAtTime(480, now + 0.9);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1200;
    filter.Q.value = 1.6;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.09 * v, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.92);
    osc.connect(filter).connect(g).connect((this.sfxGain ?? this.masterGain));
    osc.start(now);
    osc.stop(now + 0.95);
  }

  /**
   * Distance-attenuated synthesized vocalizations for all 7 Khalilpura animal species.
   */
  public playAnimalSound(species: AnimalSpecies, distMeters: number): void {
    if (!this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;
    const maxDist = species === 'rooster' ? 46 : species === 'cow' || species === 'buffalo' ? 38 : 30;
    const atten = Math.max(0, 1 - distMeters / maxDist);
    const vol = atten * atten;
    if (vol < 0.03) return;

    if (species === 'dog') {
      this.playBark(vol);
      return;
    }
    if (species === 'rooster') {
      this.playRooster(vol);
      return;
    }
    const now = this.ctx.currentTime;
    if (species === 'cow' || species === 'buffalo') {
      const isBuf = species === 'buffalo';
      const osc = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const f = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc2.type = 'triangle';
      const base = isBuf ? 82 + Math.random() * 14 : 132 + Math.random() * 18;
      osc.frequency.setValueAtTime(base * 0.92, now);
      osc.frequency.linearRampToValueAtTime(base * 1.18, now + 0.25);
      osc.frequency.exponentialRampToValueAtTime(base * 0.78, now + (isBuf ? 0.85 : 1.05));
      osc2.frequency.setValueAtTime(base * 0.5, now);
      f.type = 'lowpass';
      f.frequency.setValueAtTime(isBuf ? 320 : 520, now);
      f.frequency.linearRampToValueAtTime(isBuf ? 440 : 720, now + 0.32);
      f.frequency.exponentialRampToValueAtTime(isBuf ? 220 : 340, now + 1.0);
      f.Q.value = 2.4;
      const peak = (isBuf ? 0.11 : 0.095) * vol;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.16);
      g.gain.setValueAtTime(peak * 0.88, now + 0.55);
      g.gain.exponentialRampToValueAtTime(0.001, now + (isBuf ? 0.92 : 1.12));
      osc.connect(f);
      osc2.connect(f);
      f.connect(g).connect((this.sfxGain ?? this.masterGain));
      osc.start(now);
      osc2.start(now);
      osc.stop(now + 1.15);
      osc2.stop(now + 1.15);
    } else if (species === 'goat' || species === 'sheep') {
      const isSheep = species === 'sheep';
      const osc = this.ctx.createOscillator();
      const lfo = this.ctx.createOscillator();
      const lfoG = this.ctx.createGain();
      const bp = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      const base = isSheep ? 245 + Math.random() * 35 : 390 + Math.random() * 60;
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(base * 0.88, now + 0.48);
      lfo.frequency.value = isSheep ? 11 : 15;
      lfoG.gain.value = isSheep ? 22 : 34;
      lfo.connect(lfoG).connect(osc.frequency);
      bp.type = 'bandpass';
      bp.frequency.value = isSheep ? 780 : 1220;
      bp.Q.value = 2.2;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime((isSheep ? 0.055 : 0.06) * vol, now + 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
      osc.connect(bp).connect(g).connect((this.sfxGain ?? this.masterGain));
      osc.start(now);
      lfo.start(now);
      osc.stop(now + 0.55);
      lfo.stop(now + 0.55);
    } else {
      // Chicken soft rhythmic cluck-cluck-cluck!
      for (let i = 0; i < 3; i++) {
        const t = now + i * 0.14;
        const osc = this.ctx.createOscillator();
        const bp = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        const f0 = 640 + (i === 1 ? 110 : 0) + Math.random() * 80;
        osc.frequency.setValueAtTime(f0, t);
        osc.frequency.exponentialRampToValueAtTime(f0 * 0.55, t + 0.075);
        bp.type = 'bandpass';
        bp.frequency.value = 1150;
        bp.Q.value = 1.8;
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.052 * vol, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
        osc.connect(bp).connect(g).connect((this.sfxGain ?? this.masterGain));
        osc.start(t);
        osc.stop(t + 0.095);
      }
    }
  }

  public playKoelSong(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    // Iconic ascending Bihar spring morning "ku-oo, ku-oo" call!
    [0, 0.72].forEach((offset, idx) => {
      const t = now + offset;
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      const base = 720 + idx * 45;
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * 1.48, t + 0.34);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.026, t + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(g).connect((this.ambienceGain ?? this.masterGain!));
      osc.start(t);
      osc.stop(t + 0.44);
    });
  }

  public playCrowCaw(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [0, 0.34].forEach((offset) => {
      const t = now + offset;
      const osc = this.ctx!.createOscillator();
      const bp = this.ctx!.createBiquadFilter();
      const g = this.ctx!.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(520 + Math.random() * 60, t);
      osc.frequency.exponentialRampToValueAtTime(380, t + 0.2);
      bp.type = 'bandpass';
      bp.frequency.value = 1100;
      bp.Q.value = 2.0;
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.02, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(bp).connect(g).connect((this.ambienceGain ?? this.masterGain!));
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  public playTempleBellDistant(scale = 1): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const out = this.ambienceGain ?? this.masterGain;
    const now = this.ctx.currentTime;
    [528, 1056].forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      g.gain.setValueAtTime((0.036 * scale) / (idx + 1), now);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 2.6);
      osc.connect(g).connect(out);
      osc.start(now);
      osc.stop(now + 2.7);
    });
  }

  /**
   * Respectful, subtle peaceful dawn/dusk ambience pad near Khalilpura Masjid.
   */
  public playMosqueCalmAmbience(scale = 1): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const out = this.ambienceGain ?? this.masterGain;
    const now = this.ctx.currentTime;
    [196, 293.66].forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);
      g.gain.setValueAtTime(0.0005, now);
      g.gain.linearRampToValueAtTime((0.018 * scale) / (idx + 1), now + 1.2);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 4.4);
      osc.connect(g).connect(out);
      osc.start(now);
      osc.stop(now + 4.5);
    });
  }

  /**
   * Gentle procedural Bihar pentatonic Bansuri flute phrase routed through the Music bus.
   */
  public playBansuriPhrase(isNight = false): void {
    if (!this.ctx || !this.musicGain || this.muted || this.musicVol <= 0.02) return;
    const now = this.ctx.currentTime;
    const scale = isNight
      ? [293.66, 329.63, 392.0, 440.0, 523.25] // soft serene evening D-minor pentatonic
      : [329.63, 369.99, 440.0, 493.88, 554.37, 659.25]; // warm Raag Bhupali dawn/day
    const notes = 3 + Math.floor(Math.random() * 2);
    let t = now;
    for (let i = 0; i < notes; i++) {
      const f = scale[Math.floor(Math.random() * scale.length)];
      const dur = 0.85 + Math.random() * 0.55;
      const osc = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f * 0.992, t);
      osc.frequency.linearRampToValueAtTime(f, t + 0.14);
      lp.type = 'lowpass';
      lp.frequency.value = 980;
      g.gain.setValueAtTime(0.0005, t);
      g.gain.linearRampToValueAtTime(0.036, t + 0.16);
      g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
      osc.connect(lp).connect(g).connect(this.musicGain);
      osc.start(t);
      osc.stop(t + dur + 0.05);
      t += dur * 0.82;
    }
  }

  public playCollectChime(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const out = this.sfxGain ?? this.masterGain;
    const now = this.ctx.currentTime;
    [659.25, 880.0, 1174.66].forEach((n, idx) => {
      const t = now + idx * 0.06;
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = n;
      g.gain.setValueAtTime(0.085, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(g).connect(out);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  public playActionPop(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const out = this.sfxGain ?? this.masterGain;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.08);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g).connect(out);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playSwimSplash(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuf || this.muted || this.ctx.state !== 'running') return;
    const out = this.sfxGain ?? this.masterGain;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(480 + Math.random() * 260, now);
    bp.Q.value = 1.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.075, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    src.connect(bp).connect(g).connect(out);
    src.start(now);
    src.stop(now + 0.36);
  }
}
