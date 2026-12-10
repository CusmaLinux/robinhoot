# Matching questions

## Why

Teachers need a way to assess whether students can connect related concepts in a single timed round, such as matching shell commands to their purposes. [Issue #99](https://github.com/CusmaLinux/robinhoot/issues/99) proposes extending the complete API lifecycle, following the [True/False delivery](../../../docs/contracts/true-false.md) and its [archived OpenSpec change](../archive/2026-12-04-add-question-media-and-true-false/).

## What Changes

- Add `matching` authoring to private quizzes. Support incomplete drafts, stable item identities, two to six complete one-to-one pairs for hosting, and atomic rejection of malformed or stale type-conversion payloads.
- Play Matching alongside Multiple Choice and True/False. Freeze quiz content at room creation, shuffle the two displayed sides at round opening, and retain opaque display IDs and the same order through synchronization and reconnection.
- Accept one final submission per eligible guest and question. Validate and evaluate it on the server under the existing deadline, privacy, reveal, and retry rules. Reuse question-level image metadata and supported durations.
- Preserve original question data, standings, and difficulty counts in durable reports. Keep historical quizzes playable, preserve existing `optionId` payloads, and read historical v1/v2 reports without rewriting them.
- Cover the host JWT renewal and rebinding flow from [PR #98](https://github.com/CusmaLinux/robinhoot/pull/98) during round recovery and command retries.

## Capabilities

### New Capabilities

None. Matching extends the existing question formats capability.

### Modified Capabilities

- `quiz-question-formats` — Matching authoring, conversions, and mixed-format quiz compatibility.
- `live-gameplay` — safe Matching presentation, submission and receipt semantics, scoring boundaries, and host recovery with a renewed JWT.
- `game-results` — Matching report content, statistics, and compatibility of historical reads.

## Impact

Quiz authoring, the room snapshot reader, gateway and live service, and the report builder and adapters are the API integration points. Use the existing private REST endpoints and Socket.IO events. The API maintainers own the contract, persistence, and verification. The separate UI maintainers own editing and playing controls, accessibility, and integration. Teachers and students are the affected users.

The key risks are answer-key disclosure before reveal, changed orders or duplicate points after reconnection, and older clients encountering an unsupported question or report version. The design proposes private and safe projections, replay-stable round state, and a reader-first rollout. Binary versus proportional partial credit, the wire contract, and selective v3 are pending maintainer review under H0.

## Rollback

Pause new Matching authoring and hosting if the rollout needs to be stopped. Retain compatible draft, room, and report readers and allow already opened rounds to complete under the policy fixed for them. Returning to a release that cannot read saved Matching data requires an explicit data compatibility plan. Existing v1/v2 documents need no rewrite.
