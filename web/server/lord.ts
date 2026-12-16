// Sign in without a wallet popup: a Vercel function that gives a new player a little GNOT on gno.land, and settles
// races for everyone.
//
//   GET  /api/lord                                   -> { open, net, pow }
//   POST /api/lord { via: 'name', address, nonce }   -> { address, via, funded }
//   POST /api/lord { via: 'settle' }                 -> { race, tx } or { race, waiting }
//
// The browser makes its own key and sends only its address, so the key never leaves the browser. The request carries a
// small proof of work so a script can't drain the drip in a loop. The server sends GNOT for gas and for the storage
// deposits gno.land takes when a realm keeps more of your state (your Gold balance, your ticket, your house). Gold
// itself comes from the kingdom's own Mint, on chain: the player claims it with their first call.
//
// Env:
//   GNO_NET: local | onyx | mainnet (default onyx)
//   DRIP_FLOOR_GNOT: GNOT the drip keeps back for settling races (default 20)
//   DRIP_MNEMONIC: the drip wallet's words; it pays for gas and settles races. On GNO_NET=local the well-known dev
//                  key (test1, funded by scripts/dev.sh) is used when this is unset.
import { createHash } from 'node:crypto';
import { GnoJSONRPCProvider, GnoWallet, MsgCall, decodeTxMessages } from '@gnolang/gno-js-client';
import { TransactionEndpoint, type Tx } from '@gnolang/tm2-js-client';
import { NS, netOf } from '../src/chain/chains.ts';

const TEST1 = 'source bonus chronic canvas draft south burst lottery vacant surface solve popular case indicate oppose farm nothing bullet exhibit title speed wink action roast';
const UGNOT = 1_000_000;
const DRIP = 3 * UGNOT; // gas and storage for a new player's first ~30 moves
const LOW = 1.5 * UGNOT; // top up below this (the browser asks below the same line)
// Keep this much in the drip wallet for the race keeper (settling a race costs ~0.45 GNOT). DRIP_FLOOR_GNOT sets it
// (mainnet runs on a small budget: 3); 20 by default.
const floor = (env: Env) => (Number(env.DRIP_FLOOR_GNOT) || 20) * UGNOT;
const POW = '0000'; // 16 bits: about a second in a browser
const WHIP_SECS = 40;
const CLOCK_LAG_SECS = 15; // block time trails the wall clock; Settle refuses until block time passes the window
const HIPPODROME = `${NS}/hippodrome`;

type Env = Record<string, string | undefined>;
export interface Reply { status: number; body: Record<string, unknown> }
const fail = (status: number, error: string): Reply => ({ status, body: { error } });

let cached: { key: string; provider: GnoJSONRPCProvider; wallet?: GnoWallet } | undefined;
async function clients(env: Env) {
  const net = netOf(env.GNO_NET);
  const words = env.DRIP_MNEMONIC || (net.id === 'local' ? TEST1 : '');
  const key = `${net.id}|${words.slice(0, 12)}`;
  if (cached?.key !== key) {
    const provider = await GnoJSONRPCProvider.create(net.rpc);
    let wallet: GnoWallet | undefined;
    if (words) { wallet = await GnoWallet.fromMnemonic(words); wallet.connect(provider); }
    cached = { key, provider, wallet };
  }
  return { net, ...cached };
}

const balance = async (p: GnoJSONRPCProvider, a: string) => Number(await p.getBalance(a, 'ugnot').catch(() => 0));

async function open(env: Env) {
  const { provider, wallet } = await clients(env);
  if (!wallet) return false;
  return (await balance(provider, await wallet.getAddress())) > floor(env) + DRIP;
}

const fee = (gas: bigint) => ({ gas_wanted: gas, gas_fee: `${(gas + 999n) / 1000n}ugnot` });

/** Give `to` GNOT if it is low. Returns what was sent. */
async function topUp(env: Env, to: string) {
  const { provider, wallet } = await clients(env);
  if (!wallet) throw new Error('the drip is not set up on this server');
  const sent: Record<string, string> = {};
  if ((await balance(provider, to)) < LOW) {
    const r = await wallet.transferFunds(to, new Map([['ugnot', DRIP]]), TransactionEndpoint.BROADCAST_TX_COMMIT, fee(2_000_000n)) as unknown as { hash: string };
    sent.gnot = String(DRIP / UGNOT); sent.gnotTx = r.hash;
  }
  return sent;
}

