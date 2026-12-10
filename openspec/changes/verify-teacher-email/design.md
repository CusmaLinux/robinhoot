# Design

## Context

Teacher login already issues a standard renewable browser session from approved origins. The UI lives in a separate repository.

## Goals

Restrict new teacher accounts to approved mailboxes and give the browser a session after one successful verification exchange.

## Decisions

- Keep pending registrations in PostgreSQL separately from active users. Store a bcrypt password hash and SHA-256 digests of both a 32-byte email token and a separate 32-byte browser key. The key ties the emailed proof to the browser that chose the password. A link by itself cannot activate an unsolicited registration.
- Use a configured UI URL with the email token in its fragment. The UI explicitly submits an Origin-checked POST using the token and key. The POST consumes the proof and creates the account and standard session in one PostgreSQL transaction. The same response carries the access token and HTTP-only renewal cookie.
- A shared per-address PostgreSQL send budget covers both registration and resend. A fresh registration can replace a pending attempt subject to the budget. SMTP runs after reservation and failures are logged without address or token details. The generic acknowledgement applies regardless of eligibility, budget, and eventual delivery.
- Set the approved domain and allowlist as private API configuration. Compare ASCII case-insensitively on the exact domain and full address. The optional exceptions list admits exact external addresses and uses the same verification flow.

## Risks and recovery

Expired or undelivered links can be replaced during the send window. If the browser key is lost, start registration again. If the verification response is lost after committing activation, recover with ordinary sign-in. The operational guide covers removal of abandoned attempts and SMTP secret rotation.

## Migration plan

Apply the additive migration, then enable verification after the UI ships the compatible flow and the UniPutumayo contact confirms the exact domain and allowlist owner. Existing rows stay active as legacy accounts. Production registration defaults to closed. Roll back by closing registration while keeping the additive schema and existing teacher sign-in.
