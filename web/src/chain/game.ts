// What the game asks of the purse: on chain (gno.land, in Gold) when signed in, and on the practice purse otherwise.
// Results come from each call's return value and the realm's events.
import { HOUSES } from '../realm/layout.ts';
import { choosePractice, claimPractice, flags, fmt, ledger, note, practiceEntry } from '../realm/ledger.ts';
import { ADDR, SEAL_NAMES, call, chain, ev, onChain, qs, rememberName, units, view } from './gno.ts';
import { coins, fanfare } from '../realm/sound.ts';

/** Coin on the counter when a trade goes through. */
const ding = (got: number, n: number) => { if (got > 0) coins(n); return got; };

/** Your Gold: on chain the kingdom's GRC20, in practice the purse in this browser. (One token; the house doesn't matter.) */
export const held = (_h?: number) => (onChain() ? chain.balance : ledger.crown);
/** A hall's entry in Gold: on chain from the kingdom, in practice the same default amounts. */
export const entryOf = (h: number, _practice?: number) => (onChain() && chain.realm ? units(chain.realm.houses[h]?.entry) : practiceEntry(h));
/** Favour: on chain a house's whole favour this season; in practice your rounds won there. */
export const houseFavour = (h: number) => (onChain() ? units(chain.realm?.houses[h]?.favour) : ledger.favour[h] ?? 0);
/** Your own favour: on chain this season's, all for the house you joined. */
export const myFavour = (h: number) => (onChain() ? (chain.me?.house === h ? units(chain.me.favour) : 0) : ledger.favour[h] ?? 0);
/** The house you joined this season on chain (undefined: none yet, or practising). */
export const joinedHouse = () => (onChain() ? chain.me?.house : undefined);

// ---------- The practice Mint (practice Gold, kept in this browser) ----------

export async function claimPracticeCrown(): Promise<number> { return ding(claimPractice(), 6); }
export function standWith(h: number) { choosePractice(h); fanfare(false); }

// ---------- The Mint on chain: Gold, and joining a house ----------

/** Take the Mint's Gold: 1000 the first time, then 500 a day. */
export async function claimFaucet() {
  const s = await call('Claiming Gold at the Mint', 'faucet', 'Claim');
  const got = units(ev(s, 'Minted')?.amount ?? s.ret);
  note(`Took ${fmt(got)} Gold from the Aldous Mint, on gno.land.`);
  coins(6);
  return got;
}

/** Join a house for this season: once, no switching until the season turns. */
export async function join(h: number) {
  await call(`Joining House ${HOUSES[h].name} for the season`, 'realm', 'Join', [h]);
  flags.bought = { h, t: Date.now() };
  note(`Joined House ${HOUSES[h].name} for season ${chain.realm?.season ?? ''}, on chain.`, h);
  fanfare(false);
}

/** Your name on the leaderboard: 2 to 24 of a-z, 0-9 and '-'. */
export const nameSlug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24).replace(/-+$/, '');
export async function setName(name: string, quiet = false) {
  const n = nameSlug(name);
  if (n.length < 2) throw new Error('A name needs two letters or more.');
  await call(`Writing your name, ${n}`, 'realm', 'SetName', [n], quiet);
  if (chain.account) rememberName(chain.account, n);
  return n;
}

// ---------- The halls ----------

/** Gold put on Hobb's table for one wager on chain (the Library's smallest stake). */
export const LIB_STAKE = 10;
/** The Gate's toll: its trial is a drive the chain can't see, so its seal is paid for. */
export const GATE_TOLL = 10;
/** House indexes of the halls the kingdom judges on chain (gno/p/vael/halls: Signals 0, Cups 2, the Asp 3, the Forge 5). */
export const JUDGED = [0, 2, 3, 5];

const seeds = new Map<number, number>();
/** A Library secret, per round: sha256 of it is committed at the stake, and it is revealed with the bid. Kept in this
 *  browser until the bid, so a reload doesn't lose the round. */
