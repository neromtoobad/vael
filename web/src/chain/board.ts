// The leaderboard, read straight from the kingdom realm (vael.BoardJSON): who joined which house this season, the
// favour each player earned, and their names. The realm keeps it; there is no indexer.
import { useEffect, useState } from 'react';
import { ADDR, view } from './gno.ts';

export interface BoardPlayer { address: string; name: string; house: number | undefined; favour: number }
export interface Board { season: number; players: BoardPlayer[]; houses: { id: number; favour: number; members: number }[]; block: bigint }

/** Every player's latest name we have seen (shared with the race feed). */
export const names = new Map<string, string>();
export async function loadNames() { /* names come with the board and the feed */ }
export const nameOf = (a: string) => names.get(a);

interface BoardJSON { season: number; exists: boolean; houses: { id: number; favour: number; members: number }[]; players: { address: string; name: string; house: number; favour: number }[] }

export async function loadBoard(season?: number): Promise<Board> {
  const s = season ?? Number((await view<{ season: number }>(ADDR.realm, 'RealmJSON()')).season);
  const b = await view<BoardJSON>(ADDR.realm, `BoardJSON(${s})`);
  if (!b.exists) return { season: s, players: [], houses: [], block: 0n };
  for (const p of b.players) if (p.name) names.set(p.address, p.name);
  return {
    season: s,
    players: b.players.map((p) => ({ address: p.address, name: p.name, house: p.house < 0 ? undefined : p.house, favour: p.favour })),
    houses: [...b.houses].sort((x, y) => y.favour - x.favour || x.id - y.id),
    block: 0n,
  };
}

/** The board for the current season, read now and every 15 s while shown. */
export function useBoard() {
  const [board, setBoard] = useState<Board>();
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    const go = () => loadBoard().then((b) => { if (alive) { setBoard(b); setErr(''); } }, (e: Error) => alive && setErr(e.message.split('\n')[0]));
    void go();
    const i = setInterval(go, 15000);
    return () => { alive = false; clearInterval(i); };
  }, []);
  return { board, err };
}
