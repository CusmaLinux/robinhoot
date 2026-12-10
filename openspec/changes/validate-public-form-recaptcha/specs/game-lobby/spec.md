## MODIFIED Requirements

### Requirement: PIN admission and limits
A room SHALL have a six-digit PIN unique among active rooms. New guest admission SHALL be limited to the lobby and thirty players, and SHALL require public-form risk verification when enabled. A nickname SHALL be trimmed, 1–20 characters long, and unique in the room ignoring case.

#### Scenario: Guest admission
- **GIVEN** a lobby has an available slot and nickname
- **WHEN** a guest submits its PIN and a valid nickname and the required verification without an account
- **THEN** the guest receives an admission acknowledgement and subscribed host/guest sessions receive the updated safe roster

#### Scenario: Rejected join
- **GIVEN** a PIN is unknown, a room is closed or full, or a nickname is invalid or already used
- **WHEN** a guest attempts to join after passing required verification
- **THEN** the join is rejected with a clear error and no roster mutation

#### Scenario: Bounded join attempts
- **GIVEN** a client repeatedly submits PIN or admission attempts beyond the configured limit
- **WHEN** the client sends another attempt
- **THEN** the request is throttled without revealing whether a guessed nickname owns an existing session

#### Scenario: Join acknowledgement is lost
- **GIVEN** a guest was admitted and the acknowledgement was lost
- **WHEN** the guest retries on the same still-authoritative connection with the same PIN, nickname and request ID and a fresh valid token
- **THEN** the API returns the existing admission and current safe state without adding a second guest or publishing a second admission mutation
