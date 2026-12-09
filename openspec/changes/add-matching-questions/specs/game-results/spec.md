# Game results delta

## ADDED Requirements

### Requirement: Original Matching results and historical compatibility
Completed Matching reports SHALL preserve the original question content, correct pairs, scores, and question facts. Reports SHALL omit individual submissions, acceptance receipts, and credentials. Existing v1/v2 reports SHALL remain readable in their original versions without a rewrite. The new document version and any additional statistics are subject to the H0 decision.

#### Scenario: Committed Matching report survives source changes
- **GIVEN** a room was created from a matching or mixed quiz and the author later edited or deleted that quiz
- **WHEN** the owner finalizes the game and reopens the stored report after an API restart
- **THEN** history returns the original question type, items, correct pairs, image metadata, and final results from the room snapshot

#### Scenario: Finished-room delivery and history have distinct authority
- **GIVEN** a Matching game was durably finalized and the finished room is still available
- **WHEN** an authorized guest receives the finish event or restores the finished session, then tries to read owned REST history with a guest credential
- **THEN** live delivery includes the approved report without individual submissions, acceptance receipts, or credentials
- **AND** the REST request is denied

#### Scenario: Keep existing versions readable
- **GIVEN** stored v1 and v2 reports and a completed game containing Matching
- **WHEN** the owner reads each report through list or detail
- **THEN** v1 and v2 are returned in their stored shape and version without updates or backfill
- **AND** Matching is returned in the version approved in H0

#### Scenario: Preserve save-before-completion semantics
- **GIVEN** final report persistence for a Matching game fails, or storage succeeds and delivery of the result is uncertain
- **WHEN** the host retries the authorized finish command
- **THEN** no completion is announced before persistence is confirmed
- **AND** a successful retry returns the same frozen result without a duplicate finish transition or persisted report

### Requirement: Consistent Matching scores and difficulty
The API SHALL derive Matching report totals and question facts from the same evaluated results used at reveal. Question accuracy SHALL count fully correct responses against the frozen eligible roster, including missing and disconnected players. Additional partial-credit statistics SHALL have separate meanings if approved.

#### Scenario: Correct, incorrect, and missing Matching responses
- **GIVEN** three eligible players submit one fully correct response, one non-fully-correct complete response, and no response
- **WHEN** a report is generated
- **THEN** the question has three eligible players, one correct, one incorrect, and one missing, with accuracy calculated as one third of the eligible roster
- **AND** standings use the approved integer points awarded at reveal, with equal totals sharing competition rank
