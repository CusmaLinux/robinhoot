# Matching questions in private drafts

Experimental authoring for [Issue #99](https://github.com/CusmaLinux/robinhoot/issues/99), implemented through tasks 2.1–2.4. The authoring contract is provisional and pending maintainer acceptance. See the [draft API](quiz-drafts.md), [implemented architecture](../architecture/quiz-drafts.md), and [verification record](../../openspec/changes/add-matching-questions/verification.md).

## HTTP operations and ownership

Send `Authorization: Bearer <accessToken>` using the existing [account authentication contract](authentication.md).

| Operation              | Successful response                                                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `POST /quizzes`        | 201 with an empty draft. The optional payload accepts a title.                                                           |
| `PUT /quizzes/{id}`    | 200 with the full saved draft and readiness. Send all editable content.                                                  |
| `GET /quizzes/{id}`    | 200 with the full owned draft, including saved associations and current readiness.                                       |
| `GET /quizzes`         | 200 with owned summaries. Summaries for drafts containing Matching include `errors` and omit questions and associations. |
| `DELETE /quizzes/{id}` | 204 with an empty body after deletion of the owned draft.                                                                |

Missing, invalid, expired, or revoked credentials return 401. A valid request for a missing or foreign draft returns 404, including for administrators. Malformed UUIDs, unknown properties, invalid shapes, and invalid references return 400. Invalid or unauthorized updates preserve the saved content and both timestamps. The owner is taken from authentication, and response bodies omit the owner ID. Answer keys are returned in the owner's draft detail only.

## Form and identity

Matching uses `type: "matching"` with required `id`, `prompt`, `durationSeconds`, `leftItems`, `rightItems`, and `correctPairs`. Each side contains zero to six items of the form `{ "id": "<uuid>", "text": "…" }`. The zero to six pairs contain `leftId` and `rightId`. Correctness is defined by those two endpoints. There is no separate pair ID. The choice fields `options` and `correctOptionIds` belong to Multiple Choice and True/False. The draft size and shared question field bounds follow the [draft contract](quiz-drafts.md). Optional HTTPS image metadata follows the [question image contract](question-images.md).

Keep the question ID and any retained item IDs when changing labels or reordering either side. Each side's array defines its saved order. Reordering keeps the associations, which reference IDs independently of position. Generate UUIDs for new items. IDs are compared case-insensitively, and accepted values and order are stored as submitted. An ID can occur at most once across both sides of the same question. Each pair endpoint must exist on its respective side in that question and can be used by at most one pair. When removing an item, remove or replace its pair in the same PUT. An attempted write with a dangling, wrong-side, or repeated endpoint returns 400.

## Readiness examples

The owner can save this incomplete draft through `PUT /quizzes/{id}` after creating a draft. One pair and an unset duration are valid draft structure.

<!-- matching-example: request -->

```json
{
  "title": "Terminal commands",
  "questions": [
    {
      "id": "10000000-0000-4000-8000-000000000003",
      "type": "matching",
      "prompt": "Match each command with its purpose.",
      "leftItems": [
        { "id": "30000000-0000-4000-8000-000000000001", "text": "ls" },
        { "id": "30000000-0000-4000-8000-000000000002", "text": "mkdir" }
      ],
      "rightItems": [
        {
          "id": "40000000-0000-4000-8000-000000000002",
          "text": "Create directories"
        },
        { "id": "40000000-0000-4000-8000-000000000001", "text": "List files" }
      ],
      "correctPairs": [
        {
          "leftId": "30000000-0000-4000-8000-000000000001",
          "rightId": "40000000-0000-4000-8000-000000000001"
        }
      ],
      "durationSeconds": null
    }
  ]
}
```

The HTTP 200 response includes the quiz ID, submitted content, creation and update timestamps, and these readiness fields. Reopening gives the same detail. The corresponding list summary has the same readiness and uses `questionCount` in place of the question collection.

<!-- matching-example: readiness -->

```json
{
  "hostable": false,
  "errors": [
    {
      "field": "questions[0].type",
      "code": "MATCHING_NOT_PLAYABLE",
      "message": "Matching is currently available for authoring only"
    },
    {
      "field": "questions[0].correctPairs",
      "code": "MATCHING_PAIR_COUNT",
      "message": "Matching requires at least two pairs"
    },
    {
      "field": "questions[0].correctPairs",
      "code": "MATCHING_COVERAGE",
      "message": "Pair every item to host this question"
    },
    {
      "field": "questions[0].durationSeconds",
      "code": "DURATION",
      "message": "Duration must be 10, 20, 30, or 60 seconds"
    }
  ]
}
```

A complete Matching question has two to six pairs, one relationship per item on both sides, nonblank labels and prompt, and a duration of 10, 20, 30, or 60 seconds. Blank text returns `REQUIRED` at the field's zero-based path. A duration of `null` or an unsupported integer in the structural range 0–3600 returns `DURATION`. `MATCHING_NOT_PLAYABLE` applies to every Matching question, including a complete one.

Changing the example's `rightId` to its `leftId` returns HTTP 400 and preserves the prior draft.

<!-- matching-example: invalid -->

```json
{
  "statusCode": 400,
  "message": [
    "questions[0].correctPairs: must form one-to-one pairs using items from their respective sides"
  ],
  "error": "Bad Request"
}
```

## Conversions and existing quizzes

Convert an existing question through a full PUT. Keep its question ID and explicitly replace the type-specific content. New items or choices must have IDs distinct from all the immediately prior items or choices of that question. The server validates the new associations or selections and preserves sibling questions as submitted.

| Conversion                 | Required replacement                                                         |
| -------------------------- | ---------------------------------------------------------------------------- |
| Multiple Choice → Matching | Both columns with fresh item UUIDs and explicit `correctPairs`.              |
| True/False → Matching      | Both columns with fresh item UUIDs and explicit `correctPairs`.              |
| Matching → Multiple Choice | New choice UUIDs and explicit `correctOptionIds`.                            |
| Matching → True/False      | Canonical True/False options in fixed order and explicit `correctOptionIds`. |

The [True/False contract](true-false.md) defines the canonical choices. If a Matching item uses either fixed True/False UUID, first save a Matching edit that gives that item a fresh UUID and updates any pair referring to it. Then submit the conversion. A reused source ID or stale reference in a conversion returns 400.

Historical Multiple Choice and True/False drafts retain their existing shape, IDs, answer keys, and readiness behavior. Legacy-only list summaries keep their existing fields. Existing rows and reports require no rewrite.

## Hosting and generated OpenAPI

When a new, valid room creation request from the owner reaches the quiz snapshot reader with a Matching draft, `POST /rooms` returns HTTP 400 with `code: "QUIZ_NOT_HOSTABLE"` and `fields` carrying the readiness errors. The reader also rejects Matching independently of the authoring readiness flag. Existing room retries follow the [room creation contract](room-creation.md). Converting or removing all Matching questions restores normal hosting eligibility when the resulting draft meets the legacy rules.

In nonproduction, `/api` and `/api-json` expose the generated contract. Save and detail question arrays distinguish all three formats using `oneOf` and the `type` discriminator. The named `matching` example shows a complete Matching question alongside Multiple Choice and True/False. `matchingIncomplete` shows the missing pair and duration above. Both have PUT, GET detail, and GET list examples exercised against PostgreSQL. The verified scope is private HTTP authoring. Live Matching, scoring, and report versioning remain outside this experiment.
