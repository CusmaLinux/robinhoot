# API pilot handoff — issue #66

Entry point for the separate UI maintainer and pilot operator. The measured
pilot envelope is **one simultaneous classroom of thirty guests plus its host**.
API acceptance, a deployed release and the joint professor pilot are distinct.
See the [release evidence matrix](../deployment/evidence/api-66/README.md) for
what ran, where and against which revision.

## Connect, authenticate and author

API: `https://robinhootatsha256.onrender.com`; production browser origin:
`https://robinhoot-ui.pages.dev`. Use Socket.IO 4, default `/socket.io/` path and
`/` namespace. Polling/upgrade and direct WebSocket are supported. Exact origin
configuration, disallowed/absent-Origin behavior and executable transport examples
are in [separate UI origins](separate-ui-origins.md). CORS grants no ownership.
Local `http://localhost:5173` is not a production allowlist entry.

`POST /auth/register {email,password}` returns 201 with account identity;
`POST /auth/login {email,password}` returns 200 with `accessToken`. Protected
HTTP uses `Authorization: Bearer <accessToken>`; host sockets use
`auth: {token: accessToken}`. Account JWTs expire after **900 seconds**. Logout
revokes previous account tokens. There is no refresh endpoint: log in again,
open a new host socket with the new token and `host.bind {roomId}`. Host commands
and sync revalidate authentication. Return before the fixed **120-second host
absence** deadline; logging in does not extend it. See [authentication](authentication.md)
and [host recovery](active-game-recovery.md).

Use `POST /quizzes` then full-replacement `PUT /quizzes/:id` with title and ordered
questions. `GET /quizzes/:id` reopens the owned content. Host only a draft with
`hostable:true`; inspect `errors` otherwise. Structural failures return 400
without saving. [Authoring examples](quiz-authoring-walkthrough.md) cover HTTP
inputs/statuses, ownership and nested field errors. `/api` is non-production
Swagger documentation, never a route prefix; production `/api` and `/api-json`
remain disabled. REST errors have HTTP status/message; live failures use
`{ok:false,error:{code,message}}`.

Multiple choice has four labeled options; True/False has two fixed labeled UUID
choices ([format example](true-false.md)). Optional `imageUrl` is an absolute
HTTPS reference, maximum 2048 UTF-16 code units without credentials;
`imageDescription` is plain text, maximum 500 Unicode characters. The API never
fetches image bytes. Open questions must proceed when an image is unreachable.
Safe question projections omit answer keys until reveal. Room/report snapshots
retain original metadata strings, not remote bytes. Extended snapshots use
version 2; legacy version 1 remains readable. See [complete image validation and
example](question-images.md). Rendering, image policy and accessible fallback
belong to the UI.

## Host, answer, restore and finish

The following payload sequence is exercised by real HTTP/Socket.IO clients in
[the rehearsal](../../scripts/pilot-rehearsal.test.mjs). Identifiers stand for
server-returned UUIDs; generate request/command/submission UUIDs once and retain
them for retries. Register event listeners before join/bind/restore.

| Request                                                         | Successful response/use                                                               |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| HTTP `POST /rooms {quizId,requestId}` with owner JWT            | 201 `{roomId,pin,phase,revision,createdAt}`                                           |
| Host `host.bind {roomId}`                                       | `{ok:true,data:<public current state>}`                                               |
| Guest `lobby.join {pin,nickname,requestId}`                     | `{ok:true,data:{roomId,playerId,credential,state}}`; keep credential private          |
| Bound actor `state.sync {roomId}`                               | Full current role-safe state, including revision/phase                                |
| Host `host.start {roomId,commandId,expectedRevision}`           | First question; same safe data in `question.opened`                                   |
| Guest `answer.submit {roomId,questionId,optionId,submissionId}` | Private `{roomId,questionId,submissionId,optionId,accepted:true,acceptedAt,revision}` |
| New guest socket `session.restore {roomId,credential}`          | Same player/nickname and current state with own acceptedAnswer/score                  |
| Host `host.next {roomId,commandId,expectedRevision}`            | Next snapshot question, only from reveal                                              |
| Host `host.finish {roomId,commandId,expectedRevision}`          | Finished state/report after SQL storage; `game.finished` broadcast                    |
| HTTP `GET /reports/:roomId`, `GET /reports` with owner JWT      | Exact immutable owned report; list contains only own reports                          |

`host.start` freezes eligibility and prevents new joins. Question durations are
10/20/30/60 seconds. `openedAt`, `deadline`, `serverNow` and receipt `acceptedAt`
are server **milliseconds**; acceptance is strictly before the authoritative
deadline, even if a callback/event arrives late. Every correct accepted answer
scores 1000 once; wrong or missing answers score zero. All answers arriving does
not reveal early. Revisions increase per room. Apply newer snapshots/events only
for the matching room; a receipt keeps its original acceptance revision.
`lobby.roster` is a display update, not a replacement for question state.

On lost acknowledgement, resend the **identical** answer including submission ID.
It returns the original receipt, even after reveal while live state remains.
Different submissions return `ALREADY_ANSWERED`; changed content under the same ID
returns `SUBMISSION_CONFLICT`. First answers after cutoff return `LATE_ANSWER`.
A successful restore keeps deadline, roster identity and accepted result and
replaces the old connection's authority. See [guest restoration](lobby-restoration.md)
and [answer/revision details](live-question.md).