const SECRET = (round: number) => `vael.secret.${chain.account}.${round}`;
async function sha256hex(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
/** A hall round's entry on chain: Gold, counted as favour for your house. The Library takes a stake instead, with a
 *  commitment to a secret only this browser knows. Resolves to the round id. */
export async function enterHall(hall: number, library: boolean): Promise<number> {
  if (library) {
    const secret = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const s = await call(`Staking ${LIB_STAKE} Gold at Hobb’s table`, 'realm', 'Stake', [LIB_STAKE, await sha256hex(secret)]);
    const round = Number(ev(s, 'Staked')?.round ?? s.ret);
    if (!Number.isFinite(round)) throw new Error('The stake went through but the chain sent no round.');
    try { localStorage.setItem(SECRET(round), secret); } catch { /* private window */ }
    secrets.set(round, secret);
    return round;
  }
  const fee = fmt(units(chain.realm?.houses[hall]?.entry ?? 0n));
  const s = await call(`Paying the entry: ${fee} Gold`, 'realm', 'Enter', [hall]);
  const e = ev(s, 'Entered');
  const round = Number(e?.round ?? s.ret);
  if (!Number.isFinite(round)) throw new Error('The entry went through but the chain sent no round.');
  if (e?.judged === 'true') seeds.set(round, Number(e.seed));
  return round;
}
const secrets = new Map<number, string>();

/** Close a hall round. In the halls the kingdom judges `play` decides it: base-36 digits (0-35), replayed against the
 *  round's seed (see gno/p/vael/halls); `won` and `grade` are ignored there. */
export async function finishHall(round: number, won: boolean, grade: number, play?: number[]) {
  const moves = (play ?? []).slice(0, 256).map((b) => Math.max(0, Math.min(35, b | 0)).toString(36)).join('');
  const g = Math.round(Math.max(0, Math.min(1, grade)) * 100);
  const s = await call('Recording the round', 'realm', 'Finish', [round, won, g, moves], true);
  const f = ev(s, 'Finished');
  return { won: f?.won === 'true', judged: f?.judged === 'true', score: Number(f?.score ?? 0), grade: Number(f?.grade ?? 0), favour: units(f?.favour ?? 0), hash: s.hash };
}

interface RoundJSON { open: boolean; id: number; who: string; hall: number; judged: boolean; seed: number; at: number; amount: number; height: number; dice: string }
const roundOf = (round: number) => view<RoundJSON>(ADDR.realm, `RoundJSON(${round})`);

/** The seed a judged hall round is played from (drawn by the kingdom at Enter). */
export async function hallSeed(round: number): Promise<number | undefined> {
  if (seeds.has(round)) return seeds.get(round);
  for (let i = 0; i < 4; i++) {
    const r = await roundOf(round).catch(() => undefined);
    if (r?.open && r.judged) return r.seed;
    await new Promise((res) => setTimeout(res, 600));
  }
  return undefined;
}

// ---------- Quillon's Library: a wager the kingdom settles ----------

/** The Library's odds: of the 7776 ways Hobb's five dice fall, how many show at least n of a face (n = 1..5). */
const ODDS = [4651, 1526, 276, 26, 1], OUT_OF = 7776, EDGE_BPS = 500;
export interface Library { bank: bigint; min: bigint; max: bigint; edge_bps: number; odds: number[]; of: number; cup: { mine: number[]; height: number } | null }
export interface LibResult { round: number; won: boolean; bid?: [number, number]; mine?: number[]; his?: number[]; shown?: number; paid?: bigint }
/** The Library's bank and odds, and (with a round) your five dice, rolled on chain when you staked. */
export async function library(round?: number): Promise<Library> {
  const realm = chain.realm;
  const r = round === undefined ? undefined : await roundOf(round).catch(() => undefined);
  return {
    bank: realm?.libraryBank ?? 0n, min: realm?.libraryMin ?? 10n, max: realm?.libraryMax ?? 500n, edge_bps: EDGE_BPS, odds: ODDS, of: OUT_OF,
    cup: r?.open && r.hall === 8 ? { mine: [...r.dice].map(Number), height: r.height } : null,
  };
}
/** What a true bid pays back in all, in Gold, when Hobb's cup must show `need` more of the face (0 if none). */
export const libPays = (lib: Library, stake: number, need: number) =>
  need < 1 || need > 5 ? 0 : (stake * lib.of / lib.odds[need - 1]) * (1 - lib.edge_bps / 10_000);
/** What is wagered of a stake: the stake less the edge, taken when you sit down. */
export const libWager = (lib: Library, stake: number) => stake * (1 - lib.edge_bps / 10_000);
/** The chance a bid needing `need` more from Hobb's five dice is true. */
export const libChance = (lib: Library, need: number) => (need < 1 ? 1 : need > 5 ? 0 : lib.odds[need - 1] / lib.of);
/** Can the bank pay this bid? The kingdom won't take one whose winnings are over half the bank. */
export const libCovers = (lib: Library, stake: number, need: number) => need >= 1 && need <= 5 && libPays(lib, stake, need) - libWager(lib, stake) <= units(lib.bank) / 2;
/** Bid on the table, revealing the secret: the kingdom rolls Hobb's dice from it, its running entropy and this block. */
export async function bidLibrary(round: number, count: number, face: number): Promise<LibResult> {
  let secret = secrets.get(round);
  try { secret ??= localStorage.getItem(SECRET(round)) ?? undefined; } catch { /* private window */ }
  if (!secret) throw new Error('This browser lost the secret for that stake. Walk out and stake again.');
  const s = await call('Hobb lifts his cup', 'realm', 'Bid', [round, count, face, secret]);
  try { localStorage.removeItem(SECRET(round)); } catch { /* fine */ }
  const r = ev(s, 'LibraryResult');
  if (!r) throw new Error('The bid went through but the chain sent no result.');
  return { round, won: r.won === 'true', bid: [count, face], mine: [...r.mine].map(Number), his: [...r.his].map(Number), shown: Number(r.shown), paid: BigInt(r.paid ?? 0) };
}

/** Take a Warden's seal on chain (the kingdom checks what it can see; a seal it refuses stays a practice seal). The
 *  Gate's seal costs its toll in Gold. */
export async function takeSeal(i: number) {
  if (!onChain()) return false;
  if (chain.me?.seals.includes(SEAL_NAMES[i])) return true;
  try {
    await call(i === 0 ? `Paying the Gate’s toll: ${GATE_TOLL} Gold` : 'Sealing it on chain', 'realm', 'Seal', [i], i !== 0);
    return true;
  } catch { return false; }
}

// ---------- The Ashen Throne: seasons ----------

export interface Crown { season: number; ended: boolean; crowned: number | null; pot: bigint; favour: bigint; mine: bigint; share: bigint; claimed: boolean; closed: boolean; endedAt: number }
/** What a finished season paid out, and what's yours (null while the season is still running). */
export async function crownOf(season: number, account: string): Promise<Crown | null> {
  const v = await view<{ exists: boolean; ended: boolean; crowned: number; pot: number; favour: number; mine: number; share: number; claimed: boolean; closed: boolean }>(
    ADDR.realm, `CrownJSON(${season}, ${qs(account)})`);
  if (!v.exists || !v.ended) return null;
  return {
    season, ended: v.ended, crowned: v.crowned < 0 ? null : v.crowned, pot: BigInt(v.pot), favour: BigInt(v.favour), mine: BigInt(v.mine),
    share: BigInt(v.share), claimed: v.claimed, closed: v.closed, endedAt: 0,
  };
}

/** End the season once it's due: the house with the most favour is crowned. Anyone can call it. */
export async function endSeason(): Promise<number | null> {
  const s = await call('Crowning the house with the most favour', 'realm', 'EndSeason');
  const c = ev(s, 'SeasonCrowned');
  const h = c && Number(c.house) >= 0 ? Number(c.house) : null;
  if (h !== null) fanfare(true);
  note(h === null ? 'The season ended with no favour earned: nobody was crowned.' : `House ${HOUSES[h].name} took the Ashen Throne, on chain.`, h ?? undefined);
  return h;
}

/** Take your share of a crowned season's pot (paid in Gold). */
export async function claimCrown(season: number, amount: number) {
  await call(`Taking your share of the season pot: ${fmt(amount)} Gold`, 'realm', 'ClaimCrown', [season]);
  fanfare(true); coins(10);
  note(`Took ${fmt(amount)} Gold from the pot of season ${season}, on chain.`);
}

/** The Mint's next claim time (0: now). */
export const faucetAt = () => chain.me?.faucetAt ?? 0;
