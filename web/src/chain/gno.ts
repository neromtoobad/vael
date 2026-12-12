// Vael on gno.land: the kingdom realm (Gold, houses, halls, the Library, seals, seasons) and the Hippodrome realm,
// and a game key kept in this browser.
//
// Signing in (just a name; see SignIn.tsx and api/lord.ts) leaves the player's own key in this browser. Every call is
// signed here with it: no wallet, no popups. The sign-in server sends a little GNOT for gas and storage. Gold comes
// from the kingdom's own Mint (vael.Claim), on chain. Realms move Gold themselves, so there is nothing to approve.
//
// Each call is signed twice: once to simulate it (the node runs it and says what it would use, or why it refuses, before
// anything is sent), then with the gas it needs. The reply carries the function's return value and the realm's events.
import { useSyncExternalStore } from 'react';
import { GnoJSONRPCProvider, GnoWallet, MsgCall, decodeTxMessages } from '@gnolang/gno-js-client';
import { TransactionEndpoint, type Tx } from '@gnolang/tm2-js-client';
import { NS, netOf } from './chains.ts';

const ENV = ((import.meta as { env?: Record<string, unknown> }).env ?? {}) as { DEV?: boolean; VITE_GNO_NET?: string };
/** The network the game plays on (VITE_GNO_NET). */
export const CHAIN = { ...netOf(ENV.VITE_GNO_NET), robinhood: false, arbitrum: '' };
export const RPC = CHAIN.rpc;
export const EXPLORER = CHAIN.web;
/** The realms, by role. Gold is a GRC20 inside the kingdom realm. */
export const ADDR = { realm: `${NS}/vael`, races: `${NS}/hippodrome`, token: `${NS}/vael`, faucet: `${NS}/vael` };
/** The kingdom realm: the link the HUD shows. */
export const CONTRACT = ADDR.realm;

/** A realm's or a player's page on gnoweb. */
export const addrUrl = (a: string) => (a.startsWith('gno.land/') ? `${CHAIN.web}${a.slice('gno.land'.length)}` : `${CHAIN.web}/u/${a}`);
/** A realm's source on gnoweb. */
export const sourceUrl = (path: string) => `${addrUrl(path)}$source`;
/** A transaction on gnoscan (the gno.land explorer). */
export const txUrl = (hash: string) => `https://gnoscan.io/transactions/details?txhash=${encodeURIComponent(hash)}&chainId=${CHAIN.chainId}`;

let providerP: Promise<GnoJSONRPCProvider> | undefined;
export const provider = () => (providerP ??= GnoJSONRPCProvider.create(RPC).catch((e) => { providerP = undefined; throw e; }));

// ---------- Reading: the realms' JSON views ----------

/** Run a read-only expression on a realm and return Gno's printed result, e.g. `("{...}" string)` or `(1 int)`. */
export async function evalRaw(path: string, expr: string): Promise<string> {
  for (let i = 0; ; i++) {
    try { return await (await provider()).evaluateExpression(path, expr); } catch (e) {
      if (i >= 3) throw e;
      await new Promise((r) => setTimeout(r, 600 * (i + 1)));
    }
  }
}
/** The first value of Gno's printed result: a string (unquoted), a number, or a bool. */
export function firstValue(out: string): string {
  const s = out.trim();
  const m = /^\((.*) ([\w.*[\]]+)\)/s.exec(s.split('\n')[0].startsWith('(') ? s : `(${s})`);
  const v = m ? m[1] : s;
  if (v.startsWith('"')) return JSON.parse(v) as string;
  return v;
}
/** A realm view that returns JSON text. */
export async function view<T>(path: string, expr: string): Promise<T> {
  return JSON.parse(firstValue(await evalRaw(path, expr))) as T;
}
export const qs = (s: string) => JSON.stringify(s);

// ---------- What the HUD shows ----------

