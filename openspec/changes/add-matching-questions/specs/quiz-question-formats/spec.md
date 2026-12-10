# Quiz question formats delta

## ADDED Requirements

### Requirement: Matching question drafts
The API SHALL allow an authenticated owner to save and reopen a question of type `matching` with two lists of labeled items and explicit correct pairs. A hostable question SHALL have a nonempty prompt, two to six items per side, exactly one partner per item on the opposite side, and a supported duration. Structurally valid incomplete drafts SHALL be saved with field-specific readiness errors.

#### Scenario: Author and edit a complete Matching question
- **GIVEN** the authenticated teacher owns a draft
- **WHEN** the teacher saves two to six one-to-one pairs and a supported duration, then changes the text or authored order of retained items and reopens the draft
- **THEN** the APIs return the saved content, authored order, retained item IDs, and explicit correct pairs to that owner
- **AND** the complete question meets the Matching readiness rules

#### Scenario: Save an incomplete draft
- **GIVEN** a structurally valid Matching question has an unpaired item, a blank prompt or label, an unsupported duration, or fewer than two pairs
- **WHEN** its owner saves the draft and attempts to host it
- **THEN** the API saves it, returns `hostable:false` with field-specific errors, and rejects room creation with HTTP 400 `QUIZ_NOT_HOSTABLE`

### Requirement: Valid Matching identities and conversions
The API SHALL reject malformed Matching structure atomically, including duplicate item IDs, repeated endpoints within correct pairs, references to the wrong side or another question, and collections exceeding six items or pairs. Converting an existing question SHALL replace its type-specific data explicitly and reject stale mappings instead of inferring new correctness.

#### Scenario: Invalid association or unsupported structure
- **GIVEN** an existing owned quiz
- **WHEN** a replacement contains a duplicate ID, reused pair endpoint, dangling or wrong-side reference, unexpected type-specific field, or over-limit collection
- **THEN** the save returns HTTP 400 with a validation error and the stored content and timestamps remain unchanged

#### Scenario: Change question type
- **GIVEN** an owned quiz has a saved question with a stable question ID
- **WHEN** the owner converts between Matching and either existing format
- **THEN** a valid explicit replacement keeps the question ID and uses the target format's fields and valid identities
- **AND** old type fields or stale identity mappings are rejected without a write

#### Scenario: Ownership applies to answer keys
- **GIVEN** a Matching draft belongs to another account
- **WHEN** a different account with user or admin privileges requests or attempts to replace the valid draft
- **THEN** the API returns the existing missing-or-foreign response without disclosing the associations or modifying the draft

## MODIFIED Requirements

### Requirement: Mixed quiz compatibility
The API SHALL preserve question type, item or choice identity, and image reference through saving, game snapshots, and completed reports. Multiple-choice question payloads SHALL have four options, True/False SHALL have two, and Matching SHALL provide two sides. All formats SHALL share deadline, reveal, and ownership rules. Multiple Choice and True/False SHALL retain their existing scoring and `optionId` submissions.

#### Scenario: Mixed game
- **GIVEN** a quiz contains Multiple Choice, True/False, and Matching questions with an optional image
- **WHEN** the owner hosts and completes it
- **THEN** each live question exposes its format-specific option or item lists
- **AND** the report retains the original types, choices or pairs, and image references

#### Scenario: Source edit after hosting
- **GIVEN** a mixed quiz has been snapshotted into a game
- **WHEN** the author later changes its type, choices, pairs, or image reference, or deletes the quiz
- **THEN** the existing game and its completed report retain the original snapshot

#### Scenario: Existing quiz
- **GIVEN** a quiz was saved before question images and True/False were added
- **WHEN** the owner opens and hosts it
- **THEN** its multiple-choice content still validates and its live payload includes four options

#### Scenario: Existing mixed quiz
- **GIVEN** a saved quiz contains True/False or valid optional image metadata and contains no Matching questions
- **WHEN** the owner hosts it and guests submit valid `optionId` answers
- **THEN** its question states, receipts, and results remain compatible with consumers of those formats
