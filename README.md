<p align="center">
  <img src="docs/media/banner.jpg" alt="Nguyệt Dạ Sát Thủ" width="100%" />
</p>

<p align="center">
  <b>Nguyệt Dạ Sát Thủ</b> (Moonlit Night Assassin) is a top-down action roguelite that runs entirely in the browser.<br/>
  Built with Babylon.js 9 and TypeScript. Plays offline as a PWA, supports up to 4 players over LAN with WebRTC, no server required.
</p>

<p align="center">
  <a href="README.vi.md">Tiếng Việt</a>
</p>

<p align="center">
  <img src="docs/media/gameplay.gif" alt="Gameplay preview" width="720" />
  <br/>
  <sub>Short preview. Full 42 s clip with sound: <a href="docs/media/gameplay.mp4">docs/media/gameplay.mp4</a></sub>
</p>

## About

You play Dạ Liêm, an assassin carrying the forbidden Blood Moon Sigil, fighting down through the layers of the Abyss.
Each stage is a run of 10 rooms: clear the room, pick 1 of 3 rewards, move on, and face a two-phase boss at the end.
Between runs you return to the campfire to upgrade gear, grow the sigil tree, open chests and read recovered memories.

This repository is shared as a reference for anyone building a real-time action game for the web. It shows one way
to keep a deterministic simulation separate from rendering, to drive a lot of "game feel" from data, and to add
serverless LAN co-op on top of that.

![Screenshots](docs/media/screens.jpg)

## Features

- **Combat**: 4-hit combo, dash with i-frames, three skills and a Blood Moon ultimate. Backstab bonus, mark and
  execute, combo meter, per-entity hitstop, trauma camera shake, input buffering and cancel windows.
- **Run structure**: 3 chapters, 9 stages, 20 enemy types with three-phase telegraphed attacks, elites and bosses,
  23 in-run rewards (skill variants, elemental orbs, stats), chapter traits and 3-star ratings.
- **Meta progression**: 6 gear slots with 5 rarities, a 17-node sigil tree, gear chests with pity, a codex,
  21 memory fragments, story panels and campfire dialogue. Saves to IndexedDB, with export and import as text.
- **Co-op over LAN**: WebRTC DataChannel, connection info compressed into a QR code (about 120 characters),
  host-authoritative simulation with delta snapshots at 30 Hz, revives and per-player rewards. No signalling server and no STUN.
- **Look and sound**: toon shading with ink outlines, grayscale VFX textures colourised at runtime by a ramp shader,
  synthesised SFX, CC0 music, Vietnamese and English UI.
- **Runs everywhere**: keyboard and mouse or touch controls, installable PWA with an auto-updating service worker,
  three graphics quality levels.

## Tech stack

