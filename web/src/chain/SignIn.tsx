// Sign in to play with just a name: the player gets a gno.land key that lives in this browser and a little GNOT for gas
// (see api/lord.ts); their first call claims Gold at the kingdom's Mint. Nothing in the game ever asks a wallet.
import { useEffect, useState } from 'react';
import { NearMark } from '../NearMark.tsx';
import { CHAIN, chain, closeSignIn, continueAs, drip, knownLords, newKey, short, signInLord, useChain } from './gno.ts';
import { claimFaucet, nameSlug, setName } from './game.ts';

interface Cfg { google: string | null; open: boolean; net: string; pow: number }
let cfgP: Promise<Cfg> | undefined;
const config = () => (cfgP ??= fetch('/api/lord').then((r) => (r.ok ? r.json() : Promise.reject(new Error(`sign-in service ${r.status}`)))).catch((e) => { cfgP = undefined; throw e; }));

async function post(body: Record<string, unknown>) {
  const r = await fetch('/api/lord', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: `sign-in service ${r.status}` }));
  if (!r.ok) throw new Error(j.error ?? `sign-in service ${r.status}`);
  return j as { address: string; funded?: Record<string, string>; name?: string; note?: string };
}

/** Put a name on chain for the leaderboard, unless the player already has one. */
async function nameOnChain(name: string) {
  if (chain.me?.name || nameSlug(name).length < 2) return;
  try { await setName(name, true); } catch { /* the leaderboard shows the address instead */ }
}

/** A new player from a name, with a key made in this browser: the name flow below, and the judge seat (JudgeCard.tsx). */
export async function lordByName(name: string, onBusy: (s: string) => void = () => {}) {
  const cfg = await config();
  if (cfg.open === false) throw new Error('The drip for new players is empty right now. Try again later.');
  const { key, address } = await newKey();
  onBusy('Sealing your name…');
  onBusy('Sending you a little GNOT for gas…');
  await drip(address);
  await signInLord(address, key, 'name', nameSlug(name));
  onBusy('Claiming your first Gold at the Mint…');
  try { await claimFaucet(); } catch { /* the Mint button is still there */ }
  onBusy('Writing your name on chain…');
  await nameOnChain(name);
  return address;
}

export function SignIn({ suggest = '' }: { suggest?: string }) {
  const c = useChain();
  const [cfg, setCfg] = useState<Cfg>();
  const [name, setNameIn] = useState(() => (/^a nameless lord$/i.test(suggest.trim()) ? '' : nameSlug(suggest.replace(/^(ser|lady|lord|dame)\s+/i, '').split(/\s+of\s+/i)[0] ?? '')));
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const lords = knownLords();

  useEffect(() => { config().then(setCfg, (e: Error) => setErr(e.message)); }, []);
  const slug = nameSlug(name);
  const byName = async () => {
    if (slug.length < 2 || !cfg) return;
    setErr('');
    try { await lordByName(name, setBusy); } catch (e) { setErr((e as Error).message); } finally { setBusy(''); }
  };

  return (
    <div className="scrim signin-scrim" onClick={closeSignIn}>
      <div className="panel signin" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Sign in to play">
        <button className="x" onClick={closeSignIn} aria-label="Close">×</button>
        <div className="signin-on"><NearMark size={16} /><span>{CHAIN.name}</span></div>
        <h2>Sign in to the realm</h2>
        <p className="lede">Pick a name and Vael makes you a gno.land key in this browser, with a little GNOT for gas, then claims your first Gold at the Mint. Hall rounds, seals and bets all sign right here, with no wallet and no popups.</p>

        {lords.length > 0 && (
          <div className="again">{lords.map((l) => (
            <button key={l.account} onClick={() => void continueAs(l)}>
              <NearMark size={13} />Continue as <b>{l.name || short(l.account)}</b>
            </button>
          ))}</div>
        )}

        <div className="or"><span>pick a name</span></div>
        <form className="byname" onSubmit={(e) => { e.preventDefault(); void byName(); }}>
          <input value={name} maxLength={24} placeholder="ada" onChange={(e) => setNameIn(e.target.value)} aria-label="Your name" autoComplete="off" spellCheck={false} />
          <button type="submit" className="go" disabled={slug.length < 2 || !!busy || cfg?.open === false}>Make my key</button>
        </form>
        <p className="acct">{slug.length >= 2 ? <>On the leaderboard as <b>{slug}</b>. Your key stays in this browser.</> : 'Small letters, numbers and dashes, two or more.'}</p>

        {busy && <p className="busy"><i />{busy}</p>}
        {!busy && (err || c.error) && <p className="err">{err || c.error}</p>}
        {cfg?.open === false && <p className="err">The drip for new players is empty right now. You can still practise.</p>}
      </div>
    </div>
  );
}
