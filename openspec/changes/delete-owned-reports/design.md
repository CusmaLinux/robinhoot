## Context

Report persistence is keyed by room UUID. Finalization can retry an already committed write when acknowledgement is lost, so deleting the whole row would let a retry recreate the document.

## Decisions

An atomic owner-scoped update clears the document. The room and owner UUIDs stay in PostgreSQL indefinitely. List and detail exclude cleared documents. A repeated save for a cleared room leaves the row intact and uses the live room's stable finalization candidate to complete the existing live flow.

DELETE returns 204 for the transition and the same 404 for foreign, absent and already deleted IDs. A retry or fresh detail read can establish that the report is absent from the account's history. A 404 alone cannot establish who removed it.

## Risks / Trade-offs

Finished live sessions continue serving results until their existing expiry. Existing backups follow the deployment backup lifecycle. The schema migration must run before the new endpoint is enabled and application rollback requires compatible reads once tombstones exist.
