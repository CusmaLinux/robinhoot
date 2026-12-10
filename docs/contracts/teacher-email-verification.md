# Teacher email verification

New teacher accounts in verification mode require a mailbox on the exact UniPutumayo domain and an exact address on the private allowlist. The API normalizes addresses to lowercase. An address on the separate exceptions list can qualify outside the institutional domain. Both lists use exact addresses, and every eligible mailbox must complete verification. Existing account credentials and access carry forward.

## HTTP contract

All three requests use an exact allowed UI `Origin`. For register and resend, send a fresh `recaptchaToken` for the `teacher_register` action when enforcement is enabled. Responses use `Cache-Control: no-store`.

| Endpoint                     | JSON body                                          | Success                                                                                             |
| ---------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `POST /auth/register`        | `{ email, password, browserKey, recaptchaToken? }` | `202 { "status": "accepted" }`                                                                      |
| `POST /auth/register/resend` | `{ email, browserKey, recaptchaToken? }`           | `202 { "status": "accepted" }`                                                                      |
| `POST /auth/register/verify` | `{ token, browserKey }`                            | `200` with the standard [teacher session grant](authentication.md#react-handoff) and renewal cookie |

Register and resend give the same acknowledgement for an ineligible address, an existing account, a missing pending registration at resend, a wrong resend key, exhausted limits, and any eventual SMTP outcome. Use conditional copy such as “If your address is eligible, check your institutional inbox.” A pending registration cannot sign in, renew a session, or use teacher routes.

Verification returns `401 Unauthorized` for an expired, superseded, consumed, revoked, or mismatched proof. Invalid fields or unknown properties give `400`. An Origin outside the allowed set gives `403`. Valid verification requests give `503` while verification is unavailable. reCAPTCHA can reject registration or resend with its documented [public form errors](public-form-risk/README.md).

## UI flow

1. Generate a new `browserKey` from 32 random bytes using Web Crypto and encode them as unpadded base64url. Keep the key and associated email in short-lived, same-origin browser storage accessible to a new tab in the same profile. Associate the key with the signup attempt and clear it once activation succeeds or the attempt is abandoned. Reuse that key for network retries of the same attempt. Discard the password after submitting registration.
2. The email opens the configured UI page with `#token=<token>`. Read the token from the fragment and remove the fragment from history. Keep the token in memory. Show a confirmation action before sending the POST. A browser without the registration key directs the teacher to the original profile or a fresh registration.
3. On confirmation, send the token and key to `/auth/register/verify` with `credentials: 'include'`. A successful request activates the account and starts a standard session. Keep the access token in memory and let the browser handle the renewal cookie. The UI can then proceed directly to the teacher area.
4. Offer resend using the same browser key. Each send replaces the previous link and has a 30-minute lifetime. Registration and resend share at least 60 seconds between sends and five sends per address per 24-hour window. The budget window starts with the first send. Once it ends, start a fresh registration to request mail again. A restart after losing the key is also subject to the existing address budget.
5. Only one overlapping verification can succeed. After a failed or interrupted verification, use the latest link where possible. If the session response was lost after activation, try session refresh first, then ordinary sign-in if the browser received no usable renewal cookie. SMTP errors and API restarts after a send reservation are recoverable through resend within the budget.

## Rollout and Gmail SMTP

1. Confirm the exact domain and the allowlist owner with the UniPutumayo contact. Set the comma-separated `TEACHER_EMAIL_ALLOWLIST` and `TEACHER_EMAIL_DOMAIN` in private API environment settings. Set `TEACHER_EMAIL_EXCEPTIONS` to a comma-separated list of explicitly approved external addresses if needed. Keep both lists in private API environment settings. Removing an address stops further sends and pending activation once the API reloads the updated policy. Review existing accounts separately if their access should be removed.
2. Apply the additive pending-registration migration. Production defaults to `TEACHER_REGISTRATION_MODE=closed`. Local development and tests default to `legacy`, which keeps the direct 201 fixture flow and is rejected in production. Ship and validate the UI route and set `TEACHER_VERIFICATION_UI_URL` to its HTTPS URL on an exact `CORS_ORIGIN` entry. For local verification only, plain HTTP on loopback is supported.
3. Use the dedicated account `cusmalinux.robinhoot@gmail.com` as both sender and SMTP username. Turn on 2-Step Verification and create an app password if the account and its policy support app passwords. Store it as the API secret `TEACHER_SMTP_APP_PASSWORD`. The API connects to `smtp.gmail.com:465` with implicit TLS and certificate verification. Check that the API host permits outbound TCP 465. The documented Render Free deployment blocks this port, so direct Gmail SMTP requires a hosting configuration with SMTP egress. [Google app password setup](https://support.google.com/mail/answer/185833?hl=en) · [Nodemailer SMTP TLS settings](https://nodemailer.com/smtp) · [Render Free limitations](https://render.com/docs/free#other-limitations)
4. Set `TEACHER_REGISTRATION_MODE=verification` and restart the API after the UI and mailbox are ready. Test the actual deployed UI origin and an approved test mailbox in staging before opening registration. For rotation, create a replacement app password, update the API secret, restart and verify delivery, then revoke the old app password in Google. Google revokes app passwords when the account password changes. [Google app password revocation](https://support.google.com/mail/answer/185833?hl=en)
5. To pause signup or roll back the UI, switch the API to `closed` and keep the additive migration. Activated accounts retain login and session access. Schedule removal of abandoned pending rows using `DELETE FROM pending_teacher_registrations WHERE window_ends_at <= now() AND token_expires_at <= now();` through the normal database maintenance process.

## Test without Gmail

Synthetic rehearsal scripts that create disposable accounts through the legacy 201 route require a local legacy instance. Hosted acceptance uses pre-provisioned approved test mailboxes and the verification flow described above.

Use a dedicated migrated test database with `DB_NAME` ending in `_test`, then run `pnpm run test:e2e --runInBand teacher-email`. The test substitutes a mail port that captures email tokens in memory and simulates a delivery failure. It exercises eligibility, pending sign-in rejection, resend, expiry, concurrent redemption, and session renewal without contacting Gmail.
