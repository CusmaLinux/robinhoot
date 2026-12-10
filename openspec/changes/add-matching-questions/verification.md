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
