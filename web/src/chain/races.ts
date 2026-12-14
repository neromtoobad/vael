// The Marlowe Hippodrome on gno.land (r/…/hippodrome): read the latest race, keep the track showing it, and do the
// chores any player may do (start a race at the off, settle it once the whips are in, call the next one). Bets and
// whips are paid in Gold; the realm runs the race in gno.land/p/…/vael/chariot, the same whole-number race the track
// draws (raceSim.ts).
import { live, showChainRace, type ChainRaceView } from '../realm/race.ts';
import { HOUSES } from '../realm/layout.ts';
import { fmt, note } from '../realm/ledger.ts';
import { ADDR, call, chain, ev, evalRaw, firstValue, onChain, qs, units, view } from './gno.ts';

/** Matches the realm: betting closes at the off; the race starts (its seed drawn then), and whips count for the first
 *  40 s from the start. */
export const WHIP_SECS = 40;
/** Block time trails the wall clock (about 7 s on Onyx), and the realm times the off and the whip window by block
 *  time: wait this long past each before asking it to start or settle. */
export const CLOCK_LAG_SECS = 12;
/** What a whip costs, in Gold (hippodrome.whipCost). */
export const WHIP_COST = 10;
/** The smallest bet, in Gold (hippodrome.minBet). */
export const MIN_BET = 10;
/** GNOT a player needs before settling a race themself: a 3-lap race uses ~0.45 GNOT of gas. */
export const SETTLE_ETH = 0.6;

const settling = new Set<number>(), calling = new Set<number>(), starting = new Set<number>();

interface RaceJSON {
  n: number; exists: boolean; laps: number; seed: number; started: boolean; settled: boolean; swept: boolean; calledAt: number; offAt: number;
  startedAtMs: number; payout: number; claimed: number; pools: number[]; whips: [number, number][];
  order?: number[]; finishMs?: number[]; lanes?: number[]; ticks?: number;
}
interface TicketJSON { exists: boolean; bets?: number[]; whips?: number; claimed?: boolean; owed?: number }

/** A race on chain and your ticket in it. */
export async function readRace(n: number, who?: string): Promise<ChainRaceView> {
  const [r, t] = await Promise.all([
    view<RaceJSON>(ADDR.races, `RaceJSON(${n})`),
    who ? view<TicketJSON>(ADDR.races, `TicketJSON(${n}, ${qs(who)})`) : Promise.resolve(undefined),
  ]);
  return {
    n: r.n, seed: r.seed, laps: r.laps,
    offMs: r.offAt * 1000,
    startMs: r.started ? r.startedAtMs : undefined,
    whips: r.whips,
    settled: r.settled, voided: false, order: r.order ?? [0, 1, 2, 3, 4, 5, 6, 7], finishMs: r.finishMs ?? [0, 0, 0, 0, 0, 0, 0, 0],
    pools: r.pools.map(units), payout: units(r.payout),
    ticket: t?.exists ? { bets: t.bets!.map(units), whips: t.whips!, claimed: !!t.claimed, owed: units(t.owed) } : undefined,
  };
}

export async function pollRace() {
  if (!onChain()) return;
  try {
    const count = Number(firstValue(await evalRaw(ADDR.races, 'Count()')));
    if (count === 0) { maybeCall(-1); return; }
    const cv = await readRace(count - 1, chain.account);
    showChainRace(cv);
    const now = Date.now();
    // At the off anyone may start the race: the realm draws its seed then, after the last bet. A whip or a settle
    // would start it too; starting it now just shows the race running sooner, to whoever is watching.
    if (!cv.settled && cv.startMs === undefined && now > cv.offMs + CLOCK_LAG_SECS * 1000 && (cv.ticket || live.watch) && !starting.has(cv.n)) {
      starting.add(cv.n);
      call('Starting the race: the seed is drawn on chain', 'races', 'StartRace', [cv.n], true)
        .catch(() => { setTimeout(() => starting.delete(cv.n), 5_000); }) // not off yet by block time: try again
        .finally(() => void pollRace());
    }
    // Anyone may settle a race once the whip window has closed: the realm runs it. Settling is the heaviest call in the
    // game (a 3-lap race used ~435M gas, ~0.45 GNOT), more than a new player's drip, so the realm's keeper (/api/lord)
    // settles it for everyone. A lord with plenty of GNOT may still settle it themself.
    const runFrom = cv.startMs ?? cv.offMs;
    if (!cv.settled && now > runFrom + (WHIP_SECS + CLOCK_LAG_SECS) * 1000 && !settling.has(cv.n)) {
      settling.add(cv.n);
      const mine = chain.eth >= SETTLE_ETH * 3;
      (mine ? call('Settling the race on chain', 'races', 'Settle', [cv.n], true).then(() => undefined) : keeperSettle())
        .then(() => readRace(cv.n))
        .then((done) => {
          if (done.settled) note(`Race ${cv.n} settled on chain: House ${HOUSES[done.order[0]]?.name ?? '?'} first.`);
          else settling.delete(cv.n);
        })
        .catch((e) => { console.warn('[chain] settle', e); setTimeout(() => settling.delete(cv.n), 10_000); })
        .finally(() => void pollRace());
    }
    if (cv.settled) maybeCall(cv.n);
  } catch (e) { console.warn('[chain] race', e); }
}

