## ADDED Requirements

### Requirement: Delete an owned durable report

The API SHALL allow only the owning authenticated account to clear a saved report using `DELETE /reports/:id`. It SHALL return 204 with no body for a successful deletion, 400 for a malformed UUID, and 401 for invalid account authentication. Missing, foreign and already deleted reports SHALL return the same 404.

#### Scenario: Remove from history

- **GIVEN** an owned report and a valid account token
- **WHEN** the account deletes the report
- **THEN** the saved snapshot is cleared and subsequent history reads exclude it
- **AND** the source quiz, other reports and active rooms remain unchanged

#### Scenario: Retry finalization after deletion

- **GIVEN** a deletion cleared the snapshot after its initial write
- **WHEN** finalization retries the save
- **THEN** the history entry stays deleted and finished live results follow their existing lifecycle
