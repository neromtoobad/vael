// The rules of the halls the kingdom judges in real time, the Asp's Basket and the Forge, in whole numbers. The kingdom
// runs the same rules (gno/p/vael/halls/asp.gno and forge.gno) on the moves the browser records, so a round played
// here gets the same verdict there. Change one, change the other.
import { Rng } from './seeded.ts';

// ---------- The Asp's Basket ----------

export const ASP_TICK = 50, ASP_TICKS = 1200, ASP_TO_WIN = 30, ASP_LIVES = 3;
export const ASP_FULL = 352, ASP_FANGS = 124;
const ASP_IN = 55, ASP_OUT = 80;
export type AspMood = 'sway' | 'tell' | 'strike' | 'recoil' | 'settle';
/** What a tick did, for the scene to show and sound. */
export type AspEvent = 'bank' | 'coin' | 'tell' | 'strike' | 'feint' | 'bite' | 'snap' | 'over' | 'reach' | 'grab';

export class AspSim {
  private r: Rng;
  t = 0; tick = 0; banked = 0; hand = 0; lives = ASP_LIVES; reach = 0;
  held = false; needRelease = true; over = false; stun = 0; coinT = 0;
  mood: AspMood = 'sway'; moodT = 0; moodLen = 3000; feint = false; struck = false;
  lastBank = 0; lastBonus = false;
  constructor(seed: number) { this.r = new Rng(seed); }

  private bank(ev: AspEvent[]) {
    if (this.hand <= 0) return;
    let add = this.hand;
    this.lastBonus = this.hand >= 6;
    if (this.lastBonus) add += 2;
    this.banked += add; this.hand = 0; this.lastBank = add;
    ev.push('bank');
  }

  private pickMood() {
    this.mood = 'sway'; this.moodT = 0;
    const base = 1900 - Math.floor((900 * this.t) / 60000), spread = 1800 - Math.floor((600 * this.t) / 60000);
    this.moodLen = base + this.r.int(spread);
  }

  /** One 50 ms tick with the key down or up. */
  step(down: boolean): AspEvent[] {
    const ev: AspEvent[] = [];
    if (this.over) return ev;
    this.tick++; this.t += ASP_TICK;
    this.stun = Math.max(0, this.stun - ASP_TICK);
    if (!down) this.needRelease = false;
    const want = this.stun <= 0 && !this.needRelease && down;
    if (want && !this.held) ev.push('reach');
    if (!want && this.held) this.bank(ev);
    this.held = want;
    const was = this.reach;
    this.reach = this.held ? Math.min(ASP_FULL, this.reach + ASP_IN) : Math.max(0, this.reach - ASP_OUT);
    if (this.reach >= ASP_FULL && was < ASP_FULL) ev.push('grab');
    if (this.reach >= ASP_FULL) {
      this.coinT += ASP_TICK;
      const every = Math.max(300, 550 - this.hand * 25);
      if (this.coinT > every) { this.coinT -= every; this.hand++; ev.push('coin'); }
    } else this.coinT = 0;
    this.moodT += ASP_TICK;
    if (this.mood === 'sway' && this.moodT > this.moodLen) {
      this.mood = 'tell'; this.moodT = 0;
      const tl = 750 - Math.floor((470 * this.t) / 60000);
      this.moodLen = Math.floor((tl * 9) / 10) + this.r.int(Math.floor(tl / 5) + 1);
      this.feint = this.t > 15000 && this.r.chance(18 + Math.floor((22 * this.t) / 60000));
      ev.push('tell');
    } else if (this.mood === 'tell' && this.moodT > this.moodLen) {
      if (this.feint && this.r.chance(60)) { this.mood = 'settle'; ev.push('feint'); }
      else { this.mood = 'strike'; this.struck = false; ev.push('strike'); }
      this.moodT = 0;
    } else if (this.mood === 'strike' && !this.struck && this.moodT > 80) {
      this.struck = true;
      if (this.reach >= ASP_FANGS && !this.feint) {
        this.lives--; this.hand = 0; this.stun = 1100; this.needRelease = true; this.held = false;
        ev.push('bite');
        if (this.lives <= 0) this.over = true;
      } else ev.push('snap');
    } else if (this.mood === 'strike' && this.moodT > 420) { this.mood = 'recoil'; this.moodT = 0; }
    else if ((this.mood === 'recoil' && this.moodT > 700) || (this.mood === 'settle' && this.moodT > 400)) this.pickMood();
    if (this.tick >= ASP_TICKS && !this.over) { this.bank(ev); this.over = true; }
    if (this.over) ev.push('over');
    return ev;
  }
}

