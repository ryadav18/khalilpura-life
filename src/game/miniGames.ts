export type CricketShotState = {
  active: boolean;
  ballsLeft: number;
  runs: number;
  target: number;
  wickets: number;
  cursor: number; // 0..100 oscillating timing needle
  dir: 1 | -1;
  lastOutcome: string;
  finished: boolean;
  won: boolean;
};

export type FishingState = {
  phase: 'idle' | 'waiting' | 'bite' | 'caught' | 'lost';
  waitTimer: number;
  biteTimer: number;
  reelCursor: number; // 0..100
  reelDir: 1 | -1;
  lastFish: '' | 'rohu' | 'katla' | 'mangur' | 'golden';
  lastMsg: string;
};

export type AkharaState = {
  active: boolean;
  round: number; // 1..3
  playerHp: number;
  oppHp: number;
  oppName: string;
  combo: number;
  lastOutcome: string;
  finished: boolean;
  won: boolean;
};

export class MiniGameManager {
  public cricket: CricketShotState = {
    active: false,
    ballsLeft: 6,
    runs: 0,
    target: 14,
    wickets: 0,
    cursor: 20,
    dir: 1,
    lastOutcome: 'Ready? Hit in the GREEN zone!',
    finished: false,
    won: false,
  };

  public fishing: FishingState = {
    phase: 'idle',
    waitTimer: 0,
    biteTimer: 0,
    reelCursor: 0,
    reelDir: 1,
    lastFish: '',
    lastMsg: 'Pokhar ke paas jakar jaal/bansi daalo!',
  };

  public akhara: AkharaState = {
    active: false,
    round: 1,
    playerHp: 100,
    oppHp: 100,
    oppName: 'Bhola Pehalwan',
    combo: 0,
    lastOutcome: 'Timing se Attack / Block karo!',
    finished: false,
    won: false,
  };

  public startCricket(): void {
    this.cricket = {
      active: true,
      ballsLeft: 6,
      runs: 0,
      target: 14,
      wickets: 0,
      cursor: 10,
      dir: 1,
      lastOutcome: 'Ball aa rahi hai — GREEN zone pe Tap karo!',
      finished: false,
      won: false,
    };
  }

  public swingCricket(): { runs: number; msg: string; finished: boolean; won: boolean } {
    const c = this.cricket;
    if (!c.active || c.finished) return { runs: 0, msg: c.lastOutcome, finished: c.finished, won: c.won };
    const dist = Math.abs(c.cursor - 50);
    let r = 0;
    let msg = '';
    if (dist <= 7) {
      r = 6;
      msg = 'CHHAKKA!! (6 Runs!) Stadium goonj utha!';
    } else if (dist <= 15) {
      r = 4;
      msg = 'CHAUKA! (4 Runs!) Boundary ke paar!';
    } else if (dist <= 24) {
      r = 2;
      msg = '2 Runs! Badhiya running!';
    } else if (dist <= 32) {
      r = 1;
      msg = '1 Run single!';
    } else {
      c.wickets++;
      msg = c.wickets >= 2 ? 'OUT! Bowled ho gaye!' : 'Dot ball / Edge! Bach gaye!';
    }
    c.runs += r;
    c.ballsLeft--;
    c.lastOutcome = msg;
    if (c.runs >= c.target) {
      c.finished = true;
      c.won = true;
      c.lastOutcome = `JEET GAYE!! ${c.runs}/${c.wickets} — Trophy & +₹120!`;
    } else if (c.ballsLeft <= 0 || c.wickets >= 2) {
      c.finished = true;
      c.won = false;
      c.lastOutcome = `Match Khatam (${c.runs}/${c.wickets}). Target ${c.target} tha!`;
    }
    return { runs: r, msg: c.lastOutcome, finished: c.finished, won: c.won };
  }

  public castLine(): void {
    this.fishing = {
      phase: 'waiting',
      waitTimer: 1.8 + Math.random() * 2.5,
      biteTimer: 0,
      reelCursor: 15,
      reelDir: 1,
      lastFish: '',
      lastMsg: 'Intezar karo... Machhli aane wali hai!',
    };
  }