export interface ChainHouse { id: number; favour: bigint; rounds: number; wins: number; entry: bigint; members: number }
export interface ChainRealm {
  season: number; seasonEnds: number; seasonSecs: number; pot: bigint; libraryBank: bigint; races: number; gateToll: bigint;
  libraryMin: bigint; libraryMax: bigint; rounds: number; provenWins: number; supply: bigint; houses: ChainHouse[];
}
export const SEAL_NAMES = ['Gate', 'Mint', 'Bridge', 'Lighthouse', 'Library', 'Hippodrome', 'Throne'];
export interface ChainMe {
  name: string;
  /** The house joined this season (undefined: none yet). */
  house: number | undefined;
  /** Your favour this season, all of it for `house`. */
  favour: bigint;
  /** The seals you hold, by name. */
  seals: string[];
  /** The halls you have won a round in (8 is the Library). */
  halls_won: number[];
  plays: number; wins: number; raced: boolean; joinedEver: boolean;
  /** When the Mint will give you more Gold (ms since the epoch; 0: now). */
  faucetAt: number;
}

export type Via = 'google' | 'name' | 'dev';
export const chain = {
  /** Your address, once signed in. */
  account: undefined as string | undefined,
  via: undefined as Via | undefined,
  /** The sign-in dialog is open, and the name to suggest in it. */
  signingIn: false,
  signInHint: '',
  realm: undefined as ChainRealm | undefined,
  me: undefined as ChainMe | undefined,
  /** Your Gold. */
  balance: 0,
  /** Your GNOT, for gas and storage. */
  eth: 0,
  /** What is being signed or sent right now, for the HUD. */
  busy: '',
  error: '',
  /** The last transaction, for a link to the explorer. */
  lastTx: undefined as { what: string; hash?: string; t: number } | undefined,
  version: 0,
};
const subs = new Set<() => void>();
export function emitChain() { chain.version++; subs.forEach((f) => f()); }
export function useChain() {
  useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => chain.version);
  return chain;
}
/** On chain: signed in. Otherwise the game runs on the practice purse. */
export const onChain = () => !!chain.account;
export function openSignIn(hint = '') { chain.error = ''; chain.signingIn = true; chain.signInHint = hint; emitChain(); }
export function closeSignIn() { chain.signingIn = false; emitChain(); }
/** Every call signs in this browser now: there is no wallet popup. */
export const signsHere = () => true;

/** Gold has no decimals: an amount is a whole number of Gold. */
export const units = (x: bigint | string | number | undefined) => (x === undefined ? 0 : Number(x));
export const wei = (n: number) => BigInt(Math.round(n));
export const short = (a: string) => `${a.slice(0, 7)}…${a.slice(-4)}`;

interface RealmJSON {
  season: number; seasonEnds: number; seasonHours: number; pot: number; bank: number; gateToll: number; libraryMin: number;
  libraryMax: number; nextRound: number; rounds: number; provenWins: number; supply: number;
  houses: { name: string; favour: number; members: number; rounds: number; wins: number; entry: number }[];
}
interface PlayerJSON {
  address: string; name: string; house: number; favour: number; seals: number; hallsWon: number; plays: number; wins: number;
  raced: boolean; gold: number; nextClaim: number;
}

let refreshing: Promise<void> | undefined;
export async function readRealm(): Promise<ChainRealm> {
  const [v, races] = await Promise.all([view<RealmJSON>(ADDR.realm, 'RealmJSON()'), evalRaw(ADDR.races, 'Count()').then(firstValue).catch(() => '0')]);
  return {
    season: v.season, seasonEnds: v.seasonEnds, seasonSecs: v.seasonHours * 3600, pot: BigInt(v.pot), libraryBank: BigInt(v.bank),
    races: Number(races), gateToll: BigInt(v.gateToll), libraryMin: BigInt(v.libraryMin), libraryMax: BigInt(v.libraryMax),
    rounds: v.rounds, provenWins: v.provenWins, supply: BigInt(v.supply),
    houses: v.houses.map((h, id) => ({ id, favour: BigInt(h.favour), rounds: h.rounds, wins: h.wins, entry: BigInt(h.entry), members: h.members })),
  };
}
export async function readMe(who: string): Promise<ChainMe & { gold: number }> {
  const p = await view<PlayerJSON>(ADDR.realm, `PlayerJSON(${qs(who)})`);
  return {
    name: p.name, house: p.house < 0 ? undefined : p.house, favour: BigInt(p.favour),
    seals: SEAL_NAMES.filter((_, i) => p.seals & (1 << i)),
    halls_won: Array.from({ length: 9 }, (_, i) => i).filter((i) => p.hallsWon & (1 << i)),
    plays: p.plays, wins: p.wins, raced: p.raced, joinedEver: p.house >= 0, faucetAt: p.nextClaim * 1000, gold: p.gold,
  };
}
/** GNOT held (for gas and storage), in GNOT. */
async function readGnot(who: string): Promise<number> {
  const b = await (await provider()).getBalance(who, 'ugnot').catch(() => 0);
  return Number(b) / 1e6;
}
export function refresh() {
  refreshing ??= (async () => {
    try {
      const a = chain.account;
      const [realm, me, gnot] = await Promise.all([readRealm(), a ? readMe(a) : Promise.resolve(undefined), a ? readGnot(a) : Promise.resolve(undefined)]);
      chain.realm = realm;
      // Signed out while this was in flight: don't put the old player back.
      if (a === chain.account) {
        chain.me = me;
        if (me) chain.balance = me.gold;
        if (gnot !== undefined) chain.eth = gnot;
      }
    } catch (e) { console.warn('[chain] refresh', e); }
    refreshing = undefined;
    emitChain();
  })();
  return refreshing;
}

