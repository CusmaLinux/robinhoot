# API #65 — classroom workload evidence

Date: **2026-12-04 America/Bogota**. Base: `5313f7735d918728973471e955734a4a20ee4258`
(merged #89). Branch: `65-classroom-capacity`.
Issue [#65](https://github.com/CusmaLinux/robinhoot/issues/65) covers pilot tasks
3.1–3.2. **Deployed acceptance remains pending.** No shared-service workload,
release, restart, provider change, production SQL test or data deletion was run.
The earlier #63 authorization covered its completed bounded integration run;
it does not authorize this workload. Tasks 3.3–3.4 remain #66. Do not archive the
full pilot or infer Render capacity from these local results.

## Workload and measured envelope

The reproducible rehearsal starts the compiled real AppModule in a fresh loopback
child process for each scenario, with real Socket.IO clients and committed SQL
reports in an explicitly selected local test database. It uses the actual room
runtime, ten-second deadlines and admission protection. No service, clock,
repository or scoring mock is substituted in the measured workload.

- One owner/room, **30 guests + 1 host socket**: the agreed simultaneous classroom demand.
- Three independent owners/rooms, **90 guests + 3 host sockets**: provisional
  isolation experiment, not promised pilot capacity.
- Each room plays multiple-choice then True/False, with an unfetched HTTPS image
  reference. Round one sends all thirty answers concurrently (20 correct, 10
  incorrect). Round two sends twenty (10 correct, 10 incorrect, 10 missing).
  All rooms open/submit concurrently during play.
- A guest's original receipt survives retries before and after reveal; a distinct
  second submission returns `ALREADY_ANSWERED`. A missing player's new submission
  after real reveal returns `LATE_ANSWER`. Scores are exactly 2,000/1,000/0 and
  competition ranks 1/11/21 across the three ten-player cohorts.
- Every guest's synchronized score/private receipt is checked at each reveal.
  Every observed roster, question and completion broadcast is room-local; each
  host and guest receives exactly two opens, two reveals and one completion.
  Reveals carry only that recipient's receipt and open projections omit the key.
- In three rooms, foreign-room sync and answers return `FORBIDDEN`; foreign-owner
  HTTP report reads return 404. Each owner retrieves exactly one stable owned
  report/history, including the exact mixed snapshot, standings and difficulty.
  Finalization retry returns the same report without a second broadcast.

The separate thirty-client E2E boundary check controls only the room runtime:
ten answers arrive at **T−1 ms**, ten at **T**, ten at **T+1 ms**, with scheduler
callbacks withheld. Only the first ten are accepted; scores/retries remain exact.
This proves the precise boundary through real sockets; real-time workload
measurements prove after-deadline rejection, not millisecond network scheduling.

### Contract examples exercised by the runner

HTTP setup uses `POST /auth/register` (201), `POST /auth/login` (200),
`POST /quizzes` (201), `PUT /quizzes/:id` (200) and `POST /rooms` (201).
Each room is created from its owner's saved quiz with a fresh `requestId`.
The host authenticates its socket using the account token; guests join by PIN.
The runner checks these existing payloads through actual acknowledgements:

```js
const joined = await guest.timeout(5000).emitWithAck('lobby.join', {
  pin,
  nickname: 'Room0Player00',
  requestId,
}); // {ok:true,data:{roomId,playerId,credential,state}}
const current = await host.timeout(5000).emitWithAck('state.sync', { roomId });
const opened = await host.timeout(5000).emitWithAck('host.start', {
  roomId,
  commandId,
  expectedRevision: current.data.revision,
}); // {ok:true,data:{phase:'question_open',questionId,openedAt,deadline,...}}
const answer = {
  roomId,
  questionId: opened.data.questionId,
  optionId,
  submissionId,
};
const accepted = await guest.timeout(5000).emitWithAck('answer.submit', answer);
// {ok:true,data:{roomId,questionId,submissionId,optionId,accepted:true,acceptedAt,revision}}
// Sending the identical answer again returns that identical receipt.
// A different submission ID by that player returns ALREADY_ANSWERED.
// A missing player's first submission after reveal returns LATE_ANSWER.
// A room-bound guest targeting another existing room returns FORBIDDEN.
```

After both reveals, `host.finish` uses the current revision and a fresh command ID.
`GET /reports/:roomId` returns the same report as the finish acknowledgement;
`GET /reports` returns only that synthetic owner's report. A foreign account
gets 404 for that room's report. Timing units are server milliseconds; the
server's monotonic clock enforces cutoff. See [live integration examples](../../../contracts/session-availability.md)
and [room state/sequence diagrams](../../../architecture/lobby-admission.md).
No endpoint, event or projection contract changes in this PR.

### Admission is a separate limit

The default protection allows **60 admission attempts/source/minute** and ten
per connection. The three-room scenario admits the first sixty, verifies the
61st attempt returns `ADMISSION_THROTTLED`, disconnects that probe, waits until
the next minute, then admits the remaining thirty. Existing players stay
connected. The recorded wait is outside acknowledgement timings but inside total
scenario duration. No limit is disabled and no IP is forged. Therefore a shared
classroom NAT can admit thirty; **90 instantaneous admissions from one IP have
not been demonstrated**. Reserve admission budget for retries/restoration.

Issue [#43](https://github.com/CusmaLinux/robinhoot/issues/43) asks for at least
50 concurrent connections. One classroom has 31 sockets and cannot establish
that goal. The local three-room rehearsal holds 93 sockets and exercises useful
commands/reports, exceeding fifty locally with paced admissions. This is evidence
#43 can reference, not an automatic completion of its broader implementation and
research checklist. #43 stays separate; a ninety-player experiment does not
change agreed demand from one thirty-player classroom.

### Final local measurements

Run: **2026-12-04 15:06:08–15:07:50 America/Bogota**, Node 24.22.1,
Intel i5-11300H, 8 logical CPUs, 23.25 GiB host memory. One API process per
scenario; PostgreSQL 16. The API source is main after #89 plus the fingerprinted
uncommitted verification helpers, not an identified Render release.

| Scenario       | Connected sockets | Answer ack p95 | API peak RSS | API CPU time |
| -------------- | ----------------: | -------------: | -----------: | -----------: |
| 1 × 30 players |                31 |       10.18 ms |    148.4 MiB |       1.21 s |
| 3 × 30 players |                93 |       11.42 ms |    177.9 MiB |       2.92 s |

Both runs pass all correctness checks and the provisional 500 ms comparison
for each event group. The three-room run includes a 59.07-second admission wait;
it completes in about 81 seconds versus about 21 seconds for one room.

### Measurement interpretation

[Local measurements](local-2026-12-04.json) retain run timestamps, source hashes,
hardware/runtime, sample counts, p95/max latency per event, every expected outcome,
admission wait, CPU time and peak resident memory for API/client processes.
P95 uses nearest rank (`ceil(N × .95)`) over monotonic client send-to-ack durations,
including expected errors and accepted retries; connection setup, HTTP operations
and the intentional admission wait are not acknowledgement samples. Low-count
host commands have weak percentile evidence. Polling `state.sync` samples must
not be mistaken for answer throughput. A missing ack fails the workload and is
counted as a timeout/disconnect; a failed scenario retains its partial timings.

The provisional **500 ms** target is recorded and compared, never enforced as a
universal SLA or used to hide correctness failures. There is one final measured
run per scenario, not a soak test, network/browser certification or saturation
search. Client and API share a developer machine; CPU is measured from readiness
to final verification, peak RSS is the kernel process-lifetime high-water mark
and includes startup. The same client process runs both scenarios, so its peak
RSS is cumulative. PostgreSQL/provider memory/CPU and external network latency
are not measured. Render Free/Neon resources differ from this machine.

## Reproduce safely

Build first. Set all five explicit `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` and
`DB_PASSWORD` values for the selected migrated loopback test database in the
shell; do not load production or recovery env files. The runner rejects
`DATABASE_URL`, remote hosts, missing parameters and a name not ending `_test`
before creating an API or fixtures. It has no remote target option.

```sh
pnpm run build
pnpm run test:classroom
pnpm run verify:classroom:local /tmp/classroom-local-unique.json
# The same explicit test DB configuration is needed for these suites:
pnpm exec jest --config test/jest-e2e.json --runInBand
pnpm exec jest --config test/jest-integration.json --runInBand
```

Choose a new output path for every run: the sanitized record is created with
exclusive write and never overwrites another record. A successful workload takes
about 103 seconds including the admission wait, and writes **four fresh synthetic
accounts, four quizzes and four reports** across both scenarios. Credentials and
JWT secret are generated in memory, never printed or persisted. The runner does
not seed, restore, migrate or delete data. Partial and previous-run fixtures may
remain on failure; repeated runs use new identities. Child processes/sockets
close in `finally`. Local verification used the retained PostgreSQL 16 container
`robinhoot-api63-origin-verification`, `127.0.0.1:55465`, database
`robinhoot_origin_test`. Existing port 5432 and retained Neon/private recovery
fixtures were not used. The container is stopped after verification with data
preserved. CI repeats this local workload on its disposable PostgreSQL service,
uploads the sanitized measurements, and does not assert that CI timing meets a
hosted-service SLA.

## Remaining deployed gate

Before running on `https://robinhootatsha256.onrender.com`, obtain narrow approval
for the bounded writes/load and an appropriate quiet window. Proposed maximum:
one 30-guest room then three provisional 30-guest rooms, at most 93 simultaneous
sockets, two ten-second questions per room, four new synthetic accounts/quizzes/
reports, paced admission and no unattended retries. Retain identified fixtures;
no production credential reuse or automatic cleanup. Stop on unexpected errors.
No deployment or outage injection is part of that workload. Record the actual
served revision, date, resources available to observe and healthy-network p95;
provider resource gaps must remain explicit. An approved remote runner and
provider observations still need preparation before executing that gate.

Until that approval and evidence exist, the demonstrated envelope is local only.
Tasks 3.1–3.2 remain unchecked and #65 must not be automatically closed by this
preparation PR. The supported Render classroom envelope remains unmeasured.
