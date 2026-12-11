# Release deployment: Render Free and Neon Free

This is the selected MVP deployment target, replacing the Oracle proposal.
The API is one Nest process on Render. PostgreSQL is persisted in Neon and
accessed over the public internet with certificate-verified TLS. This deliberately
replaces #62's original private-network database assumption; it is not a private
network connection. No UI assets are hosted here.

## Why deploy releases instead of every merge?

CI checks PRs and pushes to `main`. Publishing a stable GitHub release named
`vMAJOR.MINOR.PATCH` selects the deployment boundary. A merge alone deploys nothing.

- Each replacement process loses active in-memory games, including during an
  otherwise healthy rolling deployment. Release outside classroom sessions.
- Releases group related changes behind a named version and explicit notes.
- A known image digest makes diagnosis and compatible rollback reproducible.
- The tradeoff is that fixes wait for a release. Publish a small patch release
  for an urgent fix; do not bypass CI.

Deploying each merge is reasonable later with a separate staging environment,
safe migrations and a strategy for draining/recovering active games. Release
deployment does not prevent Render itself from restarting or sleeping a service.

## What the automation does

```mermaid
sequenceDiagram
    participant Maintainer
    participant Actions as GitHub Actions
    participant Registry as GHCR
    participant Render
    participant Neon
    Maintainer->>Actions: Publish stable release
    Actions->>Actions: Verify tag belongs to main and exact commit passed CI
    Actions->>Registry: Build and publish container (no runtime secrets)
    Actions->>Render: Secret deploy hook with immutable image digest
    Render->>Registry: Pull image
    Render->>Neon: Run compiled migrations over verified TLS
    Render->>Render: Start one Nest process
    Actions->>Render: Poll /health/ready
    Render->>Neon: Check connectivity
    Render-->>Actions: Ready with expected commit revision
```

CI also builds and starts the actual production image against a dedicated
PostgreSQL service, verifies readiness, and restarts it to check migration
idempotence. No CI test connects to the deployed Neon database.

Deployments are serialized and not cancelled in flight. GitHub concurrency can
replace an older pending run with a newer one; it is not a FIFO release queue.
The deploy job uses the `production` GitHub Environment. Enable required reviewers
there if you want approval before contacting Render, and restrict its deployment
branches/tags to the trusted release workflow refs. Protect `main`, release tags
and changes to `.github/workflows/` in repository settings.

## Credentials and configuration

Never paste real secrets into issues, PR descriptions, chat, release notes or
committed files. Never pass runtime secrets as Docker build arguments.

| Location | Name | Purpose |
| --- | --- | --- |
| GitHub repository variable | `DEPLOY_ENABLED` | Set `true` only after Render is configured; otherwise only images are published |
| GitHub `production` environment variable | `API_BASE_URL` | Exact HTTPS API origin, e.g. `https://robinhoot.onrender.com`, without paths |
| GitHub `production` environment secret | `RENDER_DEPLOY_HOOK_URL` | Service-scoped deploy capability copied from Render |
| Render secret environment variable | `DATABASE_URL` | Neon's **direct**, unpooled PostgreSQL connection URL |
| Render secret environment variable | `JWT_SECRET` | At least 32 characters and three character classes |
| Render environment variable | `NODE_ENV` | `production` |
| Render environment variable | `TRUST_PROXY_HOPS` | `1` for Render's direct ingress; reassess if adding another proxy/CDN |
| Render environment variable | `CORS_ORIGIN` | Exact comma-separated UI origins, no trailing slashes |

`GITHUB_TOKEN` is provided automatically by Actions, with package-write access
only in the image job. No personal GitHub token, Render account-wide API key,
Neon API key or database password is needed in the CD workflow.

For a public project, make the GHCR package public so Render can pull without a
registry secret. New packages may default to private. If the package must remain
private, configure a dedicated `read:packages` token as a Render registry
credential, grant it access only to this package, and rotate it separately.

The Docker build context uses an allowlist, excluding environment files, Git
metadata and unrelated workspace data. The runtime uses a non-root user and
production dependencies. Swagger is a runtime dependency because bootstrap
imports it even when production disables its routes.

## Teacher registration environment

