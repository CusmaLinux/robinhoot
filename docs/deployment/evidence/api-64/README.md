# API #64 — session availability and isolated failure rehearsal

Date: **2026-12-04 America/Bogota**.
Issue: [#64](https://github.com/CusmaLinux/robinhoot/issues/64).
Base: `b5f5400c4b917922db7773de41c4f8f041f308f2` (merged #88).
Branch: `64-stale-session-recovery`.

The API now returns `SESSION_UNAVAILABLE` for missing-room restoration, sync and
answer requests, including new sockets after restart and obsolete bound sockets.
Exact payload validation and restore admission limits precede availability;
availability precedes actor binding. Existing rooms still require their original
host/guest authority. Retained closure tombstones continue returning `ROOM_CLOSED`
with their reason. No live recovery, migration or deployment is included.

## Actual evidence and limits

All mutating/failure checks below ran against isolated loopback API processes and
PostgreSQL 16 container `robinhoot-api63-origin-verification`, database
`robinhoot_origin_test` on **127.0.0.1:55465**. Credentials are test-only. The
existing port-5432 database, retained Neon recovery project, private fixtures and
backup files were not used. Render was not restarted, faulted, redeployed or
mutated. This is local staging contract evidence; it is not evidence of this new
revision running on Render or of browser navigation/capacity. No second hosted
staging service or private Neon network is required or asserted.

| Behavior | Actual verification |
| --- | --- |
| Missing-room error | Observed red/green HTTP/Socket.IO tests: expired finished-room restore first returned `INVALID_CREDENTIAL`; fresh sync and answer returned `FORBIDDEN`; obsolete host restore returned `SESSION_ALREADY_BOUND`. Each now returns `SESSION_UNAVAILABLE`. |
| Expiry | Real Socket.IO clients with only the room runtime controlled verify thirty-minute lobby expiry and 120-second host timeout: `ROOM_CLOSED` while the five-minute closure exists, then `SESSION_UNAVAILABLE` for restore/sync/answer. Finished results disappear at ten minutes without deleting owned history. |
| PIN reuse | Only the PIN generator is controlled to force a collision after cancellation/closure expiry. Old guest, old host and new sockets cannot restore, sync or submit to the old UUID. The old secret with the new UUID returns `INVALID_CREDENTIAL`, and sync remains `FORBIDDEN`. New room state stays identical until a fresh admission. Existing cross-room sync/answers still return `FORBIDDEN`. |
| Process restart | `scripts/session-restart.test.mjs` starts the compiled real AppModule in one child process, commits a mixed quiz and report through HTTP/Socket.IO with real ten-second questions, then creates another active room and accepts an answer. It stops that process and starts a fresh process/pool against the same SQL database and signing secret. Old restore, sync, accepted-answer retry and new submission all return the exact unavailable error. Current account authentication cannot bind the old room. |
| Durable ownership | After that actual restart, owner login retrieves the exact saved mixed quiz, report and history; foreign owner reads remain 404 and their history empty. Guest credentials confer no report access. A fresh room has a distinct UUID and empty roster; it is cancelled at the end. |
| Temporary guest disconnect | Existing real-client rehearsal loses an answer acknowledgement, reconnects during open and after reveal, restores the same player/receipt, preserves the original deadline and scores exactly 1,000 once. |
| Host expiry/return | The same rehearsal signs an actually expired JWT and receives `UNAUTHORIZED` from `host.bind`; a foreign owner receives `FORBIDDEN`. A real HTTP login and host return at room-time 119999 ms recover the same reveal/revision, without extending the question deadline. TCP and account validation use real time. |
| Late answer | Real clients verify `LATE_ANSWER` for new submissions at/after the exact deadline, including with the room scheduler deliberately withheld. Accepted retries retain their original receipts while live state exists. |
| Actual storage rejection/recovery | A transaction-local PostgreSQL CHECK constraint rejects real report inserts. Through `host.finish`, the API returns `REPORT_SAVE_FAILED`, `retryable:true` and the documented safe message. Reveal, revision and score stay unchanged, no completion event appears and HTTP report read is 404. Removing the constraint and retrying the same command produces one owned report/event and stable repeated acknowledgement. This is a real SQL write rejection, not a network-outage claim. |

The SQL fault is contained in the existing rollback-per-test boundary; it never
changes migrations or shared/provider configuration. The restart test commits
only fresh synthetic accounts/quiz/report in the disposable test database so a
second process can read them. It generates credentials in memory, does not read
`.env` files, and retains no password/token file. These isolated test records
remain in the stopped container; no test-data deletion was performed. All child
API processes and sockets close in cleanup. Partial fixtures can remain on
failure; a repeat uses fresh generated identities.

## Reproduce

Use an explicitly selected, migrated loopback database ending in `_test`, with
explicit DB_HOST/DB_PORT/DB_NAME/DB_USER/DB_PASSWORD. The real-process test rejects
DATABASE_URL, non-loopback hosts and missing connection parameters before it
starts any API or writes data. Never substitute the existing default database
or production credentials. Build first:

```sh
pnpm run build
# Set only the explicitly selected local test DB_* values in this shell.
pnpm run test:session-restart
pnpm exec jest --runInBand
pnpm exec jest --config test/jest-integration.json --runInBand
pnpm exec jest --config test/jest-e2e.json --runInBand
```

CI runs the compiled-process restart check before its existing e2e suite using
its disposable PostgreSQL service. HTTP/Socket.IO payloads and error precedence
are in the [session availability contract](../../../contracts/session-availability.md);
[state/sequence diagrams](../../../architecture/lobby-admission.md#missing-live-sessions-64)
explain lifecycle and durable-history boundaries.

Final verification counts and source fingerprints are recorded in
[local verification](local-2026-12-04.json). The pilot's tasks 2.3–2.4 have isolated
staging evidence; workload and final handoff remain #65–66. Do not archive the
full `prepare-professor-pilot` change. A shared-service outage rehearsal or
publishing/deploying this revision requires its own authorization.
