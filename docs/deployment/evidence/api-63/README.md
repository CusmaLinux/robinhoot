# API #63 — local correction and deployed baseline

Date: **2026-12-02 America/Bogota** (probe recorded at 2026-12-03T03:56:34Z).
Issue: [#63](https://github.com/CusmaLinux/robinhoot/issues/63).
Branch: `codex/api-63-origin-integration`, based on remote main
`6c73782ef6bb08ca93f469c6452e9d0226cdc643` after fetch.
No commit, push, PR, release, provider update or deployment has been performed.

## Existing local work

Initial checkout: `62-api-deployment-readiness`, HEAD
`af88c0eaf6271ad94a0ed51ba2e6540428d4bcb7`. Its tracked tree matched the refreshed
main; this task did not incorporate a different #62 implementation.
Four local CORS files existed **before this task**:

- `src/main.ts`: shared `corsOptions()` integration; preserved unchanged.
- `src/room/infrastructure/adapters/in/lobby.gateway.ts`: shared CORS integration;
  extended with live handshake admission.
- `src/cors.config.ts`: shared comma-separated allowlist and development defaults;
  extended with configuration validation and `liveOriginOptions()`.
- `src/cors.config.spec.ts`: polling CORS tests; preserved byte-for-byte.

That groundwork is pre-existing work, not attributed to this task. It remains
part of the proposed integration diff because #63 builds on it. Exact initial
tracked patch, original untracked files, status and HEAD were saved under
`/tmp/robinhoot-api63-before/` before edits. [Local record](local-verification.json)
contains their hashes. No local changes were reset, discarded or cleaned. The
separate UI checkout was not modified. No unrelated services were restarted.

## TDD and local verification

Observed red/green cycle: a real disallowed polling handshake returned 200 instead
of 403. Adding Engine.IO admission made it pass with code 4 / `Origin not allowed`.
Production-without-origin then failed its expected throw test; validation fixed
it. Invalid explicit-origin tests likewise failed before exact-origin validation
was added. Direct upgrades, allowed transports, missing-Origin authorization and
HTTP/live workflows were verified incrementally. Test harness fixes configured
CORS before Nest initialization and used the existing cancellation command UUID
and per-snapshot serverNow semantics; these were not production failures.

Verified results:

| Check | Actual result |
| --- | --- |
| `pnpm exec jest --runInBand` | 250 passed |
| Integration config, `--runInBand` | 181 passed |
| E2E config, `--runInBand` | 152 passed |
| Focused origin + existing image gameplay after client-helper extraction | 17 passed; 135 intentionally filtered |
| `pnpm run build` | passed |
| `pnpm exec tsc --noEmit -p test/tsconfig.json` | passed |
| Read-only ESLint on changed TypeScript and pre-existing CORS tests | no errors/warnings |
| Prettier on changed TypeScript/script and pre-existing CORS tests | passed |
| `pnpm exec openspec validate prepare-professor-pilot --strict` | passed |
| Fallow audit against `origin/main` | pass; zero introduced findings |
| Whitespace and links in changed documentation | passed |

Database-backed suites used only a newly created, isolated PostgreSQL 17 container
`robinhoot-api63-test`, database `robinhoot_api63_test`, loopback port 55463,
explicit test credentials and test-only JWT secret. Its migrations succeeded.
Tests used transaction rollback and application shutdown. The temporary container
was stopped after verification; its isolated data remains available for inspection. The pre-existing
`postgres_db` on port 5432 was not modified. No production connection was used.
No load, shared-service recovery, forced expiry or PIN-collision rehearsal ran.

The new 16-case E2E suite tests the exact production UI Origin in a local deployment,
HTTP preflight, blocked previews/null, allowed and rejected polling, rejected
Socket.IO clients, no-Origin authorization, and three complete HTTP/live flows:
polling-only, direct WebSocket, and polling with a confirmed WebSocket upgrade.
Each flow verifies register/login, owned quiz/room creation, host binding, roster,
question labels/timing/broadcast, acceptance receipt, credential restoration and
identical receipt replay. Unit transport tests additionally verify raw upgrade
status and configuration failures. Existing mixed-format, report and revocation
behavior is covered by the full retained suites.

Audit initially detected a duplicate test connection helper and a complexity
increase; sharing the connection helper and passing Nest CORS options directly
resolved these without suppressions or threshold changes. Fallow architecture
boundaries/rule packs remain unconfigured, so zero policy violations is not proof
of architecture enforcement. Manual review: origin policy stays in inbound
transport/composition code; domain/application ports and Symbol DI are unchanged.

## Historical deployed baseline — failed before #84

[Raw credential-free probe](deployed-before.json) records:

- `/health/ready`: 200, `Cache-Control: no-store`, revision `6c73782…`.
- Exact UI Origin: HTTP 200, preflight 204, polling 200; all lack ACAO.
- Disallowed Origin: polling still 200 and direct WebSocket upgrade still 101.
- Missing Origin: polling 200 and upgrade 101.
- `transportPolicyPass: false`; probe exited 1 for that expected baseline failure.

This is Node HTTP with explicit Origin and raw HTTPS upgrade evidence. Upgraded
sockets were closed immediately. It is **not** browser CORS enforcement, a
Socket.IO namespace login, event authorization, or a successful live rehearsal.
No account, quiz or room was created in Render and no JWT/session ID was retained.
No deployed image digest, cold-start classification or capacity is certified.

## Acceptance gates

Task 2.1 has local documentation/contract-test evidence. Task 2.2 and issue #63
remain pending deployed verification. Before release, configure exactly
`CORS_ORIGIN=https://robinhoot-ui.pages.dev`; production now fails startup when
configuration is absent/invalid. Provider configuration, signed commit, release
and deployment each follow their applicable authorization requirements.

After an approved release, rerun `pnpm run verify:ui-origin -- /tmp/api63-after.json`
and verify readiness names that release. Then rehearse authenticated HTTP/room/live
operations in an explicitly authorized dedicated test environment. No shared
data mutations are authorized by this read-only baseline. A passing origin probe
alone does not complete acceptance. Keep #62 operational/retention/recovery and
predecessor-archival gates open; #64–66 and the full pilot remain separate.
The combined predecessor is implemented but still active, not archived.
Do not archive `prepare-professor-pilot` from this slice.

[Contract and configuration](../../../contracts/separate-ui-origins.md) provide the
UI handoff. UI-17 remains pending publication and a real browser host/two-guest
rehearsal in the separate repository; no product readiness is claimed.

## Deployment reconciliation — 2026-12-04

The origin policy is merged in [#84](https://github.com/CusmaLinux/robinhoot/pull/84)
and included in v0.1.1/v0.1.2. The earlier failed probe remains historical.
[The current #62 transport evidence](../api-62/transport-2026-12-04.json)
passes at revision `3593ca1b6d7364a849bd78d441b177092783e3a2`: exact UI
HTTP/preflight access, accepted polling/WSS, rejected disallowed live handshakes
and permitted absent-Origin clients. This does not complete authenticated
deployed integration under task 2.2. The predecessor is now synced and archived;
the full pilot and authenticated deployed integration remain open. No provider setting
was changed for this probe. Earlier publication/deployment status statements
describe the original 2026-12-02 work only.