Set these values under **Environment** on the Render API service when preparing the teacher verification rollout. See the [hosted environment example](contracts/teacher-email-verification.md#hosted-on-render) for a complete set of values. Keep the roster in Neon and use the [CSV import](contracts/teacher-email-verification.md#maintain-the-institutional-roster) for routine changes.

| Variable | Render configuration |
| --- | --- |
| `DATABASE_URL` | Keep the existing secret for the direct Neon database connection. The roster uses this same database. |
| `CORS_ORIGIN` | Include `https://robinhoot-ui.pages.dev` exactly, without a trailing slash. Retain other intentionally allowed origins in the comma-separated list. |
| `REGISTRATION_MODE` | Keep `closed` until the release, UI route, and localhost Gmail flow are ready. Use `verification` for the first hosted check with a controlled inbox, then import the institutional roster. |
| `VERIFICATION_UI_URL` | `https://robinhoot-ui.pages.dev/verify-teacher` |
| `GMAIL_CLIENT_ID` | OAuth client ID created for Gmail API delivery. |
| `GMAIL_CLIENT_SECRET` | OAuth client secret stored only in the API environment. |
| `GMAIL_REFRESH_TOKEN` | Secret refresh token authorized by `cusmalinux.robinhoot@gmail.com` for `gmail.send`. |
| `EMAIL_DOMAIN` | Optional. The API uses `itp.edu.co` and accepts that same value if explicitly configured. |
| `EMAIL_EXCEPTIONS` | Optional. Store approved external addresses as a comma-separated list in the private API environment. |

If you configured earlier prefixed versions of the settings above, move their values to the new names when updating the release. If `TEACHER_EMAIL_ALLOWLIST` was configured previously, convert it to the one-column CSV and import it before inviting teachers. After confirming the import, remove the old variable from Render. The API reads the institutional roster from PostgreSQL.

The container applies both teacher migrations at startup. An authorized operator can run the CSV import from a trusted workstation using a temporary direct URL for the same Neon database. Adding a teacher is a database operation and takes effect without a Render restart. Verification mail uses the Gmail HTTPS API on port 443, so it can run on Render Free. The Gmail API settings replace `TEACHER_SMTP_APP_PASSWORD`. [Authorize the Gmail sender](contracts/teacher-email-verification.md#authorize-the-gmail-sender) · [Render email delivery](https://render.com/articles/can-i-send-email-over-smtp-from-render)

## First deployment

1. In Neon, select the project/database intended for the deployed API. Choose a
   Render region near the Neon region. Copy the **direct** connection string
   with pooling disabled. Store the API credential as a Render secret. The API and migrations parse
   `DATABASE_URL` and enforce certificate verification even if the supplied URL
   has `sslmode=require`. URL query options cannot disable TLS verification.
   Existing `DB_HOST`/`DB_PORT`/`DB_NAME`/`DB_USER`/`DB_PASSWORD` remain available
   for local PostgreSQL. URL configuration takes precedence.
2. Merge the implementation and wait for the `main` CI run to finish successfully.
   Leave the repository variable `DEPLOY_ENABLED` absent or `false`.
3. Publish a GitHub release, for example `v0.1.0`, using that exact tested commit.
   Do not mark it as a prerelease. The workflow publishes
   `ghcr.io/cusmalinux/robinhoot:sha-<commit>` and records the immutable
   `ghcr.io/cusmalinux/robinhoot@sha256:<digest>` in the image job summary.
   No Render deployment is attempted yet. If CI was still pending, rerun the
   failed workflow after CI passes.
4. In GitHub's organization Packages page, open the `robinhoot` container package
   and make it public (or configure a private registry credential as above).
5. In Render: **New → Web Service → Existing Image**. Paste the digest URL from
   the workflow summary. Choose **Free**, select a nearby region, and configure
   the environment variables listed above **before** starting the service.
   Generate the JWT secret locally, for example with
   `openssl rand -base64 48`; add a fixed `Rh!` prefix to ensure the application's
   character-diversity rule is met. Keep the image's default startup command.
6. Set Render's health check path to `/health/ready`. Render provides the public
   HTTPS endpoint and WebSocket support. Keep one instance. The container binds
   to `0.0.0.0` and honors Render's `PORT` variable. Do not set `RELEASE_SHA` in
   Render: the image carries the verified source revision.
7. Copy the service's secret **Deploy Hook** from Settings into GitHub:
   **Settings → Environments → production → Environment secrets →
   RENDER_DEPLOY_HOOK_URL**. Add the public API origin as `API_BASE_URL` in the
   same environment's variables. Set repository variable `DEPLOY_ENABLED=true`.
   For image-backed services there is no Git-push auto-deploy to enable.
8. In Actions, manually run **Release deployment** from `main` with the existing
   release tag, mode `deploy-existing`, and the `sha256:...` digest from the
   image job summary. This verifies the complete CD path
   without rebuilding the image. Future published stable releases deploy
   automatically after their exact-commit CI verification.

If you need to create the first image again, dispatch mode `publish`; it only
publishes an image and never contacts Render. Do not delete deployed image
digests from GHCR: Render may need to pull them again after a restart.

## Verification and recovery

`GET /health/ready` is public, bypasses the HTTP rate limiter, and is not cached.
Healthy responses are `200 {"status":"ok","revision":"<commit>"}`. A failed
database probe returns `503 {"status":"unavailable"}` without connection strings
or driver errors. This proves process/database connectivity, not full schema,
ownership, HTTP/Socket.IO contract or classroom capacity correctness. The pool
limits connection acquisition to 10 seconds and queries to 5 seconds; migration
queries are not subject to that short query timeout.

The deployment helper sends the digest through Render's `imgURL` parameter,
rejects redirects, and waits for readiness **with the expected revision**. A
healthy old version cannot satisfy deployment verification. Requests and polling
are bounded; failures direct the operator to Render without logging secret hook
URLs or provider response bodies. A timeout does not cancel a Render deployment;
inspect the dashboard before retrying. The probe may finish before Render has
retired the old process, so do not invite participants until rollout has settled.

In production `/api` and `/api-json` are intentionally unavailable. REST routes
retain their existing paths. Swagger verification belongs to a separate staging
deployment using `NODE_ENV=staging`.

Migrations run before listening on every container startup because Render Free
does not provide pre-deploy commands. Kysely records applied migrations and locks
concurrent runners. Use additive, backward-compatible changes while the previous
process can still run. If migrations fail, the API does not start. Check migration
names/status in Render logs; raw database errors are intentionally suppressed.
Do not change the initial Neon password merely by editing another environment
value; rotate the database role password in Neon and update Render together.

For a compatible rollback, dispatch `deploy-existing` with the earlier published
release tag and that deployment's exact image digest from the job summary.
It verifies the image's source-revision label matches the release commit, and does not rebuild or resolve
a mutable convenience tag. Never use `publish` as rollback: rebuilding can change base layers and
overwrites the convenience SHA tag. Keep known-good digests in release notes or
the workflow summaries; Render's dashboard can select a retained digest directly.
The workflow does **not** run down migrations or restore an old database. Check
reader/schema compatibility first; use a forward fix for incompatible migrations.
Every rollback/restart loses live rooms but preserves saved quizzes and completed
reports in Neon. Drain/finish games and announce maintenance first.

## Portability

The runtime uses Node, standard PostgreSQL (`pg`/Kysely), environment variables
and an OCI image. No Render/Neon SDK enters application code. On a VM or another
container provider, run the same digest with runtime environment secrets, one
replica, a TLS proxy and `/health/ready` checks. For a local/private PostgreSQL
without public TLS, use `DB_*` instead of `DATABASE_URL`. Override the startup
command with `node dist/database/migrator.js` for a separate migration job and
`node dist/main.js` for the API when the host supports pre-deploy jobs.

The published platform is `linux/amd64`, as required by Render. Rebuild for
`linux/arm64` or publish a multi-platform image if migrating to an ARM VM. Replace
the `deploy` job/provider helper; retain image publishing, CI and release checks.

## Free-tier limits and remaining pilot work

Render Free can sleep after 15 minutes without traffic and may restart at any
time. Cold starts and Neon compute wake-ups can delay the first request. A
release schedule cannot prevent those platform interruptions. This is a demo/MVP
setup, not an availability guarantee. Keep usage within each provider's current
free allowances; do not add artificial keep-alive traffic to evade sleeping.

This work supplies the container/deployment groundwork shared with #21 and #40.
Their broader checklists are not automatically complete: #21 originally names
Docker Hub and #40 originally requires every-main-push CD; this selected design
uses GHCR and release CD. Issue #62 is not complete until actual hosting/UI
origins, workload and retention decisions, predecessor archival, staging contract
verification, and a non-production backup/restore rehearsal are recorded. #63
still owns full authenticated deployed REST/Socket.IO verification. Both HTTP
CORS and Socket.IO admission now use the shared exact-origin policy merged in
#84; the 2026-12-04 public transport probe passes.

### Agreed pilot retention — 2026-12-03

The maintainer chose to keep completed reports throughout the pilot, then
manually delete test reports and their embedded player nicknames when the pilot
ends. No fixed 30-day or 90-day expiry applies. The maintainer is responsible for
identifying the end of the pilot and arranging the manual cleanup. This decision
does not authorize deleting data now. Saved quizzes and accounts are outside
this cleanup scope.

No automatic deletion is implemented. Before cleanup, identify the test reports
explicitly and review the procedure; application deletion must not be described
as erasing copies in backups. Backup retention and the tested cleanup procedure
still need to be documented before the pilot's operational acceptance is complete.

The release workflow does not create backups. The separate, non-production
[Neon recovery rehearsal](deployment/recovery-rehearsal.md) passed on 2026-12-04,
including owned quiz/report retrieval after restore. It does not establish a
scheduled production backup policy. Never restore over the live pilot database
as a test.

References: [Render Free](https://render.com/docs/free),
[image deployment](https://render.com/docs/deploying-an-image),
[deploy hooks](https://render.com/docs/deploy-hooks),
[Neon TLS](https://neon.com/docs/connect/connect-securely),
[GitHub environment secrets](https://docs.github.com/en/actions/how-tos/security-for-github-actions/security-guides/using-secrets-in-github-actions).

## Local implementation evidence — 2026-11-04

230 unit tests, 181 integration tests and 136 e2e tests pass. Ten deployment
helper behaviors cover exact-commit successful CI, stable-release/main checks,
bounded readiness with release identity, redirect rejection, configuration
validation and secret-safe failures. The real production image builds with the
existing pnpm dependency-build policy, runs compiled migrations, serves readiness
with its source revision, supports registration/bcrypt login, and disables
production Swagger. Container restart repeats migrations safely. Source/test
types, formatting, workflow/actionlint checks and strict OpenSpec validation pass;
ESLint retains only two inherited auth-test warnings. Database checks use only
the disposable `robinhoot_cd_test` on loopback port 55462. Fallow's audit passes
with no introduced findings; inherited advisory findings remain. No live Render
service, Neon credentials, hosted rollout or backup/restore rehearsal was used
for this evidence.

## Separate UI origin verification

See [API #63 transport policy and deployment gate](contracts/separate-ui-origins.md).
Production startup now requires an explicit valid `CORS_ORIGIN`. For the accepted
UI use exactly `https://robinhoot-ui.pages.dev`; set it before an approved release.
Clients without Origin retain normal authorization. Both HTTP CORS and live
handshake admission must be verified after release; local success is not deployed
evidence. Read-only probe: `node scripts/verify-ui-origin.mjs /tmp/api63-after.json`.

## Operator startup and failure triage

Use the selected release image and keep one Nest process/instance. The maintainer
confirmed on 2026-12-04 that the API runs as one Render Free service instance;
recheck that setting if the hosting configuration changes. A public probe alone
cannot prove instance count. Store database/JWT/deploy-hook secrets only in
their documented secret locations. Production needs the exact UI origin; local UI
`http://localhost:5173` belongs only in the local configuration.

1. Before an authorized release, stop admissions and finish active games. Record
   the current release tag, source revision and immutable image digest privately
   or in credential-free release evidence. Confirm the new reader/schema remains
   compatible with saved mixed-format quizzes and reports.
2. Let the image startup run compiled migrations before listening. A migration
   failure exits nonzero and prevents API startup. Inspect migration names/status
   and generic failure messages; do not publish raw driver errors, environment
   dumps or connection URLs. Fix configuration/connectivity before retrying.
3. Check `/health/ready`: 200 with `status: ok`, expected revision and `no-store`.
   A 503 `status: unavailable` means the process answered but its database probe
   failed. A refused connection/timeout can mean process failure, ingress trouble
   or provider wake-up; check Render status/logs rather than diagnosing from a
   timeout alone. An idle-pool error is logged as `Idle PostgreSQL connection failed`
   without its underlying connection details. No readiness payload proves full
   schema correctness or game capacity.
4. Verify REST at its existing paths, configured UI preflight and both polling/WSS
   handshakes. Production `/api` and `/api-json` must stay disabled. Verify Swagger
   only in isolated staging (`NODE_ENV=staging`), then verify authenticated game
   interactions there. Do not host a frontend from this image.
5. If a release fails, inspect whether Render is still replacing a process before
   retrying. Request a compatible rollback using the retained release tag/digest
   and `deploy-existing` procedure above. Never run down migrations or restore
   an older database as an automatic rollback. Incompatible data needs a forward
   fix or separately reviewed recovery. Restart/rollback loses active in-memory
   games; persisted quizzes and completed reports remain in Neon. Do not claim
   old room sessions can be restored after replacement.

Releases, rollback and provider changes need a separate request. These steps are
operator guidance; this verification did not perform a production rollback or
inject a production failure. Live clients still use the documented explicit
acknowledgements/errors; broader room/join/disconnect telemetry remains pilot
follow-up. No new monitoring platform is needed for the minimal readiness signal.

Current issue #62 evidence and separate pilot follow-up:
[issue #62 verification](deployment/evidence/api-62/README.md).

## Pilot integration handoff

The [operator/UI handoff](contracts/pilot-handoff.md) consolidates account expiry,
guest/host restoration, command retry, media metadata, ranking/count semantics,
measured one-classroom limits, retention and restart behavior. The
[API evidence matrix](deployment/evidence/api-66/README.md) records distinct local,
Neon recovery and deployed Render evidence, with revision boundaries. UI/device
accessibility and the unaided professor rehearsal remain external product work.
