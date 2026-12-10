# Matching questions design

## Context

See the [proposal](proposal.md) and [issue #99](https://github.com/CusmaLinux/robinhoot/issues/99). The API currently stores a question JSONB array in each owned draft, freezes an owned quiz snapshot when it creates a room, keeps live state in memory, and persists a versioned JSONB report on confirmed finish. True/False adds a format through these same paths, including stable IDs and historical readers. The existing round service and report builder independently check choice correctness using `optionId`; extending only one would let standings and question difficulty disagree. [True/False contract](../../../docs/contracts/true-false.md) · [Live architecture](../../../docs/architecture/live-question.md)

[PR #98](https://github.com/CusmaLinux/robinhoot/pull/98), present at baseline `7d8ce38`, adds renewable teacher sessions. Protected HTTP operations and host commands still use bearer JWTs, with active-session checks for session-bound tokens. Browser renewal uses the authentication cookie and exact Origin policy on the existing auth endpoint. Guest room credentials are separate. [Authentication contract](../../../docs/contracts/authentication.md)

## Goals / Non-Goals

**Goals.** Use one round lifecycle for all formats, keep type-specific inputs and projections explicit, verify compatibility at the HTTP and Socket.IO boundaries, and make live scoring and final statistics agree.

**Non-Goals.** UI screens and accessibility implementation, per-item images, distractors, live draft autosubmission, new game phases, reopening a submitted answer, and durable recovery of in-progress rooms. Existing optional images remain question-level metadata.

## Decisions

### Authoring, identity, and persistence

Propose a discriminated question with the existing `id`, `prompt`, `durationSeconds`, and optional image fields. Matching has `leftItems`, `rightItems`, and `correctPairs`. Each item has an opaque client-supplied UUID and text, and each association is identified by its `leftId` and `rightId` within the question. Preserve the IDs of retained items across text edits and reordering. Add and remove associations explicitly. A separate association UUID adds lifecycle and payload overhead without identifying anything the two endpoint IDs do not already identify. A single array of paired authoring objects was also considered. Two arrays and an explicit mapping support incomplete drafts and allow reuse of the public item shape without exposing any authored pairing.

Normalize UUIDs to lowercase for comparisons. Enforce uniqueness across both sides of the same question, and resolve references only in the correct side of that question. The pair key uses both endpoints. Use two to six per side in a hostable question, with complete coverage and no extra items. Accept structurally valid drafts with zero to six items per side and zero to six valid associations. Duplicate IDs, repeated endpoints, unknown or cross-side references, missing required properties, malformed fields, and excess entries are structural errors. Unmatched items, fewer than two pairs, a blank prompt or item label, or a duration outside the existing hostable set of 10, 20, 30 or 60 seconds are readiness errors. Propose the existing question and option text limits for prompt and item text, including a 1,000-character item bound, subject to H0 contract review.

`PUT /quizzes/:id` remains a complete replacement with existing last-write-wins behavior. For type conversion on the same question ID, validate the entire target shape against the prior owned draft before the write. Reject obsolete fields and reuse of the old branch's choice/item identities on that question. Retain the fixed True/False IDs whenever converting to True/False under the existing identity rule. If prior identifiers collide with the target's fixed IDs, the author must first replace the colliding source IDs. Other questions' IDs do not participate in that conversion check. Reuse the current JSONB column and owner-filtered write. A normalized pair table or a schema backfill would add persistence overhead to a bounded value owned by a single question.

```mermaid
flowchart LR
  UI[External UI] --> HTTP[Quiz controller and DTO]
  HTTP --> Authoring[Quiz authoring port and service]
  Authoring --> Rules[Quiz structure and readiness]
  Authoring --> QuizRepo[Quiz repository port]
  QuizAdapter[Kysely quiz adapter] -. implements .-> QuizRepo
  QuizAdapter --> DB[(PostgreSQL JSONB)]
  Create[Room creation service] --> Reader[Quiz snapshot reader port]
  Owned[Owned quiz snapshot reader] -. implements .-> Reader
  Owned --> Authoring
  UI --> Gateway[LobbyGateway]
  Gateway --> Live[Live question and finish ports]
  Live --> Store[Room store port]
  Live --> Runtime[Question runtime port]
  Live --> Results[Round evaluation and report builder]
  Live --> Events[Question and game events ports]
  Live --> ReportRepo[Report repository port]
  ReportAdapter[Kysely report adapter] -. implements .-> ReportRepo
  ReportAdapter --> DB
```

```mermaid
classDiagram
  QuizDraft "1" *-- "0..20" Question
  Question <|-- ChoiceQuestion
  Question <|-- MatchingQuestion
  MatchingQuestion "1" *-- "0..6" MatchingItem : left side
  MatchingQuestion "1" *-- "0..6" MatchingItem : right side
  MatchingQuestion "1" *-- "0..6" Pair : private answer key
  QuizSnapshot "1" *-- "1..20" Question : frozen hostable content
  Round "1" --> "1" MatchingQuestion : snapshot variant
  Round "1" *-- "4..12" DisplayItem : frozen aliases and order
  Round "1" *-- "0..*" AnswerReceipt : private per guest
  AnswerReceipt "1" *-- "2..6" Pair : submitted mapping
  Round "1" *-- "0..*" RoundOutcome : after deadline
  GameReport "1" --> "1" QuizSnapshot
  GameReport ..> RoundOutcome : derives aggregate facts
```

```mermaid
sequenceDiagram
  participant T as Teacher via external UI
  participant API as Quiz HTTP controller
  participant Q as Authoring service and domain
  participant DB as Quiz repository
  T->>API: POST /quizzes with bearer JWT
  API->>Q: Create owned draft through authoring port
  Q->>DB: Persist owned draft
  API-->>T: 201 draft
  T->>API: PUT /quizzes/id with full replacement
  API->>Q: Authorized owner and validated shape
  Q->>DB: Read prior owned question identities
  alt Invalid structure or stale conversion
    Q-->>T: 400 and no write
  else Valid structure
    Q->>DB: Replace owned draft in one write
    Q-->>T: 200 with content and derived readiness
  end
  T->>API: GET /quizzes/id with bearer JWT
  API-->>T: Original authored item order and key for owner
```

### One round lifecycle and stable safe projections

Keep the domain independent of NestJS, Socket.IO, Kysely, Node timers, and randomness adapters. Use the existing feature modules and `Symbol` ports for quiz authoring and persistence, owned snapshot reading, room state, runtime, question events, finalization, and history. DTOs and the gateway validate strict wire shape, and application services enforce actor/revision invariants through ports. Domain rules enforce identity membership, completeness, and scoring. Adapters map persisted and transport objects explicitly. Inject concrete adapters at the composition root.

Propose independently shuffling both lists once on the first successful opening. Mint independent, opaque UUID aliases for the displayed items and freeze the order and private alias-to-item map with the deadline and eligible roster. Aliases are distinct within the round, scoped by room and question, and stable through that round's reveal and recovery. Authoring and persisted reports keep the original item IDs. The public alias prevents an authored ID pattern from signaling a pairing. The reveal key uses the same aliases as the opening and submission, and the server uses the private mapping for evaluation. User-authored text remains visible and can itself contain pedagogical clues.

Derive aliases and permutations from a synchronous source under application control, independent of the answer key, through the existing runtime boundary or a narrowly scoped Symbol port if needed. Let the pure domain consume these values. A stored seed plus deterministic derivation is an alternative. Storing at most twelve aliases and their order simplifies replay and protects it from future algorithm changes. Chance positional alignment carries no indication of correctness. Tests can inject known aliases and permutations and verify that source IDs, source order, and correct pairs do not encode the published mapping.

The authoritative monotonic deadline and serialized room mutation remain shared. Preserve the original `openedAt` and `deadline` in snapshots, with a current `serverNow`, all in Unix epoch milliseconds on the wire. Shape validation, binding and authorization, and the serialized command/revision check precede committing any new round mutation. Host JWT checks can involve async DB access from PR #98. Re-read current authority and phase at the application mutation boundary after authentication or subscription; keep the round mutation synchronous. Eligibility freezes at game start and includes temporarily offline players.

Use separate allowlisted authoring, open/reveal, receipt, and report projections. Apply the same safe projection on `host.start` / `host.next` acknowledgements, `question.opened`, subscribed owner bind, guest restore, and state sync. Before reveal publish only item aliases and labels in their chosen order, the existing timing/state fields, and optional safe image metadata. Keep the private alias mapping, correct pairs, and correctness hints out of these views. An owner already knows the editable source through the separate owned authoring API. Do not copy its private fields into the live projection.

```mermaid
sequenceDiagram
  participant T as Bound host
  participant API as Gateway and round service
  participant Store as Room store and frozen snapshot
  participant G as Subscribed guests
  T->>API: host.start or host.next with command ID and expected revision
  API->>Store: Validate current authority and commit one opening
  Store-->>API: Frozen order, eligibility and deadline
  API-->>T: Safe acknowledgement
  API-->>G: question.opened with the same safe question
  T->>API: Retry an accepted command
  API-->>T: Safe state under existing command replay rules
```

### Submission, reveal, and reconnect

Propose one `answer.submit` event with mutually exclusive payload variants. Existing questions use `optionId`; Matching uses `pairs`, where `leftId` and `rightId` carry the displayed aliases. First parse the bounded wire shape, rejecting unknown keys, malformed nested objects, both branches, and excess pairs. Apply the existing room-availability error precedence. Then check current guest binding and eligibility before resolving the server-known question format, checking pair completeness/uniqueness/side membership, or accessing any private receipt. Unauthorized sockets receive the established authority errors without format or membership hints. Compare the canonicalized valid mapping under `roomId`, `questionId`, player identity, and `submissionId`. Sort normalized pairs by left alias for deterministic equivalent retries, and retain the first receipt and its metadata. Use the existing conflict rules for changed valid content under the same ID and for a second submission with a different ID. Identity and receipt authority come from the bound session, never from a player ID, PIN, or guest token in the answer payload.

Require a complete mapping at submission in both scoring alternatives. A structurally incomplete, late, or invalid attempt does not consume the submission slot. A guest can correct an invalid input before cutoff. On a timeout with no accepted answer, record missing and award zero. Keep accepted replay separate from new acceptance, so an original receipt can be replayed after reveal and on the same terms as previously retained round receipts. Replaced sockets and unavailable rooms cannot replay. A successful ACK confirms acceptance and may echo the guest's own normalized pairs. It omits correctness and points. Compare room revisions for snapshots independently of receipt revisions.

Use one authoritative evaluation path at reveal. Prefer freezing each eligible player's points and evaluation facts on the closed round, including the distinction between missing and accepted. The report builder consumes that immutable outcome instead of applying a second correctness rule. A shared pure evaluator used in both paths is an alternative if freezing more state is unnecessary. The output must agree even after retries, source edits, or delayed timer callbacks. For an open round, prior revealed totals can be synchronized for that player. At reveal, publish the question's authorized key in round alias space and return only the receiving guest's receipt and score. Recheck recipient binding when constructing or delivering private reveal, restore, and sync projections. Deliver an individual response or receipt only to that guest's current authorized connection. Existing legacy scoring stays 1,000 or zero.

```mermaid
sequenceDiagram
  participant G as Current guest
  participant API as Gateway and round service
  participant Store as Room and clock
  G->>API: answer.submit with full mapping
  API->>Store: Check current binding, question, receipt and original cutoff
  alt Accepted
    Store-->>API: Commit acceptance and retain receipt
    API-->>G: Private receipt without correctness
  else Invalid, conflicting or late
    API-->>G: Typed rejection
  end
  G->>API: session.restore after disconnect
  API-->>G: Current safe state and own receipt if accepted
  G->>API: Retry accepted ID and equivalent pairs
  API-->>G: Original receipt
  Note over API,Store: Deadline settles reveal and evaluation once
  API-->>G: question.revealed with key and own result
```

#### Teacher JWT renewal and uncertain commands

Browser clients use `POST /auth/refresh` from the configured Origin with the existing renewal cookie, then reconnect Socket.IO with the new JWT in `auth.token`. An eligible bearer-only client can reauthenticate under the existing login flow. The new socket invokes `host.bind {roomId}` and then `state.sync {roomId}`. For an uncertain already-sent `host.start`, `host.next`, or `host.finish`, reuse its original `commandId` and `expectedRevision` under the existing replay rules. For a new authorized action, use a fresh command ID and the current phase and revision. Synchronizing is a client recovery sequence. It does not add a mandatory protocol step to established host commands. Superseded sockets and invalid, expired, inactive-session or revoked JWTs cannot regain authority. A valid foreign account is still forbidden.

Renewal and failed bind attempts do not start or extend the existing 120-second host-absence window. A successful bind before its cutoff preserves the round; the legitimate rebind and a deadline-driven reveal can advance state as usual. If a timer completed during reauthentication, sync returns the elapsed round at reveal with scores awarded once. At or after the original host-absence cutoff, respect the retained closure outcome even if a timer callback is delayed. After tombstone expiry or process restart, use `SESSION_UNAVAILABLE`; live state and answer receipts are in-memory. Finished report retrieval follows owned REST authorization. [Session availability](../../../docs/contracts/session-availability.md)

```mermaid
sequenceDiagram
  participant H as Returning owner
  participant Auth as Existing authentication API
  participant API as Gateway and room state
  H->>Auth: POST /auth/refresh from allowed origin
  Auth-->>H: Fresh bearer JWT and rotated cookie
  H->>API: Connect with new auth.token and host.bind
  alt Current owner binds before original absence cutoff
    API-->>H: Bound safe state
    H->>API: state.sync
    API-->>H: Current phase, revision and original round deadline
    H->>API: Retry uncertain command with original ID and revision
    API-->>H: Existing safe command replay result
  else Original host-absence cutoff has elapsed
    API-->>H: ROOM_CLOSED while closure is retained
  end
```

### Scoring and report statistics — H0 pending

| Alternative | Proposed rule | Pedagogical and reporting impact |
| --- | --- | --- |
| Binary | All pairs correct earns 1,000 points. Any other accepted mapping and any missing response earn zero. | Simple explanation and the existing interpretation of correct, incorrect, missing, and accuracy. Distinguishes mastery of the complete item, with less feedback for near misses. |
| Proportional partial credit | For a complete mapping with `k` correct pairs of `n`, round `1000 * k / n` to the nearest integer once per question, then sum those integers. For example, four of six earns 667 and one of three earns 333. A missing answer earns zero. | Recognizes partial knowledge when the board size permits it. A wrong two-pair bijection has zero correct pairs, so two-pair questions still behave like binary scoring. In a complete bijection, exactly one incorrect pair is impossible. Intermediate totals can change ranks or ties. Keep competition ranking for equal totals and stable display order. |

**Recommendation pending approval:** start with binary scoring for consistency and a simpler teacher explanation. If partial credit is approved, keep `correct` for fully correct accepted answers, `incorrect` for other accepted mappings even when they earn partial points, and `missing` for eligible players with no accepted answer. Keep `accuracy = 100 * correct / eligible`. If the maintainer wants partial-knowledge reporting, add an explicitly named aggregate such as `pairAccuracy` only with an approved denominator. One option is correct pairs divided by `eligible * n`, counting missing as zero. Pair analytics should never be inferred from points rounded for ranking. H0 must choose the rule, rounding, meaning of aggregate fields, and applicable examples before M3/M4. Sending incomplete mappings remains an invalid input in either policy.

### Finalization and versioning — H0 pending

Keep the existing `host.finish` command and save-once behavior by room UUID. Build a frozen report from snapshot content and committed round outcomes, including the original authored item order and correct pairs. Gameplay display permutations remain round state unless a separate reporting requirement is approved. Publish `game.finished` to the subscribed host and current guests after persistence confirms. Preserve the current report reuse during the finished-room retention window, and keep `GET /reports` and `GET /reports/:id` owner-only even when guests saw the report live. A failed save leaves reveal retryable with the same candidate and no completion event. Reuse the existing report deletion protection so a lost finish acknowledgement cannot recreate deleted history. [Finalization contract](../../../docs/contracts/game-finalization.md) · [Owned report deletion](../../../docs/contracts/report-deletion/README.md)

| Alternative | Benefit | Risk |
| --- | --- | --- |
| Selective v3 for snapshots and reports containing Matching | Explicit schema distinction for new question and optional statistics. Games without Matching use the existing v1/v2 selection. Existing rows are read verbatim. | Readers of authoring, live and report payloads must be ready before Matching writes reach clients. Requires a new fixture and schema branch. |
| Extend v2 with a new discriminant | Fewer version branches and one version for all extended questions. | A consumer can recognize v2 and still fail on Matching or newly shaped statistics. The version alone would no longer distinguish compatible v2 documents. |

**Recommendation pending approval:** use selective v3 and preserve `report.version` and `report.quiz.version` consistently for Matching. The representation of the editable JSONB draft stays independent of report version. Keep v1/v2 value and shape compatibility, including plain Multiple Choice v1 and True/False or image-bearing v2 without Matching. A version number does not confer authorization or feature readiness by itself. H0 must confirm the actual version, old-reader safeguards, and rollout order.

```mermaid
sequenceDiagram
  participant H as Bound owner
  participant F as Finish service
  participant DB as Report repository
  participant G as Current room participants
  participant History as Owned history API
  H->>F: host.finish after last reveal
  F->>F: Freeze report from snapshot and evaluated rounds
  F->>DB: Save once by room UUID
  alt Persistence confirmed
    DB-->>F: Durable result
    F-->>H: Finished acknowledgement with report
    F-->>G: game.finished
  else Persistence fails
    F-->>H: REPORT_SAVE_FAILED and original retry path
  end
  H->>History: Owned list or detail with bearer JWT
  History->>DB: Read report through owner-scoped history port
  History-->>H: Original stored version and content
```

## Proposed wire contract

These examples are candidate shapes for H0 review. Public contract and Swagger examples will be published with the implemented and verified behavior. The Socket.IO event names and existing success/error envelopes are retained.

| REST | Scope and result |
| --- | --- |
| `POST /quizzes`, `PUT /quizzes/:id`, `GET /quizzes/:id` | Bearer account JWT. Create an empty draft with 201, then replace/read the full private draft with 200. Only the owner receives the key. Structural errors return 400. Incomplete but valid drafts return 200 with readiness errors. Invalid auth returns 401. Foreign and missing quizzes share 404. |
| `GET /quizzes`, `DELETE /quizzes/:id` | Keep owned summary and delete behavior. Readiness reflects the new format. Source deletion leaves frozen room and report content intact. |
| `POST /rooms` | Keep bearer, `{quizId,requestId}`, 201/replay metadata, and existing 400/401/404/409/503 errors. A structurally valid incomplete Matching draft yields 400 `QUIZ_NOT_HOSTABLE` with readiness fields. The success payload exposes no question or key. |
| `GET /reports`, `GET /reports/:id`, `DELETE /reports/:id` | Bearer plus ownership. List/detail read original documents. Keep malformed-ID 400, unauthorized 401, and the existing indistinguishable 404 for missing and foreign detail/delete. Delete remains 204 for the owner and a subsequent finish retry cannot recreate deleted history. |

| Socket.IO | Actor and direction | Proposed behavior |
| --- | --- | --- |
| `host.bind`, `host.start`, `host.next`, `host.finish` | Current authenticated owner → server, with private ACK | Revalidate JWT, owner, and binding. Mutating commands keep `roomId`, `commandId`, and `expectedRevision`. Preserve phase/revision checks and accepted replay. |
| `answer.submit` | Current eligible guest → server, with private ACK | Exactly one of two disjoint shapes. `{roomId,questionId,submissionId,optionId}` retains legacy semantics in requests and receipts. `{roomId,questionId,submissionId,pairs}` adds the Matching branch using round-scoped aliases. No client-supplied identity or correctness. |
| `session.restore`, `state.sync` | Bound or restoring session → server, with private ACK | Existing restoration credential or authorized bound session. Preserve role-safe snapshots and subscription ordering. A guest receives only their own receipt. Stale connections, retained closure and unavailable rooms use existing errors. |
| `question.opened`, `question.revealed`, `game.finished` | Server → subscribed room participants | Open is safe; reveal exposes the key with recipient-specific receipt/score projection; finish returns the durable report after confirmation. Roster and close messages retain their existing scope. |

Propose `INVALID_PAYLOAD` for malformed fields, mutually exclusive branch violations, or over-limit shapes, and `INVALID_PAIRS` for well-formed but incomplete or invalid mappings for an authorized current round. A wrong `questionId` continues to use `WRONG_QUESTION`; legacy `INVALID_OPTION` remains for legacy membership errors. Preserve `LATE_ANSWER`, `ALREADY_ANSWERED`, `SUBMISSION_CONFLICT`, `STALE_REVISION`, `COMMAND_CONFLICT`, `SESSION_REPLACED`, `UNAUTHORIZED`, `FORBIDDEN`, `ROOM_CLOSED`, and `SESSION_UNAVAILABLE` where applicable. H0 must confirm code and precedence details.

Reuse the existing 1 MiB REST JSON parser limit and 8,192-byte inbound Engine.IO limit. Bound submitted pairs to six before per-entry work, independently of transport limits. A payload that exceeds the transport cap can be rejected at transport level without an application ACK. Bound draft nesting and text to control outgoing payload size, and verify UTF-8 worst-case sizes with the largest supported quiz and pair mapping. No broader transport quota is proposed. Error details may identify malformed or incomplete structure; they must give no feedback about correct pairings.

### REST and live examples

`PUT /quizzes/:id` body for an owned draft. A successful 200 returns this authored content with the quiz ID, timestamps and readiness fields. `GET /quizzes/:id` reopens the same question for the owner.

```json
{
  "title": "Comandos de terminal",
  "questions": [
    {
      "id": "c53d3845-84ed-4839-ac12-20efa3550275",
      "type": "matching",
      "prompt": "Relaciona cada comando con su función.",
      "durationSeconds": 20,
      "leftItems": [
        { "id": "7ffb1dbb-1d9c-4aa6-a740-61b67d04b092", "text": "ls" },
        { "id": "091d3937-5b50-4d33-bed0-45c7734c0c72", "text": "mkdir" },
        { "id": "41ad5145-e2c9-4044-bae3-5e0228b32c25", "text": "cp" },
        { "id": "1946e0d5-ad5f-4db7-9950-85aba48d3846", "text": "rm" }
      ],
      "rightItems": [
        { "id": "e7e83c32-6c59-45f3-a7bd-c5b74682aa2e", "text": "Listar archivos" },
        { "id": "fb7df8c8-f625-4aa3-ba7e-320ef9e6d5c6", "text": "Crear directorios" },
        { "id": "6a904df9-9956-499c-aeb8-da94cda5a9a0", "text": "Copiar archivos" },
        { "id": "b7cf82f8-9a1c-422f-b8d8-34e9ea8a1628", "text": "Eliminar archivos" }
      ],
      "correctPairs": [
        { "leftId": "7ffb1dbb-1d9c-4aa6-a740-61b67d04b092", "rightId": "e7e83c32-6c59-45f3-a7bd-c5b74682aa2e" },
        { "leftId": "091d3937-5b50-4d33-bed0-45c7734c0c72", "rightId": "fb7df8c8-f625-4aa3-ba7e-320ef9e6d5c6" },
        { "leftId": "41ad5145-e2c9-4044-bae3-5e0228b32c25", "rightId": "6a904df9-9956-499c-aeb8-da94cda5a9a0" },
        { "leftId": "1946e0d5-ad5f-4db7-9950-85aba48d3846", "rightId": "b7cf82f8-9a1c-422f-b8d8-34e9ea8a1628" }
      ]
    }
  ]
}
```

HTTP 200 detail excerpt after saving. The full response includes the authored question above.

```json
{
  "id": "576bd3e8-dc45-4d6d-9211-71a2f325734c",
  "title": "Comandos de terminal",
  "createdAt": "2026-12-09T15:00:00.000Z",
  "updatedAt": "2026-12-09T15:01:00.000Z",
  "hostable": true,
  "errors": []
}
```

HTTP 400 example from `POST /rooms` if a structurally valid edit leaves an item unpaired. The field code and field path are proposed.

```json
{
  "statusCode": 400,
  "code": "QUIZ_NOT_HOSTABLE",
  "message": "Quiz is not hostable",
  "fields": [
    {
      "field": "questions[0].correctPairs",
      "code": "MATCHING_COVERAGE",
      "message": "Pair every item to host this question"
    }
  ]
}
```

`question.opened` data excerpt with shuffled order and public aliases distinct from the authored IDs. The existing envelope also carries player eligibility and score fields.

```json
{
  "roomId": "e82afc6e-bc81-4b2b-93d7-85f8c2553838",
  "questionId": "c53d3845-84ed-4839-ac12-20efa3550275",
  "revision": 3,
  "phase": "question_open",
  "question": {
    "id": "c53d3845-84ed-4839-ac12-20efa3550275",
    "type": "matching",
    "prompt": "Relaciona cada comando con su función.",
    "leftItems": [
      { "id": "a12d295f-1a60-4dcb-97a7-eeea8cbedbaf", "text": "cp" },
      { "id": "2cbc3483-6923-476d-81a4-9b0a903a0c85", "text": "ls" },
      { "id": "9334e8af-3530-4224-bd55-488c9657f041", "text": "rm" },
      { "id": "74fa0cf6-7407-4598-b57e-bc8a98304310", "text": "mkdir" }
    ],
    "rightItems": [
      { "id": "1461f9f8-80ff-4763-9410-fef3bea33c14", "text": "Eliminar archivos" },
      { "id": "6446119d-c7fd-4b47-8bd7-a133b00d9a1d", "text": "Crear directorios" },
      { "id": "e6080e5e-3532-4b44-b4e0-2698d0d558e1", "text": "Listar archivos" },
      { "id": "1d3a7fcf-102a-464b-a214-20f6998304cb", "text": "Copiar archivos" }
    ]
  },
  "openedAt": 1793034000000,
  "deadline": 1793034020000,
  "serverNow": 1793034000000,
  "timeUnit": "milliseconds"
}
```

`answer.submit` request. Each endpoint uses its displayed round alias. Pair order in the submission is irrelevant.

```json
{
  "roomId": "e82afc6e-bc81-4b2b-93d7-85f8c2553838",
  "questionId": "c53d3845-84ed-4839-ac12-20efa3550275",
  "submissionId": "4c1428d6-abe9-4a68-b58d-4e807b12df61",
  "pairs": [
    { "leftId": "2cbc3483-6923-476d-81a4-9b0a903a0c85", "rightId": "e6080e5e-3532-4b44-b4e0-2698d0d558e1" },
    { "leftId": "74fa0cf6-7407-4598-b57e-bc8a98304310", "rightId": "6446119d-c7fd-4b47-8bd7-a133b00d9a1d" },
    { "leftId": "a12d295f-1a60-4dcb-97a7-eeea8cbedbaf", "rightId": "1d3a7fcf-102a-464b-a214-20f6998304cb" },
    { "leftId": "9334e8af-3530-4224-bd55-488c9657f041", "rightId": "1461f9f8-80ff-4763-9410-fef3bea33c14" }
  ]
}
```

Private acceptance acknowledgement. The example mapping is correct for illustration. The receipt lists pairs in canonical order and confirms acceptance regardless of correctness.

```json
{
  "ok": true,
  "data": {
    "roomId": "e82afc6e-bc81-4b2b-93d7-85f8c2553838",
    "questionId": "c53d3845-84ed-4839-ac12-20efa3550275",
    "submissionId": "4c1428d6-abe9-4a68-b58d-4e807b12df61",
    "pairs": [
      {
        "leftId": "2cbc3483-6923-476d-81a4-9b0a903a0c85",
        "rightId": "e6080e5e-3532-4b44-b4e0-2698d0d558e1"
      },
      {
        "leftId": "74fa0cf6-7407-4598-b57e-bc8a98304310",
        "rightId": "6446119d-c7fd-4b47-8bd7-a133b00d9a1d"
      },
      {
        "leftId": "9334e8af-3530-4224-bd55-488c9657f041",
        "rightId": "1461f9f8-80ff-4763-9410-fef3bea33c14"
      },
      {
        "leftId": "a12d295f-1a60-4dcb-97a7-eeea8cbedbaf",
        "rightId": "1d3a7fcf-102a-464b-a214-20f6998304cb"
      }
    ],
    "accepted": true,
    "acceptedAt": 1793034000500,
    "revision": 4
  }
}
```

An authorized submission with one missing endpoint returns this proposed error before the deadline. It records no answer.

```json
{
  "ok": false,
  "error": {
    "code": "INVALID_PAIRS",
    "message": "Submit one pair for every item on each side"
  }
}
```

`question.revealed` data excerpt with the same item order in the regular question field. The approved key appears at reveal and has a separate field from the guest's accepted pairs. This is a receiving guest's cumulative score after the first round.

```json
{
  "roomId": "e82afc6e-bc81-4b2b-93d7-85f8c2553838",
  "questionId": "c53d3845-84ed-4839-ac12-20efa3550275",
  "revision": 5,
  "phase": "question_reveal",
  "deadline": 1793034020000,
  "correctPairs": [
    { "leftId": "2cbc3483-6923-476d-81a4-9b0a903a0c85", "rightId": "e6080e5e-3532-4b44-b4e0-2698d0d558e1" },
    { "leftId": "74fa0cf6-7407-4598-b57e-bc8a98304310", "rightId": "6446119d-c7fd-4b47-8bd7-a133b00d9a1d" },
    { "leftId": "a12d295f-1a60-4dcb-97a7-eeea8cbedbaf", "rightId": "1d3a7fcf-102a-464b-a214-20f6998304cb" },
    { "leftId": "9334e8af-3530-4224-bd55-488c9657f041", "rightId": "1461f9f8-80ff-4763-9410-fef3bea33c14" }
  ],
  "score": 1000
}
```

Candidate finalized report excerpt for a one-question game under the binary and selective-v3 recommendations. Both decisions are pending. `game.finished` carries the same report document that the owner can read through `GET /reports/:id`. Omitted fields include the report identity, frozen quiz questions, and standings.

```json
{
  "version": 3,
  "quiz": {
    "version": 3,
    "sourceQuizId": "576bd3e8-dc45-4d6d-9211-71a2f325734c",
    "title": "Comandos de terminal"
  },
  "questions": [
    {
      "questionId": "c53d3845-84ed-4839-ac12-20efa3550275",
      "eligible": 3,
      "correct": 1,
      "incorrect": 1,
      "missing": 1,
      "accuracy": 33.33333333333333
    }
  ]
}
```

Future OpenAPI changes will describe the discriminated REST branches, historical report versions, bearer security, readiness errors, and executed examples. Preserve the existing `teacherRefresh` security scheme on its authentication endpoints. Socket.IO event examples remain in the Markdown handoff and acceptance tests.

## Risks / Trade-offs

- Key leakage through positional alignment, identifiers, payload spreads, cached snapshots, or error differences → independently shuffle each side, issue opaque round aliases, explicitly project per phase and recipient, and verify before-reveal ACKs, events, sync, and restore with independent clients.
- Replay or reconnection causes scoring drift → freeze order and outcome on the room, scope receipts to the player/question, use bounded validation and original command identity, and test stale sockets, concurrent requests, and delayed callbacks.
- Stale readers misinterpret a new discriminant → approve the handoff and version gate in H0, prove fixture compatibility, and enable host/author writes only after API consumers can handle the new format.
- Score and difficulty convey different notions of success with partial credit → preserve full-question accuracy semantics and use distinct names and approved denominators for any additional aggregates.
- Raw submissions or credentials enter durable reports or logs → persist only original question content, approved result facts and existing report identity fields. Keep raw mappings, answer keys, receipts and credentials out of logs. Omit individual responses and receipts from finished broadcasts and stored reports.

## Migration Plan

1. Reconcile the open OpenSpec changes for report deletion and finished-room owner release against the current baseline. Use the actual Kysely schema and existing owner-scoped save/delete semantics. No Matching SQL migration or rewrite is currently expected for the JSONB columns.
2. Deliver and verify tolerant readers and public schema definitions before enabling writes. Prove v1/v2 reads, unchanged formats for games without Matching, and safe behavior with the chosen version. Publish the verified API handoff to the separate UI, with Matching enabled only when its authoring, room, and report consumers are ready.
3. If rollout is paused, stop new Matching authoring and hosting while retaining compatible readers, existing reports, and the ability to remove Matching questions from drafts. Keep active Matching rooms on the policy bound to their round and let them finish. An older binary that cannot read persisted Matching content requires a separate compatibility plan before rollback.
