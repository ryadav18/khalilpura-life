/**
 * Procedural Web Audio synthesizer for Khalilpura ambient soundscape & SFX.
 * Zero external audio downloads needed — works 100% offline inside the Android APK.
 */
export class VillageAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private nightGain: GainNode | null = null;
  private muted = false;
  private unlocked = false;
  private lastBirdTime = 0;
  private lastCricketTime = 0;
  private lastThunderTime = 0;
  private lastStepTime = 0;

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.45, this.ctx.currentTime, 0.08);
    }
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
      this.masterGain.gain.value = this.muted ? 0 : 0.45;
      this.masterGain.connect(this.ctx.destination);

      // Continuous filtered noise bed for rain
      const noiseBuf = this.createNoiseBuffer(2.5);
      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = noiseBuf;
      rainSrc.loop = true;
      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1800;
      rainFilter.Q.value = 0.55;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;
      rainSrc.connect(rainFilter).connect(this.rainGain).connect(this.masterGain);
      rainSrc.start();

      // Continuous low wind bed
      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = noiseBuf;
      windSrc.loop = true;
      const windFilter = this.ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 340;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.02;
      windSrc.connect(windFilter).connect(this.windGain).connect(this.masterGain);
      windSrc.start();

      this.nightGain = this.ctx.createGain();
      this.nightGain.gain.value = 0;
      this.nightGain.connect(this.masterGain);

      this.unlocked = true;
    } catch {
      // Audio unavailable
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

  public updateAmbience(timeOfDay: number, weather: string, nowSec: number): void {
    if (!this.ctx || !this.rainGain || !this.windGain || this.muted) return;
    if (this.ctx.state !== 'running') return;

    const isRain = weather === 'barish';
    const isWind = weather === 'aandhi';
    const isDay = timeOfDay >= 6 && timeOfDay < 18.2;
    const isNight = timeOfDay >= 19 || timeOfDay < 5.2;

    this.rainGain.gain.setTargetAtTime(isRain ? 0.28 : 0, this.ctx.currentTime, 0.5);
    this.windGain.gain.setTargetAtTime(isWind ? 0.22 : isRain ? 0.09 : 0.025, this.ctx.currentTime, 0.5);

    if (isDay && !isRain && nowSec - this.lastBirdTime > 4 + Math.random() * 6) {
      this.lastBirdTime = nowSec;
      this.playBirdChirp();
    }
    if (isNight && !isRain && nowSec - this.lastCricketTime > 1.8 + Math.random() * 2.5) {
      this.lastCricketTime = nowSec;
      this.playCricket();
    }
    if (isRain && nowSec - this.lastThunderTime > 12 + Math.random() * 18) {
      this.lastThunderTime = nowSec;
      this.playThunder();
    }
  }

  public playFootstep(onBrick: boolean, ridingCycle: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const minGap = ridingCycle ? 0.38 : 0.28;
    if (now - this.lastStepTime < minGap) return;
    this.lastStepTime = now;

    if (ridingCycle) {
      // Soft tire hum tick
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(60, now + 0.06);
      g.gain.setValueAtTime(0.03, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(g).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.07);
      return;
    }

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = onBrick ? 'square' : 'sine';
    const baseFreq = onBrick ? 145 + Math.random() * 35 : 85 + Math.random() * 25;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.05);
    g.gain.setValueAtTime(onBrick ? 0.028 : 0.04, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.06);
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
      g.gain.linearRampToValueAtTime(0.032, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(g).connect(this.masterGain);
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
      g.gain.linearRampToValueAtTime(0.015, t + 0.015);
      g.gain.linearRampToValueAtTime(0.001, t + 0.045);
    }
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  public playThunder(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(2.4);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(190, now);
    f.frequency.exponentialRampToValueAtTime(55, now + 2.2);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.14);
    g.gain.exponentialRampToValueAtTime(0.001, now + 2.3);
    src.connect(f).connect(g).connect(this.masterGain);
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
      g.connect(this.masterGain);
      osc.start(t);
      osc2.start(t);
      osc.stop(t + 0.26);
      osc2.stop(t + 0.26);
    }
  }

  public playCoin(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [880, 1320];
    notes.forEach((n, i) => {
      const t = now + i * 0.08;
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = n;
      g.gain.setValueAtTime(0.1, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g).connect(this.masterGain!);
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
      osc.connect(g).connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 1.7);
    });
  }

  public playWaterSplash(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(0.7);
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(900, now);
    f.frequency.exponentialRampToValueAtTime(2200, now + 0.45);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    src.connect(f).connect(g).connect(this.masterGain);
    src.start(now);
  }

  public playRooster(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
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
    g.gain.linearRampToValueAtTime(0.09, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.92);
    osc.connect(filter).connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.95);
  }

  public playActionPop(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.08);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }
}