/** Ask the realm's keeper to settle the latest race (it pays the gas). */
async function keeperSettle() {
  const r = await fetch('/api/lord', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ via: 'settle' }) });
  const b = await r.json() as { error?: string };
  if (!r.ok) throw new Error(b.error ?? `keeper ${r.status}`);
}

/** The very first race is called while you watch. After that a race is called only when someone asks for one (the
 *  button, or a bet with no race open): an unbacked race still costs the keeper a full settle. */
function maybeCall(last: number) {
  if (last >= 0 || !live.watch || !chain.account || calling.has(last)) return;
  calling.add(last);
  void callRace(true).catch(() => {});
}

export async function callRace(quiet = false) {
  const s = await call('Calling the next race', 'races', 'CallRace', [], quiet);
  const c = ev(s, 'RaceCalled');
  if (c) note(`Race ${c.race} called at the Hippodrome: ${c.laps} ${c.laps === '1' ? 'lap' : 'laps'}, 90 s of betting.`);
  await pollRace();
}

export async function bet(house: number, gold: number) {
  const cv = live.chain!;
  await call(`Backing House ${HOUSES[house].name} with ${gold} Gold`, 'races', 'Bet', [cv.n, house, Math.round(gold)]);
  live.race.backed = house;
  note(`Backed House ${HOUSES[house].name} with ${gold} Gold in race ${cv.n}, on chain.`, house);
  await pollRace();
}

export async function whip(house: number) {
  const cv = live.chain!;
  const s = await call(`Cracking the whip for ${HOUSES[house].name}`, 'races', 'Whip', [cv.n, house]);
  const tick = ev(s, 'Whip')?.tick ?? s.ret;
  note(`Cracked a whip for House ${HOUSES[house].name} in race ${cv.n} at tick ${tick}: ${WHIP_COST} Gold, counted as favour.`, house);
  await pollRace();
}

export async function collect() {
  const cv = live.chain!;
  const s = await call('Collecting your winnings', 'races', 'ClaimRace', [cv.n]);
  const got = units(ev(s, 'RaceClaimed')?.amount ?? s.ret);
  note(`Collected ${fmt(got)} Gold from race ${cv.n}, on chain.`);
  await pollRace();
}

/** What your ticket is owed once the race is settled: a share of the payout. */
export function winnings(cv: ChainRaceView) {
  if (!cv.settled || !cv.ticket || cv.ticket.claimed) return 0;
  return cv.ticket.owed ?? 0;
}

let timer: ReturnType<typeof setInterval> | undefined;
/** Start polling: every 3 s while you watch the Hippodrome or hold a ticket in the live race, else every 15 s. */
let lastPoll = 0;
export function startRacePolling() {
  if (timer) return;
  timer = setInterval(() => {
    if (!onChain()) return;
    const hot = live.watch || (!!live.chain?.ticket && !live.chain.settled);
    if (!hot && Date.now() - lastPoll < 15_000) return;
    lastPoll = Date.now();
    void pollRace();
  }, 3000);
  void pollRace();
}

if ((import.meta as { env?: { DEV?: boolean } }).env?.DEV && typeof window !== 'undefined') Object.assign(window, { __races: { pollRace, callRace, bet, whip, collect } });