| Area | Choice |
|---|---|
| Engine | [Babylon.js 9](https://www.babylonjs.com/) (`@babylonjs/core`, tree-shaken module imports) |
| Language | TypeScript (strict, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`) |
| Build and dev server | Vite 8 |
| Tests | Vitest, running the simulation headless in Node (about 440 tests) |
| UI | Plain HTML and CSS over the canvas, no framework |
| Networking | WebRTC DataChannel, QR via `qrcode-generator` and `jsqr` |
| Storage | IndexedDB with localStorage fallback |
| Offline | Hand-written service worker, revision table injected at build time |
| Asset tooling | Node (glTF-Transform, meshoptimizer) and Python (Pillow, numpy, scipy) scripts in `tools/` |

## Architecture

The simulation knows nothing about the screen. Everything you see or hear is a reaction to events the simulation emits,
which is what makes co-op a matter of shipping inputs one way and snapshots the other.

```mermaid
flowchart LR
  input["input/<br/>keyboard, mouse, touch"] -->|InputCommand| sim
  net["net/<br/>WebRTC co-op"] -->|remote InputCommand| sim
  sim["sim/ + data/<br/>fixed 60 Hz step<br/>seeded RNG, no DOM"] -->|SimEvent| bus((event bus))
  bus --> render["render/<br/>Babylon scene"]
  bus --> vfx["vfx/"]
  bus --> audio["audio/"]
  bus --> ui["ui/<br/>HTML HUD"]
  sim -->|WorldSnapshot| net
  meta["meta/<br/>save, gear, sigils"] --> sim
```

| Folder | What lives there |
|---|---|
| `src/sim` | Game rules only: entities, combat, enemy AI, run director. No Babylon, no DOM, no `Math.random`. Enforced by `tsconfig.sim.json` and a boundary test |
| `src/data` | Every tunable number: moves, enemies, rewards, stages, gear, sigils, story text keys |
| `src/render` | Babylon scene, hero and enemy views, animation mixing, arenas, campfire, ink outlines |
| `src/vfx`, `src/audio` | Effects and sound, driven by `SimEvent` |
| `src/ui` | HUD, menus, camp screens, i18n, "juice" animation helpers |
| `src/input` | Keyboard, mouse and touch merged into one `InputCommand` per player |
| `src/net` | Co-op session, SDP compression, delta snapshots, QR |
| `src/meta` | Save file, loot, chests, progression |
| `src/game` | Wires everything together, main loop, auto battle |
| `src/debug` | Live tuning panel and dev tools (`?debug`) |
| `sandbox/` | Standalone test pages: VFX, HUD, camp, co-op UI, hero viewer |
| `tools/` | Asset pipelines (models, environment kits, SFX, VFX, UI art) and a balance simulator |

More detail, in Vietnamese: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Play it on your machine (no coding needed)

1. Install [Node.js](https://nodejs.org) (the LTS version).
2. Download this repository (green **Code** button, then **Download ZIP**) and unzip it.
3. Run the launcher:
   - **Windows**: double-click `play.bat`.
   - **macOS**: double-click `play.command`. If macOS blocks it the first time, right-click it and choose **Open**.
     If it says the file is not executable, run `chmod +x play.command` once in Terminal.
   - **Linux**: run `bash play.command`.

The first run installs dependencies and builds the game, then your browser opens it. If the default port (4173) is
already taken, the launcher moves to the next free port by itself. Keep the window open while you play.

**iPhone, iPad and Android** cannot run these scripts, but they can play: start the launcher on a computer on the same
Wi-Fi and open the `Network` address it prints in Safari or Chrome on the phone.

## Getting started (developers)

Requires Node 22 or newer.

```bash
npm install
npm run dev          # http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run dev` | Dev server. `window.__nst` is available in the console |
| `npm run dev:lan` | HTTPS dev server on your LAN (port 5182), so phones on the same Wi-Fi can scan co-op QR codes |
| `npm test` | Unit and simulation tests |
| `npm run typecheck` | Type check the whole project and the DOM-free simulation separately |
| `npm run build` | Type check, then build to `dist/` |
| `npm run preview` | Serve `dist/` |

Useful URL flags: `?seed=123` fixes the layout, `?run` skips the campfire, `?trial` opens the combat sandbox,
`?debug` enables the tuning panel in a production build.

Sandbox pages (with `npm run dev`): `/sandbox/fxdemo.html`, `/sandbox/hud-demo.html`, `/sandbox/camp-demo.html`,
`/sandbox/coop-demo.html`, `/sandbox/viewer.html`.

## Controls

| Action | Keyboard and mouse | Touch |
|---|---|---|
| Move | WASD or arrow keys | Left virtual stick |
| Attack | Left mouse button | Attack button |
| Dash | Space | Dash button |
| Skills 1, 2, 3 | Q, E, R | Skill buttons |
| Blood Moon ultimate | F | Ultimate button |

## Credits and license

- **Code** is released under the [MIT License](LICENSE).
- **Original art** made for this game (hero model, story panels, UI art, VFX textures, codex and portrait renders)
  and the synthesised sound effects are © the author. You may use them to run and study this repository,
  but please do not reuse them in other projects.
- **Third-party assets** keep their own licenses: KayKit, Quaternius, Kenney and Tennessippi models (CC0),
  Meshy community models (CC0, rigging and animation made with [Meshy](https://www.meshy.ai)), CC0 music from OpenGameArt,
  and the fonts Be Vietnam Pro and Shantell Sans (SIL OFL 1.1). Libraries: `qrcode-generator` (MIT), `jsqr` (Apache-2.0).
  The full list with sources is in [docs/ASSET_CREDITS.md](docs/ASSET_CREDITS.md).
- The music in the preview clip is "Metal Cinematic Trailer" by ikoliks (Pixabay Content License).
