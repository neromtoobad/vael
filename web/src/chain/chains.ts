// The gno.land networks Vael runs on. The same realms, at the same paths, on each: they are named under the deploy
// key's address (gno.land has no usernames yet), and that key deploys to every network.
//
// Which one the game uses is set at build time: VITE_GNO_NET=local | onyx | mainnet (default: onyx).
//   local:   scripts/dev.sh (gnodev, every package loaded from this repo)
//   onyx:    the gno.land testnet
//   mainnet: gno.land itself (gnoland-1)

export const NS = 'gno.land/r/g1luxa504d5zy5h4k8kclherhpf98umtjnm46y5z';

export interface GnoNet {
  id: string;
  /** The chain id transactions are signed for. */
  chainId: string;
  /** As the HUD says it. */
  name: string;
  rpc: string;
  /** gnoweb: realm pages, source, $help. */
  web: string;
  testnet: boolean;
}

export const NETS: Record<string, GnoNet> = {
  local: { id: 'local', chainId: 'dev', name: 'a local gno.land node', rpc: 'http://127.0.0.1:26657', web: 'http://127.0.0.1:8888', testnet: true },
  onyx: { id: 'onyx', chainId: 'onyx-1', name: 'gno.land testnet', rpc: 'https://rpc.onyx.testnets.gno.land:443', web: 'https://onyx.testnets.gno.land', testnet: true },
  mainnet: { id: 'mainnet', chainId: 'gnoland-1', name: 'gno.land', rpc: 'https://rpc.gno.land:443', web: 'https://gno.land', testnet: false },
};

export function netOf(id: string | undefined): GnoNet {
  const n = NETS[id || 'onyx'];
  if (!n) throw new Error(`Vael has no settings for network ${id}: add it to src/chain/chains.ts`);
  return n;
}