  public reelFish(): { ok: boolean; species: FishingState['lastFish']; msg: string } {
    const f = this.fishing;
    if (f.phase !== 'bite') {
      f.phase = 'lost';
      f.lastMsg = 'Jaldi/der ho gayi — machhli bhaag gayi!';
      return { ok: false, species: '', msg: f.lastMsg };
    }
    const dist = Math.abs(f.reelCursor - 50);
    if (dist <= 28) {
      const roll = Math.random();
      const species: FishingState['lastFish'] =
        dist <= 7 && roll < 0.35 ? 'golden' : roll < 0.35 ? 'katla' : roll < 0.68 ? 'rohu' : 'mangur';
      f.phase = 'caught';
      f.lastFish = species;
      const names = { rohu: 'Rohu', katla: 'Katla', mangur: 'Mangur', golden: 'Golden Carp!' };
      f.lastMsg = `Waah! ${names[species]} pakdi!`;
      return { ok: true, species, msg: f.lastMsg };
    }
    f.phase = 'lost';
    f.lastMsg = 'Line toot gayi! GREEN zone par kheenchana.';
    return { ok: false, species: '', msg: f.lastMsg };
  }

  public startAkhara(round = 1): void {
    const names = ['Bhola Pehalwan', 'Shankar Singh', 'Kallu Ustad'];
    this.akhara = {
      active: true,
      round,
      playerHp: 100,
      oppHp: 75 + round * 25,
      oppName: names[(round - 1) % 3],
      combo: 0,
      lastOutcome: `Round ${round} vs ${names[(round - 1) % 3]}! Shuru!`,
      finished: false,
      won: false,
    };
  }

  public akharaAction(kind: 'mukka' | 'danda' | 'block' | 'finisher', combatLvl: number): { msg: string; finished: boolean; won: boolean } {
    const a = this.akhara;
    if (!a.active || a.finished) return { msg: a.lastOutcome, finished: a.finished, won: a.won };
    const mult = 1 + combatLvl * 0.16;
    if (kind === 'block') {
      a.combo = Math.min(5, a.combo + 1);
      a.playerHp = Math.min(100, a.playerHp + 6);
      a.lastOutcome = `Badhiya Block! +Combo (${a.combo}x) aur halka recovery!`;
      return { msg: a.lastOutcome, finished: false, won: false };
    }
    if (kind === 'finisher' && a.combo < 3) {
      a.lastOutcome = 'Desi Finisher ke liye 3x Combo banao!';
      return { msg: a.lastOutcome, finished: false, won: false };
    }
    const base = kind === 'finisher' ? 46 : kind === 'danda' ? 24 : 17;
    const dmg = Math.round(base * mult);
    a.oppHp = Math.max(0, a.oppHp - dmg);
    a.combo = kind === 'finisher' ? 0 : Math.min(5, a.combo + 1);
    if (a.oppHp <= 0) {
      a.finished = true;
      a.won = true;
      a.lastOutcome = `JEET! ${a.oppName} ko patak diya!`;
      return { msg: a.lastOutcome, finished: true, won: true };
    }
    const counter = Math.round((8 + a.round * 4) * (0.7 + Math.random() * 0.6));
    a.playerHp = Math.max(0, a.playerHp - counter);
    if (a.playerHp <= 0) {
      a.finished = true;
      a.won = false;
      a.lastOutcome = `Haar gaye! ${a.oppName} bhaari pada.`;
      return { msg: a.lastOutcome, finished: true, won: false };
    }
    a.lastOutcome = `${kind.toUpperCase()}! -${dmg} HP (Combo ${a.combo}x) • Jawab: -${counter} HP`;
    return { msg: a.lastOutcome, finished: false, won: false };
  }

  public update(dt: number): void {
    // Cricket oscillating ball needle
    if (this.cricket.active && !this.cricket.finished) {
      this.cricket.cursor += this.cricket.dir * dt * 88;
      if (this.cricket.cursor >= 98) {
        this.cricket.cursor = 98;
        this.cricket.dir = -1;
      } else if (this.cricket.cursor <= 2) {
        this.cricket.cursor = 2;
        this.cricket.dir = 1;
      }
    }

    // Fishing wait & bite oscillation
    if (this.fishing.phase === 'waiting') {
      this.fishing.waitTimer -= dt;
      if (this.fishing.waitTimer <= 0) {
        this.fishing.phase = 'bite';
        this.fishing.biteTimer = 5.5;
        this.fishing.lastMsg = 'MACHHLI PHANSI! GREEN zone pe KHEENCHO!';
      }
    } else if (this.fishing.phase === 'bite') {
      this.fishing.biteTimer -= dt;
      this.fishing.reelCursor += this.fishing.reelDir * dt * 76;
      if (this.fishing.reelCursor >= 96) {
        this.fishing.reelCursor = 96;
        this.fishing.reelDir = -1;
      } else if (this.fishing.reelCursor <= 4) {
        this.fishing.reelCursor = 4;
        this.fishing.reelDir = 1;
      }
      if (this.fishing.biteTimer <= 0) {
        this.fishing.phase = 'lost';
        this.fishing.lastMsg = 'Machhli chhut gayi! Dobara try karo.';
      }
    }
  }
}
