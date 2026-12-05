# API #66 — verified pilot evidence and integration handoff

Date: **2026-12-04 America/Bogota**. Issue [#66](https://github.com/CusmaLinux/robinhoot/issues/66).
Base: `c90a08bbbea403ede27b34e9f46f92d2ffa2dedc`, merged
[PR #90](https://github.com/CusmaLinux/robinhoot/pull/90). Branch: `66-pilot-handoff`.
The remote PR was verified merged before branching; #65 commits are already in
the base. This change adds verification and documentation, with no API runtime,
payload, schema, port or Symbol DI changes.

Subsequent documentary closure: [final review and archival](closure-2026-12-04.md).
The original #66 checkpoint below remains historical.

Start with the [operator/UI integration handoff](../../../contracts/pilot-handoff.md).
It provides tested HTTP/live payloads and links the detailed credential expiry,
restore/retry, images, ranking/counts, limits, retention and restart contracts.

## Acceptance evidence matrix

Each row identifies executed evidence, rather than treating this document's
publication as completion. Historical records retain their original revisions
and limitations; they are not newly executed tests or evidence of current HEAD
running on Render.

| API checkpoint                                     | Actual evidence                                                                                                                                                                                                                                                                             | Scope and limit                                                                                                                                                                                                                                                |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Predecessor formats and immutable snapshots        | [Main format spec](../../../../openspec/specs/quiz-question-formats/spec.md), [archived predecessor](../../../../openspec/changes/archive/2026-12-04-add-question-media-and-true-false/tasks.md), [preflight review](../api-62/README.md#predecessor-acceptance-and-specification-boundary) | Reviewed against main authoring/gameplay/progression/results specs; version-1 readers and version-2 truth/media remain intact.                                                                                                                                 |
| Build, readiness, migrations and startup           | [#62 compiled process](../api-62/local-process-2026-12-04.json), [routes](../api-62/routes-2026-12-04.json), [#66 verification](verification-2026-12-04.json)                                                                                                                               | New local build/types; existing compiled migration, staging Swagger, sanitized DB failure and process-exit evidence. Minimal operational signals, not detailed room telemetry/alert delivery.                                                                  |
| Relevant dedicated-DB suites                       | [#65 local record](../api-65/local-2026-12-04.json), [#64 verification](../api-64/local-2026-12-04.json)                                                                                                                                                                                    | Prior 256 unit / 181 integration / 162 E2E pass; #64 real restart and SQL rejection/retry. PostgreSQL 16 at 127.0.0.1:55465, robinhoot_origin_test. This change leaves all src/ and test/ content unchanged. No claim these full suites were repeated for #66. |
| HTTP/live contracts and exact origins              | [#63 authenticated deployed run](../api-63/authenticated-2026-12-04.json), [transport probe](../api-63/transport-2026-12-04.json), [local scope](../api-63/README.md#local-verification)                                                                                                    | Actual allowed-Origin HTTP/login/room and polling, direct WebSocket, verified upgrade at v0.1.2; local rejection/null/absent-Origin/auth cases. Node clients do not establish browser accessibility or UI correctness.                                         |
| Stale room, expiry, PIN reuse, save failure        | [#64 behavior and transcript](../../../contracts/session-availability.md), [isolated evidence](../api-64/README.md), [record](../api-64/local-2026-12-04.json)                                                                                                                              | Actual local compiled restart plus real SQL write rejection/retry; long room boundaries/PIN collision controlled only locally. New SESSION_UNAVAILABLE behavior is not claimed deployed by v0.1.2 evidence.                                                    |
| Classroom workload and concurrent isolation        | [#65 deployed measurement](../api-65/render-2026-12-04.json), [interpretation](../api-65/README.md), [provider observations](../api-65/provider-observations-2026-12-04.json)                                                                                                               | One authorized Render run: 31/93 useful sockets with paced admissions. Supported measured envelope is one classroom of thirty. Three-room admission p95 504.74 ms misses provisional 500 ms; no SLA or saturation claim.                                       |
| Complete mixed game with temporary restoration     | [#66 actual run](rehearsal-2026-12-04.json), [executable test](../../../../scripts/pilot-rehearsal.test.mjs)                                                                                                                                                                                | Thirty real guests/host; two real ten-second rounds, guest and host disconnect/return after first reveal, accepted receipt replay, exact scores/counts, durable finish and owned HTTP history. Isolated loopback API/SQL only; no new Render load.             |
| Backup/restore and owned data reopening            | [#62 recovery record](../api-62/recovery-2026-12-04.json), [procedure](../../recovery-rehearsal.md)                                                                                                                                                                                         | PostgreSQL 18.7 custom dump, checksum, atomic restore into empty isolated Neon test DB and fresh API/pool owner equality/foreign denial. Not production PITR or a scheduled backup policy. Retained private artifacts were not read, changed or rerun for #66. |
| Operator retention/restart/rollback and UI handoff | [Consolidated handoff](../../../contracts/pilot-handoff.md), [operator steps](../../../deployment.md#operator-startup-and-failure-triage)                                                                                                                                                   | Explicit reports/nicknames retention and live restart loss; cleanup procedure/backup-copy retention remain unresolved operational follow-up. No deletion or deployment performed.                                                                              |

## New real-client rehearsal

[The run](rehearsal-2026-12-04.json) records UTC timestamps, base commit and SHA-256
fingerprints of the exact helpers. A separately built compiled API process and
persistent PostgreSQL 16 use only the retained test container
`robinhoot-api63-origin-verification`, loopback `127.0.0.1:55465`,
`robinhoot_origin_test`. No `.env` file, default port-5432 database, production
connection or retained Neon recovery fixture is used. Direct WebSocket requests
carry the helper's configured local Origin `http://localhost:5173`. Production
origin behavior is covered by the distinct #63 evidence.

Thirty guests answer concurrently in round one (20 correct, 10 wrong). After
reveal, one guest disconnects; the host observes its offline roster state before
also disconnecting. Fresh connections restore the guest by private credential and
host by current account JWT. Assertions verify the same player/nickname, thirty
roster slots, a newer revision, original deadline, accepted receipt and score of
1000; replay returns the exact receipt, and the host projection has no private
answer. Round two continues with ten correct, ten wrong and ten missing answers.
The report has ten players each at 2000/1000/0, ranks 1/11/21, and exact original
mixed content/image references and question counts. Identical finish retry,
owned GET/report list and all guest finished syncs return the same SQL report.
Every observed question/reveal/completion broadcast is validated.

This is temporary client restoration after reveal, not a host-JWT-expiry test,
open-round outage, process restart or database fault experiment. Those behaviors
retain their separate #64 checks. Clock, question scheduling, authentication,
TCP and SQL are real in this run. The 31-socket peak is measured before the
disconnections; replacement sockets do not increase intended simultaneous load.
Latency/resources here are local diagnostic values, never Render measurements.

The observed red test completed a mixed game but failed because restoration was
absent (`restoredGuests` undefined). Adding the explicit optional restoration
path made it green. Before that red run, an initial harness attempt correctly
failed transport admission because it sent the production Origin to a helper
configured for localhost; the harness now sends the configured local Origin.
Partial synthetic fixtures from that attempt and the red/green runs remain in
the test database. Nothing was deleted; all sockets/processes close in cleanup.
The container is stopped after verification with data retained.

## Reproduce locally

Build first; set explicit test-only DB_HOST, DB_PORT, DB_NAME, DB_USER and
DB_PASSWORD for a migrated loopback database ending `_test`. Do not load private
recovery or production environment files. The validator rejects DATABASE_URL,
remote hosts, implicit parameters and non-test names before starting an API or
writing data. A successful invocation creates one new synthetic account, quiz
and completed report; failures can leave partial fixtures. Credentials/signing
secret are generated in memory and never persisted. No migrations, restore or
purge are performed by this test.

```sh
pnpm run build
PILOT_EVIDENCE_OUTPUT=/tmp/api66-pilot-new.json pnpm run test:pilot
pnpm run test:classroom
```

The evidence path is optional; when supplied it is reserved with exclusive,
owner-only creation before any writes and never overwrites an earlier record.
CI adds `test:pilot` to its existing dedicated-PostgreSQL E2E job; it performs
no shared-service rehearsal. Repeating shared workloads requires fresh bounded
authorization; #63/#65 authorizations cover their completed runs only.

## Disposition and remaining boundaries

Tasks **3.3–3.4** have the concrete handoff, full local restoration rehearsal and
checkpoint-linked API evidence above. They can be checked on that verification;
publication alone is not the reason. Prior API tasks retain their original
verified scope and their historical notes remain chronological records.

The full `prepare-professor-pilot` change remains active for final acceptance
review and main-spec synchronization/archival; this PR does not archive it.
It does not deploy the current main revision or mark existing CI green without
checking a specific commit. The selected Render workload ran at v0.1.2/revision
`3593ca1b6d7364a849bd78d441b177092783e3a2`, not this PR's source. Local stale-session
behavior must be included and verified in a future authorized release before
using that newer contract as a deployed guarantee.

The UI simulated MVP is completed and accepted with known limitations, as
recorded in merged [UI PR #44](https://github.com/CusmaLinux/robinhoot-ui/pull/44),
closing [UI issue #20](https://github.com/CusmaLinux/robinhoot-ui/issues/20).
The [pinned acceptance record](https://github.com/CusmaLinux/robinhoot-ui/blob/5c91e850492fd819a53251382788c14018af1607/docs/deployment/evidence/ui-18/accepted-delivery.md)
records the maintainer's 2026-12-03 scope decision and acceptance. Synthetic
Chromium/Firefox journeys and Chromium zoom checks support it; the known Firefox
editor finding and unavailable WebKit coverage remain disclosed. First real
professor/student use, physical-phone and spoken desktop AT checks are explicitly
deferred until after QA/UI/UX, rather than blockers to that accepted simulated
MVP. UI simulation does not establish API capacity or persistence; API evidence
above remains independently scoped. This reconciles the UI acceptance without
reopening it or automatically archiving the API change. Operational follow-up includes cleanup procedure,
backup-copy retention and any broader telemetry; these are explicit limits of
current acceptance, not newly implemented features. No deployment, provider
change, shared fault injection, new shared load, backup overwrite or deletion
was performed. Existing retained private artifacts remain untouched.
