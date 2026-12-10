## Purpose

Require a verified, action-specific reCAPTCHA risk signal before public forms can create accounts or sessions.

## ADDED Requirements

### Requirement: Public form token contract
When protection is enabled, each attempt SHALL carry an opaque `recaptchaToken` string in the request body or event payload. The API SHALL require a nonempty value of at most 4096 characters without whitespace and SHALL derive the expected action from the operation.

#### Scenario: Operation and action mapping
- **WHEN** the API receives `POST /auth/login` (including interactive reauthentication), `POST /auth/register`, or the `lobby.join` event
- **THEN** it expects `teacher_login`, `teacher_register`, or `room_join`, respectively

#### Scenario: Missing or malformed token
- **WHEN** the token is absent or violates the token format
- **THEN** the API returns `RECAPTCHA_REQUIRED` without contacting Google or executing the operation

### Requirement: Verify before changing state
The API SHALL require a successful Google assessment for the configured key. It SHALL check validity and single use, the expected action, creation within two minutes, the assessed hostname against the allowed request origin, and a finite score meeting the configured action threshold.

#### Scenario: Assessment passes
- **GIVEN** the request has an exact allowed browser origin and Google confirms validity, action, freshness, matching hostname and threshold
- **WHEN** a protected operation is submitted
- **THEN** the existing operation rules determine the result

#### Scenario: Assessment fails
- **WHEN** a token is invalid, expired or reused, the action or hostname differs, the request origin is missing or disallowed, or the score falls below the configured threshold
- **THEN** the API returns `RECAPTCHA_REJECTED` without executing the operation

### Requirement: Separate local and production verification
The local and production deployments SHALL use separate score-based website keys from the Robinhoot Google Cloud project, with domain verification enabled. Each API deployment SHALL allow the exact frontend origin for its environment.

#### Scenario: Local frontend
- **GIVEN** the UI runs at `http://localhost:5173`
- **WHEN** the local API verifies a public form
- **THEN** it uses the development key for `localhost` and accepts `http://localhost:5173` as the allowed origin

#### Scenario: Production frontend
- **GIVEN** the UI runs at `https://robinhoot-ui.pages.dev/`
- **WHEN** the production API verifies a public form
- **THEN** it uses the production key for `robinhoot-ui.pages.dev` and accepts only the exact browser origin `https://robinhoot-ui.pages.dev`
- **AND** it rejects requests from `localhost` or with development-key tokens

### Requirement: Recoverable verification failure
The API SHALL block protected operations when assessment is unavailable and return a recoverable Spanish message. Public errors SHALL exclude provider details, tokens, credentials and raw scores.

#### Scenario: Provider unavailable
- **WHEN** assessment fails due to a timeout, network or provider error, quota exhaustion, or an unreadable result
- **THEN** the API returns `RECAPTCHA_UNAVAILABLE` without automatically resubmitting the token or executing the operation

#### Scenario: Errors are transport-specific
- **WHEN** verification is required, rejected or unavailable
- **THEN** HTTP returns JSON with stable `code` and Spanish `message` fields and status 400, 403 or 503 respectively, while Socket.IO acknowledges with `{ ok: false, error: { code, message } }`
