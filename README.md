# Vael

A 3D medieval kingdom where the kingdom is a realm: every hall game is judged, and every chariot race is run, by Gno code on gno.land.

Work in progress for the Gnome Tavern hackathon (Gno.land). Built from Crown's browser client; everything with rules or money in it is being rebuilt in Gno.

## Packages so far

- `gno/p/vael/rng`: the kingdom's random numbers (mulberry32), identical to the browser's.
- `gno/p/vael/chariot`: the Hippodrome race simulator. 78 races run by the browser's sim come out bit-for-bit the same here (`chariot/fixtures_test.gno`).

## Test

```bash
export GNOROOT=<gno checkout at v1.8.1>
cd gno/p/vael/chariot && gno test -v .
```

Gas measured with `gno test` (v1.8.1): a 1-lap race 146M, the longest 3-lap race 438M (the block limit is 3B).
