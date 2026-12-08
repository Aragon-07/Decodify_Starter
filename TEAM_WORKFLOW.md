# Team Workflow & Collaboration Guide

## 1. Quick Setup

1. Verify Node.js (`>= 22.12`):
   ```bash
   node -v
   ```
2. Install dependencies (`npm.cmd` on Windows PowerShell if scripts are blocked):
   ```bash
   npm install
   ```
3. Start the dev server:
   ```bash
   npm run dev
   ```
4. Run the full verification suite before every commit/push:
   ```bash
   npm run check
   ```

---

## 2. Branching Rule

- **Never push directly to `main`.**
- Create a dedicated feature branch from `main`:
  - `feat/levels`
  - `feat/entities`
  - `feat/ai`
  - `fix/bugs`
- Open a **Pull Request** into `main` once `npm run check` exits with code `0`.

---

## 3. Task & File Ownership Table

Assign each member a track and owned files to avoid merge conflicts on shared files (`src/scenes/GameScene.ts`, `src/levels/worlds.ts`, `src/content/index.ts`):

| Member Name | Assigned Track / Task | Branch Name | Owned Files |
| ----------- | --------------------- | ----------- | ----------- |
| _TBD_       | Levels & Map Design   | `feat/levels` | `src/levels/world1/*.json`, `src/levels/worlds.ts` |
| _TBD_       | Custom Entities & Mechanics | `feat/entities` | `src/entities/**`, `src/content/index.ts` |
| _TBD_       | AI Dynamic Content    | `feat/ai`   | `src/ai/**`, AI integration hooks |
| _TBD_       | Polish & Bug Fixes    | `fix/bugs`  | `src/scenes/**`, `tests/unit/**` |

---

## 4. Hackathon Hard Rules Checklist

- [ ] Keep the name **Decodify** unchanged in `index.html`, `package.json`, `README.md`, and `TitleScene`.
- [ ] **Never** remove or break the `U` judge shortcut (`SaveManager.unlockAll`) in `src/scenes/LevelSelectScene.ts`.
- [ ] **Never** commit `.env.local`, `node_modules`, or hardcode API keys/secrets in `src/`.
- [ ] Keep offline fallbacks working for every `src/ai/client.ts` call (`ask`, `askJson`, `askLines`).
- [ ] Run `npm run check` (or `npm.cmd run check`) and confirm exit code `0` before every push.

---

## 5. New Level JSON Skeleton (`src/levels/world1/`)

Copy this into `src/levels/world1/1-3.json` (keep all `map` rows the exact same length) and register it in `src/levels/worlds.ts`:

```json
{
  "id": "1-3",
  "world": 1,
  "name": "New Level",
  "theme": "dusk",
  "playerStart": { "x": 2, "y": 10 },
  "legend": {
    "#": "solid",
    "=": "oneway",
    "^": "spike",
    "S": "spring"
  },
  "map": [
    "................................................",
    "................................................",
    "................................................",
    "................................................",
    "....................=====.......................",
    "................................................",
    "................................................",
    "................................................",
    "................................................",
    "................................................",
    "................................................",
    "#########.......########........################",
    "#########.......########........################"
  ],
  "objects": [
    { "type": "goal", "x": 44, "y": 10 },
    { "type": "coin", "x": 8, "y": 10 },
    { "type": "enemy.walker", "x": 20, "y": 10 }
  ],
  "hint": "Optional one-line tip shown when the level starts."
}
```
