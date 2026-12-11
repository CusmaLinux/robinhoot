# Design

## Context

Teacher login already issues a standard renewable browser session from approved origins. The UI lives in a separate repository.

## Goals

Restrict new teacher accounts to approved mailboxes and give the browser a session after one successful verification exchange.

## Decisions

- Keep pending registrations in PostgreSQL separately from active users. Store a bcrypt password hash and SHA-256 digests of both a 32-byte email token and a separate 32-byte browser key. The key ties the emailed proof to the browser that chose the password. A link by itself cannot activate an unsolicited registration.
- Use a configured UI URL with the email token in its fragment. The production origin is `https://robinhoot-ui.pages.dev` and the handoff route is `/verify-teacher`. The UI explicitly submits an Origin-checked POST using the token and key. The POST consumes the proof and creates the account and standard session in one PostgreSQL transaction. The same response carries the access token and HTTP-only renewal cookie.
- A shared per-address PostgreSQL send budget covers both registration and resend. A fresh registration can replace a pending attempt subject to the budget. Gmail HTTPS delivery runs after reservation and failures are logged without address or token details. The generic acknowledgement applies regardless of eligibility, budget, and eventual delivery.
- Use `itp.edu.co` as the approved domain and store the private roster in PostgreSQL. A CSV import previews changes by default and replaces the roster atomically with explicit apply. Public registration checks the current roster on registration, resend, and activation. Compare ASCII case-insensitively on the exact domain and full address. The optional exceptions list admits exact external addresses and uses the same verification flow.
- Send through the Gmail API with the dedicated mailbox and send-only OAuth scope. Read `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, and `GMAIL_REFRESH_TOKEN` from the API environment. Use a Personal Mode client created by the sender mailbox or an External client eligible for ongoing production use. Only the sender mailbox authorizes the OAuth client. Keep access tokens in process memory, refresh on demand with one minute or less remaining based on Google’s expiry, and share refreshes across concurrent deliveries. HTTPS works on Render Free.

## Risks and recovery

Expired or undelivered links can be replaced during the send window. If the browser key is lost, start registration again. If the verification response is lost after committing activation, recover with ordinary sign-in. The operational guide covers removal of abandoned attempts and Gmail OAuth credential rotation.

## Migration plan

Apply the additive migrations and import the approved roster, then enable verification after the UI ships the compatible flow and the UniPutumayo contact confirms the allowlist owner. Existing rows stay active as legacy accounts. Production registration defaults to closed. Roll back by closing registration while keeping the additive schema and existing teacher sign-in.