// ---------- the race keeper ----------
// Settling runs the whole race in the realm (~435M gas for 3 laps, ~0.45 GNOT): more than a new player's drip should
// spend. Settling is open to anyone, so the drip wallet does it for everyone once the whip window has closed.
let settlingNow: Promise<Reply> | undefined;
const view = async <T>(p: GnoJSONRPCProvider, expr: string): Promise<T> => {
  const out = (await p.evaluateExpression(HIPPODROME, expr)).trim();
  const m = /^\((".*") string\)/s.exec(out);
  return JSON.parse(m ? (JSON.parse(m[1]) as string) : out) as T;
};
async function keeper(env: Env): Promise<Reply> {
  const { provider, wallet } = await clients(env);
  if (!wallet) return fail(503, 'the race keeper is not set up on this server');
  const count = Number(/\((\d+) int\)/.exec(await provider.evaluateExpression(HIPPODROME, 'Count()'))?.[1] ?? 0);
  if (count === 0) return { status: 200, body: { waiting: 'no race yet' } };
  const race = count - 1;
  const r = await view<{ settled: boolean; started: boolean; startedAtMs: number; offAt: number }>(provider, `RaceJSON(${race})`);
  if (r.settled) return { status: 200, body: { race, waiting: 'already settled' } };
  const from = r.started ? r.startedAtMs : r.offAt * 1000;
  // The realm checks the whip window against block time, which trails the wall clock (about 7 s on Onyx), so wait a
  // little past it, and treat a refusal just after the window as "not yet".
  const closes = from + (WHIP_SECS + CLOCK_LAG_SECS) * 1000;
  if (Date.now() < closes) return { status: 200, body: { race, waiting: 'still running' } };
  const me = await wallet.getAddress();
  if ((await balance(provider, me)) < 2 * UGNOT) return fail(503, "the realm's gas wallet is empty right now");
  const msg = { caller: me, send: '', max_deposit: '', pkg_path: HIPPODROME, func: 'Settle', args: [String(race)] };
  const tx = (gas: bigint) => ({ messages: [{ type_url: '/vm.m_call', value: MsgCall.encode(msg).finish() }], fee: fee(gas), memo: '', signatures: [] } as unknown as Tx);
  let gas: bigint;
  try {
    gas = await wallet.estimateGas(await wallet.signTransaction(tx(1_500_000_000n), decodeTxMessages));
  } catch (e) {
    if (Date.now() < closes + 60_000) return { status: 200, body: { race, waiting: 'the chain clock is catching up' } };
    throw e;
  }
  const signed = await wallet.signTransaction(tx((gas * 12n) / 10n), decodeTxMessages);
  const out = await wallet.sendTransaction(signed, TransactionEndpoint.BROADCAST_TX_COMMIT) as unknown as { hash: string; deliver_tx: { ResponseBase: { Error: unknown; Log: string } } };
  if (out.deliver_tx.ResponseBase.Error) return fail(502, `settling race ${race} failed: ${out.deliver_tx.ResponseBase.Log.slice(0, 120)}`);
  return { status: 200, body: { race, tx: out.hash } };
}

// ---------- a name, with the browser's own key ----------

export function powOk(address: string, nonce: string) {
  return createHash('sha256').update(`vael|${address}|${nonce}`).digest('hex').startsWith(POW);
}
async function byName(env: Env, b: { address?: unknown; nonce?: unknown }): Promise<Reply> {
  const address = typeof b.address === 'string' ? b.address : '';
  if (!/^g1[02-9ac-hj-np-z]{38}$/.test(address)) return fail(400, 'bad address');
  if (typeof b.nonce !== 'string' || b.nonce.length > 20 || !powOk(address, b.nonce)) return fail(400, 'bad proof of work');
  if (!(await open(env))) return fail(503, "the realm's drip is empty right now, try again later");
  const funded = await topUp(env, address);
  return { status: 200, body: { address, via: 'name', funded } };
}

export async function lord(method: string, body: unknown, env: Env): Promise<Reply> {
  try {
    if (method === 'GET') return { status: 200, body: { google: null, open: await open(env), net: netOf(env.GNO_NET).id, pow: POW.length } };
    if (method !== 'POST') return fail(405, 'GET or POST');
    const b = (typeof body === 'string' ? JSON.parse(body || '{}') : body ?? {}) as Record<string, unknown>;
    if (b.via === 'name') return await byName(env, b);
    if (b.via === 'settle') {
      settlingNow ??= keeper(env).finally(() => { settlingNow = undefined; });
      return await settlingNow;
    }
    return fail(400, 'via must be name or settle');
  } catch (e) {
    console.error('[lord]', e);
    return fail(502, (e instanceof Error ? e.message : String(e)).slice(0, 160));
  }
}

// Vercel's Node handler.
export default async function handler(req: { method?: string; body?: unknown }, res: { status(n: number): { json(b: unknown): void }; setHeader(k: string, v: string): void }) {
  const r = await lord(req.method ?? 'GET', req.body, process.env);
  res.setHeader('cache-control', 'no-store');
  res.status(r.status).json(r.body);
}
