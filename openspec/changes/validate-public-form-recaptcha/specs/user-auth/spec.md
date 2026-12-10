## MODIFIED Requirements

### Requirement: Account registration
The API SHALL allow unauthenticated registration with a valid email and a password of 8–128 characters and the public-form risk verification required by the deployment. Successful registration SHALL return 201 with only the account id and email, store a password hash, and SHALL NOT issue an access token. An email already found in storage SHALL cause 409 with the message Email already in use.

#### Scenario: Create an account
- **GIVEN** the submitted email is not already registered
- **WHEN** a client posts valid email, password and required verification fields to /auth/register
- **THEN** the API returns 201 with id and email and no accessToken or password fields

#### Scenario: Duplicate email
- **GIVEN** an account already exists for the submitted email
- **WHEN** a client posts valid registration data and required verification for that email
- **THEN** the API returns 409 with message Email already in use and creates no account

### Requirement: Account login
The API SHALL accept unauthenticated login at POST /auth/login with the public-form risk verification required by the deployment. Correct credentials SHALL return 200 with an accessToken. An unknown email or incorrect password SHALL return 401 with the same message Invalid credentials, without returning an access token.

#### Scenario: Successful login
- **GIVEN** an account exists with the submitted email and password
- **WHEN** the client posts those credentials and provides required verification to /auth/login
- **THEN** the API returns 200 with accessToken

#### Scenario: Unsuccessful credentials
- **GIVEN** the request fields pass input validation and required verification
- **WHEN** the client submits an unknown email or the wrong password
- **THEN** the API returns 401 with message Invalid credentials in either case

### Requirement: Renewable teacher browser sessions
Login with a boolean rememberMe, an allowed Origin, and verification when public-form protection is enabled SHALL issue a secure, HTTP-only, partitioned renewal cookie. Login without rememberMe SHALL keep the bearer-only response.

#### Scenario: Choose session mode
- **GIVEN** a teacher signs in with required public-form verification and supplies rememberMe
- **WHEN** the API creates the session
- **THEN** false selects a browser-session cookie, 60-minute idle limit, and 12-hour absolute limit
- **AND** true selects a persistent cookie, seven-day idle limit, and 30-day absolute limit
- **AND** the persistent cookie expires at the absolute deadline measured from login

#### Scenario: Renew during active use
- **GIVEN** the teacher has an active browser session with a current renewal cookie
- **WHEN** the client posts to /auth/refresh from an allowed Origin
- **THEN** the API issues a fresh access token, returns the existing absolute deadline, and rotates the cookie without assessing a reCAPTCHA token

#### Scenario: Concurrent renewal
- **GIVEN** overlapping refresh requests present the same current cookie
- **WHEN** PostgreSQL applies the rotation
- **THEN** one request receives a new cookie and the other receives 401 without replacing or clearing it

#### Scenario: Reject an expired session
- **GIVEN** either session deadline has passed
- **WHEN** the client attempts renewal or presents its session-bound access token
- **THEN** authorization fails even if the access token's JWT expiry has yet to pass

#### Scenario: Extend the idle deadline during active use
- **GIVEN** the teacher has an active renewable session
- **WHEN** the API authenticates a session-bound access token or renews the session
- **THEN** the idle deadline advances by the mode's idle limit, capped at the original absolute deadline

#### Scenario: Reject an untrusted origin
- **GIVEN** Origin is missing or outside the exact configured allowlist
- **WHEN** a client requests browser-session login, renewal, or cookie logout
- **THEN** the API returns 403

#### Scenario: Cookie logout after access expiry
- **GIVEN** the access token has expired and the renewal cookie is current
- **WHEN** the client posts to /auth/session/logout from an allowed Origin
- **THEN** the API returns 200, expires the cookie, and revokes the account's prior access tokens and renewal credentials across devices
