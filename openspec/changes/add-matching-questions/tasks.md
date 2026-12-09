# Tasks

Follow [issue #99](https://github.com/CusmaLinux/robinhoot/issues/99), the deltas, and the [design](design.md). H0 requires maintainer decisions. M1–M5 are candidate AFK increments once their dependencies and approved contracts are in place. Use one observed failing behavior at a time (RED), the smallest implementation that passes it (GREEN), and refactor with a focused rerun before the next behavior (REFACTOR). Existing regression tests that already pass establish a baseline, with their status recorded separately from a new RED case.

## 1. H0 — Maintainer decisions

- [ ] 1.1 Record the maintainer's choice of binary or proportional scoring in #99 and the design. Verify approved examples for full correctness, wrong and missing answers, incomplete-submission rejection, rounding when applicable, tied rankings, and the exact meanings of reported statistics. Replace provisional scoring clauses in the deltas with the approved behavior before implementing it.
- [ ] 1.2 Approve the report/snapshot version, compatibility contract and reader-first rollout/rollback. Record which versions new games emit, what existing consumers can read, and how fixtures will prove historical v1/v2 reads without rewrites.
- [ ] 1.3 Review the proposed REST and Socket.IO variants with the maintainer and UI consumer. Confirm IDs, payload and text bounds, field/error codes and precedence, safe reveal, stable order and replay equivalence. Reconcile the report deletion and finished-room owner work in the current baseline, link the approved decisions in #99, and validate the updated change strictly. If separate tickets are approved, map their real numbers and task coverage in `docs/question-types-issue-map.md`.

## 2. M1 — Create, edit, and persist Matching questions

- [ ] 2.1 From an owned empty draft, save and reopen one complete Matching question using the real HTTP controller and dedicated PostgreSQL. Establish the vertical path with this first integration case, then cover minimum/maximum pair counts, supported durations, text, and identity consistency with focused domain/DTO tests.
- [ ] 2.2 Save a valid incomplete draft and return field-level readiness in save, reopen, and list responses. Add focused unit cases for blank fields, missing pairs and durations, and HTTP coverage for blocked `POST /rooms` with `QUIZ_NOT_HOSTABLE`. Exercise rejection of excess items, unexpected fields, duplicate UUIDs, repeated endpoints and dangling or wrong-side pairs. Verify the prior draft and timestamps remain intact.
- [ ] 2.3 Edit and reorder retained items with stable IDs and convert the same question in both directions between Matching and the existing formats. Add domain and owner-scoped HTTP integration cases for stale or reused IDs, valid replacement, another user/admin and invalid JWT. Reopen historical quiz fixtures with their existing option IDs.
- [ ] 2.4 Update the implemented authoring architecture and draft contract, plus the authoring section of `docs/contracts/matching-questions.md`. Add the REST request/response schema and verify the generated OpenAPI examples for mixed save/read and readiness against HTTP.

## 3. M2 — Host and open a mixed game safely

- [ ] 3.1 Create a room from an owned hostable mixed quiz. Use HTTP and real Socket.IO clients to verify that first and next openings follow the snapshot's question order, and source edit/deletion or a repeated creation request preserves the snapshot. Check question images with an unavailable URL through the existing no-fetch path.
- [ ] 3.2 Open Matching once with two independently shuffled lists and the full server deadline. Verify stable opaque aliases and permutations with controlled randomness on the opening ACK, subscribed broadcast and repeated start/next. Include correlated authored IDs and verify their mapping and the key are absent from all open views. Exercise legacy labels, payloads, and timing for both other formats.
- [ ] 3.3 Update the implemented room-creation and live-question architecture diagrams, the room/progression contracts, and the Matching opening example using a verified real-client transcript. Test the documented `POST /rooms` readiness example against HTTP.

## 4. M3 — Submit, retry, restore, and score

- [ ] 4.1 Accept a definitive complete Matching response before cutoff and return a private receipt. Through unit parser/domain tests and real Socket.IO, cover the six-pair cap, malformed and incomplete pairs, wrong side/question or ID scope, disjoint `optionId` and `pairs` shapes, and the exact cutoff with a delayed timer. Verify invalid input leaves the answer slot free. Replaced or foreign sockets receive neither format nor pair-membership hints.
- [ ] 4.2 Lose an accepted acknowledgement and restore the same guest during open or reveal. Verify stable aliases and order, original deadline, and original acceptance revision/timestamp for an equivalent reordered retry. Verify that no host, other guest, or replaced socket receives that receipt or its submitted pairs. Cover a changed mapping under the accepted ID, a new ID, previous-round receipt replays while the current state stays unchanged, retained closure, expiry, restart and PIN reuse.
- [ ] 4.3 At reveal evaluate the approved scoring rule once. Unit-test full, wrong, partial if approved, and missing results under controlled time. Verify delayed/repeated callbacks and multiple guests through E2E with no early key/points, consistent eligible counts, and no duplicate score on retries.
- [ ] 4.4 In a real HTTP and Socket.IO E2E test, let a session-bound owner lose the acknowledgement for `host.start` or `host.next`, renew via the existing `POST /auth/refresh`, reconnect with the fresh JWT, bind, sync, and resend the original command ID and revision. Verify unchanged order/deadline, no duplicate command or score, and use the current revision for new commands. Cover reveal during absence, the original 120-second boundary with a delayed timer, expired/revoked or inactive-session JWT, foreign owner and superseded socket. Use independent auth and room time controls as needed.
- [ ] 4.5 Update the implemented live architecture sequence/state diagrams and the live-question, active-game-recovery, and lobby-restoration handoff. Include executable Matching and legacy `answer.submit` examples, ACK versus snapshot revisions, retry and recovery outcomes, and the existing authentication handoff from #98.

## 5. M4 — Finalize and read compatible reports

- [ ] 5.1 Finalize the mixed game after its last reveal and compare the saved report, `game.finished` and owned history. Test counts, accuracy and ranks from the same evaluated outcomes, including offline/missing guests, ties and the chosen version. Verify source quiz edits/deletion and a fresh API process do not change the saved document.
- [ ] 5.2 Prove historical v1/v2 list/detail compatibility with independent persisted fixtures and no rewrites. Exercise API ownership, guest credential denial, report deletion and finalization replay after a lost ACK. Use PostgreSQL integration and real-client E2E for failed/uncertain saves, authorized retry (including after a renewed host rebind), no early completion, and one durable result.
- [ ] 5.3 Update the report and finalization architecture in the existing live-question document, and the finalization, history, and Matching contracts. Generate and execute REST schema/examples for all supported report variants, authentication and errors.

## 6. M5 — Verify the complete change and publish the handoff

- [ ] 6.1 Run the repository suites after inspecting test setup and explicit dedicated database configuration. Record actual results for `pnpm run test --runInBand`, `pnpm run test:e2e --runInBand`, `pnpm run test:integration --runInBand`, and `pnpm run test:cov --runInBand`. If a prerequisite is unavailable, record which checks are blocked. Link representative RED–GREEN–REFACTOR results and the mixed-game/restore/restart rehearsal. Production data and services are outside these checks.
- [ ] 6.2 Verify build, types, read-only lint, formatting, strict OpenSpec validation, links, and diagrams. Record the actual CI run and revision. Run `pnpm exec fallow audit --format json --quiet` and record the comparison base, introduced/inherited findings and the difference between findings and a runtime failure. Inspect dependency direction, Symbol DI, synchronous room mutations, and private projections directly. Use CodeGraph first where indexed. Complete read-only review and security review and record their findings with the disposition.
- [ ] 6.3 Reproduce the REST and real-socket handoff examples against the approved contract. Verify the implemented diagrams and index the contract in `docs/README.md`. Update `docs/api-ui-boundary.md` with Matching IDs, event and report responsibilities, and link the actual UI follow-up when available. Use the project's docs-writer and review agents as available and preserve the historical MVP map and archives.
- [ ] 6.4 Close the traceability matrix with actual test names, SHA, evidence links and verification limits. Record evidence in the change/PR and CI. Compare maximum Matching payload and round costs against the existing classroom workload; if they warrant load checks, exercise the approved scenario and record measured outcomes. Place evidence in `docs/deployment/evidence/` only for a real authorized deployment or pilot verification.

## Traceability

All rows map to #99 until additional issue links are approved. The evidence column lists deliverables to collect during implementation.

| Requirement | Task | Component and contract | Planned proof |
| --- | --- | --- | --- |
| Matching drafts and conversions | 2.1–2.4 | Quiz domain, authoring port, REST and OpenAPI | Domain cases and executed PostgreSQL HTTP examples |
| Mixed compatibility and safe presentation | 3.1–3.3, 5.2 | Room snapshot reader, shared round projections, HTTP and Socket.IO | Mixed game, frozen source, legacy fixtures and safe-payload transcript |
| Definitive submission and replay | 4.1–4.2 | Gateway parser, live service, guest receipt and restore contracts | Exact cutoff, conflicts, lost ACK, reconnect, old socket and unavailable session |
| Scoring and reveal | 1.1, 4.3 | Server evaluation and role-safe reveal | Approved scoring fixtures and end-to-end score-once verification |
| Host JWT renewal | 4.4–4.5, 5.2 | Existing authentication port, bind/sync and command receipts | Fresh JWT, bounded host return and authorized command replay |
| Durable and historical reports | 1.2, 5.1–5.3 | Finish service, report adapter, Socket.IO finished and REST history | Durable version fixtures, deletion and retry evidence |
| Handoff and verification | 1.3, 6.1–6.4 | Architecture and API/UI docs, OpenAPI, CI | Verified examples, review results and commit-specific evidence |

## Workflow follow-up

- After implementation, contract handoff, and acceptance evidence are reviewed, synchronize the approved deltas and archive this change. Verify linked requirements and paths after archival. Release and deployment use the separate repository workflow and authorization.
