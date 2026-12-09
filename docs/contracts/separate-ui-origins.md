# Separate UI origins — API #63

This handoff supplements [HTTP authentication](authentication.md),
[room creation](room-creation.md), [lobby admission](lobby-admission.md),
[live questions](live-question.md), [True/False](true-false.md) and
[restoration](active-game-recovery.md). It changes transport admission only.

## Configuration and authorization

The accepted production setting is:

```text
CORS_ORIGIN=https://robinhoot-ui.pages.dev
```

API origin: `https://robinhootatsha256.onrender.com`. These are separate
origins. The API serves no frontend assets. Keep the UI value exact: no slash,
path, credentials, `null`, wildcard, preview subdomains or development origins.
The parser accepts comma-separated exact HTTP(S) origins, trims separator
whitespace, and rejects malformed/empty entries. Non-production defaults remain
`http://localhost:3000` and `http://localhost:5173` only when the variable is
absent. Production must explicitly configure the list before startup.
Changes to provider configuration or releases require separate authorization.

The maintainer approved clients **without Origin** on 2026-12-02. They can use
HTTP and live transports, and retain all account/session checks. The string
`Origin: null` is a supplied, disallowed origin, not absence of the header.
Native clients can forge Origin; it never grants identity or room authority.

HTTP CORS controls browser response access: disallowed requests receive no
`Access-Control-Allow-Origin`. They can still reach HTTP routes; they are not
promised HTTP 403. Allowed responses reflect the exact origin, include
`Access-Control-Allow-Credentials: true` and vary by Origin. Login preflight
with POST and `content-type,authorization` succeeds with 204. Bearer
credentials are explicit headers. Browser-session login, refresh, and
cookie logout also enforce the exact allowed Origin at the route. See
the [teacher session contract](authentication.md#browser-origin-and-storage).

The gateway uses the same list plus Engine.IO `allowRequest`. A disallowed
initial polling handshake returns 403 and
`{"code":4,"message":"Origin not allowed"}`. The installed Engine.IO rejects
a disallowed direct WebSocket upgrade with HTTP 400 rather than switching
protocols. A permitted raw upgrade returns 101. These are transport outcomes,
not application acknowledgements or successful authentication. Browsers often
hide handshake response details; do not parse a browser's generic connection
error as a definite token failure. Polling and normal WebSocket upgrade remain
supported. Do not work around a failed polling policy with websocket-only.
Maximum incoming transport payload remains 8192 bytes.

Account authentication stays on protected HTTP routes and host events. A
successful connection with no JWT still gets `UNAUTHORIZED` on `host.bind`.
An unbound socket gets `FORBIDDEN` on `state.sync`; guest admission/restoration
uses the room credential contract. Foreign owners, expired and revoked tokens
remain subject to the existing checks. No domain or persistence changes occur.
Helmet is unchanged; broader CSP work remains [#28](https://github.com/CusmaLinux/robinhoot/issues/28).

## Executable integration sequence

Register/login through the HTTP contract, create and save a hostable quiz, then
`POST /rooms` with `{quizId,requestId}` and `Authorization: Bearer <accessToken>`.
Expect 201 with `{roomId,pin,phase,revision,createdAt}`. `/api` is not an endpoint
prefix: Swagger UI is enabled only outside production by the normal bootstrap.
Never enable production documentation just to complete this check.

Use Socket.IO 4 on the API origin with its default `/socket.io/` transport path
and `/` namespace. Browser Origin is supplied by the browser:

```javascript
const host = io(apiOrigin, { auth: { token: accessToken } });
const guest = io(apiOrigin);
const ack = async (socket, event, input) => {
  const result = await socket.timeout(5000).emitWithAck(event, input);
  if (!result.ok) throw new Error(result.error.code);
  return result.data;
};
await ack(host, 'host.bind', { roomId });
const joined = await ack(guest, 'lobby.join', {
  pin, nickname: 'Alice', requestId: crypto.randomUUID(),
});
const current = await ack(host, 'state.sync', { roomId });
// Subscribe to question.opened/question.revealed before issuing commands.
const opened = await ack(host, 'host.start', {
  roomId, commandId: crypto.randomUUID(), expectedRevision: current.revision,
});
const answer = {
  roomId, questionId: opened.questionId,
  submissionId: crypto.randomUUID(), optionId: opened.question.options[0].id,
};
const receipt = await ack(guest, 'answer.submit', answer);
```

Acknowledgements use `{ok:true,data}` or `{ok:false,error:{code,message}}`.
Joining emits `lobby.roster` with roomId, revision, phase and safe roster fields.
Opening returns and broadcasts `question.opened` with `phase: question_open`,
questionId, safe question, revision, openedAt, deadline, serverNow and
`timeUnit: milliseconds`. `serverNow` can differ between snapshots captured at
different instants. Epoch timing is in milliseconds; authored `durationSeconds`
is in seconds. For 20 seconds, deadline minus openedAt is 20000.
Multiple-choice labels are A/B/C/D; True/False labels are True/False with their
fixed UUIDs. Correct IDs are omitted until `question_reveal`. Later progression
and `finished` are covered by [game progression](game-progression.md) and
[finalization](game-finalization.md); terminal cancellation is `closed`.

Acceptance is not correctness: receipt has roomId, questionId, submissionId,
optionId, accepted:true, acceptedAt and acceptance revision. Retrying the same
answer returns the same receipt. After reconnection, send
`session.restore {roomId,credential:joined.credential}` from a new guest socket.
Its private result retains playerId and includes the current state and that
player's acceptedAnswer. The old socket loses authority. State revisions describe
current room state; receipt revisions describe original acceptance. Never publish
guest credentials or JWTs in roster events, URLs or evidence.

## Executable verification

[Evidence](../deployment/evidence/api-63/README.md) separates local suites,
the historical failure before #84, and current passing deployed checks. The
local e2e suite verifies explicit Origin headers, exact preflight, blocked
previews/null, rejected Socket.IO clients, authorization with/without Origin,
and complete HTTP/live flows over all three transports. The new executable
runs that authenticated deployed sequence reproducibly and is exercised against
the local real API in CI. These are Node clients, not browser/device acceptance.

For credential-free readiness, preflight, polling and raw HTTPS upgrade checks:

```sh
node scripts/verify-ui-origin.mjs /tmp/api63-transport-new.json
```

The probe closes upgrades immediately and retains no session IDs/tokens. It
exits nonzero on a transport-policy mismatch. Passing it alone is insufficient
for authenticated acceptance; the bounded approved run below supplies that
evidence. #62 operational/predecessor prerequisites are complete through #87.
UI implementation and actual-browser product rehearsal stay in the separate
repository. No classroom workload, restart or recovery claim is made here.

## Deployment reconciliation — 2026-12-04

The origin policy is merged in [#84](https://github.com/CusmaLinux/robinhoot/pull/84)
and included in v0.1.1/v0.1.2. The earlier failed probe remains historical.
[The current #62 transport evidence](../deployment/evidence/api-62/transport-2026-12-04.json)
passes at revision `3593ca1b6d7364a849bd78d441b177092783e3a2`: exact UI
HTTP/preflight access, accepted polling/WSS, rejected disallowed live handshakes
and permitted absent-Origin clients. That credential-free observation alone did not complete authenticated
deployed integration under task 2.2; the following run closes that gate. The predecessor is now synced and archived;
the full pilot remains open; the later authenticated acceptance is below. No provider setting
was changed for this probe. Earlier publication/deployment status statements
describe the original 2026-12-02 work only.

## Authenticated deployed acceptance — 2026-12-04

[The current #63 evidence](../deployment/evidence/api-63/README.md) now completes
task 2.2. An explicitly authorized synthetic run verified HTTP registration/login,
owned quiz/room creation, host binding, guest roster/question broadcasts, timing,
labels, acceptance, restoration/replay and cancellation on Render v0.1.2 using
polling, direct WebSocket and a verified polling upgrade. A fresh transport probe
also passes the origin allowlist. Earlier pending-gate statements above describe
the historical checkpoint; authenticated deployed evidence is now available.

`pnpm run verify:ui-session` supplies the repeatable authenticated check. It
requires exact API/UI origins, expected revision and an explicit synthetic-data
target; consult its [operator safeguards](../deployment/evidence/api-63/README.md#reproduction-and-safeguards)
before running. Each run creates a new account and quiz; shared-service writes
require approval. No existing production credentials are needed. Local safety
and e2e tests run in CI. Production local-origin access was not enabled.

This confirms the API contract with Node clients, not browser UI behavior or
capacity. True/False/image examples retain their existing local contract coverage;
this deployed sequence uses one multiple-choice question. #64–66 retain session
failure, workload and final handoff verification. Broader CSP remains #28.