// ---------- Keys: kept in this browser, one per address ----------

const LORD = `vael.lord.${CHAIN.id}`, LORDS = `vael.lords.${CHAIN.id}`;
const keyName = (a: string) => `vael.key.${CHAIN.id}.${a}`;
export interface Lord { account: string; via: Via; name?: string }
const store = {
  get(k: string) { try { return globalThis.localStorage?.getItem(k) ?? null; } catch { return null; } },
  set(k: string, v: string) { try { globalThis.localStorage?.setItem(k, v); } catch { /* private window: works until the tab closes */ } },
  del(k: string) { try { globalThis.localStorage?.removeItem(k); } catch { /* fine */ } },
};
const storedKey = (a: string) => store.get(keyName(a));
function activeLord(): Lord | undefined { try { return JSON.parse(store.get(LORD) ?? 'null') ?? undefined; } catch { return undefined; } }
/** Players who signed in on this browser and whose keys are still here. */
export function knownLords(): Lord[] {
  try { return (JSON.parse(store.get(LORDS) ?? '[]') as Lord[]).filter((l) => storedKey(l.account)); } catch { return []; }
}
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
const unhex = (h: string) => new Uint8Array((h.replace(/^0x/, '').match(/../g) ?? []).map((x) => parseInt(x, 16)));
/** A fresh secp256k1 key for a new player, made here. It never leaves this browser. */
export async function newKey() {
  const key = hex(crypto.getRandomValues(new Uint8Array(32)));
  const w = await GnoWallet.fromPrivateKey(unhex(key));
  return { key, address: await w.getAddress() };
}

let wallet: GnoWallet | undefined;

/** Sign in with a key: kept here, and every call is signed with it. */
export async function signInLord(address: string, key: string, via: Via, name?: string) {
  const w = await GnoWallet.fromPrivateKey(unhex(key));
  const a = await w.getAddress();
  if (a !== address) throw new Error('that key is not for this address');
  w.connect(await provider());
  store.set(keyName(a), key);
  store.set(LORD, JSON.stringify({ account: a, via }));
  if (via !== 'dev') {
    const prev = knownLords().find((l) => l.account === a);
    store.set(LORDS, JSON.stringify([{ account: a, via, name: name ?? prev?.name }, ...knownLords().filter((l) => l.account !== a)].slice(0, 6)));
  }
  wallet = w;
  chain.account = a; chain.via = via; chain.signingIn = false; chain.error = '';
  chain.me = undefined; chain.balance = 0; chain.eth = 0;
  emitChain();
  await refresh();
}
/** Remember the on-chain name next to the key, for the "Continue as" list. */
export function rememberName(address: string, name: string) {
  store.set(LORDS, JSON.stringify(knownLords().map((l) => (l.account === address ? { ...l, name } : l))));
}
export const continueAs = (l: Lord) => signInLord(l.account, storedKey(l.account)!, l.via, l.name);
export async function disconnect() {
  store.del(LORD);
  wallet = undefined;
  chain.account = undefined; chain.via = undefined; chain.me = undefined; chain.balance = 0; chain.eth = 0; chain.busy = ''; chain.error = '';
  emitChain();
}
/** Whoever signed in on an earlier visit comes back on their own. */
export async function restore() {
  const l = activeLord();
  const k = l && storedKey(l.account);
  if (l && k) { try { await signInLord(l.account, k, l.via); return; } catch { /* a bad key: stay signed out */ } }
  void refresh();
}

