## 1. Assessment and HTTP

- [x] 1.1 Add the Google assessment adapter behind an injectable port. Verify request mapping, timeout, malformed responses, permission and quota failures, and redaction with simulated provider responses.
- [x] 1.2 Protect login and registration before use-case execution. Verify the HTTP outcomes for accepted, missing, malformed, invalid, expired, reused, wrong-action, wrong-origin and low-score tokens and provider errors. Preserve existing credential errors and document inputs and errors in OpenAPI.
- [x] 1.3 Document runtime configuration and verify that incomplete settings fail at startup when enforcement is enabled.

## 2. Room admission and UI contract

- [x] 2.1 Protect `lobby.join` after existing rate limiting. Verify the Socket.IO acknowledgement and that rejected requests cause no admission or roster mutation.
- [x] 2.2 Verify disconnect and concurrent requests while assessment is pending, receipt recovery with a fresh token and original request ID on the same connection, and credential-based guest restoration.
- [x] 2.3 Add the [UI contract](../../../docs/contracts/public-form-risk/README.md) and [Google Cloud setup guide](../../../docs/contracts/public-form-risk/google-cloud-setup.md) to the API documentation and link them from the API auth and admission contracts.
- [ ] 2.4 Link the published API contract and setup guide from UI #75 after delivery.

## 3. Integrated verification

- [x] 3.1 Rehearse a 30-player classroom with a simulated verifier and existing throttles. Record concurrent admission outcomes, slot count and recovery in the [verification record](verification.md).
- [ ] 3.2 With authorization, use the development site key from the existing Robinhoot project for a live browser trial of sign-in, registration and admission. Record redacted results and reconcile any changes from API #96 before coordinated rollout.
