---
trigger: always_on
---

# Hackathon Guardrails

Enforce these hard rules on every task:

- **NEVER** rename "Decodify" in `index.html`, `package.json`, `README.md`, or the Title scene.
- **NEVER** remove or break the `U` judge shortcut (`SaveManager.unlockAll`) in `src/scenes/LevelSelectScene.ts`.
- **NEVER** hardcode API keys or secrets anywhere in `src/` or commit `.env.local` / `node_modules`.
- Every AI call using `src/ai/client.ts` (`ask`, `askJson`, `askLines`) **MUST** catch errors/timeouts and fall back to static local data so gameplay never hangs or crashes offline.
- **Do NOT** copy `Bouncer` or `Gem` unchanged from `docs/CHALLENGES.md`; build original mechanics.
- After editing levels or TypeScript files, keep `npm run validate`, `npm run typecheck`, `npm run test`, and `npm run check` passing.
