# Proposal

## Why
A finished room reserves its professor for ten minutes, preventing the next class game even after its report is durably saved. The approved behavior separates active hosting capacity from temporary access to completed results.

## What Changes
- Release active owner capacity only after confirmed durable finalization.
- Preserve old-room identity, PIN and creation retries while retained, without allowing its mutations or cleanup to alter a newer active reservation.
- Retain the existing fixed ten-minute results window and durable owned history.

## Capabilities
### New Capabilities
None.
### Modified Capabilities
- `game-lobby`: distinguish active owner reservation from retained finished rooms and preserve room-scoped retries.
- `game-progression`: successful durable finish permits another game while old results remain accessible.

## Impact
API store adapter, HTTP/Socket.IO regression tests, API/UI contract handoff. Reuse FinishGameService saveOnce ordering, RoomStorePort and lifecycle clocks; no schema, dependency, endpoint or payload changes. Affects API maintainers and the separate UI consumer. This is separate from #63 and does not certify UI-17 or the pilot.

## Rollback Plan
Revert this adapter behavior in a separately approved release outside active games; durable reports remain unchanged, but in-memory sessions are lost on restart. No database rollback.