// ---------- Errors in plain words ----------

/** The realms' panics are already plain English; these read better in the game. */
const ERRORS: [RegExp, string][] = [
  [/insufficient funds|insufficient coins|account is not initialized|not enough .*ugnot|insufficient fee/i, 'Not enough GNOT for gas and storage. The realm is topping you up: try again in a moment.'],
  [/insufficient balance|not enough balance/i, 'Not enough Gold. Claim some at the Mint.'],
  [/out of gas/i, 'The call ran out of gas. Try again.'],
  [/join a house/i, 'Join a house at the Mint first: everything you pay in counts as favour for it.'],
  [/call this straight from your wallet/i, 'Only a player can do that, not a script.'],
];
/** A plain-English reason for a failed call. */
export function plain(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  for (const [re, say] of ERRORS) if (re.test(m)) return say;
  return m.split('\n')[0].slice(0, 160);
}
/** The realm's panic message from a failed transaction's log. */
function panicOf(log: string): string {
  const m = /VM panic: ([^\n]+)/.exec(log) ?? /^panic: ([^\n]+)/m.exec(log) ?? /Data: ([^\n]+)/.exec(log);
  const s = (m?.[1] ?? log).replace(/^errors\.FmtError.*$/, '').trim();
  return s.charAt(0).toUpperCase() + s.slice(1) + (/[.!?]$/.test(s) ? '' : '.');
}

/** The node's reason for a refused call is in the error's log (TM2Error.log): the realm's panic, word for word. */
function reason(e: unknown): Error {
  const log = (e as { log?: string }).log ?? '';
  const m = (e as Error).message ?? String(e);
  if (/VM panic|Data:/.test(log)) return new Error(panicOf(log));
  if (/insufficient coins|insufficient funds|storage deposit/i.test(log)) return new Error('insufficient coins: ' + log.slice(0, 200));
  return new Error(/panic|Data:/.test(m) ? panicOf(m) : log || m);
}

// ---------- Sending ----------

export interface Ev { address: string; eventName: string; args: Record<string, string> }
export interface Sent { hash: string; events: Ev[]; gasUsed: bigint; ret: string }
/** The first event of a name, from a call's events. */
export const ev = <T = Record<string, string>>(s: Sent, name: string) => s.events.find((e) => e.eventName === name)?.args as T | undefined;

type Target = 'realm' | 'races' | 'token' | 'faucet';

// One transaction at a time from this browser, so sequence numbers never collide (a race chore and a hall entry).
let queue: Promise<unknown> = Promise.resolve();
const serial = <T>(f: () => Promise<T>): Promise<T> => { const p = queue.then(f, f); queue = p.catch(() => {}); return p; };

/** The most gas a call may need, for its simulation: the fee is checked against your GNOT even there. */
const CEILING: Record<string, bigint> = { Settle: 1_500_000_000n, Finish: 400_000_000n, Bid: 200_000_000n, EndSeason: 300_000_000n };
/** ugnot per gas: 1 ugnot per 1000 gas on every gno.land network today. */
const fee = (gas: bigint) => ({ gas_wanted: gas, gas_fee: `${(gas + 999n) / 1000n}ugnot` });
const b64 = (s: string | null | undefined) => (s ? new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0))) : '');

function decodeEvents(json: string | null | undefined): Ev[] {
  if (!json) return [];
  try {
    const raw = JSON.parse(json) as { type?: string; pkg_path?: string; attrs?: { key: string; value: string }[] }[];
    return raw.filter((e) => e.type).map((e) => ({
      address: e.pkg_path ?? '', eventName: e.type!, args: Object.fromEntries((e.attrs ?? []).map((a) => [a.key, a.value])),
    }));
  } catch { return []; }
}

