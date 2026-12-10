# Authentication API contract

The account contract includes [teacher session renewal and Remember me](https://github.com/CusmaLinux/robinhoot/issues/93) for the [UI/UX MVP part 2 epic](https://github.com/CusmaLinux/robinhoot-ui/issues/68). The React integration is tracked in [UI #76](https://github.com/CusmaLinux/robinhoot-ui/issues/76).

In an environment with reCAPTCHA enforcement enabled, login and registration also require the token described in the [public form contract](public-form-risk/README.md).

## Operations

| Operation                    | Authentication                         | Request                                                               | Successful response                                                                                          |
| ---------------------------- | -------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `POST /auth/register`        | Public                                 | Email, 8–128-character password, and browser key in verification mode | 202 acknowledgement in verification mode                                                                     |
| `POST /auth/register/resend` | Allowed Origin                         | Email and browser key                                                 | 202 acknowledgement                                                                                          |
| `POST /auth/register/verify` | Allowed Origin and verification proof  | Email token and browser key                                           | 200 with a standard session grant and renewal cookie                                                         |
| `POST /auth/login`           | Public                                 | Valid email, nonempty password, optional boolean `rememberMe`         | 200 with `accessToken`. With either boolean value, also returns session metadata and sets the renewal cookie |
| `POST /auth/refresh`         | Renewal cookie and allowed Origin      | Empty body                                                            | 200 with a fresh access token, session metadata, and the rotated cookie                                      |
| `POST /auth/logout`          | `Authorization: Bearer <access-token>` | No account id or request body required                                | 200 with `success: true`                                                                                     |
| `POST /auth/session/logout`  | Renewal cookie and allowed Origin      | Empty body                                                            | 200 with `success: true` and an expired cookie                                                               |

The `/api` path is the Swagger documentation UI in non-production bootstrap; it is not a prefix for the auth routes. Documentation is disabled by the normal production bootstrap. Response examples below describe actual behavior; TypeScript response interfaces alone do not guarantee complete generated OpenAPI response schemas.

### Register and verify teacher email

See the [teacher email verification contract](teacher-email-verification.md) for pending registration, resend, activation, and the browser handoff. Local legacy mode returns 201 with the account id and email for development and test fixtures. Normal bootstrap rejects unknown fields, including caller-supplied roles. New registration assigns the user role. Login without `rememberMe` uses the bearer-only flow.

### Authenticate and log out

For protected HTTP handlers, supply the header `Authorization: Bearer <signed-access-token>`. Access tokens expire 900 seconds after issuance and carry account subject, email, roles, and tokenVersion plus issued/expiry timestamps. The server verifies the token, looks up the account, and checks its persistent token version before allowing protected handling.

Logout uses the validated caller; a body cannot select another account to log out. Successful logout returns:

```json
{ "success": true }
```

Either logout route increments the account's version and revokes prior access and renewal credentials for that account across browsers and devices. For browser logout, use the cookie route so sign-out also works after the access token has expired. Bearer logout remains available and also clears the browser cookie when called with credentials from an allowed Origin. A subsequent request with a revoked credential returns 401. A later login issues credentials at the new version.

### Teacher session policy

The initial sizing assumes 20–60 minutes to build or revise a quiz and 45–60 minutes for a class period, including setup and transitions. These are planning estimates. The pilot contract documents room timing limits, including the 30-minute lobby deadline, but gives no authoring or class-duration telemetry. The one-hour standard idle window covers a typical break or class period, while the 12-hour cap covers a teaching day. Persistent mode tolerates a week between classes and requires a fresh password sign-in at least every 30 days. Its longer window increases exposure on an unattended device, so the option is unchecked by default and intended for a trusted browser profile. [Pilot handoff](pilot-handoff.md) · [OWASP session timeouts](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html#session-expiration)

| Mode       | Login field         | Idle limit | Absolute limit from login | After closing the browser                                                                                                        |
| ---------- | ------------------- | ---------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Standard   | `rememberMe: false` | 60 minutes | 12 hours                  | Session cookie expires with the browser session. Browser session-restore features can preserve session cookies                   |
| Persistent | `rememberMe: true`  | 7 days     | 30 days                   | Cookie may survive reopening in the same browser profile and UI site until a server deadline, logout, or deletion by the browser |

Both modes issue a 900-second bearer JWT. The API checks the account version and both session deadlines for each authenticated HTTP request or host socket event. A successful authentication, including refresh, slides the idle deadline up to the fixed absolute deadline. Browser reloads, UI-only edits, and incoming socket broadcasts have no direct effect on the server clock. Renew on demand from an active editor or live-game screen and on return to the app. Avoid background renewal or polling solely to keep an unattended session alive. Guests continue using their separate room credentials and recovery rules. [Live room recovery](active-game-recovery.md) · [Browser session-cookie behavior](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie#expiresdate)

### React handoff

1. Call `POST /auth/login` with `{email, password, rememberMe}` and `credentials: 'include'`. Send an explicit boolean for both checkbox states. The JSON shape below also applies to refresh.

   ```json
   {
     "accessToken": "<signed-access-token>",
     "accessExpiresIn": 900,
     "session": {
       "rememberMe": false,
       "absoluteExpiresAt": "2026-12-08T22:00:00.000Z"
     }
   }
   ```

2. Keep the access token in memory. Use it in the Authorization header and Socket.IO `auth.token`. Keep passwords out of persistent storage. Login and refresh responses use `Cache-Control: no-store`. `accessExpiresIn` is the JWT lifetime in seconds. The server can end authorization sooner at a session deadline or on revocation. `absoluteExpiresAt` is UTC and remains fixed across renewals.
3. Call `POST /auth/refresh` with `credentials: 'include'`, no body, and no bearer requirement when active use needs a fresh token or the app is restored. Share one in-flight refresh across callers and serialize login, refresh, and logout across tabs for the same UI site when possible. Exactly one request presenting a given cookie rotates it. A duplicate or replay returns 401 and leaves browser cookie state alone. If another tab was already renewing, wait for it to finish before one bounded retry using the browser's current cookie. If refresh still returns 401, ask the teacher to sign in. Treat network and server errors as retryable separately. A response lost before the browser receives the replacement cookie can require sign-in again. A copied current cookie can win rotation, so explicit logout revokes the entire account version.
4. On host reauthentication, reconnect with the new Socket.IO token, call `host.bind` for the existing room, and sync before deciding whether a command needs retry. Reuse the existing command ID and revision for an uncertain acknowledgement. Session renewal does not extend question, lobby, or host recovery deadlines. [Room recovery and command retries](active-game-recovery.md)
5. Call `POST /auth/session/logout` with `credentials: 'include'` and an empty body. On 200, clear in-memory identity in all tabs and disconnect host sockets. A 401 means this cookie cannot authorize logout. If a concurrent refresh may have won, wait for it and retry once before treating the browser as signed out. An accepted logout invalidates even a token issued by a renewal already in flight. A failed network call gives no confirmation of server-side revocation.

### Browser origin and storage

The documented deployment pairs `https://robinhoot-ui.pages.dev` with `https://robinhootatsha256.onrender.com`. The two sites use a `__Host-robinhoot-refresh` cookie with `Secure`, `HttpOnly`, `SameSite=None`, `Partitioned`, and `Path=/`. The API returns the credential only through `Set-Cookie` and stores only its SHA-256 digest. The browser attaches the cookie for the API host and the UI's top-level site partition. An exact allowed `Origin` is required on browser-session login, refresh, and cookie logout, including for requests the browser can send without preflight. Use the deployed UI Origin in `CORS_ORIGIN`. Native and existing bearer-only clients can omit the boolean and continue without a cookie. [Separate-origin configuration](separate-ui-origins.md) · [Partitioned cookies and browser support](https://developer.mozilla.org/en-US/docs/Web/Privacy/Guides/Third-party_cookies/Partitioned_cookies)

Verify both settings on the deployed origin pair before adopting UI #76, including reload, browser reopening, and browser profiles with restrictive cookie settings. Where the browser blocks partitioned cookies, on-demand refresh will return 401 and the UI must prompt for sign-in. A same-site or same-origin HTTPS route for browser auth is an option if the supported browser fleet requires it.

## Errors and authorization

| Condition                                                                                                 | Status | Message field                         |
| --------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------- |
| Invalid DTO fields or unknown input properties                                                            | 400    | Array of field validation messages    |
| Reused, expired, or mismatched registration proof                                                         | 401    | `Unauthorized`                        |
| Registration closed                                                                                       | 503    | `Teacher registration is unavailable` |
| Unknown login email or incorrect password                                                                 | 401    | `Invalid credentials`                 |
| Missing/malformed/invalid/expired token, missing account, or token-version mismatch on protected handlers | 401    | `Unauthorized`                        |
| Missing, malformed, replayed, expired, or revoked renewal credential                                      | 401    | `Unauthorized`                        |
| Missing or disallowed Origin on a browser-session operation                                               | 403    | `Origin not allowed`                  |
| Valid authentication but unmet declared handler role requirements                                         | 403    | `Insufficient permissions`            |

Typical protected-request error:

```json
{ "message": "Unauthorized", "error": "Unauthorized", "statusCode": 401 }
```

Typical validation error includes `statusCode: 400`, `error: "Bad Request"`, and an array in `message`. Consumers must handle that array as well as the string message used by other errors. The normal bootstrap also applies HTTP rate limiting; the table describes authentication/domain failures rather than every middleware or server error.

Admin satisfies user requirements, and a handler requiring several roles requires all of them through that hierarchy. Without a handler role restriction, authentication still applies unless the handler is public. Login and renewal load the account's roles when signing a token. Ownership of quizzes, reports, and live rooms is checked separately.

## Separate UI integration

The UI repository owns login screens, session recovery routing, field-error presentation, and browser acceptance. Live host and player authorization is documented in [lobby admission](lobby-admission.md).

## Verification

Apply migrations to a dedicated test database, then run `pnpm run test:e2e --runInBand teacher-session origin-integration`. The tests exercise active renewal in both modes, idle and absolute expiry, concurrent rotation, account-wide logout, Origin checks, and host rebinding during an open question. Local Chromium verification across separate HTTPS sites also covered reload, a full browser restart for both modes, and cookie logout. Deployed-site browser acceptance is tracked in [UI #76](https://github.com/CusmaLinux/robinhoot-ui/issues/76).
