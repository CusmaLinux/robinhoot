## MODIFIED Requirements

### Requirement: Durable finalization
Only the authenticated owner SHALL finalize after the last question's reveal. Completion SHALL be announced only after the final report is stored. Repeated or concurrent finalization SHALL produce one stable report; a failed save SHALL remain retryable without changing scores.

#### Scenario: Save before finish
- **GIVEN** the last question is revealed
- **WHEN** the owner finalizes successfully
- **THEN** one stored report exists before the API broadcasts FINISHED

#### Scenario: Save failure and retry
- **GIVEN** the last question is revealed and report storage is unavailable
- **WHEN** the owner finalizes, then retries after storage recovers
- **THEN** the first attempt returns a retryable error without broadcasting FINISHED and the retry produces one report

#### Scenario: Lost final acknowledgement
- **GIVEN** a report was stored but the completion acknowledgement was lost
- **WHEN** the owner repeats finalization
- **THEN** the same report is returned without another report being created

#### Scenario: Reservation during persistence uncertainty
- **GIVEN** final report persistence is pending, failed, or stored without a confirmed response
- **WHEN** the owner requests a new room
- **THEN** creation is rejected with OWNER_HAS_ACTIVE_ROOM until durable finalization is confirmed, and the original finalization remains retryable

#### Scenario: Fixed results retention after success
- **GIVEN** durable finalization has succeeded
- **WHEN** the owner creates another room and previous participants read, reconnect or retry finalization
- **THEN** previous live results remain accessible for exactly ten minutes from successful finalization without extending the deadline; expiry invalidates only the previous live room and its credentials, while owned durable report history remains available independently
