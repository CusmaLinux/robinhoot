## Context

The API handles teacher forms over HTTP and PIN entry over Socket.IO. The hosted UI uses Cloudflare Pages and the API uses Render. The room gateway already rate-limits admission and binds receipts to the original connection and request ID.

## Decisions

- Use Google Cloud assessments with score-based website keys in the [existing Robinhoot project](../../../docs/contracts/public-form-risk/google-cloud-setup.md). The browser calls `grecaptcha.enterprise.execute` at submit time. The API creates one assessment with the token, configured site key and server-selected expected action. Cloud assessments provide explicit quota failures and support fixed-score testing. Legacy `siteverify` uses a legacy secret and has different quota behavior. [Assessment guide](https://docs.cloud.google.com/recaptcha/docs/create-assessment-website) · [Quota behavior](https://docs.cloud.google.com/recaptcha/quotas)
- Use a server API key restricted to the reCAPTCHA Enterprise API for Render REST calls. Send it in `X-Goog-Api-Key` to Google's fixed HTTPS endpoint. Use the host's secret configuration. Google supports Workload Identity Federation for external hosting with a supported identity source. [Key handling](https://docs.cloud.google.com/docs/authentication/api-keys-best-practices)
- Apply input checks and the existing admission limiter before assessment. Require an exact allowed HTTP Origin or Socket.IO handshake Origin and compare its hostname with Google's assessed hostname. Use separate environment site keys. Bound the provider request to a proposed two seconds. Keep the provider behind an injectable port outside the auth and lobby domain models.
- Rely on Google's single-use assessment semantics and check creation time independently. After waiting for the assessment, check that the socket is still connected and read its current binding before synchronous admission. Preserve the existing request ID for same-connection retries with fresh tokens. Use the guest credential for restoration.
- Start with a proposed 0.5 minimum score per action. Review aggregate results from legitimate traffic before tuning. Block protected operations on timeout, quota exhaustion and other provider failures. Omit tokens, credentials and provider details from logs and public errors. Review public verification-email resend under this policy if API #96 adds it.

## Risks and rollout

Rehearse thirty near-simultaneous admissions from a shared classroom network with independent one-time tokens and the existing limits. Repeat with a live development key to assess latency and real scores. Reserve quota for retries and keep the browser acknowledgement timeout above the provider timeout. See the [classroom baseline](../../../docs/deployment/evidence/api-65/README.md).

Use matching environment configuration for the UI and API. Reject incomplete provider configuration when enforcement is selected and keep the deployed UI and API compatible during rollout. Exercise [rollback](proposal.md#rollback) in the test environment.
