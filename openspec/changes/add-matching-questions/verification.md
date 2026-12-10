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
