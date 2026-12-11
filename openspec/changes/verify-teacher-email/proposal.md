# Proposal

## Why

Teacher registration currently grants access before the API knows who controls the email address. Issue #96 requires new teachers to prove ownership of an approved institutional mailbox before they can sign in.

## What Changes

- Require the exact UniPutumayo domain `itp.edu.co` and a PostgreSQL address allowlist with a CSV preview and import command, with a separate list for approved external addresses.
- Add pending registration, email verification, bounded resend, and automatic browser sign-in.
- **BREAKING** when verification is enabled, registration acknowledges a request with 202 and the UI completes activation in a separate request.
- Preserve existing accounts during this rollout and document Gmail HTTPS delivery and UI integration.

## Capabilities

### Modified Capabilities

- `user-auth` adds teacher email verification, resend, and an atomic session handoff.

## Impact

The API team owns persistence, Gmail delivery, and the HTTP contract. The UI team owns the confirmation page and browser integration. The UniPutumayo contact must confirm who maintains the allowlist before rollout. If rollout fails, close public registration while keeping existing sign-in available.
