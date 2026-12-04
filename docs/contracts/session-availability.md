# Session availability after restart and expiry

Issue [#64](https://github.com/CusmaLinux/robinhoot/issues/64) adds an explicit
missing-room outcome to the existing Socket.IO contract. Live rooms remain
process-local; saved quizzes and successfully committed reports remain in SQL.
No live-state recovery, payload change or migration is introduced.

After restart, a new socket can send the old identity using the same payloads:

```js
await guest
  .timeout(5000)
  .emitWithAck('session.restore', { roomId, credential });
await guest.timeout(5000).emitWithAck('state.sync', { roomId });
await guest.timeout(5000).emitWithAck('answer.submit', {
  roomId,
  questionId,
  submissionId,
  optionId,
});
// Each returns:
// {ok:false,error:{code:'SESSION_UNAVAILABLE',message:'Live session is unavailable'}}
```

A previous accepted submission's retry also fails after its live receipt is
lost. Within a retained live room the original idempotent receipt still applies.
No missing-room response accepts an answer, returns a playable snapshot or binds
the socket. Malformed input still returns `INVALID_PAYLOAD` first. Restore keeps its admission budget. Availability is checked before actor binding;
an already host-bound actor targeting an existing room receives
`SESSION_ALREADY_BOUND`.

| Target state                                                             | Restore                                         | Sync / answer                             |
| ------------------------------------------------------------------------ | ----------------------------------------------- | ----------------------------------------- |
| Existing room, valid current guest                                       | Current safe session                            | Normal phase, identity and deadline rules |
| Existing room, wrong guest credential                                    | `INVALID_CREDENTIAL`                            | No authority granted                      |
| Existing room, unbound or wrong-room socket                              | Credential verification and actor-binding rules | `FORBIDDEN`                               |
| Recently cancelled/expired, closure tombstone retained                   | `ROOM_CLOSED`, terminal reason                  | `ROOM_CLOSED`, terminal reason            |
| Missing after restart, closure eviction/expiry, or finished-room cleanup | `SESSION_UNAVAILABLE`                           | `SESSION_UNAVAILABLE`                     |

Cancellation/idle expiry/host timeout retain a bounded closure for five minutes;
completed rooms retain live results for ten minutes, with no closure tombstone.
These durations and the 1,000-closure limit are unchanged. Missing-room errors
contain no PIN, owner, roster, secret or report. Existing-room synchronization
still checks current guest authority or revalidates the bound host JWT. A new
host uses current account authentication and `host.bind`; a missing room returns
`SESSION_UNAVAILABLE`, while invalid account authentication returns `UNAUTHORIZED`.

A PIN routes a **new admission** to the room currently assigned that PIN. Restore
uses only the explicit room UUID and that room's credential verifiers. After
closure retention ends, an old UUID/credential returns `SESSION_UNAVAILABLE` even
when its PIN belongs to a new room. Substituting the new UUID with the old secret
returns `INVALID_CREDENTIAL`; the failed restore grants no sync/answer authority.
A fresh authorized join may receive a new identity.

Owned history remains independent. Authenticate through `POST /auth/login`, then
use `GET /quizzes/:id`, `GET /reports` and `GET /reports/:id`. These keep their
existing HTTP ownership and 401/404 behavior; guest secrets grant no history
access. A failed `host.finish` returns retryable `REPORT_SAVE_FAILED` and keeps
reveal without broadcasting completion. Retry the same finish command after
storage recovers. A restart discards the retryable live candidate; only a report
that actually committed can be recovered from owned history.

[Evidence](../deployment/evidence/api-64/README.md) distinguishes compiled-process
restart and real PostgreSQL write rejection from controlled room-clock/JWT cases.
Render was not restarted or faulted. The separate UI owns stale-view clearing,
reauthentication presentation and return-to-join navigation.
