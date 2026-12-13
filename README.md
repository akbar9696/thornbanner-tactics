# ⚑ Thornbanner Tactics

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/akbar9696/thornbanner-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/akbar9696/thornbanner-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

**Bounty:** https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600

A complete, original turn-based tactics game that runs in a desktop browser from
its own static files — no network, no libraries, keyboard and mouse.

Six heroes (knight, lancer, archer, mage, cleric, rogue) fight through a
6-mission campaign — rout, seize the banner, survive the hill, and defeat the
Banner Warden — plus a random-muster skirmish and an endless wave mode.

- **Readable grid, honest forecasts.** Blue move range, red attack frames, a
  turn-order bar, and a damage forecast that shows hit %, damage, crit, the
  counter-attack, and exactly why: forest cover, ruins, high ground, guarding.
- **Terrain that changes the plan.** Thornwood and ruins give cover and block
  sight; hills boost hit, damage and bow range; rivers funnel you to bridges;
  the mage's Cinderburst burns cover away.
- **Abilities that combo.** Shield Wall guards allies, Thorn Charge re-moves
  for +5 damage, Pinning Volley slows, Mend heals and cleanses, Venom Edge
  poisons. Energy regenerates each turn.
- **An enemy AI that reads the same maths.** It scores every reachable tile
  and target with the real forecast — kill shots, focusing your wounded and
  your cleric, ending in cover, avoiding counters.
- **Progression.** Heroes gain XP, level up between missions, missions award
  stars and unlock in order, three difficulties, endless best wave — all saved
  locally. Generated WebAudio music and effects, no audio files.

## Play

Serve the `game/` folder with any static server and open `index.html`, e.g.
`npx serve game` or `python3 -m http.server -d game`.

Keys: arrows/WASD cursor · Enter confirm · 1–6 attack listed target ·
A ability · Space wait · D danger zone · H help · M mute.

## Source layout

| File | Job |
| --- | --- |
| `game/data-classes-terrain-missions.js` | Classes, terrain, abilities, 6 campaign maps |
| `game/board-pathfinding-line-of-sight.js` | Move ranges, line of sight, danger zone |
| `game/combat-forecast-status-effects.js` | Hit/damage maths, forecast, poison/slow/shield |
| `game/enemy-ai-turn-planner.js` | Enemy planning by forecast score |
| `game/renderer-board-units-effects.js` | Canvas terrain, unit silhouettes, overlays, effects |
| `game/audio-synth.js` | Generated WebAudio music and cues |
| `game/main-turn-order-campaign.js` | Turn order, commands, modes, menus, progression |
| `main.ts` | Deterministic hand-in: copies `game/` + `screenshots/`, writes `dossier.json` |

MIT licensed. Built for the make.fun best turn-based tactics game bounty.
