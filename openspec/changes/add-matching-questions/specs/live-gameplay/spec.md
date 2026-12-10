# Live gameplay delta

## ADDED Requirements

### Requirement: Safe and stable Matching round presentation
The API SHALL present independently shuffled item lists using opaque round-scoped IDs stable across opening, replays, synchronization, and restoration. The answer key and correctness SHALL remain private before reveal. Each guest's individual submission and receipt SHALL be delivered only to that guest's current authorized connection in all phases.

#### Scenario: Open a Matching round
- **GIVEN** a Matching question in a hosted quiz snapshot
- **WHEN** the authorized host starts it or advances to it
- **THEN** the acknowledgement and `question.opened` expose the same round-scoped item IDs, order, and server deadline
- **AND** the public IDs and positions do not encode authored associations, even when authored item IDs are correlated

#### Scenario: Restore before and after reveal
- **GIVEN** the server accepted an eligible guest's submission before that guest disconnected
- **WHEN** the same guest restores or synchronizes during that round or at its reveal
- **THEN** the guest receives the stored display order, original deadline, current revision, and their own receipt
- **AND** the correct pairs are returned only at or after reveal under the existing role projections, using the same round-scoped IDs
- **AND** no other guest, host, or replaced socket receives that guest's submitted pairs or receipt

### Requirement: One definitive Matching submission
The API SHALL accept one complete one-to-one mapping from the current eligible guest connection before the deadline. It SHALL validate the submitted pair structure and scope, return a private acceptance receipt without correctness, and replay that receipt for an equivalent retry under the original submission ID while the receipt and session remain valid.

#### Scenario: Complete and structurally valid answer
- **GIVEN** a Matching round is open and an eligible guest has not answered
- **WHEN** the guest sends one valid pair for each left and right item before the cutoff
- **THEN** the API accepts the answer once, whether or not its pairs are correct
- **AND** the acknowledgement includes acceptance time and revision, and exposes neither points nor correctness

#### Scenario: Invalid or late answer
- **GIVEN** a guest is eligible for the current Matching round
- **WHEN** the guest submits a malformed mapping, an incomplete mapping, a repeated endpoint, or a reference to another side or question, or sends a new valid answer at or after the deadline
- **THEN** the API rejects the submission without recording a receipt or changing scores

#### Scenario: Idempotent retry after lost acknowledgement
- **GIVEN** a Matching submission was accepted and the current guest retains authority
- **WHEN** the guest retries under the same submission ID with equivalent pairs, including reordered pairs, before or after reveal while the receipt is available
- **THEN** the original receipt including its acceptance revision and timestamp is returned without recording a second answer or awarding any additional points
- **AND** changing the valid pairs under that ID conflicts, and a different ID cannot replace the accepted answer

#### Scenario: Replay a retained answer from a prior round
- **GIVEN** the current guest has synchronized to a newer round and has a retained acceptance receipt from the previous Matching round
- **WHEN** the guest replays the accepted submission under its original question and submission IDs
- **THEN** the original private receipt is returned and the current round presentation and state are unchanged

#### Scenario: Wrong format or authority
- **GIVEN** an active round in a mixed quiz
- **WHEN** an actor submits the other question format's payload, includes both answer variants, or uses a foreign, unbound, or replaced socket
- **THEN** the API rejects the request without disclosing a receipt or accepting an answer
- **AND** a structurally valid request from an unauthorized socket reveals neither the question format nor pair membership

### Requirement: Host JWT renewal during a Matching round
The API SHALL allow the returning room owner to bind with a fresh valid JWT within the existing host-return window. After binding and synchronizing, the host SHALL be able to retry a previously accepted command under its original identity, subject to existing authority, revision, and replay rules. Credential renewal SHALL leave gameplay timing, scores, and the current absence deadline unaffected.

#### Scenario: Recover an uncertain command after renewal
- **GIVEN** a Matching round opened successfully and the host lost the acknowledgement before disconnecting
- **WHEN** the owner refreshes the JWT, reconnects using the new token, executes `host.bind`, synchronizes with `state.sync`, and retries the original command ID and expected revision
- **THEN** the API returns the applicable safe state without reopening or reshuffling the round, resetting its deadline, duplicating the command, or changing points already awarded

#### Scenario: Question closes while the host reauthenticates
- **GIVEN** the host disconnects during a Matching round and returns within the allowed window after the question deadline
- **WHEN** the host reconnects with a renewed valid JWT, binds, and synchronizes
- **THEN** the recovered state is at reveal with the original order and deadline and the guest scores are awarded exactly once
- **AND** any new host command is subject to the synchronized phase and revision

#### Scenario: Renewal cannot extend host absence
- **GIVEN** a disconnected host's original 120-second return window is running
- **WHEN** credentials are renewed but the owner binds at or after the original cutoff
- **THEN** the room is closed under the existing host-timeout policy, even if its timer callback has been delayed
- **AND** renewed credentials cannot reopen the room or replay a command in it

#### Scenario: Invalid or foreign token during host return
- **GIVEN** the room is awaiting its owner
- **WHEN** a host bind or sync is attempted with an expired or revoked token, a token for an inactive session, or a valid token belonging to another account
- **THEN** the API denies host authority with the existing authentication or authorization error and does not extend the host-return window

## MODIFIED Requirements

### Requirement: Reveal and fixed scoring
The system SHALL close each question at its deadline and reveal its correct answer only after closure. Correct Multiple Choice and True/False answers SHALL earn 1,000 points once, and incorrect or missing answers SHALL earn zero. A complete correct Matching answer SHALL earn 1,000 points once, and a missing one SHALL earn zero. A non-fully-correct accepted Matching answer SHALL follow the Matching scoring policy approved in H0. Receiving all answers SHALL NOT shorten the timer.

#### Scenario: No early reveal
- **GIVEN** a question remains open and all guests have answered
- **WHEN** any participant receives public question or submission data
- **THEN** the payload reveals no correct-answer metadata and the deadline remains unchanged

#### Scenario: Score once
- **GIVEN** one player answered a Multiple Choice or True/False question correctly and another did not answer
- **WHEN** the deadline closes and a close operation is retried
- **THEN** the first earns 1,000 points once, the second earns zero, and reveal shows the correct option

#### Scenario: Reveal the Matching result once
- **GIVEN** a Matching round has fully correct, non-fully-correct, and missing responses
- **WHEN** the deadline is settled and the close operation is retried
- **THEN** the correct pairs are revealed, a fully correct answer earns 1,000 points, and missing answers earn zero
- **AND** the approved policy determines the points for every other accepted response exactly once
