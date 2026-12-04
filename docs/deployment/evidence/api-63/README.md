# API #63 — deployed authenticated integration, 2026-12-04

Issue: [#63](https://github.com/CusmaLinux/robinhoot/issues/63).
PR base: `0509ccf0822139c6847bcc81e50d82ce06e215b2` (merged #87).
Branch: `63-deployed-ui-origin-verification`.
The origin implementation already shipped in #84/v0.1.1/v0.1.2; this slice adds
reproducible verification and evidence, without changing API behavior.

## Deployed evidence

The maintainer explicitly authorized the bounded synthetic rehearsal in this
chat on 2026-12-04: one new account, one quiz, three rooms with one guest each,
cancel the rooms, retain the account/quiz, create no reports and delete no data.
No existing password, token, production database URL or retained recovery fixture
was read or reused. Credentials were generated in memory and were not saved.

[Authenticated result](authenticated-2026-12-04.json) passed at
`3593ca1b6d7364a849bd78d441b177092783e3a2` (v0.1.2), using the public Render API
and explicit `Origin: https://robinhoot-ui.pages.dev`. For each transport —
polling only, direct WebSocket, and polling with a verified WebSocket upgrade —
the executable checks:

| Contract | Checked behavior |
| --- | --- |
| HTTP authentication | Unauthenticated room creation returns 401; generated account registers/logs in; authenticated quiz and room creation reflect exact ACAO and credential permission |
| Authority | Allowed-Origin and absent-Origin anonymous sockets connect, but `host.bind` returns `UNAUTHORIZED` and `state.sync` returns `FORBIDDEN` |
| Lobby | Authenticated owner binds; guest joins; host receives safe roster with matching room/player and no guest credential |
| Question | Start acknowledgement and guest broadcast agree, except per-snapshot `serverNow`; phase is `question_open`, revision advances, labels are A/B/C/D, deadline duration is 20000 milliseconds, correct answers remain hidden |
| Answer | Receipt matches room/question/submission/option, has `accepted:true`, numeric acceptance time and revision |
| Restoration | New socket restores the same player and accepted answer; identical submission returns the original receipt |
| Termination | Owner cancellation acknowledges `closed` for all three rooms; no finalization or reports |

The same owned quiz was reused across the three sequential rooms. Exactly one
synthetic account and one quiz remain in the service. Guest nickname was
`OriginPlayer`; no completed report was created. No deletion was performed or
scheduled. Cancellation ends live authority; it is not a claim of immediate
in-memory record deletion. Evidence contains only counts, stages and outcomes,
not tokens, passwords, room PINs, guest credentials or player identifiers.

[Current transport result](transport-2026-12-04.json) independently passes at the
same revision: allowed preflight 204 with exact ACAO, polling 200 and raw WSS 101;
disallowed HTTP has no ACAO, polling returns 403 and direct WSS returns 400;
absent-Origin polling/WSS are admitted. This credential-free probe creates no
persistent application data. Local tests additionally cover preview and literal
`null` origins and rejected real Socket.IO clients.

These are Node HTTP and Socket.IO requests with explicit Origin, not browser
CORS enforcement or UI/device acceptance. Production Swagger remains disabled;
HTTP/OpenAPI schema and example verification remains local per task 2.1 and
#62's staging-route evidence. This one-guest contract check makes no capacity,
restart, fault-recovery, scoring-envelope or professor-product claim. #64–66
and the full pilot remain separate.

## Reproduction and safeguards

`pnpm run verify:ui-session` invokes `scripts/verify-ui-session.mjs`. Supply exact
`API_ORIGIN`, `UI_ORIGIN`, full `EXPECTED_REVISION`, and
`SYNTHETIC_DATA_TARGET` equal to the API origin. The latter is a deliberate
operator opt-in, not permission to use an arbitrary shared environment. Obtain
approval for the persistent account/quiz and transient rooms before another
shared-service run. A repeat run creates another account/quiz; there is no
implicit retry of mutations or reuse of the discarded password.

For an explicitly authorized target, use a fresh output path:

```sh
API_ORIGIN=https://robinhootatsha256.onrender.com \
UI_ORIGIN=https://robinhoot-ui.pages.dev \
EXPECTED_REVISION=3593ca1b6d7364a849bd78d441b177092783e3a2 \
SYNTHETIC_DATA_TARGET=https://robinhootatsha256.onrender.com \
node scripts/verify-ui-session.mjs /tmp/api63-session-new.json
```

Remote targets require HTTPS. Only exact localhost/127.0.0.1 targets may use
HTTP for isolated tests. Redirects are rejected. A wrong readiness revision
stops before registration. Output uses exclusive creation and owner-only file
permissions; an existing file aborts before any network request. Failure records
only the current stage, never raw assertion/transport errors or response bodies.
Failure may leave partial synthetic data; inspect the stage and service before
authorized follow-up. Best-effort cancellation requires a connected bound host;
otherwise normal room expiry applies. Sockets close in final cleanup. This tool
never deletes accounts/quizzes, finishes a game, or connects directly to a DB.
Do not pass credentials on the command line or save them in evidence.

## Local verification

The new e2e invokes the exact deployable executable against the real Nest API,
real Socket.IO transports and transaction-isolated persistence. It passed first
as an observed red test (missing executable output), then green after adding the
workflow. The safety test first failed with the executable absent, then passed
with explicit target validation. Four safety checks cover target opt-in, remote
HTTPS, revision mismatch before registration with response redaction, and
preservation of an existing evidence file.

Verification uses only disposable PostgreSQL 16 container
`robinhoot-api63-origin-verification`, DB `robinhoot_origin_test`, bound to
`127.0.0.1:55465`, with test-only credentials. Migrations pass. The existing
port-5432 service, retained Neon recovery project and private backup/fixture files
remain untouched. The new container was stopped after verification, with its
isolated data retained. The older `robinhoot-api63-test` container was briefly started
for inventory then stopped without running migrations or tests against it.

- Full e2e suite: **154 passed** (including the executable's three transports);
  all **17 origin cases** pass again after simplifying environment cleanup.
- Rehearsal safety tests: **4 passed**; registered in CI's unit-test job.
- Build, test TypeScript check, changed TypeScript ESLint, formatting and strict
  pilot specification validation pass. Script files follow the existing MJS
  helper pattern and are outside this repository's typed ESLint project; an
  attempted direct ESLint invocation reported that configuration limitation.

- Unit suite: **256 passed**; integration suite: **181 passed**.
- [Sanitized local verification](local-2026-12-04.json) pins the executable hash.
- Fallow **3.53.0** against the actual PR base passes with measured Node V8
  coverage: zero introduced findings, one inherited OpenSpec dev-dependency
  finding. Without coverage, it reports three estimated-coverage complexity
  warnings in the executable; these are not runtime errors. No suppression,
  threshold or analyzer configuration was added. CI's advisory audit does not
  receive this local coverage and may report those warnings.

Task 2.1 retains its existing HTTP/OpenAPI and broader format contract tests.
Task **2.2 is now complete** with local and deployed evidence. No runtime source,
domain port, dependency binding, provider configuration, deployment or release
changed. Do not archive `prepare-professor-pilot` from this slice.

---

The record below is historical preparation from 2026-12-02. Its pending gates
and publication statements describe that checkpoint; the current evidence above
supersedes them for #63. #62 is complete through #87 and the predecessor is
synced/archived as recorded in [#62 evidence](../api-62/README.md).

# Historical API #63 — local correction and deployed baseline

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
