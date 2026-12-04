# Neon recovery rehearsal — issue #62

Status: backup/restore rehearsal passed on 2026-12-04 against the isolated Neon
test project. [Sanitized evidence](evidence/api-62/recovery-2026-12-04.json)
records each completed stage. Production data and Render settings were unchanged.
The maintainer chose to retain the test project and private artifacts for now;
see the retention decision below.
See [operator notes](../deployment.md).

## Resources and handoffs

1. Maintainer creates a separate Free Neon project `robinhoot-recovery-test`,
   matching the production PostgreSQL major version and region. Do not connect
   Render to it. Do not fork or copy production data into this project.
2. Maintainer creates two empty databases in the test project:
   `robinhoot_recovery_source_test` and `robinhoot_recovery_restore_test`.
3. Maintainer copies their direct, unpooled connection URLs into the ignored
   `.env.recovery.local` file, using `.env.recovery.example` as the template.
   The project ID and direct endpoint hostname are public identifiers and can
   be shared; passwords, full URLs and API/session credentials stay local.
4. Agent validates the expected project/endpoint/database identities and rejects
   blank values, pooled URLs, equal source/destination databases, unexpected
   names, or the known production endpoint. Confirm identity in Neon Console as
   well: database naming alone is not proof of isolation.
5. Agent starts an isolated local API on an unused loopback port with only the
   source test URL, applies migrations and creates synthetic owner/foreign-owner
   accounts, an owned mixed quiz and a durable completed game report through
   HTTP and real Socket.IO clients. Stop this API before exporting the source.
6. Agent uses a PostgreSQL client version matching the Neon server major version
   through Docker. Export a custom-format dump, with verified TLS and credentials
   supplied privately rather than printed or embedded in command arguments.
   Keep dump files and private fixture snapshots in ignored `artifacts/recovery/`
   with restrictive permissions. Record tool version, exit status and checksum.
7. Before restore, verify the destination has no application tables. Refuse a
   nonempty destination: do not use `--clean`, drop schemas or overwrite records.
   Restore with `pg_restore --no-owner --no-acl --exit-on-error` into the explicitly
   identified restore database. Do not run migrations first in that destination.
8. Agent starts a fresh local API/pool with only the restored URL. Through the
   API, verify login, exact owned quiz/report content, nicknames, answer counts,
   scores and foreign-owner denial. Database counts alone are insufficient.
9. Agent records sanitized evidence, outcome and limitations. No tokens,
   passwords, connection URLs or private payloads enter committed evidence.
   A database restore does not recover process-local live games.
10. Maintainer reviews results and confirms temporary-resource cleanup. Agent
    stops only rehearsal-owned processes and removes approved local private
    artifacts. Maintainer removes the temporary Neon project. No production
    report, account, quiz, backup or provider setting is deleted by this rehearsal.

The exported backup and restored data use only synthetic identities. This test
is distinct from deleting identified pilot reports/nicknames at the pilot's end;
that later operation needs its own reviewed targets and backup-copy handling.

## Execution prerequisites

Before any database operation, supply the private test configuration and verify
the account's Free allowances. If the Console requests a paid resource or plan
upgrade, stop at that screen. Only Docker is currently available locally;
`psql`, `pg_dump` and `pg_restore` are not installed on the host. Docker-based
tool execution and actual recovery scripts will be verified before the data step.

## Verified execution — 2026-12-04

The test project is `long-king-51321058`, PostgreSQL 18.7 in AWS Ohio. The initial
private source/restore URLs were reversed; their local field assignments were
corrected before the first database connection. Both databases were confirmed
empty using read-only transactions. TLS was verified on the actual pg client
socket: `pg_stat_ssl` behind Neon's proxy describes the internal hop and is not
evidence that the external client connection lacks TLS.

Built the API at commit `3593ca1b6d7364a849bd78d441b177092783e3a2` and ran these
commands sequentially from the repository root, using the private configuration:

```sh
node scripts/recovery/config.test.mjs
pnpm run build
node scripts/recovery/run.mjs preflight
node scripts/recovery/run.mjs seed
node scripts/recovery/run.mjs backup
node scripts/recovery/run.mjs restore
node scripts/recovery/run.mjs verify
```

The source API used the real AppModule, validation, HTTP handlers and Socket.IO
gateway on an ephemeral loopback port. It was not the production main bootstrap;
this rehearsal does not retest public TLS/proxy/Swagger routing. Two synthetic
accounts and one two-question mixed-format quiz were created. A real guest
answered both questions, waited for real deadline reveals and finished with 2000
points. The report includes the synthetic nickname, image metadata and both
question types; its stored HTTP response equals the confirmed finish report.

Both rehearsal API processes were stopped by the harness. PostgreSQL 18.7
`pg_dump` produced a private custom-format backup. `pg_restore` exited zero in
one transaction into the empty restore database without `--clean` or drops.
A fresh local API/pool verified owner login, exact quiz/report/history equality,
foreign quiz/report 404 responses and an empty foreign report list. This verifies
data recovery independently of process-local live rooms. Configuration rejection
checks and script syntax/formatting checks pass. Task 1.4 has evidence; this alone
does not complete all #62 acceptance criteria or authorize archival of the pilot.

Artifacts are under ignored `artifacts/recovery/api62-20261204/`, with directory
mode 700 and files mode 600. They contain only synthetic rehearsal data but include
account credentials and hashes: do not attach them to PRs. The committed evidence
contains only stage outcomes, versions, a dump checksum and non-secret identifiers.
Removal is optional after review and requires explicit maintainer confirmation;
no automatic cleanup of the project, dump, fixtures or private URLs is performed.

## Repeat and failure handling

This harness deliberately targets only the approved test project ID, exact direct
host and exact source/restore database names. A new test project requires review
and an explicit guard update, not bypassing validation. Empty-database checks
refuse reseeding or restoring onto existing data. Do not blindly rerun all stages
after success or an interrupted write. Inspect the private diagnostics and actual
test state first. A Docker tool timeout is not proof that a remote operation was
cancelled. No stage automatically retries migrations, seeding or restoration.
Creating a clean replacement test destination is a separate maintainer handoff.

References: [Neon plans](https://neon.com/pricing),
[PostgreSQL dump/restore on Neon](https://neon.com/docs/import/migrate-from-postgres).

## Rehearsal resource retention decision — 2026-12-04

The maintainer accepted keeping `robinhoot-recovery-test` for future practice and
retaining the current private backup through PR review. Cleanup is deferred, not
a condition that invalidates the completed restore test. No deletion is authorized.
Keep this project test-only and monitor its free-tier usage. A new rehearsal
needs a reviewed empty destination; the existing restored database must not be
overwritten. Repeat verification after significant schema changes and agree a
regular rehearsal cadence before relying on production recovery. This one-time
rehearsal does not establish scheduled production backups or their retention.
