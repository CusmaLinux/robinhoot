# Design

## Context
See proposal.md for motivation. The process-local store currently uses one owner index for both active reservations and creation retries. FinishGameService already changes phase only after saveOnce resolves; LobbyLifecycleService already schedules a fixed ten-minute finished deadline.

## Goals / Non-Goals
Keep the existing ports and persistence ordering. Separate creation recovery from active capacity inside the adapter. No endpoint, schema, provider, UI or lifecycle-policy changes; no certification of #63, UI-17, restart recovery or broader PIN-reuse acceptance.

## Decisions
- Keep owners as an active reservation index, releasing it only on the existing transition to finished following confirmed persistence. Do not release on finalizing or reportCandidate: these include failed and uncertain saves.
- Add owner/requestId creation receipts pointing to room identity. Resolve retained retries before checking active ownership and return the current retained room. This preserves retries after source deletion and conflicting-quiz rejection. Scanning every retained room would work but adds linear lookup cost and obscures receipt cleanup.
- Guard owner index updates/removal by room identity so old guest mutations, host reconnects and expiry cannot replace or delete a newer reservation. Retain rooms and PINs independently. Remove each creation receipt with its room and remove empty owner receipt maps.
- Reuse existing lifecycle clocks and finished retention without calling completeFinalization on retries. No service-level release operation is needed; the adapter maintains its index atomically with phase mutation.

## Risks / Trade-offs
- Retained receipts consume memory → bounded by existing room removal and fixed ten-minute retention.
- Old room operations could corrupt newer ownership → exercise public store operations, finalization orchestration and real HTTP/Socket.IO with two games for the same owner.
- Unconfirmed persistence could release early → explicit pending/failure/lost-response regressions.
- Restart truncates live results and receipts → durable report history remains independent; document this existing limit.

## Migration Plan
No database migration or deployment is part of this work. Prepare a focused new PR on codex/release-finished-room-owner; PR #84 stays merged. A future approved release can revert this adapter change without deleting stored reports; any restart discards live rooms.
