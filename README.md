# Vael

**A 3D medieval kingdom where the rules live in Gno.** Pick a name, take a seat in one of eight noble houses, play
hall games for your house and bet on chariot races. The kingdom realm on gno.land rolls every seed, judges the hall
wins by replaying your moves, and runs every race to the millisecond. The browser only draws it.

- **Play:** https://vael.nerom.site (plays on gno.land mainnet; no wallet, no extension: a key is made in your browser and topped up with a
  little GNOT for gas)
- **Demo clip (1:44, real play on Onyx):** https://vael.nerom.site/media/vael-demo.mp4: sign-in, a Cups round
  judged on chain, a race bet, whipped and settled by the realm, then the realm pages
- **Kingdom realm (mainnet):** https://gno.land/r/g1luxa504d5zy5h4k8kclherhpf98umtjnm46y5z/vael
- **Hippodrome realm (mainnet):** https://gno.land/r/g1luxa504d5zy5h4k8kclherhpf98umtjnm46y5z/hippodrome
- **Same realms on the Onyx testnet:** https://onyx.testnets.gno.land/r/g1luxa504d5zy5h4k8kclherhpf98umtjnm46y5z/vael and
  https://onyx.testnets.gno.land/r/g1luxa504d5zy5h4k8kclherhpf98umtjnm46y5z/hippodrome

Built for the Gnome Tavern hackathon. The 3D client started as Crown, our earlier game on an EVM chain; every rule,
coin and race in it was rewritten as Gno realms and packages for this entry.

## What runs on chain

Five packages, about 3,600 lines of Gno, live on gno.land mainnet (`gnoland-1`, deployed Dec 16 with the same key,
enabled after passing GPAS) and on the Onyx testnet (`status: live`, enabled by the package approvers):

