# Design

## Context

Apply after add-question-media-and-true-false is archived. This change verifies the API deployment, workload envelope, and availability/integration behavior in specs/classroom-pilot/spec.md. All capacity targets are hypotheses until exercised on the deployed environment.

## Goals / Non-Goals

Repository boundary: this is an API-only change. The existing UI is an external consumer maintained in another repository. See [API/UI boundary](../../../../docs/api-ui-boundary.md) for contract handoff and completion responsibilities.

Goals: a reproducible single-instance API deployment and a demonstrated classroom API workload with usable integration documentation.
Non-goals: UI hosting/builds, browser routing, accessible screen implementation, public scale launch, distributed live state, or active-game restart recovery.

## Decisions

1. Deploy one Nest process and private persistent PostgreSQL behind an HTTPS/WSS endpoint. A TLS reverse proxy can forward REST and Socket.IO traffic; this repository does not serve frontend static assets. Choose configuration compatible with the actual API hosting target during preflight; no provider purchase or deployment is authorized by this plan. Keep the single-backend invariant explicit if the platform defaults to replicas.
2. Preserve existing REST paths and Swagger behavior. Configure the real UI origin allowlist, REST CORS, Socket.IO transport access, websocket upgrades, secrets, and SQL storage. Socket.IO CORS settings alone do not enforce websocket origin admission: validate browser origins during connection establishment as well. Origin controls complement account/session authentication rather than replacing it. Document intended behavior for API clients without an Origin header. Do not prescribe the UI's domain, routes, framework, or deployment topology.
3. Rehearsal target: one room with thirty guest clients. Also run three independent rooms with thirty guests each as a provisional concurrent target, adjusting documented capacity to real professor demand and measured resources before invitation. Use actual Socket.IO clients as test tools, not raw websocket frames. Check expected acknowledgements or explicit errors, deadline rejection, isolation, and correct reports. Record p95 acknowledgement latency against a provisional 500 ms healthy-network target, plus the environment, rather than treating the target as a measured claim.
4. Deliver HTTP/OpenAPI examples and live-event request/ack/broadcast transcripts covering identity, restoration, phase/revision, timing units, answer receipts, report data, and errors. Verify origin/auth handshakes with test clients sending configured/disallowed browser origins and REST preflight checks. Browser layouts, keyboard/screen-reader behavior, and actual-device testing belong to the separate UI repository.
5. A missing room returns SESSION_UNAVAILABLE for restore, sync, and answer requests. A room ID and credential must never restore a different room just because its PIN was reused. The UI owns stale-screen clearing and return-to-join navigation; API tests verify explicit errors and absence of accepted stale mutations. Completed history remains SQL-backed.
6. Add structured operational signals for room counts, join failures, disconnects, command rejection, and finalization errors without tokens or unnecessary personal data. Basic readiness/database connectivity checks and a non-production backup/restore rehearsal are sufficient; no new monitoring platform is required.
7. Deliver API operator/integration notes, including credential expiry, downtime, report/nickname retention, and the live-restart limitation. Track related UI issues once actual links are available. The professor guide, unaided classroom rehearsal, charts, and accessible interaction are separate UI/product deliverables.
8. API archival evidence includes API build, relevant suites on the dedicated test database, origin/auth contract checks, workload run, restore/restart behavior, and contract handoff. Record joint product/browser rehearsal as follow-up, not an unchecked API implementation task or a claim of product readiness.

## Risks / Trade-offs

- Test-client load does not reproduce every classroom network/browser condition → distinguish measured API capacity from the joint UI/device rehearsal.
- Single process limits availability → avoid deployments during class, communicate restart behavior, and retain SQL backups.
- Separate origins can block the existing UI → document environment-specific allowlists and test both HTTP and socket handshakes.
- Contract drift across repositories → provide examples and coordinate incompatible API changes with the UI maintainer.

## Migration Plan

Build API release artifacts and validate a staging configuration first. Apply additive database migrations, verify stored data, run the API workload/contract rehearsal, and hand off the integration details. Before rollback stop admissions and send closure reasons through existing events; restore a compatible API version while preserving SQL data. Active rooms are intentionally not migrated.

## Hosting decision update — 2026-11-04

The maintainer selected Render Free plus Neon Free after Oracle was unavailable,
and explicitly chose GitHub release deployments rather than every merge to main.
This replaces the private-network PostgreSQL assumption with authenticated public
PostgreSQL over certificate-verified TLS. One process remains required. See
[deployment setup](../../../../docs/deployment.md) for the portable image, migration
startup, secret locations, CI gate and provider adapter. This is deployment
groundwork coordinated with #21/#40, not completed pilot evidence. Actual Render
URL, UI origins, workload/retention decisions, predecessor archival and restore
rehearsal remain pending; do not mark tasks 1.1–1.4 complete from this code alone.

## UI/Product Follow-up

Coordinate the full product rehearsal using the separate UI deployment and actual classroom devices/network. API completion alone does not establish accessible screens or unaided professor use.

## Issue #63 preparation — 2026-12-02

