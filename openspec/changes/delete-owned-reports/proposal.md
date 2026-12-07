## Why

Teachers need to delete saved reports from their account history before the UI can deliver CusmaLinux/robinhoot-ui#54.

## What Changes

- Add account-authenticated deletion of one owned saved report.
- Remove its durable snapshot and retain the room and owner UUIDs to prevent recreation.
- Preserve the existing finished live-results window.

## Capabilities

### Modified Capabilities

- `game-results`

## Impact

Report history HTTP and OpenAPI, PostgreSQL migration, finalization replay, and the UI contract. Tracks API #94.
