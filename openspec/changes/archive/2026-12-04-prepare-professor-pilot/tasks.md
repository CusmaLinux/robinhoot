# Tasks

Work one tested behavior at a time: failing test, minimal implementation, then refactor. Checked boxes record verified work; planning does not complete implementation.

## 1. Preflight and reproducible deployment

- [x] 1.1 Verify add-question-media-and-true-false is implemented and archived; record API hosting target, actual allowed UI origins, intended simultaneous classrooms, and agreed nickname/report retention before invitation.
- [x] 1.2 Prepare a staging API deployment configuration for one Nest process, HTTPS/WSS endpoint and persistent PostgreSQL over authenticated, certificate-verified TLS; verify the API build, migrations, REST/Swagger routing, socket upgrades, and configured UI-origin access without serving frontend assets.
- [x] 1.3 Add minimal readiness checks and credential-free operational signals where missing; verify database/process failures are visible without leaking tokens and document operator startup/rollback steps.
- [x] 1.4 Rehearse database backup/restore against non-production data; verify quizzes and completed reports reopen after restore and document the tested procedure.

## 2. External UI contract and failure behavior

- [x] 2.1 Document HTTP/OpenAPI and live-event interaction examples for the separate UI; verify authentication, error codes, phases, option labels, revisions, timing units, and submission acknowledgements match API tests.
- [x] 2.2 Test configured/disallowed UI origins using REST preflight and Socket.IO connection requests with explicit Origin headers; verify configured-origin integration and rejected disallowed live handshakes, including the documented policy for clients without Origin.
- [x] 2.3 Test restart/expiry restoration, synchronization, answers, and PIN reuse; implement any missing SESSION_UNAVAILABLE responses and verify no stale mutation or cross-room restoration while owners can retrieve saved data.
- [x] 2.4 Rehearse client disconnection, host reauthentication, late answers, and storage failure against staging; verify explicit API acknowledgements/errors and record failure/recovery evidence.

## 3. Measure API capacity and deliver the integration handoff

- [x] 3.1 Prepare and run real Socket.IO-client classroom workloads for one room of thirty and the provisional three-room/thirty-each target; verify expected acknowledgements, exact scoring, deadline rejection, room isolation, and record p95 acknowledgement latency/resource use.
- [x] 3.2 Resolve any workload failures within this change's scope, rerun affected checks, and document only the supported measured envelope; verify the documented limit matches the pilot's agreed simultaneous classroom demand.
- [x] 3.3 Deliver API operator/integration notes with workload limits, retention, restart limitations, and contract examples; verify an API host/thirty-guest mixed-game rehearsal including reconnect and report retrieval, and record UI/product rehearsal as external follow-up.
- [x] 3.4 Assemble API release evidence for the build, relevant suites on a dedicated test database, origin/contract checks, workload, and backup/restore; verify each API acceptance checkpoint has actual evidence and no UI completion claim.

## Workflow follow-up

- Task 1.4 evidence (2026-12-04): [Neon rehearsal procedure](../../../../docs/deployment/recovery-rehearsal.md)
  and [sanitized stage results](../../../../docs/deployment/evidence/api-62/recovery-2026-12-04.json).
  Real HTTP/Socket.IO produced a mixed quiz and durable report in an isolated test
  project; PostgreSQL 18.7 dump/restore into an empty destination and fresh-API
  owner retrieval/foreign-owner denial pass. Production was not changed. The maintainer chose to retain the test project and private backup for now;
  cleanup requires a later explicit decision. The initial recovery checkpoint left
  tasks 1.1–1.3 pending; their subsequent verification is recorded below. Full
  pilot archival remains pending.

