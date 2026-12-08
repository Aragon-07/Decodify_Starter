---
name: verify-build
description: Run the full Decodify validation, typecheck, test, and submission check suite and confirm exit code 0.
---

# Verify Build

Run the following commands in the workspace root (`npm.cmd` if PowerShell blocks `npm`) and confirm each exits with code `0`:

1. `npm.cmd run validate` (or `npm run validate`) — validates all level JSON files.
2. `npm.cmd run typecheck` (or `npm run typecheck`) — runs `tsc --noEmit`.
3. `npm.cmd run test` (or `npm run test`) — runs the Vitest unit test suite.
4. `npm.cmd run check` (or `npm run check`) — runs `scripts/verify-submission.ts` (which also runs validate, typecheck, test, and production build).