async function send(to: Target, func: string, args: readonly (string | number | bigint | boolean)[]): Promise<Sent> {
  if (!wallet) throw new Error('Sign in first.');
  const w = wallet;
  const caller = await w.getAddress();
  const msg = { caller, send: '', max_deposit: '', pkg_path: ADDR[to], func, args: args.map(String) };
  const tx = (gas: bigint): Tx => ({
    messages: [{ type_url: '/vm.m_call', value: MsgCall.encode(msg).finish() }], fee: fee(gas), memo: '', signatures: [],
  } as unknown as Tx);
  // Simulate: the node runs the call and reports its gas, or the realm's panic, before anything is sent.
  let gas: bigint;
  try {
    const sim = await w.signTransaction(tx(CEILING[func] ?? 100_000_000n), decodeTxMessages);
    gas = await w.estimateGas(sim);
  } catch (e) { throw reason(e); }
  const signed = await w.signTransaction(tx((gas * 13n) / 10n + 200_000n), decodeTxMessages);
  type Reply = { hash: string; deliver_tx: { ResponseBase: { Error: unknown; Data: string | null; Events: string | null; Log: string }; GasUsed: string } };
  let r: Reply;
  try { r = await w.sendTransaction(signed, TransactionEndpoint.BROADCAST_TX_COMMIT) as unknown as Reply; } catch (e) { throw reason(e); }
  const base = r.deliver_tx.ResponseBase;
  if (base.Error) throw Object.assign(new Error(panicOf(base.Log)), { hash: r.hash });
  return { hash: r.hash, events: decodeEvents(base.Events), gasUsed: BigInt(r.deliver_tx.GasUsed ?? 0), ret: firstValue(b64(base.Data)) };
}

// ---------- Keeping a player in GNOT ----------
// gno.land charges gas, and a storage deposit when a realm keeps more of your state (about 0.5 GNOT for a first claim
// or a first bet). Below TOP_UP the drip (api/lord.ts) sends more, once the browser shows a small proof of work.
const TOP_UP = 1.5;
/** A small proof of work: about a second here, and it keeps a script from draining the drip. */
export async function work(address: string, zeros: number) {
  const want = '0'.repeat(zeros), enc = new TextEncoder();
  for (let n = 0; ; n += 256) {
    const batch = await Promise.all(Array.from({ length: 256 }, (_, i) => crypto.subtle.digest('SHA-256', enc.encode(`vael|${address}|${n + i}`))));
    const i = batch.findIndex((d) => [...new Uint8Array(d).slice(0, Math.ceil(zeros / 2))].map((b) => b.toString(16).padStart(2, '0')).join('').startsWith(want));
    if (i >= 0) return String(n + i);
  }
}
/** Ask the drip for GNOT for `address` (it sends only when the balance is low). */
export async function drip(address: string) {
  const cfg = await (await fetch('/api/lord')).json() as { open: boolean; pow: number };
  if (!cfg.open) throw new Error("The realm's drip is empty right now. Try again later.");
  const nonce = await work(address, cfg.pow);
  const r = await fetch('/api/lord', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ via: 'name', address, nonce }) });
  const j = await r.json().catch(() => ({})) as { error?: string };
  if (!r.ok) throw new Error(j.error ?? `drip ${r.status}`);
}
let topping: Promise<void> | undefined;
async function keepTopped() {
  const a = chain.account;
  if (!a) return;
  if ((chain.eth = await readGnot(a)) >= TOP_UP) return;
  topping ??= drip(a).then(async () => { chain.eth = await readGnot(a); }).finally(() => { topping = undefined; });
  await topping.catch(() => { /* the call below says what's missing */ });
}

/** Sign and send a realm call, wait for it, and decode its events. `quiet` leaves the HUD's "busy" line alone. */
export function call(what: string, to: Target, func: string, args: readonly (string | number | bigint | boolean)[] = [], quiet = false): Promise<Sent> {
  return serial(async () => {
    if (!chain.account) throw new Error('Sign in first.');
    if (!quiet) { chain.busy = what; chain.error = ''; emitChain(); }
    try {
      await keepTopped();
      const s = await send(to, func, args);
      chain.lastTx = { what, hash: s.hash, t: Date.now() };
      void refresh();
      return s;
    } catch (e) {
      const m = plain(e);
      if (!quiet) chain.error = m;
      throw new Error(m);
    } finally { if (!quiet) chain.busy = ''; emitChain(); }
  });
}

if (ENV.DEV && typeof window !== 'undefined') {
  const devLogin = async (key: string) => { const w = await GnoWallet.fromPrivateKey(unhex(key)); return signInLord(await w.getAddress(), key, 'dev'); };
  Object.assign(window, { __chain: { chain, refresh, call, devLogin, ADDR, view, evalRaw } });
}