The maintainer authorized local preparation of #63 before the remaining #62
acceptance work. This does not waive the deployment/predecessor review gates or
complete tasks 1.1–1.4. The predecessor's ten implementation tasks are checked,
but the combined media/True-False change is still active, not archived; no
archival or main-spec acceptance is claimed here.

API target: `https://robinhootatsha256.onrender.com`; accepted production UI
origin: exactly `https://robinhoot-ui.pages.dev` (no trailing slash). Configure
`CORS_ORIGIN` on the API; never add preview wildcards, `null` or development
origins to that production value. Missing production configuration must fail
startup rather than fall back to development origins. Validate exact HTTP(S)
origin entries and reject malformed configuration without echoing its contents.

The maintainer explicitly approved clients without Origin on 2026-12-02.
They retain all normal account/session authorization. HTTP CORS controls browser
response access; Socket.IO additionally rejects disallowed polling and direct
WebSocket handshakes with Engine.IO `allowRequest`. Origin is forgeable by native
clients and never establishes room ownership. Keep the existing 8192-byte limit.
No payload, endpoint, domain rule, port or DI binding changes are needed.

Preserve existing Helmet policy; broader CSP review remains #28. Production
Swagger stays disabled. Do not deploy, restart shared services or change provider
settings as part of local preparation. Deployment and a dedicated-environment
HTTP/login/room/live rehearsal remain required for #63 closure. A rollback
requires its own approved release and can interrupt in-memory rooms.

## Pilot decisions — 2026-12-03

The maintainer confirmed a target of one classroom with 30 players; this is an
intended workload, not measured capacity. The production UI origin remains
`https://robinhoot-ui.pages.dev`, consuming the Render API at
`https://robinhootatsha256.onrender.com`.

