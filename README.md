[![make.fun competition](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/qienzdork/tactics-game-20261213/rank.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/qienzdork/tactics-game-20261213/reward.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)

# ◆ Glassfall Command

A complete, original turn-based tactics game in the browser. A squad of four
lantern-keepers — Vara the Lantern Rifle, Sable the Longglass Sniper, Boro the
Ember Heavy and Pell the Mendwright — holds glass-sand ridges against the
Rust Host across **3 missions** of escalating terrain and enemies.

Every unit acts in **turn order** (fastest first, shown in the strip above the
grid). On your activation you move on cyan tiles, then take one action:
attack, a class ability, or brace. Hovering any enemy inside the red weapon
range shows a **damage preview** — hit %, damage range, crit and kill chance,
and every modifier by name: cover −25, shade −15, high ground +15, flanking
+15 (and ignores cover), Longglass mark +20, Ember suppression −30, relay
boost, veteran levels. Click to aim, click again to fire. When a shot misses,
the banner and combat log tell you exactly why.

Abilities combo: Sable **marks** (+20 team hit), Boro **suppresses** (−30 aim),
Vara sets **overwatch** reaction fire, Pell **mends** and clears suppression.
XP, levels and wounds carry between missions; fallen squadmates are dragged
back at half HP. Three difficulties: Story, Veteran, Glassfall.

## Play

Open `game/index.html` in a desktop browser, or serve it:

```sh
node serve.ts   # http://localhost:8080
```

No network, no build step, no libraries — pure canvas + DOM + WebAudio synth.

## Controls

- **Mouse** — hover = preview, click cyan tile = move, click enemy = aim,
  click again = fire
- **WASD / arrows** — move cursor · **Enter** — select / fire · **Tab** — next enemy
- **1** attack · **2** class ability · **3** brace · **E** end activation
- **Esc** cancel aim · **M** mute · **H** help

## Terrain

Cover rock ◼ (−25 hit) · high ground ▲ (+15 hit, +2 damage) · shadewood ♣
(−15 hit, slow) · glass rift ≈ (blocked, drones fly over) · shard wall
(blocks sight) · sun relay ☀ (+10 hit for whoever stands on it).

## Source layout

- `game/js/data-missions.js` — classes, terrain rules, 3 mission maps
- `game/js/pathfinding.js` — movement ranges, weapon reach, line of sight
- `game/js/combat-math.js` — the named-modifier shot preview and resolution
- `game/js/enemy-ai.js` — Rust Host planning (cover, kills, exposure)
- `game/js/render-board.js` — canvas terrain, unit silhouettes, overlays, FX
- `game/js/audio-synth.js` — WebAudio sound effects, no audio files
- `game/js/main-game.js` — state, initiative turns, input, orders, campaign

Hand in with `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.
MIT licensed.
