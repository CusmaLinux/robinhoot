# Issue #62 deployment and operations evidence — 2026-12-04

Base: `aaaae8698242cc66344ea4aafb962e9013335015`, merged [PR #86](https://github.com/CusmaLinux/robinhoot/pull/86).
Its [CI run](https://github.com/CusmaLinux/robinhoot/actions/runs/47380156055)
completed successfully, including integration, e2e, container and Fallow jobs.
This record distinguishes configured behavior, local verification and public
read-only observations. No provider configuration, release or deployment was
changed for this work.

## Agreed deployment and demand

- API: one Nest process on Render Free, `https://robinhootatsha256.onrender.com`.
  The image runs migrations before `exec node dist/main.js`; no cluster workers
  or shared live-state adapter exist. The maintainer confirmed on 2026-12-04
  that this API runs as one Render Free service instance. This is maintainer
  attestation of provider configuration, not a measurement from the public probe.
- Database: persistent Neon Free, authenticated PostgreSQL over public,
  certificate-verified TLS. This is the selected replacement for the original
  private-network assumption, not evidence of private network isolation.
- Production UI origin: exactly `https://robinhoot-ui.pages.dev`.
  Local UI: `http://localhost:5173`, for local configuration only. The deployed
  allowlist probe confirms production UI access; it does not enumerate every
  configured value or authorize adding development origins to production.
- Intended simultaneous demand: **one classroom with 30 players**, confirmed in
  the 2026-12-03 pilot decision. Three classrooms were a provisional planning
  hypothesis. No 30-player or multi-room capacity measurement is claimed here.
- Reports and embedded player nicknames remain throughout the pilot. At its end,
  the maintainer arranges manual deletion of identified test reports/nicknames.
  No automatic expiry or present deletion is authorized. Saved quizzes/accounts
  are outside that cleanup. Backup-copy retention and a reviewed cleanup
  procedure remain operational follow-up; see [retention](../../../deployment.md#agreed-pilot-retention--2026-12-03).

## Predecessor acceptance and specification boundary

[PR #81](https://github.com/CusmaLinux/robinhoot/pull/81) implements True/False;
[PR #82](https://github.com/CusmaLinux/robinhoot/pull/82) implements image metadata
and is merged at `703d1d16b9eb07d4adfa5a6c01c148a77a7aabbb`.
The ten checked tasks and their detailed acceptance record were reviewed before
syncing all three added requirements into
[quiz-question-formats](../../../../openspec/specs/quiz-question-formats/spec.md).
The complete change is archived at
[2026-12-04-add-question-media-and-true-false](../../../../openspec/changes/archive/2026-12-04-add-question-media-and-true-false/tasks.md).

The resulting specification composes with the existing authoring, live-gameplay,
progression and results specs. It preserves four-choice multiple choice,
two fixed True/False choices, immutable snapshots, common deadlines/scoring and
owner-only history. Images are validated references; the API never fetches them.
Legacy version-1 reports remain readable, and truth/media snapshots use version 2.
The pilot adds workload and availability verification; it does not replace these
contracts or claim UI implementation acceptance.

## Public observations

[Transport probe](transport-2026-12-04.json) passed with revision
`3593ca1b6d7364a849bd78d441b177092783e3a2`, the v0.1.2 release revision.
Readiness returned 200 with `Cache-Control: no-store`. Exact UI preflight returned
204 with matching ACAO and credential permission; polling returned 200 and raw
WSS upgrade returned 101. A disallowed origin received no ACAO, polling 403 and
upgrade 400. Absent-Origin clients received polling 200 and upgrade 101.
These credential-free requests create no accounts, quizzes, reports or rooms;
transient transport sessions expire and upgraded sockets are closed immediately.
They do not prove authenticated game interaction, browser behavior, capacity,
provider instance count or database network topology.

The old [#63 baseline](../api-63/deployed-before.json) remains historical evidence
of the earlier failure. It no longer describes the deployed transport policy.
The maintainer's successful Cloudflare UI/Render API acceptance is supporting
external evidence, not an instrumented API workload or hosted staging rehearsal.

[Public route checks](routes-2026-12-04.json) also confirm `/quizzes` returns
401 without authentication, `/api` and `/api-json` return 404 in production, and
`/` is JSON 404 rather than a hosted frontend. No credentials were sent.

## Local verification and operational signals

[Compiled-process checks](local-process-2026-12-04.json) use only disposable
`robinhoot_api62_test`, PostgreSQL 16 at loopback port 55464. They run compiled
migrations twice successfully, start the compiled API with `NODE_ENV=staging`,
verify readiness/revision, `/api` and `/api-json` (200), protected `/quizzes`
(401), and `/` (JSON 404, no frontend application). Terminating that process makes
readiness unreachable. Pointing only the migration subprocess at a closed local
port exits 1 with a generic failure message and no injected credential sentinel.
No production database URL or retained recovery fixture is used.

The integration readiness test separately destroys its database pool and
verifies exactly `503 {"status":"unavailable"}` without driver details. Existing
unit tests verify certificate validation and malformed secret configuration
redaction; deployment-helper tests verify bounded failure reporting without
secret hook URLs/provider bodies and reject readiness for the wrong revision.
The database provider logs only `Idle PostgreSQL connection failed` on idle pool
errors. Migration logs identify migration names/status, suppressing raw errors.
Process exit plus failed/absent readiness is the minimal process-failure signal.
None of these are a monitoring service, alert delivery or a forced Render/Neon
outage rehearsal. Detailed room/join/disconnect counters and application event
telemetry in the broader pilot design remain follow-up, not an implemented claim.

Verification on the recorded base: 256 unit tests, 181 integration tests and
153 e2e tests pass; build and deployment/recovery safety helpers pass. The
database-backed suites use only the dedicated local database above. Unit live
transport checks required permission to bind loopback ports; the initial
restricted run failed with EPERM and the permitted rerun passed. An initial
`pnpm run test -- --runInBand` invocation matched no tests; the corrected
`pnpm exec jest --runInBand` is the passing run.

## Task disposition and remaining gates

- **1.1 complete:** predecessor reviewed, synced and archived; hosting, origins,
  one-classroom demand and retention decisions recorded.
- **1.2 complete:** the maintainer confirmed the API runs as one Render Free
  instance. Configuration and compiled startup use one Nest process; existing
  build/migration, isolated local staging Swagger/REST, public HTTPS/WSS/origin
  and frontend-absence checks provide the verification evidence. Neon uses the
  agreed authenticated, certificate-verified public TLS connection. The task
  does not require a second hosted staging service. Local staging and public
  observations retain their distinct scope; no hosted staging run is claimed.
  Authenticated deployed game acceptance remains under #63.
- **1.3 complete:** existing minimal readiness and credential-free failure signals
  verified with isolated process/database failures; startup/rollback guidance is
  in [operator notes](../../../deployment.md#operator-startup-and-failure-triage).
  No production fault injection or rollback was performed.
- **1.4 previously complete:** [recovery rehearsal](../../recovery-rehearsal.md)
  and [sanitized results](recovery-2026-12-04.json). Private backups/credentials and
  the retained recovery project remain untouched.

Task 2.2 retains its authenticated deployed acceptance gate under #63 despite the
passing public transport probe. Tasks 2.3–3.4 and #64–66 remain separate.
The full pilot change and #63–66 remain incomplete. Tasks 1.1–1.4 now have
evidence for issue #62 review; this edit does not close the issue. #21/#40's earlier
Docker Hub/every-main-push assumptions are superseded by the selected GHCR,
versioned-release workflow; their broader checklists are not closed here.

## Documentation and audit checks

Strict validation passes for all 14 current main specifications/active changes,
and the new predecessor archive has all ten tasks complete. The bulk historical
archive check reports one inherited failure: the 2026-06-24 RBAC archive still has
14 unchecked tasks, also present in the PR base. It was not changed here.
Local documentation links, JSON formatting and whitespace checks pass.
Fallow 3.53.0 (CI version) passes against the actual PR base
`aaaae8698242cc66344ea4aafb962e9013335015` with zero introduced findings. This PR
changes documentation/specifications/evidence only, with no runtime source diff.
The disposable local test container was stopped after verification; the existing
port-5432 service and retained Neon recovery project/backups were untouched.

## Maintainer confirmation and scope correction — 2026-12-04

The maintainer explicitly confirmed in this chat that the supplied API URL runs
as one Render Free service instance. Together with the existing verification,
this closes task 1.2. The initial review unnecessarily required a separate hosted
staging service and carried #63's authenticated deployed rehearsal into #62. Those
interpretations are corrected here; no new test or deployment is claimed. The
selected Neon TLS design was already agreed and is not a remaining defect.
PR #87's existing [CI run](https://github.com/CusmaLinux/robinhoot/actions/runs/47386690275)
passed at signed commit `183518d9e7c5f8130a33cf04c27c631789a80013`.
