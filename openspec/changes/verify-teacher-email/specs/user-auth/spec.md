# Teacher Email Verification

## MODIFIED Requirements

### Requirement: Account registration

In verification mode, POST /auth/register SHALL accept an email, an 8–128-character password and a browser key. It SHALL create a pending registration only for an exact normalized match on the private PostgreSQL allowlist of itp.edu.co addresses or the external-address exceptions list. Pending registrations SHALL have no teacher access. Closed mode SHALL disable public registration. Legacy registration SHALL be available only outside production for local fixtures.

#### Scenario: Create an account

- **GIVEN** an eligible email has no active account
- **WHEN** the client submits valid registration credentials from an allowed Origin
- **THEN** the API returns 202 with status accepted and requests verification delivery subject to the send budget
- **AND** login with the submitted credentials fails until activation

#### Scenario: Duplicate email

- **GIVEN** an active account already has the email
- **WHEN** a client submits a registration request in verification mode
- **THEN** the API returns the same 202 response and leaves the existing account intact

#### Scenario: Ineligible or unknown address

- **WHEN** a valid request uses an address outside both configured lists
- **THEN** the API returns the same 202 response and sends no mail

#### Scenario: Exact external address exception

- **GIVEN** an external mailbox is on the configured exceptions list
- **WHEN** its owner registers and submits valid verification proof
- **THEN** the API activates the account and starts a standard browser session

## ADDED Requirements

### Requirement: Verification session handoff

POST /auth/register/verify SHALL exchange an unexpired single-use email token and the matching browser key for account activation and a standard renewable session. It SHALL require an allowed Origin and recheck eligibility. Activation, token consumption, and session creation SHALL commit atomically.

#### Scenario: Activate and sign in

- **WHEN** a client submits valid proof from an allowed Origin
- **THEN** the API returns 200 with the access token, session metadata, and the secure renewal cookie

#### Scenario: Failed proof

- **WHEN** a token is expired, used, superseded, or paired with the wrong browser key
- **THEN** the API returns 401 without a session or cookie
- **AND** concurrent use of a valid proof succeeds at most once

### Requirement: Verification resend

POST /auth/register/resend SHALL accept the email and matching browser key from an allowed Origin and return the same 202 acknowledgement for valid input. An accepted send SHALL supersede prior links, expire after 30 minutes, and count against a per-address budget of five sends per 24-hour window with at least 60 seconds between sends. Delivery failures SHALL leave the account pending and permit a retry within the same budget.

#### Scenario: Request another link

- **WHEN** a matching pending request can send again
- **THEN** a new token is issued and the previous token becomes invalid

#### Scenario: Mail delivery fails

- **WHEN** the Gmail API fails to accept the message
- **THEN** the registration stays pending and the next eligible resend can issue a new link

### Requirement: Existing account rollout

Existing accounts SHALL retain their identifiers, credentials, sessions, and access when verification is introduced.

#### Scenario: Existing teacher signs in after rollout

- **WHEN** an existing teacher presents valid credentials
- **THEN** the existing login flow applies with the same account and privileges

### Requirement: Private institutional roster import

An authorized database operator SHALL be able to preview and atomically apply a complete CSV roster. The import SHALL normalize and validate exact itp.edu.co addresses and report additions and removals. The API SHALL use the current roster for new registration, resend, and pending activation without a restart.

#### Scenario: Preview and apply a roster change

- **WHEN** the operator previews a valid CSV
- **THEN** the command reports additions and removals without changing registration eligibility
- **WHEN** the operator explicitly applies the CSV
- **THEN** the updated roster immediately governs new requests and existing accounts retain access
- **AND** the import creates no accounts and sends no email

#### Scenario: Reject an invalid import

- **WHEN** an input row contains an invalid or non-institutional address
- **THEN** the command rejects the file and leaves the roster intact

### Requirement: Gmail HTTPS verification delivery

The API SHALL send verification mail over HTTPS through the dedicated Gmail mailbox. Only the API SHALL have access to the OAuth settings `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, and `GMAIL_REFRESH_TOKEN`. The API SHALL renew short-lived access tokens as needed. Delivery failures SHALL preserve the existing generic acknowledgement and resend behavior.

#### Scenario: Send a verification link

- **WHEN** the API reserves a verification message
- **THEN** it sends the link from the configured Robinhoot Gmail mailbox through the Gmail API

#### Scenario: Refresh expired authorization

- **GIVEN** the API has a valid refresh token for the sender mailbox
- **WHEN** the current access token expires
- **THEN** the API obtains a fresh access token before sending the next verification email
