# Teacher email verification

New teacher accounts in verification mode require a mailbox on the exact UniPutumayo domain `itp.edu.co` and an exact address on the private PostgreSQL allowlist. The API normalizes addresses to lowercase. An address on the separate exceptions list can qualify outside the institutional domain. Both lists use exact addresses, and every eligible mailbox must complete verification. Existing account credentials and access carry forward.

## HTTP contract

All three requests use an exact allowed UI `Origin`. For register and resend, send a fresh `recaptchaToken` for the `teacher_register` action when enforcement is enabled. Responses use `Cache-Control: no-store`.

| Endpoint                     | JSON body                                          | Success                                                                                             |
| ---------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `POST /auth/register`        | `{ email, password, browserKey, recaptchaToken? }` | `202 { "status": "accepted" }`                                                                      |
| `POST /auth/register/resend` | `{ email, browserKey, recaptchaToken? }`           | `202 { "status": "accepted" }`                                                                      |
| `POST /auth/register/verify` | `{ token, browserKey }`                            | `200` with the standard [teacher session grant](authentication.md#react-handoff) and renewal cookie |

Register and resend give the same acknowledgement for an ineligible address, an existing account, a missing pending registration at resend, a wrong resend key, exhausted limits, and any eventual delivery outcome. Use conditional copy such as “If your address is eligible, check your institutional inbox.” A pending registration cannot sign in, renew a session, or use teacher routes.

Verification returns `401 Unauthorized` for an expired, superseded, consumed, revoked, or mismatched proof. Invalid fields or unknown properties give `400`. An Origin outside the allowed set gives `403`. Valid verification requests give `503` while verification is unavailable. reCAPTCHA can reject registration or resend with its documented [public form errors](public-form-risk/README.md).

## UI flow

1. Generate a new `browserKey` from 32 random bytes using Web Crypto and encode them as unpadded base64url. Keep the key and associated email in short-lived, same-origin browser storage accessible to a new tab in the same profile. Associate the key with the signup attempt and clear it once activation succeeds or the attempt is abandoned. Reuse that key for network retries of the same attempt. Discard the password after submitting registration.
2. The email opens the configured UI page with `#token=<token>`. Read the token from the fragment and remove the fragment from history. Keep the token in memory. Show a confirmation action before sending the POST. A browser without the registration key directs the teacher to the original profile or a fresh registration.
3. On confirmation, send the token and key to `/auth/register/verify` with `credentials: 'include'`. A successful request activates the account and starts a standard session. Keep the access token in memory and let the browser handle the renewal cookie. The UI can then proceed directly to the teacher area.
4. Offer resend using the same browser key. Each send replaces the previous link and has a 30-minute lifetime. Registration and resend share at least 60 seconds between sends and five sends per address per 24-hour window. The budget window starts with the first send. Once it ends, start a fresh registration to request mail again. A restart after losing the key is also subject to the existing address budget.
5. Only one overlapping verification can succeed. After a failed or interrupted verification, use the latest link where possible. If the session response was lost after activation, try session refresh first, then ordinary sign-in if the browser received no usable renewal cookie. Delivery errors and API restarts after a send reservation are recoverable through resend within the budget.

## Rollout and Gmail API

1. Confirm the allowlist owner with the UniPutumayo contact. The institutional domain defaults to `itp.edu.co`. If the deployment sets `EMAIL_DOMAIN` explicitly, use `itp.edu.co`. Set `EMAIL_EXCEPTIONS` in the private API environment to a comma-separated list of explicitly approved external addresses if needed.
2. Apply the pending-registration and allowlist migrations and prepare the approved roster CSV. Production defaults to `REGISTRATION_MODE=closed`. Local development and tests default to `legacy`, which keeps the direct 201 fixture flow and is rejected in production. Ship and validate the verification route on the deployed UI. Use the values below for production. The CORS value is the exact origin without a trailing slash. Local verification supports plain HTTP on loopback.

   ```dotenv
   CORS_ORIGIN="https://robinhoot-ui.pages.dev"
   VERIFICATION_UI_URL="https://robinhoot-ui.pages.dev/verify-teacher"
   ```

3. Authorize Gmail API delivery for the dedicated mailbox and set the three OAuth settings on the Render API service. The API sends through HTTPS on port 443, which is available on Render Free. [Gmail send endpoint](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/send) · [Render email delivery](https://render.com/articles/can-i-send-email-over-smtp-from-render)
4. Test signup, email delivery, and activation on localhost with an inbox you control. If a hosted staging service is available, it can also exercise the deployed origin and cookies.
5. After the Render release applies the migrations and the production UI route is live, enable `REGISTRATION_MODE=verification` and repeat the check from the deployed UI. For a first rollout, leave the institutional roster empty during this check and use a controlled address in `EMAIL_EXCEPTIONS`. Import the approved roster and invite teachers after the check succeeds. To pause signup, set the mode to `closed`. Activated accounts retain login and session access. Schedule removal of abandoned pending rows using `DELETE FROM pending_teacher_registrations WHERE window_ends_at <= now() AND token_expires_at <= now();` through normal database maintenance.

## Authorize the Gmail sender

1. In a Google Cloud project you control, enable the **Gmail API**. The default Standard tier is free within its published limits. In **Google Auth Platform**, use a Personal Mode client created by the sender mailbox, or configure Branding, Audience, and Data Access for an External app. Add the scope `https://www.googleapis.com/auth/gmail.send`. The mailbox `cusmalinux.robinhoot@gmail.com` is the account that authorizes the client. Teachers only receive mail. For an External app in Testing, add the sender mailbox as a test user. [Enable the Gmail API](https://developers.google.com/workspace/guides/enable-apis) · [Google API usage tiers](https://developers.google.com/workspace/guides/quota-usage-tiers) · [Gmail OAuth scopes](https://developers.google.com/workspace/gmail/api/auth/scopes)
2. Under **Clients**, create a **Web application** OAuth client. Add `https://developers.google.com/oauthplayground` as an authorized redirect URI. Use that client's ID and secret in Google's OAuth 2.0 Playground with **Use your own OAuth credentials** checked, **Access type** set to **Offline**, and **Force prompt** set to **Consent Screen**. [Create OAuth credentials](https://developers.google.com/workspace/guides/create-credentials) · [Google OAuth Playground](https://developers.google.com/oauthplayground/)
3. In the Playground, authorize `https://www.googleapis.com/auth/gmail.send` while signed in as `cusmalinux.robinhoot@gmail.com`, then exchange the authorization code for tokens. Keep the **refresh token**. Google's default Playground credentials issue short-lived test grants, so use the application client from step 2. [Google OAuth Playground](https://developers.google.com/oauthplayground/) · [Offline OAuth access](https://developers.google.com/identity/protocols/oauth2/web-server#offline)
4. In the Render API service's **Environment** tab, set `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, and `GMAIL_REFRESH_TOKEN`. Keep the credentials out of Git, chat, the UI environment, and shell history. Remove `TEACHER_SMTP_APP_PASSWORD` after switching to the API. The server keeps access tokens in memory and uses the refresh token to obtain another when needed. It reads Google’s `expires_in` value in seconds and refreshes on the next send with one minute or less remaining. An access token issued for 3,599 seconds is reused for up to 58 minutes and 59 seconds. Move any values saved under the earlier prefixed setting names to the names above. [Render environment variables](https://render.com/docs/configure-environment-variables)
5. Personal Mode grants are exempt from the seven-day External Testing expiration. Use the refresh token from the Personal Mode client created by `cusmalinux.robinhoot@gmail.com`. For an External client instead, use **In production** and complete any verification Google requires before reauthorizing the sender. Refresh tokens can become invalid after revocation, a Gmail password change, or prolonged inactivity. For a planned credential rotation, authorize a replacement client and test it before revoking the old grant. [Google Personal Mode](https://support.google.com/cloud/answer/15544987?hl=en) · [Google refresh token expiration](https://developers.google.com/identity/protocols/oauth2#expiration)

## Example environments

All credentials and recipient addresses below are examples. Replace them before testing a real send. Keep Gmail OAuth credentials in the API environment.

### Supported modes

| Setting             | Value          | Behavior                                                                                                                                                                                        |
| ------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `REGISTRATION_MODE` | `closed`       | Disables public teacher signup. Existing teachers can still sign in. This is the default in production.                                                                                         |
| `REGISTRATION_MODE` | `legacy`       | Creates teacher accounts immediately after a valid signup. This is the default outside production and is rejected when `NODE_ENV=production`.                                                   |
| `REGISTRATION_MODE` | `verification` | Checks the private roster or exceptions list, then requires mailbox verification before activating an account. Requires the verification UI URL and Gmail OAuth settings.                       |
| `RECAPTCHA_MODE`    | `off`          | Skips reCAPTCHA checks. This is the default and works for local verification tests.                                                                                                             |
| `RECAPTCHA_MODE`    | `enforce`      | Requires a fresh reCAPTCHA token for teacher signup, resend, sign-in, and room admission. The API needs the reCAPTCHA project ID, site key, and API key. The UI must use the matching site key. |

The settings are independent. Use `REGISTRATION_MODE=verification` with `RECAPTCHA_MODE=off` to test email verification on localhost. [Public-form contract](public-form-risk/README.md)

### Localhost

Put these settings in the API repo’s ignored `.env`. Use local PostgreSQL and remove `DATABASE_URL` from both the file and your shell. Set the local UI’s API URL to `http://localhost:3000`.

```dotenv
NODE_ENV=development
PORT=3000
DB_HOST=localhost
DB_PORT=5432
DB_NAME=robinhoot
DB_USER=postgres
DB_PASSWORD=postgres
JWT_SECRET=ReplaceWithYourOwn-LocalJwtSecret!12345
TRUST_PROXY_HOPS=0
CORS_ORIGIN=http://localhost:5173
RECAPTCHA_MODE=off

REGISTRATION_MODE=verification
EMAIL_DOMAIN=itp.edu.co
EMAIL_EXCEPTIONS=local-tester@example.net
VERIFICATION_UI_URL=http://localhost:5173/verify-teacher
GMAIL_CLIENT_ID=example-local-client.apps.googleusercontent.com
GMAIL_CLIENT_SECRET=example-local-client-secret
GMAIL_REFRESH_TOKEN=example-local-refresh-token
```

If you use the repo’s Docker Compose database, run `docker compose up -d`, `pnpm run db:migrate`, and `pnpm run start:dev`. Replace the example exception with an inbox you control, or import a test institutional address into local PostgreSQL. Register using the local UI, then open the mailed link in the same browser profile.

### Hosted on Render

Enter these settings on the Render API service’s **Environment** page. Render supplies `PORT`. This example uses the production UI origin and verified TLS for hosted PostgreSQL. If you have a separate hosted staging service, use its own database and set both UI URLs to match its staging UI.

```dotenv
NODE_ENV=production
DATABASE_URL=postgresql://example_user:example_password@db.example.net/robinhoot?sslmode=verify-full
JWT_SECRET=ReplaceWithYourOwn-HostedJwtSecret!12345
TRUST_PROXY_HOPS=1
CORS_ORIGIN=https://robinhoot-ui.pages.dev

RECAPTCHA_MODE=enforce
RECAPTCHA_PROJECT_ID=robinhoot-example
RECAPTCHA_SITE_KEY=example-recaptcha-site-key
RECAPTCHA_API_KEY=example-recaptcha-api-key
RECAPTCHA_MIN_SCORE_TEACHER_LOGIN=0.5
RECAPTCHA_MIN_SCORE_TEACHER_REGISTER=0.5
RECAPTCHA_MIN_SCORE_ROOM_JOIN=0.5

REGISTRATION_MODE=verification
EMAIL_DOMAIN=itp.edu.co
EMAIL_EXCEPTIONS=approved-exception@example.net
VERIFICATION_UI_URL=https://robinhoot-ui.pages.dev/verify-teacher
GMAIL_CLIENT_ID=example-hosted-client.apps.googleusercontent.com
GMAIL_CLIENT_SECRET=example-hosted-client-secret
GMAIL_REFRESH_TOKEN=example-hosted-refresh-token
```

The hosted example assumes the UI uses the corresponding reCAPTCHA site key. Keep production on `REGISTRATION_MODE=closed` until the localhost flow passes and the production UI route and migrations are ready for the controlled hosted check. [reCAPTCHA setup](public-form-risk/google-cloud-setup.md) · [Render environment guide](../deployment.md#teacher-registration-environment)

## What happens after a roster import

1. Keep the CSV private and apply it to the target PostgreSQL database. Applying a roster sends **zero emails** and creates **zero accounts**. The new addresses become eligible for signup.
2. Keep `REGISTRATION_MODE=verification` while teachers are allowed to sign up. An eligible teacher visits Robinhoot and submits the registration form. The API then emails a verification link to that address. Resend also applies to the individual pending signup and follows the resend limits.
3. The teacher opens the link in the same browser profile and confirms. The API activates the account and signs the teacher in. Leave verification mode enabled so other teachers can register.
4. To add another teacher, update and reapply the full roster. The new teacher follows the same signup flow. Reapplying the CSV sends zero emails to everyone on the roster.
5. Use `REGISTRATION_MODE=closed` when you want to pause signup. Closing also pauses resends and completion of pending verifications. Teachers with activated accounts can still sign in.

## Maintain the institutional roster

Keep a UTF-8 CSV with one `email` column and one approved `@itp.edu.co` address per row. Use the complete roster for each import. The command normalizes case, collapses duplicates, and rejects invalid rows before making changes.

Use the release checkout and make sure the target database has the allowlist migration. To update the live roster from your laptop, choose the same Neon project, branch, and database the Render API uses. Use a direct PostgreSQL URL for an authorized role that can read and update the allowlist. With local `DB_*` settings and no `DATABASE_URL`, the command targets local PostgreSQL. A `DATABASE_URL` exported in your current shell takes precedence over those settings and over the value in `.env`.

Keep the CSV and command output private because the preview shows exact addresses. To connect and preview in Bash, paste the direct URL at the hidden prompt.

```bash
IFS= read -r -s -p 'Production Neon DATABASE_URL: ' DATABASE_URL &&
  printf '\n' &&
  test -n "$DATABASE_URL" &&
  export DATABASE_URL &&
  pnpm run teachers:allowlist /path/to/teachers.csv
```

Review the additions and removals. For one new teacher, look for one addition and zero removals. Apply in the same shell after reviewing the diff.

```bash
test -n "${DATABASE_URL:-}" &&
  pnpm run teachers:allowlist /path/to/teachers.csv --apply
unset DATABASE_URL
```

The apply command recomputes the diff and updates the roster in one transaction. It removes addresses missing from the CSV, including every address if you apply a file containing only the header. If an earlier environment had a `TEACHER_EMAIL_ALLOWLIST` value, convert it to CSV and confirm the import before removing the old variable or enabling verification. [Render environment settings](../deployment.md#teacher-registration-environment)

Changes take effect on subsequent registration, resend, and verification requests without a restart. Removing an address prevents new signup and further use of a pending link while the address is absent. Activated accounts retain access and can be reviewed separately.

## Test without Gmail

Synthetic rehearsal scripts that create disposable accounts through the legacy 201 route require a local legacy instance. Hosted acceptance uses pre-provisioned approved test mailboxes and the verification flow described above.

Use a dedicated migrated test database with `DB_NAME` ending in `_test`, then run `pnpm run test:e2e --runInBand teacher-email`. The test substitutes a mail port that captures email tokens in memory and simulates a delivery failure. It exercises eligibility, pending sign-in rejection, resend, expiry, concurrent redemption, and session renewal without contacting Gmail. The adapter unit tests also exercise the HTTPS requests and MIME encoding with mocked responses.
