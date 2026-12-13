# Onyx approval request (for Discord #gnome-tavern-hackathon)

Paste the text below the line. It names every package so a reviewer can enable them in one go.

---

Hi Gno team 👋 Gnome Tavern entry **Vael** here: a 3D kingdom game where every hall round, bet and chariot race is judged and settled on chain (no server keeps score).

Our five packages are parked on Onyx (`onyx-1`) waiting for review. Could someone enable them when you get a chance? In dependency order:

1. `gno.land/p/g1luxa504d5zy5h4k8kclherhpf98umtjnm46y5z/vael/rng`: seeded RNG
2. `gno.land/p/g1luxa504d5zy5h4k8kclherhpf98umtjnm46y5z/vael/chariot`: the whole-number race sim
3. `gno.land/p/g1luxa504d5zy5h4k8kclherhpf98umtjnm46y5z/vael/halls`: the four hall-game judges
4. `gno.land/r/g1luxa504d5zy5h4k8kclherhpf98umtjnm46y5z/vael`: the kingdom (Gold, houses, halls)
5. `gno.land/r/g1luxa504d5zy5h4k8kclherhpf98umtjnm46y5z/hippodrome`: chariot races and bets

Each one passes `gno test` and `gno lint`. The packages import only the standard library, `chain` / `chain/runtime` and each other. Thank you!
