// The other lords at the Hippodrome: every bet, whip and collection by anyone but you, read from the Hippodrome
// realm's own feed (hippodrome.FeedJSON, the last 60 moves, with names from the kingdom).
import { useSyncExternalStore } from 'react';
import { ADDR, chain, onChain, units, view } from './gno.ts';
import { names } from './board.ts';
import { OFFLINE } from '../realm/offline.ts';

export interface Rival { id: string; account: string; name: string; house: number }
export interface RivalEvent { t: number; who: string; kind: 'bet' | 'whip' | 'claim'; race: number; house?: number; amount?: number; tick?: number; tx?: string }
export interface Feed { rivals: Rival[]; events: RivalEvent[] }

interface Move { kind: 'bet' | 'whip' | 'claim'; who: string; name: string; race: number; house: number; amount: number; tick: number; height: number; at: number }
const store = { feed: undefined as Feed | undefined, v: 0 };
const subs = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined, users = 0, pulling = false;

async function pull() {
  if (OFFLINE || !onChain() || pulling) return;
  pulling = true;
  try {
    const moves = await view<Move[]>(ADDR.races, 'FeedJSON()');
    const events: RivalEvent[] = moves.map((m, i) => ({
      t: m.height * 1000 + i, who: m.who, kind: m.kind, race: m.race, house: m.house,
      amount: m.kind === 'whip' ? undefined : units(m.amount), tick: m.kind === 'whip' ? m.tick : undefined,
    }));
    for (const m of moves) if (m.name) names.set(m.who, m.name);
    const me = chain.account;
    const others = events.filter((e) => e.who !== me);
    const rivals = new Map<string, Rival>();
    for (const e of others) {
      if (!rivals.has(e.who)) rivals.set(e.who, { id: e.who, account: e.who, name: names.get(e.who) ?? `${e.who.slice(0, 7)}…${e.who.slice(-4)}`, house: e.house ?? 0 });
    }
    store.feed = { rivals: [...rivals.values()], events: others };
    store.v++; subs.forEach((f) => f());
  } catch { /* the feed is optional */ }
  pulling = false;
}

/** The other lords' moves, polled every 10 s while any component uses it. */
export function useRivals(): Feed | undefined {
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      if (users++ === 0) { void pull(); timer = setInterval(pull, 10000); }
      return () => { subs.delete(f); if (--users === 0 && timer) { clearInterval(timer); timer = undefined; } };
    },
    () => store.v,
  );
  return store.feed;
}

export const rivalOf = (feed: Feed | undefined, id?: string) => feed?.rivals.find((r) => r.id === id);
