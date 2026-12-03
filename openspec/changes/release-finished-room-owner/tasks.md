# Tasks

## 1. Durable reservation boundary
- [x] 1.1 Release finished-room reservation in the store; verify the existing failing finish/create regression becomes green.
- [x] 1.2 Verify pending, failed and lost-response persistence still block creation, concurrent creation admits one room, and finish retries preserve the original report.

## 2. Retained room identity
- [x] 2.1 Preserve retained creation retries and conflicting quiz rejection through independent receipts; verify adapter regressions including multiple retained finished rooms.
- [x] 2.2 Guard old mutation/removal from changing newer reservations and PINs; verify adapter and fixed ten-minute lifecycle regressions including stale callbacks and no extension on reads/reconnects.
- [x] 2.3 Verify real HTTP/Socket.IO creation after finish, old guest restoration/results, durable owned history and new room isolation using a dedicated test database; document the API/UI handoff.

## 3. Integration verification
- [x] 3.1 Run relevant unit, integration, e2e, build, formatting and lint checks; validate OpenSpec and review architecture/dependency boundaries.

## Workflow follow-up
- Obtain explicit approval before each signed commit, then push and create a new focused PR; do not modify PR #84, merge or deploy.
- UI repository: discard only confirmed finished hosting context and create with a fresh requestId and socket; preserve old guest results.
