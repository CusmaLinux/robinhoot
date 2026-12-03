# Local verification — 2026-12-03

## Results
- Unit: 27 suites, 256 tests passed (`pnpm exec jest --runInBand`).
- Integration: 7 suites, 181 tests passed, including PostgreSQL report persistence and HTTP creation.
- E2E: 3 suites, 153 tests passed, including real HTTP/Socket.IO old/new room isolation and results expiry.
- `pnpm run build`: passed.
- `pnpm exec eslint 'src/**/*.ts' 'test/**/*.ts'`: zero errors; two existing no-unsafe-argument warnings in jwt-auth.guard.spec.ts and roles.guard.spec.ts. The final additional finish-retention test also passed targeted ESLint.
- Prettier checks for every changed TypeScript file, `git diff --check`, and strict OpenSpec validation: passed.

Database suites used only the newly created and migrated `robinhoot_finished_owner_test` database and a test-only JWT secret. No production database or shared service restart was used. Run them with explicit test DB/JWT settings and local credential loading:

```bash
DB_NAME=robinhoot_finished_owner_test JWT_SECRET=finished-owner-test-only pnpm exec node -r dotenv/config node_modules/jest/bin/jest.js --config test/jest-integration.json --runInBand
DB_NAME=robinhoot_finished_owner_test JWT_SECRET=finished-owner-test-only pnpm exec node -r dotenv/config node_modules/jest/bin/jest.js --config test/jest-e2e.json --runInBand
```

The first unit attempt lacked local socket permission; rerunning with local network access passed. The first integration attempt omitted credential preloading for the standalone report repository suite; preloading dotenv resolved it. Neither required a code or provider change.

## Regression evidence
The pre-existing finish/create regression failed with OWNER_HAS_ACTIVE_ROOM before the implementation. Next, retained creation recovery failed against the initial release-only implementation; independent receipts made it pass. Old finished-room mutation then incorrectly allowed a third room; room-identity owner guards fixed that failure. Further tests cover pending/failing/unconfirmed saves, concurrent new creation, multiple retained rooms, unchanged finish retries, fixed retention starting at confirmed success, stale callbacks and durable owned history after expiry.

## Architecture and review
Only InMemoryRoomStore production code changed. It adds no imports, port changes, endpoints, schema, providers or dependencies. FinishGameService saveOnce ordering and accepted command/revision checks, guest credentials and lifecycle deadline logic remain intact. Room/PIN identity and receipt cleanup were reviewed against old/new room operations. The separate UI handoff is documented in docs/contracts/room-creation.md and docs/contracts/game-finalization.md.

Signed commit, push and new PR remain pending explicit commit approval. PR #84 is already merged and untouched; merging, deployment and UI work are outside this correction.