| Path (`gno.land/…/g1luxa504d5zy5h4k8kclherhpf98umtjnm46y5z/…`) | What it does | Mainnet height | Onyx height |
|---|---|---|---|
| `p/…/vael/rng` | mulberry32, the one random generator both the realm and the browser use | 2,323,963 | 1,809,728 |
| `p/…/vael/chariot` | The race simulator: 8 chariots, laps, lanes, whips, tick by tick. 78 races from the browser's sim match it bit for bit (`fixtures_test.gno`) | 2,323,964 | 1,809,733 |
| `p/…/vael/halls` | The hall judges: Lantern Signals, the Vintner's Cups, the Asp Pit and the Forge are replayed from the round's seed and the player's moves | 2,323,965 | 1,827,100 |
| `r/…/vael` | The kingdom: Gold (a GRC20 in the grc20reg registry), the Mint, houses, hall rounds, the Library (Liar's Dice with commit-reveal), the Seven Wardens' seals, seasons and the crown | 2,323,966 | 1,827,174 |
| `r/…/hippodrome` | The Marlowe Hippodrome: pari-mutuel races in Gold. Bets, whips, the seed draw, settling and payouts | 2,323,967 | 1,827,175 |

Mainnet deploy transactions (account 3265168, sequences 0 to 4): rng `F78BBA4C…3300D6`, chariot `3E344094…380B33`,
halls `F119727F…D7DB7F`, vael `2D878514…908110`, hippodrome `ECEFA964…542C0A`.

Open either realm in gnoweb: they render their own pages (houses and favour, players, seasons, the race card, past
races with every whip), straight from realm state.

### Why it needs a chain, not a server

- **Hall wins are proven, not reported.** `Enter` takes your Gold and rolls the round's seed on chain. You play in the
  browser; `Finish` sends your moves, and `halls.Judge` replays them from that seed. Only a judged win earns favour
  for your house. The four halls not yet judged can count a win, but never earn favour.
- **Races can't be front-run.** Betting closes at the off; `StartRace` draws the seed only after the last bet, so no
  bettor can know how the race runs. Whips land on the tick the race has reached. `Settle` runs the full race in
  `p/…/vael/chariot` (about 435M gas for 3 laps). Every race keeps its seed and whips, so anyone can rerun it and get
  the same order to the millisecond.
- **The Library can't cheat you, and you can't cheat it.** You stake with the sha256 of a secret; your dice and
  Hobb's come from that secret and a later block, and you reveal it with your bid.
- **Money is checked.** `Solvency()` reports what the realms hold against what they owe. 10% of every entry, toll and
  edge is burned, so the Mint can keep paying. Seasons end with the house that earned the most favour crowned, and its
  players share the pot by the favour each earned (`ClaimCrown`).

### One full round, on Onyx (Dec 14)

A new player, through the public site's own code:

| Step | Call | Tx |
|---|---|---|
| Pay a hall's entry (20 Gold) | `vael.Enter` | [`D63C6DEB…FCD853`](https://gnoscan.io/transactions/details?txhash=D63C6DEBC1AFBB96E0620EC5C1BF0AD2255CA8C2DD9469F7D4E62225DBFCD853&chainId=onyx-1) |
| Win 5 of 5 cups, judged on chain (favour +40) | `vael.Finish` | [`F684F27B…019567`](https://gnoscan.io/transactions/details?txhash=F684F27B928EE881065E771890F0328C14AA8ED5E15AE643D65D22C4BA019567&chainId=onyx-1) |
| Call a race | `hippodrome.CallRace` | [`44EE959A…62EB36`](https://gnoscan.io/transactions/details?txhash=44EE959ACD58139F92F026B16D9234BAD4A8C3B76BDF853427AA0E2A4F62EB36&chainId=onyx-1) |
| Back House Velmont (50 Gold) | `hippodrome.Bet` | [`B34DA2D6…30A0F769`](https://gnoscan.io/transactions/details?txhash=B34DA2D66F40C76929D4230B0E94C9FB18C271B8F26846C586E0E7E930A0F769&chainId=onyx-1) |
| Whip for Velmont in race 1 (tick 71) | `hippodrome.Whip` | [`477E2DC4…EE14FF`](https://gnoscan.io/transactions/details?txhash=477E2DC4F5B9C4819A41647EFB4CE5B4169A181361A98E864E6E126950EE14FF&chainId=onyx-1) |

Both races settled through `hippodrome.Settle`. Race 0: Thorne won and nobody had backed it, so the pool went to the
season pot. Race 1: Ashveil won. Both are listed on the Hippodrome's page.

## How to play

1. Open https://vael.nerom.site and press **Sign in & take your seat**. Pick a name: you get a key in this browser,
   a little GNOT for gas, and 1,000 Gold from the Mint.
2. Choose a house. Its hall is your home; Gold you spend in halls is favour for it.
3. Walk (WASD) to a hall and play a round, or ride to the Hippodrome, back a team and crack the whip in the first 40 s.
4. **The whole realm** shows the season: favour by house, the pot, the leaderboard.

## Repo map

```
gno/p/vael/{rng,chariot,halls}   pure packages (no state)
gno/r/vael                       the kingdom realm
gno/r/hippodrome                 the race realm
web/                             the 3D client (React, three.js, gno-js-client)
web/server/lord.ts               the drip and race keeper (Vercel function, bundled to web/api/lord.js)
scripts/                         dev chain, deploy, offline-signed deploy
```

The browser talks to gno.land directly with `@gnolang/gno-js-client`: each player's key lives in their browser and
signs their own calls. The only server is `/api/lord`. It sends a new player 3 GNOT for gas (behind a small proof of
work), and settles races once the whip window closes, because a 3-lap settle costs more gas than a new player holds.
Settling is open to anyone; the keeper just makes sure it happens.

## Run it locally

```bash
# 1. Gno v1.8.1 toolchain, then the tests
export GNOROOT=<path to gno checkout>/
for d in gno/p/vael/rng gno/p/vael/chariot gno/p/vael/halls gno/r/vael gno/r/hippodrome; do (cd $d && gno test .); done

# 2. A local chain with every package loaded (gnodev on :26657, gnoweb on :8888)
scripts/dev.sh

# 3. The game against it (.env.local: VITE_GNO_NET=local, GNO_NET=local)
cd web && npm install && npx vite
```

Against Onyx instead: put `VITE_GNO_NET=onyx`, `GNO_NET=onyx` and a funded `DRIP_MNEMONIC` in
`web/.env.onyx.local`, then run `npx vite --mode onyx`.

## Deploy

`scripts/deploy.sh onyx|mainnet` sends the packages with the `vael` key in gnokey. When an RPC is flaky,
`scripts/deploy-signed.sh prepare|sign|send <net>` builds the transactions, has you sign them offline, then
re-broadcasts until each one lands. It notices a transaction that landed even when its answer was lost. Both refuse to
replace a package that is already live.

## Honest limits

- 4 of the 8 house halls (plus the Library) are judged on chain; the other four still run in the browser only, and
  their wins earn no favour.
- Gold is play money: it is never sold, and nothing in the game is bought with GNOT.
- Onyx's block clock trails the wall clock by about 7 s; the client and the keeper wait for it before starting or
  settling a race.
- The drip is a small hot wallet on the server, separate from the deploy key.

## Credits

- Gno: gno.land packages `p/nt/avl`, `p/nt/grc20`, `r/nt/grc20reg`, `p/nt/mux`, `p/nt/ownable`, `p/nt/svg`.
- Client: React, three.js, @react-three/fiber and drei, postprocessing, simplex-noise, @gnolang/gno-js-client.
- Ground and wall textures: Poly Haven (CC0). Characters, buildings, horse, music and voices were generated for
  Crown by the team (Meshy, GPT Image, ElevenLabs, MiniMax) and are ours to use.

MIT licence.
