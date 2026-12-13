import { NEAR_MARK } from './realm/near.ts';
import { OFFLINE } from './realm/offline.ts';
import { CHAIN, CONTRACT, addrUrl } from './chain/gno.ts';

/** The realm's crown mark, in the current text colour. */
export function NearMark({ size = 14 }: { size?: number }) {
  return <svg className="near-mark" width={size} height={size} viewBox="0 0 90 90" aria-hidden="true"><path d={NEAR_MARK} fill="currentColor" /></svg>;
}

/** Where the realm runs: gno.land, in words, linking to the realm's own page there. */
export function ChainMark({ h = 20, href }: { h?: number; href?: string }) {
  const style = { ['--h' as string]: `${h}px` };
  const body = <><b>gno</b>.land</>;
  return href
    ? <a className="gno-mark" style={style} href={href} target="_blank" rel="noreferrer" title={`Vael runs on ${CHAIN.name}`}>{body}</a>
    : <span className="gno-mark" style={style} title={`Vael runs on ${CHAIN.name}`}>{body}</span>;
}

/** Where the realm's code lives, for the header. */
export function NearPill() {
  if (OFFLINE) return null;
  return (
    <span className="near-pill">
      <ChainMark h={20} href={`${addrUrl(CONTRACT)}`} />
      {CHAIN.id === 'local' ? <span className="net">local node</span> : CHAIN.testnet && <span className="net">testnet</span>}
    </span>
  );
}
