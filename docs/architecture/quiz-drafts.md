# Private draft authoring architecture

Implemented scope: [#47](https://github.com/CusmaLinux/robinhoot/issues/47), [#48](https://github.com/CusmaLinux/robinhoot/issues/48), and [#49](https://github.com/CusmaLinux/robinhoot/issues/49). See the [public contract](../contracts/quiz-drafts.md) and [acceptance walkthrough](../contracts/quiz-authoring-walkthrough.md).

The experimental authoring extension for [#99](https://github.com/CusmaLinux/robinhoot/issues/99) uses the same ports and storage. See the [Matching HTTP contract](../contracts/matching-questions.md).

```mermaid
flowchart LR
    UI[Separate UI repository] --> Controller[Quiz HTTP controller and nested DTOs]
    Guard[Existing JWT and role guards] --> Controller
    Controller --> Format{Question type}
    Format --> Choice[Multiple Choice or True/False DTO]
    Format --> Matching[Matching DTO]
    Choice --> InPort[Quiz authoring Symbol port]
    Matching --> InPort
    Controller --> InPort
    Reader[Room owned snapshot reader] --> InPort
    InPort --> Service[Quiz authoring application service]
    Service --> Rules[Domain identity checks and readiness]
    Service --> OutPort[Quiz repository Symbol port]
    Adapter[Kysely adapter] -. implements .-> OutPort
    Adapter --> DB[(PostgreSQL quizzes)]
```

The composition root binds both Symbol ports in `QuizModule`, imported by `AppModule`. Domain types, identity checks, and readiness have no NestJS or Kysely imports. The application receives verified owner IDs and content through its inbound port, validates identity consistency, and calls its outbound repository port. Request objects and database rows stay in adapters. The outbound adapter maps rows explicitly to exclude owner IDs. Every read/list/update/delete query includes the verified owner predicate; admins have no ownership bypass.

DTOs check shape, scalar types, bounded collections/text, and object elements before use-case dispatch. Matching dispatches to a separate DTO with two columns and pairs. Domain structure checks reject duplicate UUIDs, dangling or wrong-side references, and invalid conversions. The controller translates these errors to HTTP 400 before any write. Valid drafts can have incomplete text, selections, pairs, and durations, which are reported through readiness. True/False requires its exact fixed choice mapping on save.

```mermaid
sequenceDiagram
    participant UI as External UI
    participant Auth as Existing JWT guard
    participant HTTP as Quiz controller
    participant App as Authoring service
    participant DB as PostgreSQL adapter
    UI->>Auth: POST /quizzes + bearer token + optional title
    Auth->>HTTP: Verified account identity
    HTTP->>App: create(ownerId, title)
    App->>DB: Insert owned empty draft
    DB-->>App: Persisted aggregate
    App-->>UI: 201 detail + derived readiness
    UI->>Auth: PUT /quizzes/id + complete ordered content
    Auth->>Auth: Verify signature, expiry, account and token version
    Auth->>HTTP: Verified account identity
    HTTP->>HTTP: Dispatch nested DTOs by question type and validate shape
    HTTP->>App: save(ownerId, id, content)
    App->>DB: Read prior owned draft for type-change validation
    App->>App: Check unique IDs, format mappings and fresh IDs on conversion
    alt Malformed structure
      App-->>HTTP: Domain structure error
      HTTP-->>UI: 400 with field error, no write
    else Structurally valid (possibly incomplete)
      App->>DB: Single UPDATE by ownerId AND id with RETURNING
      alt Owned quiz exists
        DB-->>App: Updated aggregate with database timestamp
        App->>App: Derive hostable and field errors, including the Matching gate
        App-->>UI: 200 persisted detail and readiness
      else Missing or foreign quiz
        DB-->>App: No match, no mutation
        App-->>HTTP: null
        HTTP-->>UI: 404 Quiz not found
      end
    end
    UI->>HTTP: Later GET /quizzes/id with same authentication
    HTTP->>App: read(ownerId, id)
    App->>DB: SELECT by ownerId AND id
    DB-->>App: Saved content in array order, or no match
    App-->>UI: 200 with derived readiness, or 404
    UI->>Auth: DELETE /quizzes/id + bearer token
    Auth->>HTTP: Verified account identity
    HTTP->>HTTP: Validate quiz UUID
    HTTP->>App: delete(ownerId, id)
    App->>DB: Single DELETE by ownerId AND id
    DB-->>App: Affected row count
    alt Owned quiz deleted
      App-->>HTTP: true
      HTTP-->>UI: 204, empty body
    else Missing or foreign quiz
      App-->>HTTP: false
      HTTP-->>UI: 404 Quiz not found, no mutation
    end
```

```mermaid
stateDiagram-v2
    [*] --> SavedIncompleteDraft: authenticated create
    SavedIncompleteDraft --> SavedIncompleteDraft: save incomplete legacy-only content
    SavedIncompleteDraft --> SavedHostableQuiz: save complete legacy-only content
    SavedHostableQuiz --> SavedHostableQuiz: edit or reorder complete legacy-only content
    SavedHostableQuiz --> SavedIncompleteDraft: save incomplete legacy-only content
    SavedIncompleteDraft --> SavedMatchingDraft: save structurally valid Matching
    SavedHostableQuiz --> SavedMatchingDraft: add or convert to Matching
    SavedMatchingDraft --> SavedMatchingDraft: edit or reorder Matching content
    SavedMatchingDraft --> SavedHostableQuiz: remove all Matching and meet legacy readiness
    SavedMatchingDraft --> SavedIncompleteDraft: remove all Matching with legacy fields pending
    SavedIncompleteDraft --> [*]: owner deletes saved quiz
    SavedHostableQuiz --> [*]: owner deletes saved quiz
    SavedMatchingDraft --> [*]: owner deletes saved quiz
    note right of SavedMatchingDraft
      Readiness is derived on save and read.
      Every Matching draft is non-hostable.
    end note
```

The diagram groups derived readiness outcomes for saved private drafts. Invalid or unauthorized writes preserve the previous draft and timestamps.

The aggregate is one row with a generated quiz UUID, owner UUID referencing `users`, title, ordered JSONB questions, and UTC creation/update timestamps. Stable client UUIDs identify questions, choices, and Matching items inside the aggregate. Correctness references IDs within the same question. Saving replaces the content atomically and preserves creation time, with `clock_timestamp()` supplying update time. Arrays explicitly store order. Concurrent saves have last-write-wins semantics. The same schema and persistence adapter store all three formats.

Integration tests exercise save/retrieve, two-question and option reordering, readiness, ownership denial for both user/admin, and unchanged content/timestamps on rejection. An independent application/database pool reopens a committed edited aggregate. No production database is used.

Deletion follows the same inbound Symbol port → application service → outbound Symbol port → Kysely adapter path. Its boolean result maps affected rows to HTTP 204/404 at the controller. A single owner-scoped DELETE removes only the source aggregate; no preflight read, game/report imports, additional module bindings, or cascading foreign keys are introduced. The dedicated database suite verifies committed deletion through an independent app/pool, owner-list removal, retained other drafts, user/admin denial, and invalid credentials/UUIDs.

Live rooms and reports own independent snapshots of supported legacy formats. Source deletion operates on the private draft and has no dependency on those lifecycle ports. See [room creation](../contracts/room-creation.md) and [report history](../contracts/report-history.md).

Kysely's `FileMigrationProvider` loads migration files by directory at runtime. `.fallowrc.json` declares that directory as an entry point so static analysis recognizes these database lifecycle exports without artificial imports. The CI audit installs dependencies before analysis.

## True/False extension

[Issue #60's format contract](../contracts/true-false.md) adds fixed True/False
UUIDs through the same ports and adapters. The authoring service reads the
prior owned draft before structural validation to reject reused choice IDs
when an existing question changes type. Invalid conversions leave the stored
state unchanged in the state diagram above; valid complete or incomplete
legacy-only conversions use the same two legacy readiness outcomes. No new provider or table is needed.

Domain readiness checks truth mappings as well as completeness. The immutable
room snapshot reader emits version 2 when any question is True/False; reports
retain that version and the original content. Legacy multiple-choice storage
and version-1 reports remain readable and playable without backfill.

## Experimental Matching authoring

`QuizAuthoringService` runs framework-free structure and readiness rules from the quiz domain. `MatchingQuizQuestion` stores ordered `leftItems` and `rightItems` and associations keyed by `leftId` and `rightId`. Identity survives reordering. For an existing question ID, a format change compares its incoming item or choice IDs with those of the prior owned question. Target format rules validate the new pairs or selections before the single owner-scoped update.

The service derives readiness for every save, detail read, and list. Only summaries of drafts containing Matching include the field errors; all summaries omit question content. The HTTP adapter publishes the same three format shapes in Swagger without changing the persistence representation.

`MATCHING_NOT_PLAYABLE` keeps complete and incomplete Matching drafts out of hosting. The room's `OwnedQuizSnapshotReader` calls the quiz inbound port and independently requires legacy question types before constructing a snapshot. The room controller returns HTTP 400 `QUIZ_NOT_HOSTABLE` with readiness fields. Legacy-only drafts that meet readiness still support snapshots. The [verification record](../../openspec/changes/add-matching-questions/verification.md) links this architecture to the PostgreSQL integration and snapshot-gate regressions.

## Optional image metadata

[Question images](../contracts/question-images.md) add bounded `imageUrl` and
`imageDescription` strings to the existing JSONB question document. The inbound
DTO calls the framework-free URL predicate; domain structure/readiness checks
also prevent malformed persisted references from becoming hostable. The same
ports and owner-scoped adapter save/read the strings verbatim. The save sequence
validates media before its UPDATE, so invalid metadata keeps the prior saved
state in the state diagram above. Omitting metadata on full replacement removes
it only from the editable source. There are no new providers, tables or migrations.
