# Decodify: Decode December Online Preliminary Starter

Decodify is a 2D Phaser 3 + TypeScript platformer starter kit for the **Decode December: Online Preliminary Hackathon** (5 hours, top 50 teams qualify for the Onsite Final).

Two levels, three lives, coins, stompable enemies, springs, moving platforms, NPCs with dialogue, a level validator, and a live physics tuning panel already work out of the box. Every feature is either JSON data or a small module you can extend.

## Prerequisites and quickstart

Install **Node 22.12+ LTS** before the hackathon starts (`node -v` to verify).

```bash
npm install
npm run dev
```

On Windows PowerShell, if `npm` fails with a script execution policy error, run `npm.cmd` (or use Command Prompt or Git Bash). Open the printed URL, press Enter twice, and play.

## Keep the name

The game must remain named **Decodify** across the title screen, browser tab (`index.html`), this README heading, and `package.json`. Change the levels, hero, story, mechanics, art, and audio, but keep the name so judging compares every team against the same baseline.

## Controls

| Action | Keys |
| :--- | :--- |
| Move | `A` / `D` or `←` / `→` |
| Jump | `Space`, `W`, `Z`, or `↑` |
| Drop through one-way platform | `S` or `↓` |
| Phase Dash | `Shift` or `X` |
| Board / exit vehicle | `E` (or touch parked car) |
| Fire Star Blaster (when equipped) | `F`, `J`, `C`, `Enter`, or Mouse Click |
| Ask AI tactical hint | `H` |
| Mute / unmute audio & SFX | `M` |
| Pause | `Esc` or `P` |
| Restart level | `R` |
| Quick-play level (Level Select) | `1`–`9` |
| Unlock all levels (Level Select) | `U` |
| Live physics tuning panel | `` ` `` / `~` (backtick) |
| Erase saved progress | `R` twice (or button) on Title screen |

Touch devices get on-screen controls automatically. All sound effects and Level 3 music are synthesized at runtime using the Web Audio API (no external audio files required).

## What We Built

### Levels & Visual Themes

| Level | Name | Theme | Highlights |
| :--- | :--- | :--- | :--- |
| **1-1** | First Steps | `meadow` | Intro platforming, coin jump arcs, patrolling walkers, springs, and spike hazards |
| **1-2** | The Toolkit | `dusk` | Keeper NPC dialogue, moving platforms, one-way ledges, and chained spring arcs |
| **1-3** | Neon Overpass | `neon` | Custom cyber-twilight parallax skyline, roadside NPC **Chacha**, and the drivable **Gulistan er Roadstar** |
| **1-4** | Eclipse Sanctum | `eclipse` | 4-guard sanctum barrier, **Star Blaster** weapon pickup, **Eclipse Warden** boss arena, and **Lumina Shards** |

### Custom Mechanics & Entities

- **Phase Dash (`src/utils/dash.ts`, `src/entities/Player.ts`)**: Press `Shift` or `X` for a gravity-suspended horizontal burst with neon cyan afterimages, 1 mid-air charge refreshed on landing, and a live `DASH` HUD bar.
- **Drivable Cyber-Car — *Gulistan er Roadstar* (`src/entities/VehicleCar.ts`, `src/utils/vehicle.ts`)**: Touch to board (or press `E` to exit/re-board). Features rotating spoked wheels, a live HUD `SPEED` bar with a minimum-speed threshold for jumping and plowing head-on through enemies, billowing underside smoke, high-speed 360° flip jumps, and quirky Level 3 chiptune music + cartoon SFX.
- **Final Boss & Combat (`src/entities/enemies/EclipseWarden.ts`, `Sentinel.ts`, `WeaponPickup.ts`, `PlayerBullet.ts`, `BossProjectile.ts`, `LuminaShard.ts`)**: Defeat the 4 sanctum guards in `1-4` to unseal the **Star Blaster**, then battle the multi-phase **Eclipse Warden** (tracked on a HUD boss health bar) and collect the **Lumina Shards**.
- **Physics, Collision & UX Fixes (`src/utils/physics.ts`, `src/systems/GameState.ts`, `src/systems/SaveManager.ts`)**: Smooth moving-platform rider carry, previous-frame stomp detection, left world boundary clamping, one-way platform drop-through (`S`/`↓`), score rollback on death/restart (`levelStartScore`), persistent `CLEARED ✓` completion tracking, hitstop + camera shake + particle bursts, and full arrow-key + `1`–`9` menu navigation.

### AI Integration (Track E) & Offline Fallback

- **Self-Adapting AI Service (`src/ai/gameAi.ts`)**: Reads the active level's map, legend, objects (enemies, springs, spikes, moving platforms, `vehicle.car`, `boss.anchor`, `weapon.blaster`, `story.shard`), and live telemetry (`deathsOnLevel`, coins, active abilities).
- **Dynamic NPC Dialogue & Tactical Hints**: Seeds NPCs immediately with offline lines, then asynchronously swaps in live lines via `Npc.setLines()`. Press `H` anytime for a tactical hint (`<= 140` chars), or receive an automatic hint after 2+ hits/deaths on the same level.
- **Guaranteed Offline Fallback & Status Pill**: The HUD displays `AI: LIVE · [H] Hint` when connected to an OpenAI-compatible `/v1` endpoint (configured via `.env.local`, zero hardcoded keys) and automatically falls back to `AI: OFFLINE · [H] Hint` with deterministic, level-tailored NPC dialogue and coaching tips whenever no LLM server is running or a request fails/times out.

### Asset & Audio Credits

- **Visuals**: 100% procedural Phaser 3 Canvas textures and parallax backgrounds (`src/core/textures.ts`, `src/core/background.ts`) — tiles, hero/enemy spritesheets, neon cyber-overpass skyline, Gulistan er Roadstar car & wheels, smoke particles, boss/sentinel sprites, and Star Blaster projectiles.
- **Audio**: 100% pure Web Audio API synthesizer (`src/systems/SoundManager.ts`) — retro SFX (`jump`, `land`, `dash`, `coin`, `stomp`, `spring`, `hurt`, `goal`, `carBoard`, `carJump`, `carLand`, `carFlip`, `weaponPickup`, `laserFire`, `bossDefeat`, `gemCollect`) and Level 3's dynamic chiptune loop, with `M` mute persistence.

## Hackathon rules and judging

- **Time and cutoff:** 5 hours. The top 50 teams qualify for the Onsite Final.
- **AI coding assistants:** Cursor, Copilot, Claude, Codex, and similar tools are allowed. Test and understand every change you submit.
- **Originality rule:** Copying tutorial examples from [docs/CHALLENGES.md](docs/CHALLENGES.md) (`Bouncer`, `Gem`, `npc.keeper`) unchanged only meets the minimum `R3`/`R4` baseline. High Creativity scores require original mechanics, enemies, level design, or visual identity.
- **Deliverables:** Your GitHub repository (or project folder), a **2 to 5 minute demo or explanatory video** showing your changes and gameplay, and a short change summary in your README (plus offline AI proof if you implement the AI track; a live URL is optional).

### Scoring rubric (100% Base + Up to 15% Bonus)

| Criterion | Weight | What judges look for |
| :--- | :---: | :--- |
| Gameplay and Fun | 30% | Playable, readable, fair progression, enjoyable for a first-time player |
| Technical Execution | 25% | Clean data-driven code, zero console errors, passes `npm run check` |
| Creativity and Identity | 25% | Original mechanics, enemies, level ideas, art, or theme |
| Craft and Polish | 20% | Controls, visual readability, juice, feedback, audio |
| AI Integration (Optional Bonus) | Up to +15% | Runtime AI feature (dialogue, levels, cast) with graceful offline fallback |

A strong non-AI game competes at full 100% weight. If you add AI, the game must still boot and finish with the AI gateway switched off.

## What is in the box

- **1-1 "First Steps"**, **1-2 "The Toolkit"**, **1-3 "Neon Overpass"**, and **1-4 "Eclipse Sanctum"**, plus `_template.json` for new levels.
- **Procedural canvas art** in `src/core/textures.ts`, plus ready-to-load PNG examples in `public/assets/`.
- **Live tuning panel** (`~`) to adjust gravity, jump height, and acceleration during play.
- **Level validator** (`npm run validate`) checking ragged maps, unknown legend characters, spawns inside walls, and missing goals.
- **Unit and E2E tests** via Vitest and Playwright (`tests/`).
- **Optional AI seam** in `src/ai/client.ts` (`ask`, `askJson`, `askLines`, `25 s` timeout) wired through Vite's `/llm` dev proxy for FreeLLMAPI or any OpenAI-compatible `/v1` endpoint. Read [docs/AI.md](docs/AI.md) before using it.

## Project map

```text
src/
  main.ts                 Phaser config + scene list
  types.ts                shared, Phaser-free data types
  ai/client.ts            optional OpenAI-compatible client (unused by default)
  config/                 game size, depth, physics tuning, themes
  core/                   event bus, entity registry, procedural art, animations
  content/                hero spec + custom entity registrations
  data/legend.ts          map character -> tile kind rules
  entities/               Player, Enemy, Walker, Coin, Npc, Goal, MovingPlatform
  levels/                 worlds.ts + world1/*.json
  scenes/                 Boot, Title, LevelSelect, Game, HUD, Pause, Result
  systems/                input, save, run state, level builder
  ui/                     Button, TuningPanel, TouchControls
  utils/                  math, level validation
public/
  assets/                 custom character PNGs
  audio/                  optional sound files (Challenge 11)
scripts/
  validate-levels.ts      level JSON validator
  verify-submission.ts    one-command pre-submission check (npm run check)
docs/                     CHALLENGES.md, CHARACTERS.md, AI.md, EXTENDING.md, LEVEL_FORMAT.md, TUNING.md, ASSETS.md, Decodify_Problem_Statement.pdf
```

## Common tasks

| I want to... | Do this |
| :--- | :--- |
| Draw a character | Put art in `public/assets/`, load in `PreloadScene`, point a texture key at it |
| Change the hero's look | Draw a 256x32 sheet and point `PLAYER_SPEC.texture` at it |
| Change how the hero moves | Subclass `Player` and return it from `createPlayer` |
| Add an NPC | Add `"type": "npc.keeper"` in level JSON, or register a type in `src/content/index.ts` |
| Add an enemy | Copy `Walker`, change `tick()`, register in `src/content/index.ts` |
| Add a level | Copy `_template.json`, import and add it in `src/levels/worlds.ts` |
| Change physics feel | Press `~` and tune live, then copy values into `src/config/physics.ts` |
| Add sound | Follow [CHALLENGES.md](docs/CHALLENGES.md#challenge-11--give-it-a-voice) |
| Add runtime AI (Bonus) | Follow [docs/AI.md](docs/AI.md) |

## Scripts and submission check

Run `npm run check` before submitting. It verifies that the `Decodify` name is intact, checks `src/` for hardcoded API keys, and runs `validate`, `typecheck`, `test`, and `build`.

| Command | What it does |
| :--- | :--- |
| `npm run dev` | Start Vite dev server with hot reload |
| `npm run check` | Run Decodify identity check, secret scan, `validate`, `typecheck`, `test`, and `build` |
| `npm run build` | Type-check and build static files into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm test` | Run Vitest unit tests |
| `npm run test:e2e` | Run Playwright smoke test (`npx playwright install chromium` once) |
| `npm run validate` | Validate every level JSON |
| `npm run format` | Run Prettier across the project |

## Deploying (optional)

`vite.config.ts` sets `base: './'`, so `dist/` works on Vercel, Netlify, or GitHub Pages. Never commit `.env.local` or put real provider keys in `VITE_` variables.

## Note for organizers and judges

Read [docs/Decodify_Problem_Statement.pdf](docs/Decodify_Problem_Statement.pdf) and [docs/CHALLENGES.md](docs/CHALLENGES.md) before kickoff. On Level Select, press **`U`** to unlock every level in a team's build immediately so you can reach custom levels in seconds.
