# Tasks

## 1. Registration and activation

- [x] 1.1 Add private eligibility, pending storage, and atomic session exchange. Verify the HTTP flow with a mail test double and the dedicated test database.
- [x] 1.2 Add bounded resend and verification mail delivery. Exercise rejected addresses, expired and replayed proofs, concurrent verification, and delivery failure.

## 2. API handoff

- [x] 2.1 Document the UI contract, existing-account rollout, mail setup, and recovery. Validate the OpenSpec change and run the relevant checks.

## 3. Institutional roster

- [x] 3.1 Store the institutional allowlist in PostgreSQL and verify additions and removals through the teacher registration HTTP flow.
- [x] 3.2 Add a CSV preview and atomic apply command. Test validation and import against an isolated database, then update rollout instructions.

## 4. Gmail HTTPS delivery

- [x] 4.1 Send verification mail through the Gmail API over HTTPS using OAuth. Verify MIME, token reuse, and failures with a test double.
- [x] 4.2 Document the Google Cloud setup, Render environment changes, and rollout with the sender mailbox.

- [x] 4.3 Use unprefixed environment names for teacher verification and verify normal OAuth renewal after access-token expiry.

## Workflow follow-up

- Confirm the allowlist maintainer with UniPutumayo.
- Agree on the handoff and run browser acceptance with the separate UI team before enabling verification.