Retention: keep completed reports throughout the pilot. When the pilot ends,
the maintainer will arrange manual deletion of identified test reports and their
embedded player nicknames. No fixed-day expiry or automated purge is selected.
Saved quizzes and accounts are outside this cleanup scope. No deletion is
authorized now. The cleanup procedure and backup-copy retention remain pending;
see [operator notes](../../../../docs/deployment.md#agreed-pilot-retention--2026-12-03).
This decision does not complete predecessor archival, operational verification
or the non-production backup/restore rehearsal in tasks 1.1–1.4.

## Preflight reconciliation — issue #62 (2026-12-04)

The mixed-format predecessor has been reviewed, its three requirements synced
into main `quiz-question-formats`, and the change archived as
`2026-12-04-add-question-media-and-true-false`. Re-read that spec alongside
quiz-authoring, live-gameplay, game-progression and game-results. Preserve the
implemented truth/media version-2 and legacy version-1 readers, immutable image
references without fetching, safe projections and existing scoring/ownership.
The pilot adds verification without replacing these contracts.

The 2026-12-03 maintainer decision settles intended simultaneous demand at one
classroom of 30 players. The earlier three-room target remains a provisional
isolation experiment, not a demand requirement or measured promise. Tasks 3.1–3.2
still own workload evidence. Render/Neon and release-driven GHCR deployment are
selected; Neon uses authenticated public certificate-verified TLS rather than a
private network. Production UI origin is `https://robinhoot-ui.pages.dev`;
`http://localhost:5173` is local only. Retention remains reports/nicknames through
the pilot, manual identified test-data cleanup afterwards, with no automatic
fixed-day expiry. Backup-copy retention and cleanup procedure remain follow-up.

[Evidence](../../../../docs/deployment/evidence/api-62/README.md) records passing
public readiness/origin/WSS checks at v0.1.2, isolated local staging Swagger/REST
and migrations, sanitized database failure, and process termination visibility.
Tasks 1.1–1.4 are complete: on 2026-12-04 the maintainer confirmed that the API
runs as one Render Free service instance. The compiled startup uses one Nest
process. Existing local staging and public transport evidence cover task 1.2;
a second hosted staging service is not required. #86 completed task 1.4. The
earlier #63 deployment failure is historical; authenticated deployed integration remains its separate gate. No production deployment, fault injection, capacity
certification or automatic issue closure is implied. The broader room/join/disconnect telemetry decision is not claimed
implemented by the minimal process/database readiness signals.

## Session availability reconciliation — issue #64 (2026-12-04)

Missing live aggregates now return `SESSION_UNAVAILABLE` through restore, sync
and answers, including fresh connections after restart and obsolete bound host
connections. Exact validation and restore admission budgets apply first; then
availability precedes actor-binding checks. Existing aggregates retain all
credential/current-connection checks. A bounded closure keeps `ROOM_CLOSED`
until its original five-minute retention/eviction; finished-room cleanup creates
no closure. PIN lookup is only for new admission and never restores old UUIDs.
No active-state persistence, new port, DI binding or database migration is added.

[Contract](../../../../docs/contracts/session-availability.md),
[state/sequence diagrams](../../../../docs/architecture/lobby-admission.md#missing-live-sessions-64)
and [evidence](../../../../docs/deployment/evidence/api-64/README.md) cover actual
compiled-process restart with durable owner retrieval, forced local PIN reuse,
real SQL write rejection/retry, and existing real-client disconnect, exact
cutoff and expired-JWT/owner-return checks. Room clocks are controlled only for
long expiry boundaries; authentication and TCP remain real. Faults are isolated
to local staging, with no Render restart, provider change, production database
use or second hosted staging prerequisite. This records API failure behavior;
#65–66 retain capacity and final handoff, and the full pilot stays active.

## Classroom workload preparation — issue #65 (2026-12-04)

[Local evidence](../../../../docs/deployment/evidence/api-65/README.md) rehearses one
room of thirty and a provisional three-room/ninety-player aggregate with real
compiled API processes, Socket.IO clients, deadlines and SQL reports. The first
round submits thirty concurrent answers per room, the second includes incorrect
and missing answers. Check exact scores/ranks, private receipts, all room-local
broadcasts, forbidden cross-room commands and owned reports. A separate real-client
E2E checks T−1/T/T+1 with only the room clock controlled.

Keep the 60/source/minute admission budget. The three-room single-source test
verifies the 61st rejection then waits for the next window; 93 connected sockets
do not establish ninety instantaneous admissions. #43's fifty-connection goal
is distinct from agreed one-classroom demand and stays separately tracked.
Latency/resource measurements are local only, not a Render Free/Neon capacity
promise or 500 ms SLA. Shared-service load needs its own bounded authorization;
tasks 3.1–3.2 remain open until the deployed gate is verified. No production
behavior, admission limit, migration, deployment or cleanup is changed.

## Issue #65 authorized deployed evidence — 2026-12-04

The maintainer explicitly authorized the bounded Render workload after local
preparation. [Actual deployed evidence](../../../../docs/deployment/evidence/api-65/render-2026-12-04.json)
passes correctness/isolation for one room of thirty and three rooms of thirty at
v0.1.2/revision `3593ca1b6d7364a849bd78d441b177092783e3a2`. One room's answer
p95 is 148.06 ms and admission p95 417.41 ms; every event group's p95 meets the
provisional 500 ms comparison. Three rooms' answer p95 is 253.39 ms but admission
p95 is 504.74 ms, exceeding that target. Record this experiment without promising
three-classroom capacity. The supported measured pilot envelope stays one
simultaneous classroom of thirty, matching agreed demand. No unexpected errors
occurred and no repeat was made to select a better result.

Tasks 3.1–3.2 now have actual deployed workload evidence and measured limits.
Client resource use is recorded; Render/Neon CPU/memory are unavailable from the
public API and explicitly unmeasured. Local backend telemetry is not substituted.
#43 can reference 93 observed useful connections but is not automatically closed.
Four synthetic accounts/quizzes/reports remain identified; no credentials were
reused, no records deleted and no deployment, fault injection, SQL access or
provider configuration performed. Tasks 3.3–3.4 / #66 and full pilot archival
remain separate. Earlier pending-authorization notes above are historical and
are superseded only for this completed bounded run.

## Final API handoff — issue #66 (2026-12-04)

The [consolidated contract/operator entry point](../../../../docs/contracts/pilot-handoff.md)
and [release evidence matrix](../../../../docs/deployment/evidence/api-66/README.md)
complete tasks 3.3–3.4 with an actual local host/thirty-guest mixed game including
guest and host disconnect/restoration after reveal, identical receipt replay,
unchanged deadline and exact owned SQL final report. Existing contracts and
main predecessor specs were re-read; no endpoint, domain behavior, port, binding
or schema changes are introduced. CI runs this rehearsal on its dedicated DB.

The evidence matrix preserves separate local restart/save-failure checks, Neon
non-production backup/restore, and the one previously authorized Render workload
at v0.1.2. It does not claim the current main/#64 behavior deployed. One classroom
of thirty remains the supported measured envelope. Supplemental provider samples
and missing Render CPU/RAM usage retain #65's accepted limits. Detailed telemetry,
cleanup procedure and backup-copy retention remain explicit operational follow-up.
The simulated UI MVP is accepted with limitations in merged
[UI PR #44](https://github.com/CusmaLinux/robinhoot-ui/pull/44), closing
[UI issue #20](https://github.com/CusmaLinux/robinhoot-ui/issues/20).
First real professor/student, physical-phone and spoken desktop AT checks are
explicitly deferred until after QA/UI/UX and do not reopen simulated MVP acceptance.
Full pilot archival/main-spec sync requires its final acceptance review;
it is not performed by this handoff. Earlier checkpoint notes are historical.


## Final acceptance and archival — 2026-12-04

All twelve API tasks and their contract evidence were reviewed against merged
PR #91 and predecessor main specs. The three classroom-pilot requirements are
synced to the [main specification](../../../specs/classroom-pilot/spec.md).
See the [final closure review](../../../../docs/deployment/evidence/api-66/closure-2026-12-04.md)
for the evidence, accepted limits and independent UI acceptance. This change is
archived; earlier pending-gate notes above retain their historical meaning.
Archival does not deploy the current source or close separate epic/follow-up issues.
