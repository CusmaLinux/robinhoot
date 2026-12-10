# Experimental M1 verification for issue #99

On 2026-12-09, branch `99-matching-questions-implementation` started at `5d568cc` over `main` at `7d8ce38`. This record covers the [issue #99](https://github.com/CusmaLinux/robinhoot/issues/99) experiment for [task 2.1](tasks.md#2-m1--create-edit-and-persist-matching-questions). Maintainer acceptance and H0 remain pending.

## Environment

`pnpm install --frozen-lockfile` succeeded with pnpm 11.8.0 and the existing manifest and lockfile. The installed tools reported Jest 30.4.1, TypeScript 5.9.3, OpenSpec 1.14.3, and Fallow 3.34.1.

The dedicated `robinhoot-99-m1-pg` container ran PostgreSQL 17.12 on loopback port 55499, with its own `robinhoot-99-m1-pgdata` volume and `robinhoot_issue99_m1_test` database. All seven existing migrations applied to that database. Environment variables were scoped to the migration and test processes. The project Compose service, existing containers, and repository environment files were untouched.

## Observed TDD cycles

| Behavior                                                               | RED                                                                                                                                       | GREEN                                                                                                  |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Owner saves a complete Matching question and reopens it through HTTP   | One integration test failed at PUT with HTTP 400. DTO errors named the unsupported `matching` type and its new fields.                    | The same test passed with the discriminated DTO and JSONB round trip.                                  |
| Complete questions require two through six pairs                       | Two unit cases failed because one and seven pairs were accepted.                                                                          | Both passed after adding cardinality checks.                                                           |
| Correct associations cover each side exactly once                      | Six unit cases failed because duplicate IDs, repeated endpoints, unknown or wrong-side references, and incomplete coverage were accepted. | The focused quiz domain suite passed after enforcing normalized identity and one-to-one coverage.      |
| Complete authoring requires labels, a prompt, and a supported duration | Five unit cases failed because blank text or unusable durations were accepted.                                                            | The focused quiz domain suite passed after applying the shared duration rule and nonblank text checks. |

The refactor kept legacy choice rules in their own branch and split Matching completeness from pair validation. Fallow initially reported two introduced complexity findings and passed after that split, without suppressions or configuration changes. Review sharpened the HTTP UUID check to change only one endpoint in a complete payload and assert the DTO error. The tests also exercise all four supported durations, malformed nested payloads, and a six-pair mixed draft with optional image metadata.

## Scope and safeguards

The owner-scoped authoring service and Kysely adapter use the existing JSONB save/read path. The room boundary is deliberately closed for Matching. The mixed-quiz HTTP test saves and reopens the draft and checks that `POST /rooms` returns `QUIZ_NOT_HOSTABLE`. Readiness emits `MATCHING_NOT_PLAYABLE`, and the snapshot reader rejects Matching independently of that flag.

The review and security agents inspected the diff without edits. The domain remains framework-free, and the same Symbol-bound ports, JWT ownership checks, and JSONB adapter are reused. Fallow has no configured architecture boundaries or policy packs here. The dependency direction, nested validation, and ownership and room gates were reviewed directly.

The experiment accepts complete Matching questions. Saving incomplete Matching drafts, conversions, final public schemas and handoff, live gameplay, scoring, and report versioning are outside task 2.1. Its checkbox remains open.

## Verification results

- `pnpm run test --runInBand` and `pnpm run test:cov --runInBand` each passed 273 tests in 27 suites after refactoring. Unit coverage was 49.92% statements, 54.34% branches, 52.52% functions, and 48.80% lines.
- `pnpm run test:integration --runInBand` passed 190 tests in seven suites on the final tree, including a round trip with Multiple Choice, True/False, and Matching and the HTTP room refusal.
- `pnpm run test:e2e --runInBand` passed 170 tests in four suites, including existing live gameplay regressions.
- Source and test TypeScript checks, read-only ESLint and Prettier on changed TypeScript, the Nest build, strict OpenSpec validation, and `git diff --check` passed.
- Fallow audit against `origin/main` passed with zero introduced findings in the final code.

## Experimental task 2.2

On 2026-12-09, the implementation branch started clean at signed commit `5f2eb16`. The existing dependencies and `robinhoot-99-m1-pg` container were reused. A connection to `127.0.0.1:55499/robinhoot_issue99_m1_test` confirmed the seven previously applied migrations. GitHub reported that the [documentary PR #100](https://github.com/CusmaLinux/robinhoot/pull/100) had merged at `a19e942` and that issue #99 was open. The merge added the proposal artifacts to main. H0 and maintainer acceptance of the implementation remain pending.

### Behavior and decisions

- Accept zero to six items per side and zero to six associations with valid, distinct endpoints. An empty list, an unpaired item, blank prompt/item text, and a null or otherwise structurally valid unsupported duration can be saved. Required properties and the existing DTO limits still apply.
- Derive `MATCHING_PAIR_COUNT`, `MATCHING_COVERAGE`, `REQUIRED`, and `DURATION` where applicable, with field paths for the pending content. Matching also retains `MATCHING_NOT_PLAYABLE` even when the question is complete.
- Save and reopen return the same derived readiness. `GET /quizzes` includes the same `errors` for summaries containing Matching while retaining the existing summary shape for quizzes with only Multiple Choice or True/False. Summaries omit questions and answer keys.
- Existing nested DTO validation and domain checks reject excess collections, unexpected fields, duplicate UUIDs, repeated endpoints, and unknown or wrong-side references. The owner-scoped JSONB write runs only after validation. HTTP tests compare the reopened draft with the previous response, including both timestamps, after each rejection.
- Both complete and incomplete Matching quizzes return `QUIZ_NOT_HOSTABLE` from `POST /rooms`. A new direct regression verifies that the snapshot reader also refuses a Matching quiz marked `hostable: true` by its input port.

### Observed TDD cycles

| Behavior                                     | RED                                                                                                         | GREEN                                                                                                                                                 |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Save and reopen an incomplete Matching draft | The real HTTP PUT returned 400 because the domain required at least two pairs during structural validation. | PUT and GET returned 200 with the saved pairing subset and field-level readiness. The reviewed coverage also includes empty collections through HTTP. |
| Permit unfinished text and duration          | Five unit cases failed because blank text and null or unsupported duration still threw a structural error.  | Save validation accepted those values and readiness identified the affected fields.                                                                   |
| Retain readiness across HTTP projections     | Save, reopen, and the room refusal agreed, but the HTTP test failed because the list omitted errors.        | The Matching summary returned the same errors without question content.                                                                               |

The refactor shares prompt and duration readiness across formats and preserves legacy option validation and error ordering. The existing authoring port and JSONB persistence keep their ownership and validation responsibilities. Static code and security reviews found no blocking issues. The review's suggestion to exercise empty lists through the DTO was incorporated. No migration, conversion, gameplay behavior, or final Swagger update was part of this experiment.

### Suite results

| Check                                        | Task 2.1 baseline | Task 2.2            |
| -------------------------------------------- | ----------------- | ------------------- |
| Unit tests                                   | 273 in 27 suites  | 274 in 28 suites    |
| PostgreSQL integration                       | 190 in 7 suites   | 202 in 7 suites     |
| E2E                                          | 170 in 4 suites   | 170 in 4 suites     |
| Unit line coverage                           | 48.80%            | 49.77%              |
| Unit branch coverage                         | 54.34%            | 54.76%              |
| Fallow introduced findings for the increment | 0                 | 0 against `5f2eb16` |

The new unit suite isolates the snapshot gate. Authoring domain tests were updated from the 2.1 rejection rules to the draft/readiness contract. The 12 additional HTTP cases comprise three positive readiness round trips and nine structural rejections that preserve saved data and timestamps. The E2E tests are unchanged regressions. Source and test TypeScript checks, changed-file formatting, the Nest build, strict OpenSpec validation, and `git diff --check` passed. Repo-wide read-only lint reported zero errors and two existing auth-test warnings.

The cumulative Fallow comparison with `origin/main` flagged the unchanged `toQuestionDto` from 2.1 when supplied only unit coverage. A focused HTTP coverage run passed all 25 selected cases and measured 92% line coverage across that DTO file and the snapshot reader. Using the combined unit and HTTP coverage, the cumulative audit passed with zero introduced findings. Thresholds and suppressions were unchanged. Architecture boundaries and rule packs are unconfigured in Fallow, so the review checked owner scope and dependency direction directly.

The 2.2 checkbox remains open pending acceptance. Scoring, report versioning, and the final public contract remain open under H0.

## Experimental task 2.3

On 2026-12-10, the implementation branch started clean at signed merge commit `4d83953`, after task 2.2 at `c63cc0e`. The branch contained the current `origin/main` commit `a19e942` for the merged documentary PR #100, with four local commits ahead and zero behind. Issue #99 was open without comments. H0 and maintainer acceptance of the implementation remain pending.

The existing dependencies and `robinhoot-99-m1-pg` were reused. The test connection identified `robinhoot_issue99_m1_test` and seven applied migrations. Before the first RED, 54 unit and 26 HTTP integration regressions passed on the merged base, including complete and incomplete Matching drafts, identity validation, and the hosting guard.

### TDD and conversion outcomes

The first HTTP test saved a Multiple Choice question alongside an unchanged sibling, rejected a conversion with a stale endpoint, and then tried a valid replacement at the same question ID. The valid PUT returned 400 because the 2.1 guard disallowed Matching conversions. After the domain change, the same test passed. The extended regression also rejects case-insensitive reuse of a prior choice ID in a valid Matching mapping. Both rejected writes preserve the previous draft and timestamps.

The refactor uses a shared conversion check for all question types. It compares the replacement IDs with the prior IDs of that same owned question, case insensitively. Existing option and pair-specific validators still check the target shape. It is valid to use an ID that occurs only in another question. The other three conversion directions and the new edit, reorder, authorization, and fixture cases passed on their first focused runs. Those passes are regression coverage.

| Conversion                 | Verified outcome                                                                                                                                                                                                      |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Multiple Choice → Matching | Same question ID, fresh items for that question, explicit pairs, unchanged sibling and `hostable:false`.                                                                                                              |
| True/False → Matching      | Same question ID, explicit pairs and `QUIZ_NOT_HOSTABLE` on room creation.                                                                                                                                            |
| Matching → Multiple Choice | Same question ID, explicit new choices and normal readiness. Room creation returns 201 once Matching is absent.                                                                                                       |
| Matching → True/False      | Same question ID, exact fixed choices and normal readiness. Room creation returns 201 once Matching is absent. A collision with a fixed choice ID requires replacing that item in the source Matching question first. |

The edit regression changes labels and reorders both lists independently without altering retained IDs or associations. It also adds and removes items, rejects a pair referencing a removed item, checks that the rejected write preserves the prior response and timestamps, and saves the explicit replacement mapping.

### Ownership, history, and hosting

HTTP cases reject an edit and a conversion by a foreign user or administrator with 404 and by invalid or expired JWTs with 401. The owner reopens the exact earlier draft after each attempt. The application and Kysely adapter still use the owner-scoped JSONB path. The authorization controls, schema, and deployment configuration were unchanged.

The Multiple Choice question from the archived v1 report fixture and an independent True/False quiz fixture were seeded into JSONB before reading. Both reopened with the original question IDs, option IDs, correct answers and timestamps, could be hosted, and retained their stored rows without a rewrite. Existing complete and incomplete Matching regression cases still reject room creation with `QUIZ_NOT_HOSTABLE`. The direct snapshot-reader regression continues to deny Matching even if the authoring port reports `hostable:true`.

### Task 2.3 verification results

| Check                                       | Task 2.2 baseline | Task 2.3            |
| ------------------------------------------- | ----------------- | ------------------- |
| Unit tests                                  | 274 in 28 suites  | 276 in 28 suites    |
| PostgreSQL integration                      | 202 in 7 suites   | 214 in 7 suites     |
| E2E                                         | 170 in 4 suites   | 170 in 4 suites     |
| Unit line coverage                          | 49.77%            | 49.82%              |
| Unit branch coverage                        | 54.76%            | 54.61%              |
| Fallow findings introduced by the increment | 0                 | 0 against `c63cc0e` |

The increment adds two domain cases, one for each prior Matching side, and twelve HTTP cases across the conversion matrix, identity collision and edit regressions, authorization and historical fixtures. The unchanged E2E suite was rerun. The unit coverage run repeated all 276 unit cases. The focused HTTP coverage rerun passed 28 cases and measured 100% line coverage in aggregate for the selected DTO and snapshot-reader files.

Fallow passed against `c63cc0e` and against `origin/main` with zero introduced findings, using combined unit and focused HTTP coverage for the cumulative comparison. The source and test TypeScript checks, repo-wide read-only ESLint, changed-file Prettier, Nest build, strict OpenSpec validation, and Git whitespace checks passed. ESLint retained the two existing auth-test warnings. CodeGraph was skipped because the checkout has no index.

The read-only code and security reviews found no blockers. They checked the previous-question scope of identity comparisons, legacy error precedence, owner-scoped validation before writes, the absence of raw IDs in conversion errors, and the independent snapshot gate. The read-before-write flow retains the documented last-write-wins behavior for full replacements.

This is technical verification of the experiment. The task 2.3 checkbox remains open pending maintainer acceptance. The final contract and Swagger work belong to 2.4. Scoring, report versioning, and H0 remain pending.

## Experimental task 2.4

On 2026-12-10, `99-matching-questions-implementation` started clean at signed commit `422ea89`. The local and remote `main` pointed to `a19e942`, with the implementation branch five commits ahead and zero behind. Documentary PR #100 was merged. Issue #99 was open with zero comments. This record covers technical verification of the experimental authoring contract. H0, scoring, report versioning, and maintainer acceptance remain pending.

The existing dependencies and PostgreSQL container were reused. The loopback test connection identified `robinhoot_issue99_m1_test` and seven applied migrations. The checkout had no CodeGraph index.

### Implemented documentation and exercised examples

| Artifact                                                                                                                                                             | Verified content                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Draft architecture](../../../docs/architecture/quiz-drafts.md)                                                                                                      | Existing ports and Kysely JSONB adapter, DTO dispatch by type, owner-scoped save/read sequence, identity on conversions, and derived draft states with a Matching hosting gate. All three Mermaid diagrams parsed and rendered to SVG locally.                                                                                            |
| [Draft HTTP contract](../../../docs/contracts/quiz-drafts.md) and [Matching HTTP contract](../../../docs/contracts/matching-questions.md)                            | Required fields and structural bounds, ownership and errors, explicit correct pairs, stable identities and reordering, four conversion directions, field readiness, and compatibility with legacy rows and summaries.                                                                                                                     |
| [Generated schemas](../../../src/quiz/infrastructure/adapters/in/save-quiz.dto.ts) and [examples](../../../src/quiz/infrastructure/adapters/in/quiz-api.examples.ts) | Shared `oneOf` and `type` discriminator for PUT request and detail response, distinct Multiple Choice and True/False constraints, Matching item and pair bounds, and optional summary errors. Named examples cover three-format and incomplete drafts in save, detail and list.                                                           |
| [HTTP integration tests](../../../test/quiz.controller.spec.ts)                                                                                                      | Exact generated example comparison for PUT and both GET routes with normalization of quiz ID and timestamps, HTTP 400 hosting gate for complete and incomplete Matching, and execution of the JSON fenced examples in the Matching contract. The rejected wrong-side reference preserves the exact previously saved draft and timestamps. |

### Observed TDD cycles

| Behavior                                                                          | RED                                                                                                | GREEN                                                                                                                                                             |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Generated save and detail schemas distinguish three formats                       | The schema test found a single legacy `QuizQuestionDto` reference in the generated question array. | The same test passed with three discriminator branches and Matching readiness metadata.                                                                           |
| Generated examples agree with PostgreSQL HTTP save, detail, list, and room checks | Both Matching cases failed on missing named PUT examples.                                          | Both passed with generated mixed and incomplete examples and the existing `QUIZ_NOT_HOSTABLE` gate. Legacy Swagger example checks passed in the same focused run. |
| Published Markdown request, readiness, and error JSON agree with HTTP             | The integration test reported the expected missing contract file.                                  | It passed with the Markdown JSON, including the wrong-side response and unchanged stored content after rejection.                                                 |

The refactor shares the discriminator schema between request and response, centralizes reusable example values, and simplifies the assertions and example readers. All four new checks passed in the final focused run. Existing DTO validation, use cases, database storage, and room behavior used their existing paths.

### Task 2.4 verification results

| Check                                       | Task 2.3 baseline | Task 2.4            |
| ------------------------------------------- | ----------------- | ------------------- |
| Unit tests                                  | 276 in 28 suites  | 276 in 28 suites    |
| PostgreSQL integration                      | 214 in 7 suites   | 218 in 7 suites     |
| E2E                                         | 170 in 4 suites   | 170 in 4 suites     |
| Unit line coverage                          | 49.82%            | 49.32%              |
| Unit branch coverage                        | 54.61%            | 54.61%              |
| Fallow findings introduced by the increment | 0                 | 0 against `422ea89` |

The four additional integration cases cover schema generation, two generated examples, and the Markdown examples. The unchanged unit and E2E tests served as regressions. HTTP exercises the additional Swagger code, so the unit-only coverage percentage does not capture the new checks. A focused coverage run passed 33 HTTP cases and measured 98.5% of lines across the selected HTTP adapter and snapshot-reader files.

The initial Fallow audit flagged an unused export and complexity around example assertions. The refactor removed the unused export and simplified the assertions. The unit-only audit also attributed an existing controller method to the increment because its decorators changed. With merged unit and focused HTTP coverage, both `422ea89` and `origin/main` passed with zero introduced findings and no threshold or suppression changes. The source and test TypeScript checks, read-only ESLint, Prettier, Nest build, OpenSpec strict validation, and Git whitespace checks passed. ESLint reported its two existing auth-test warnings and zero errors. All 54 checked local documentation link targets exist.

The code and security agents reviewed the change statically and reported no blockers. Their feedback led to clarifying the room gate for new requests, the existing snapshot lifecycle, and rejection of unknown format fields. Swagger describes cross-field rules and the server enforces them at runtime. Examples use synthetic answer keys. Real Matching answer keys remain in owner-only draft details, and the snapshot reader continues to reject Matching independently of readiness. Existing game and report formats stay compatible, with no migration or data rewrite for this task.

The task 2.4 checkbox remains open pending acceptance of the experimental contract.