Finalization retry must retain the same command ID **and expectedRevision**.
`REPORT_SAVE_FAILED` includes `retryable:true`: no completion is announced; retry
that same command after recovery. A lost completion response can be recovered
through sync, identical finish retry or owner history if SQL already committed.
Do not invent completion after a timeout. Other errors such as `STALE_REVISION`
require resynchronization, not a blindly changed command. See [finish errors and
storage bounds](game-finalization.md). History rejects foreign owners with 404;
guest credentials grant no HTTP history access.

## Rank and count interpretation

Reports carry `standings[{playerId,nickname,total,rank}]` and question facts
`{questionId,eligible,correct,incorrect,missing,accuracy}`. Equal totals share
competition ranks; nickname ordering stabilizes ties without changing rank.
Match questionId to the frozen quiz questions. Offline eligible players remain
in the denominator. `missing = eligible - correct - incorrect` and accuracy is
unrounded `correct / eligible * 100`. Lower accuracy means greater difficulty;
the UI owns chart sorting/rendering. The thirty-player rehearsal verifies ten
each at 2000/1000/0 and ranks 1/11/21; question counts are 30/20/10/0 and
30/10/10/10 (eligible/correct/incorrect/missing). See [history examples](report-history.md).

## Availability, retention and operating limits

Run one Nest process/Render instance with persistent Neon PostgreSQL over
certificate-verified authenticated public TLS. Live rooms and credentials are
process-local. **Restart, replacement or rollback loses active games**. For a
missing room, restore/sync/answers return `SESSION_UNAVAILABLE`; an old PIN cannot
restore an old UUID into its new room. A retained closure reports `ROOM_CLOSED`
with its reason for up to five minutes (bounded to 1000 tombstones). Lobby expiry
is thirty minutes from creation. Finished live rooms last ten minutes from
successful finalization; retry/sync does not extend this. SQL quizzes and saved
reports survive live cleanup/restart. See [session availability](session-availability.md).

Keep reports and embedded nicknames throughout the pilot. Afterwards the
maintainer arranges manual cleanup of identified test reports/nicknames; accounts
and quizzes are outside that cleanup scope. There is no automatic fixed-day purge
or deletion authorization. Cleanup procedure and backup-copy retention remain
unresolved operational follow-up; application deletion cannot erase backup copies.
Private recovery backups/fixtures and the isolated Neon recovery project are
retained under their existing decisions. See [retention decision](../deployment.md#agreed-pilot-retention--2026-12-03)
and [tested backup/restore](../deployment/recovery-rehearsal.md).

The [one authorized Render workload](../deployment/evidence/api-65/README.md)
measured one classroom: answer p95 148.06 ms; admission p95 417.41 ms. The provisional
three-room experiment passed correctness/isolation but admission p95 **504.74 ms**
missed the provisional 500 ms comparison. It establishes no three-classroom
latency promise or SLA. Keep admission protection at **60 attempts/source/minute**
and ten/connection; join and restore share the budget. Reserve room for retries.
Ninety instantaneous admissions from one IP were not tested. Render cold starts,
soak/network/device behavior and saturation/headroom are unmeasured. Supplemental
provider dashboard observations retain their stated limits; no further collection
or shared load was performed for #66.

Before class, check expected release identity/readiness and finish live games
before an authorized update. `GET /health/ready` returns 200 with status/revision,
or sanitized 503 when SQL is unavailable; no response alone identifies the cause
of an ingress/wake-up failure. Check provider status and generic process logs.
[Startup/rollback guidance](../deployment.md#operator-startup-and-failure-triage)
preserves data and version-2 readers. The minimal signals do not constitute an
alerting platform or detailed room metrics. Deployment/fault injection and new
shared-service rehearsals require their own scope and authorization.

## Accepted simulated MVP and subsequent product follow-up

The UI simulated MVP rehearsal is **completed and accepted with known limitations**
on 2026-12-03. [UI PR #44](https://github.com/CusmaLinux/robinhoot-ui/pull/44)
is merged and closes [UI issue #20](https://github.com/CusmaLinux/robinhoot-ui/issues/20).
The [accepted-delivery record](https://github.com/CusmaLinux/robinhoot-ui/blob/5c91e850492fd819a53251382788c14018af1607/docs/deployment/evidence/ui-18/accepted-delivery.md)
records the maintainer's explicit acceptance of the adjusted simulated scope.
Chromium/Firefox synthetic journeys and Chromium zoom checks support that
acceptance; the retained Firefox editor finding and unavailable WebKit coverage
keep their disclosed status. This API handoff does not reopen MVP acceptance.

The first real professor/student trial, physical-phone checks and spoken desktop
screen-reader checks were explicitly deferred until after QA/UI/UX work. They
remain subsequent product follow-up, rather than uncompleted conditions of the
accepted simulated MVP. Synthetic UI boundaries do not demonstrate deployed API
durability or thirty-player capacity; the separate API evidence covers its own
scope. UI acceptance does not automatically close API issues, archive OpenSpec,
merge a PR or authorize deployment. This handoff sends no external message.