/** The asp verdict: a win from 30 coins, graded up to 66. */
export function aspGrade(banked: number) { return banked >= ASP_TO_WIN ? Math.min(100, 10 + Math.floor(((banked - ASP_TO_WIN) * 5) / 2)) : 0; }

/** Replay recorded toggle ticks (the browser's moves) the way the kingdom does. */
export function judgeAsp(seed: number, toggles: number[]) {
  const s = new AspSim(seed);
  let down = false, next = 0;
  while (!s.over) {
    const k = s.tick + 1;
    while (next < toggles.length && toggles[next] <= k) { down = !down; next++; }
    s.step(down);
  }
  return s.banked;
}

// ---------- The Forge ----------

export const FORGE_HEATS = 3, FORGE_PER = 14, FORGE_TOTAL = FORGE_HEATS * FORGE_PER, FORGE_TO_WIN = 60;
export const FORGE_END = 36 * 36 * 36 - 1; // zzz
const FORGE_IV = [920, 760, 700];
const SWINGS = [
  [2, 2, 1, 1, 2, 1, 1, 2],
  [2, 1, 1, 2, 2, 1, 1, 2],
  [1, 1, 2, 2, 2, 1, 1, 2],
  [2, 1, 1, 1, 1, 2, 2, 2],
];
export const FORGE_SWING_MS = 120;

/** A heat's beats, in ms from its first ring. */
export function forgeBeats(heat: number, swing: number): number[] {
  const iv = FORGE_IV[heat], out: number[] = [];
  let t = Math.floor((iv * 22) / 10);
  for (let i = 0; i < FORGE_PER; i++) {
    out.push(t);
    const half = heat === FORGE_HEATS - 1 ? SWINGS[swing][i % 8] : 2;
    t += Math.floor((iv * half) / 2);
  }
  return out;
}
export const forgeSwing = (seed: number) => new Rng(seed).int(4);
export const forgeIv = (heat: number) => FORGE_IV[heat];

export type ForgeJudge = 'perfect' | 'good' | 'miss';
/** Judge a strike at `ms`: the beat it took (-1 for none) and how. */
export function forgeStrike(beats: number[], done: boolean[], ms: number): [number, ForgeJudge | undefined] {
  let best = -1, err = 1 << 30;
  beats.forEach((bt, i) => { if (!done[i] && Math.abs(ms - bt) < err) { best = i; err = Math.abs(ms - bt); } });
  if (best < 0 || err >= 300) return [-1, undefined];
  done[best] = true;
  return [best, err < 70 ? 'perfect' : err < 155 ? 'good' : 'miss'];
}
/** The beats left 200 ms behind at `ms`, now missed. */
export function forgeLetGo(beats: number[], done: boolean[], ms: number): number[] {
  const out: number[] = [];
  beats.forEach((bt, i) => { if (!done[i] && ms > bt + 200) { done[i] = true; out.push(i); } });
  return out;
}
export const FORGE_CREDIT: Record<ForgeJudge, number> = { perfect: 100, good: 62, miss: 0 };

/** Replay recorded strikes (hundredths, FORGE_END between heats) the way the kingdom does: quality in percent. */
export function judgeForge(seed: number, strikes: number[]) {
  const swing = forgeSwing(seed);
  let credit = 0, heat = 0, last = -(1 << 30), beats = forgeBeats(0, swing), done = beats.map(() => false);
  for (const v of strikes) {
    if (heat >= FORGE_HEATS) break;
    if (v === FORGE_END) {
      heat++; last = -(1 << 30);
      if (heat < FORGE_HEATS) { beats = forgeBeats(heat, swing); done = beats.map(() => false); }
      continue;
    }
    const ms = v * 10;
    if (ms - last < FORGE_SWING_MS) continue;
    last = ms;
    forgeLetGo(beats, done, ms);
    const [, j] = forgeStrike(beats, done, ms);
    if (j) credit += FORGE_CREDIT[j];
  }
  return Math.floor(credit / FORGE_TOTAL);
}

// ---------- Moves as base-36 digits ----------

/** Push `n` as `width` base-36 digits (values 0-35) onto the moves the kingdom replays. */
export function pushDigits(moves: number[], n: number, width: number) {
  for (let i = width - 1; i >= 0; i--) moves.push(Math.floor(n / 36 ** i) % 36);
}