- Published issue tracking: [#62](https://github.com/CusmaLinux/robinhoot/issues/62) — 1.1–1.4; [#63](https://github.com/CusmaLinux/robinhoot/issues/63) — 2.1–2.2; [#64](https://github.com/CusmaLinux/robinhoot/issues/64) — 2.3–2.4; [#65](https://github.com/CusmaLinux/robinhoot/issues/65) — 3.1–3.2; [#66](https://github.com/CusmaLinux/robinhoot/issues/66) — 3.3–3.4. See [issue map](../../../../docs/mvp-issue-map.md) for blockers and classification. Issue creation does not complete these tasks.

- Review the implemented diff and acceptance evidence before archiving this change.
- Archive after API implementation/verification and documented contract handoff, then confirm its requirements are present in main specs; UI completion is tracked separately.
- Reconcile the next change against the resulting main specs before applying it.

- Link related UI issues in the separate repository once their real URLs are known; screen implementation, browser accessibility, and joint professor rehearsal are external product follow-up.

## Issue #63 local preparation (2026-12-02)

Task 2.1 has local contract/test evidence in
[the origin handoff](../../../../docs/contracts/separate-ui-origins.md) and
[verification record](../../../../docs/deployment/evidence/api-63/README.md).
Task 2.2 remains pending for its deployed acceptance gate: local configured,
disallowed, null, absent-Origin, polling, direct WebSocket and polling-upgrade
checks pass, and the 2026-12-04 public transport probe now passes after #84/v0.1.1.
Authenticated deployed HTTP/live acceptance remains pending under #63.
No #62, #64–66 or predecessor-archival task is completed by this work.

## Issue #62 preflight verification — 2026-12-04

Tasks 1.1–1.4 are complete; see the
[verification record](../../../../docs/deployment/evidence/api-62/README.md).
The predecessor was reviewed, synced into main `quiz-question-formats`, and
archived as `2026-12-04-add-question-media-and-true-false`. Pilot demand is one
simultaneous classroom with 30 players, not the provisional three-room target.
Public readiness/origin/WSS checks pass; compiled local staging routes,
migrations, process termination and sanitized database failure checks pass.

Task 1.2 is complete following the maintainer's 2026-12-04 confirmation that
`https://robinhootatsha256.onrender.com` runs as one Render Free service instance.
The compiled startup runs one Nest process. Existing build/migration, isolated
local staging Swagger/REST and public HTTPS/WSS/origin evidence cover the task.
Neon uses the agreed authenticated, certificate-verified public TLS connection,
replacing the original private-network assumption. A second hosted staging
service is not required by this task and was not provisioned. Authenticated
deployed HTTP/live acceptance remains under #63, not an added #62 prerequisite.
Task 1.4 remains complete from #86. No release/deployment or production fault
injection was performed. Issue #62 evidence is ready for review; the full pilot
change and #63–66 remain separate and open.

## Issue #63 deployed acceptance — 2026-12-04

Task 2.2 is complete. Following explicit maintainer approval for bounded synthetic
writes, [authenticated deployed evidence](../../../../docs/deployment/evidence/api-63/authenticated-2026-12-04.json)
passes against Render v0.1.2 for polling, direct WebSocket and verified
polling-to-WebSocket upgrade. Exact-origin HTTP authentication, owned quiz/room,
host/guest events, private receipt restoration/replay and owner cancellation
match the contract. Allowed/absent-Origin anonymous connections retain
UNAUTHORIZED/FORBIDDEN checks. The refreshed credential-free transport probe
also passes configured/disallowed/absent-Origin policy at the same revision.
One synthetic account and one quiz remain by approval; all three rooms were
cancelled, with no reports, deletions, credential reuse or provider changes.
See [scope and verification](../../../../docs/deployment/evidence/api-63/README.md).
Node transport evidence does not claim browser/UI acceptance, classroom capacity
or failure recovery. Tasks 2.3–3.4 and #64–66 remain open; do not archive the pilot.


## Issue #64 isolated acceptance — 2026-12-04

Tasks 2.3–2.4 are complete with [local staging evidence](../../../../docs/deployment/evidence/api-64/README.md).
Missing rooms return SESSION_UNAVAILABLE for restore/sync/answers on new or
obsolete bound sockets. Retained closures preserve ROOM_CLOSED. Forced local
PIN reuse cannot rebind old identities or secrets; cross-room authority remains
required. A compiled API process restart loses live state while exact saved
quiz/report/history and owner boundaries survive in SQL. Real PostgreSQL write
rejection yields retryable REPORT_SAVE_FAILED, no completion and unchanged reveal;
the same command succeeds once after recovery. Existing real-client rehearsals
cover disconnect, expired JWT, owner login/return and exact late-answer cutoff.
Only room time and the local PIN generator are controlled for long boundaries.
No Render outage/mutation, deployment, provider change or production DB use
occurred. No second hosted staging or private-network requirement was added.
Capacity and final handoff remain tasks 3.1–3.4 / #65–66; do not archive the pilot.

## Issue #65 local workload preparation — 2026-12-04

[Workload procedure and evidence](../../../../docs/deployment/evidence/api-65/README.md)
cover a local thirty-player classroom and provisional three-room isolation,
exact cutoff, useful outcomes, deterministic reports and resource/latency
measurement. Same-source aggregate admission respects the 60/minute budget;
#43's fifty-connection goal stays separate. Tasks 3.1–3.2 remain unchecked:
local results do not measure the deployed Render service and the earlier #63
synthetic authorization does not cover shared-service load. Obtain bounded
workload approval and record that deployed gate before closing #65. Tasks
3.3–3.4 / #66 and full pilot archival remain separate.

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

## Issue #66 verified integration handoff — 2026-12-04

Tasks 3.3–3.4 are complete from the [operator/integration handoff](../../../../docs/contracts/pilot-handoff.md),
[acceptance matrix](../../../../docs/deployment/evidence/api-66/README.md) and
[actual thirty-guest restoration rehearsal](../../../../docs/deployment/evidence/api-66/rehearsal-2026-12-04.json).
The local compiled API completes the mixed game after guest/host disconnect and
restoration, preserves identity/private receipt/deadline/score and produces exact
owned SQL history. The matrix links each API checkpoint to scoped build,
dedicated-DB suites, origins/contracts, deployed workload and backup/restore
evidence. It distinguishes prior runs from new verification and deployed v0.1.2
from current main source. No new shared workload, fault injection or deployment
was performed. The simulated UI MVP is accepted with limitations through merged
[UI PR #44](https://github.com/CusmaLinux/robinhoot-ui/pull/44) /
[UI issue #20](https://github.com/CusmaLinux/robinhoot-ui/issues/20).
First real professor/student, physical-phone and spoken desktop AT checks are
explicitly deferred until after QA/UI/UX; they do not reopen that acceptance. Cleanup procedure and
backup-copy retention remain explicit operational follow-up.

All twelve API tasks now have evidence; final acceptance review and main-spec
synchronization/archival remain separate. This change is not archived by #66.
Historical pending-gate notes above describe their original checkpoints.


## Final acceptance and archival — 2026-12-04

All twelve API tasks and their contract evidence were reviewed against merged
PR #91 and predecessor main specs. The three classroom-pilot requirements are
synced to the [main specification](../../../specs/classroom-pilot/spec.md).
See the [final closure review](../../../../docs/deployment/evidence/api-66/closure-2026-12-04.md)
for the evidence, accepted limits and independent UI acceptance. This change is
archived; earlier pending-gate notes above retain their historical meaning.
Archival does not deploy the current source or close separate epic/follow-up issues.
