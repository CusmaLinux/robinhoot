## MODIFIED Requirements

### Requirement: Owned room creation
The system SHALL let a quiz owner create one active room from a hostable quiz and SHALL freeze its question content and order. It SHALL reject an invalid quiz, a foreign quiz, or a second unfinished active room for the same owner. A durably finished room SHALL NOT reserve active hosting capacity.

#### Scenario: Freeze quiz
- **GIVEN** a professor owns a hostable quiz
- **WHEN** the professor creates a room and later edits or deletes the source quiz
- **THEN** the room retains its original playable content

#### Scenario: Invalid creation
- **GIVEN** a quiz is invalid, belongs to another user, or the owner already has an active room
- **WHEN** the user requests room creation
- **THEN** no additional room is created and a clear error is returned

#### Scenario: Retried creation
- **GIVEN** an owner created a room with a request UUID
- **WHEN** the same authenticated owner retries that request UUID and quiz UUID while the room exists
- **THEN** the original room metadata is returned without rereading the source or creating another room, including after source deletion

#### Scenario: Concurrent creation and PIN collision
- **GIVEN** concurrent creation requests and an allocator that may generate an active PIN
- **WHEN** rooms are created across awaited quiz reads
- **THEN** each owner has at most one unfinished active room, active PINs are never overwritten, allocation retries are bounded, and failed creation leaves no owner reservation

#### Scenario: Safe creation response and host identity
- **GIVEN** an authenticated quiz owner creates a room
- **WHEN** creation succeeds
- **THEN** the response contains only room ID, string PIN, phase, revision, and creation time, while the host is privately bound to the verified account ID rather than client-supplied identity or PIN

#### Scenario: Create after confirmed finish
- **GIVEN** a professor has a durably finished room retained for results
- **WHEN** the professor creates a room with a fresh request UUID
- **THEN** a new room is created immediately, while the previous room retains its PIN, credentials and results until its existing expiry

#### Scenario: Retained creation receipt
- **GIVEN** an owner has created a newer active room while an older finished room is retained
- **WHEN** the owner retries the older creation request UUID
- **THEN** the original room metadata is returned for the same quiz UUID without rereading the source, and a different quiz UUID returns CREATION_REQUEST_CONFLICT

#### Scenario: Independent retained rooms
- **GIVEN** an owner has retained finished rooms and one newer active room
- **WHEN** an old room is restored, mutated, retried or expired
- **THEN** the newer room's reservation, PIN and state remain unchanged and another fresh creation is rejected until that active room finishes or closes
