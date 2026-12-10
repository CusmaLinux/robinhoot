import { isQuestionImageUrl } from './question-image';

export interface QuizOption {
  id: string;
  text: string;
}

export const TRUE_FALSE_OPTIONS: readonly Readonly<QuizOption>[] =
  Object.freeze([
    Object.freeze({ id: '00000000-0000-4000-8000-000000000001', text: 'True' }),
    Object.freeze({
      id: '00000000-0000-4000-8000-000000000002',
      text: 'False',
    }),
  ]);

export const MAX_MATCHING_PAIRS = 6;

function isSupportedDuration(seconds: number | null): boolean {
  return [10, 20, 30, 60].some((duration) => duration === seconds);
}

function truthMappingError(question: ChoiceQuizQuestion): string | undefined {
  if (question.type !== 'true-false') return;
  if (
    question.options.length !== 2 ||
    question.options.some(
      (option, index) =>
        option.id !== TRUE_FALSE_OPTIONS[index].id ||
        option.text !== TRUE_FALSE_OPTIONS[index].text,
    )
  )
    return 'must contain the fixed True/False choices in order';
}

interface QuizQuestionFields {
  id: string;
  prompt: string;
  imageUrl?: string;
  imageDescription?: string;
  durationSeconds: number | null;
}

export interface ChoiceQuizQuestion extends QuizQuestionFields {
  type: 'multiple-choice' | 'true-false';
  options: QuizOption[];
  correctOptionIds: string[];
}

export interface MatchingQuizQuestion extends QuizQuestionFields {
  type: 'matching';
  leftItems: QuizOption[];
  rightItems: QuizOption[];
  correctPairs: { leftId: string; rightId: string }[];
}

export type QuizQuestion = ChoiceQuizQuestion | MatchingQuizQuestion;

export interface QuizContent {
  title: string;
  questions: QuizQuestion[];
}

export interface Quiz {
  id: string;
  title: string;
  questions: QuizQuestion[];
  createdAt: Date;
  updatedAt: Date;
}

export interface ReadinessError {
  field: string;
  code: string;
  message: string;
}

function questionImageErrors(
  question: QuizQuestion,
  field: string,
): ReadinessError[] {
  const errors: ReadinessError[] = [];
  if (question.imageUrl !== undefined && !isQuestionImageUrl(question.imageUrl))
    errors.push({
      field: `${field}.imageUrl`,
      code: 'IMAGE_URL',
      message:
        'Must be an HTTPS URL of at most 2048 characters without credentials',
    });
  if (
    question.imageDescription !== undefined &&
    (typeof question.imageDescription !== 'string' ||
      [...question.imageDescription].length > 500)
  )
    errors.push({
      field: `${field}.imageDescription`,
      code: 'IMAGE_DESCRIPTION',
      message: 'Must be a string of at most 500 characters',
    });
  return errors;
}

function questionMappingReadiness(
  question: ChoiceQuizQuestion,
  field: string,
): ReadinessError[] {
  const errors: ReadinessError[] = [];
  const mappingError = truthMappingError(question);
  if (mappingError)
    errors.push({
      field: `${field}.options`,
      code: 'OPTION_MAPPING',
      message: mappingError,
    });
  if (
    question.correctOptionIds.some(
      (id) => !question.options.some((option) => option.id === id),
    )
  )
    errors.push({
      field: `${field}.correctOptionIds`,
      code: 'CORRECT_OPTION_MAPPING',
      message: 'Correct IDs must reference choices in this question',
    });
  return errors;
}

function matchingReadiness(
  question: MatchingQuizQuestion,
  field: string,
): ReadinessError[] {
  const errors = [
    {
      field: `${field}.type`,
      code: 'MATCHING_NOT_PLAYABLE',
      message: 'Matching is currently available for authoring only',
    },
  ];
  const pairCount = question.correctPairs.length;
  if (pairCount < 2)
    errors.push({
      field: `${field}.correctPairs`,
      code: 'MATCHING_PAIR_COUNT',
      message: 'Matching requires at least two pairs',
    });
  if (
    pairCount !== question.leftItems.length ||
    pairCount !== question.rightItems.length
  )
    errors.push({
      field: `${field}.correctPairs`,
      code: 'MATCHING_COVERAGE',
      message: 'Pair every item to host this question',
    });
  for (const side of ['leftItems', 'rightItems'] as const) {
    question[side].forEach(({ text }, index) => {
      if (!text.trim())
        errors.push({
          field: `${field}.${side}[${index}].text`,
          code: 'REQUIRED',
          message: 'Item text is required',
        });
    });
  }
  return errors;
}

function choiceOptionReadiness(
  question: ChoiceQuizQuestion,
  field: string,
): ReadinessError[] {
  const errors: ReadinessError[] = [];
  const optionCount = question.type === 'true-false' ? 2 : 4;
  if (question.options.length !== optionCount)
    errors.push({
      field: `${field}.options`,
      code: 'OPTION_COUNT',
      message: `Question must contain ${optionCount === 2 ? 'two' : 'four'} options`,
    });
  question.options.forEach((option, optionIndex) => {
    if (!option.text.trim())
      errors.push({
        field: `${field}.options[${optionIndex}].text`,
        code: 'REQUIRED',
        message: 'Option text is required',
      });
  });
  if (question.correctOptionIds.length !== 1)
    errors.push({
      field: `${field}.correctOptionIds`,
      code: 'CORRECT_OPTION_COUNT',
      message: 'Question must have exactly one correct option',
    });
  return errors;
}

export function quizReadiness(quiz: Quiz): {
  hostable: boolean;
  errors: ReadinessError[];
} {
  const errors: ReadinessError[] = [];
  if (!quiz.title.trim())
    errors.push({
      field: 'title',
      code: 'REQUIRED',
      message: 'Title is required',
    });
  if (quiz.questions.length === 0 || quiz.questions.length > 20)
    errors.push({
      field: 'questions',
      code: 'QUESTION_COUNT',
      message: 'Quiz must contain 1–20 questions',
    });
  quiz.questions.forEach((question, index) => {
    const field = `questions[${index}]`;
    errors.push(...questionImageErrors(question, field));
    if (question.type === 'matching')
      errors.push(...matchingReadiness(question, field));
    else errors.push(...questionMappingReadiness(question, field));
    if (!question.prompt.trim())
      errors.push({
        field: `${field}.prompt`,
        code: 'REQUIRED',
        message: 'Prompt is required',
      });
    if (question.type !== 'matching')
      errors.push(...choiceOptionReadiness(question, field));
    if (!isSupportedDuration(question.durationSeconds))
      errors.push({
        field: `${field}.durationSeconds`,
        code: 'DURATION',
        message: 'Duration must be 10, 20, 30, or 60 seconds',
      });
  });
  return { hostable: errors.length === 0, errors };
}

export class InvalidQuizStructureError extends Error {}

function assertMatchingStructure(
  question: MatchingQuizQuestion,
  field: string,
): void {
  const sizes = [
    question.leftItems.length,
    question.rightItems.length,
    question.correctPairs.length,
  ];
  if (sizes.some((size) => size > MAX_MATCHING_PAIRS))
    throw new InvalidQuizStructureError(
      `${field}: Matching supports at most six items per side and six pairs`,
    );
  assertMatchingPairs(question, field);
}

function assertMatchingPairs(
  question: MatchingQuizQuestion,
  field: string,
): void {
  const leftIds = question.leftItems.map(({ id }) => id.toLowerCase());
  const rightIds = question.rightItems.map(({ id }) => id.toLowerCase());
  if (
    new Set([...leftIds, ...rightIds]).size !==
    leftIds.length + rightIds.length
  )
    throw new InvalidQuizStructureError(`${field}: duplicate item IDs`);

  const pairedLeft = new Set(
    question.correctPairs.map(({ leftId }) => leftId.toLowerCase()),
  );
  const pairedRight = new Set(
    question.correctPairs.map(({ rightId }) => rightId.toLowerCase()),
  );
  if (
    pairedLeft.size !== question.correctPairs.length ||
    pairedRight.size !== question.correctPairs.length ||
    ![...pairedLeft].every((id) => leftIds.includes(id)) ||
    ![...pairedRight].every((id) => rightIds.includes(id))
  )
    throw new InvalidQuizStructureError(
      `${field}.correctPairs: must form one-to-one pairs using items from their respective sides`,
    );
}

function questionItemIds(question: QuizQuestion): string[] {
  const items =
    question.type === 'matching'
      ? [...question.leftItems, ...question.rightItems]
      : question.options;
  return items.map(({ id }) => id.toLowerCase());
}

function assertTypeConversion(
  question: QuizQuestion,
  field: string,
  previous: QuizQuestion | undefined,
): void {
  if (!previous || previous.type === question.type) return;
  const previousIds = new Set(questionItemIds(previous));
  if (!questionItemIds(question).some((id) => previousIds.has(id))) return;

  const target =
    question.type === 'matching'
      ? `${field}.type: type conversion requires new item IDs`
      : `${field}.options: type conversion requires new choice IDs`;
  throw new InvalidQuizStructureError(
    `${target}; stale mappings cannot be retained`,
  );
}

function assertChoiceStructure(
  question: ChoiceQuizQuestion,
  field: string,
): void {
  const mappingError = truthMappingError(question);
  if (mappingError)
    throw new InvalidQuizStructureError(`${field}.options: ${mappingError}`);
  const optionIds = question.options.map((option) => option.id.toLowerCase());
  if (new Set(optionIds).size !== optionIds.length) {
    throw new InvalidQuizStructureError(
      `${field}.options: duplicate option IDs`,
    );
  }
  const correctIds = question.correctOptionIds.map((id) => id.toLowerCase());
  if (new Set(correctIds).size !== correctIds.length) {
    throw new InvalidQuizStructureError(
      `${field}.correctOptionIds: duplicate correct-option IDs`,
    );
  }
  if (correctIds.some((id) => !optionIds.includes(id))) {
    throw new InvalidQuizStructureError(
      `${field}.correctOptionIds: must reference options in this question`,
    );
  }
}

export function assertQuizStructure(
  content: QuizContent,
  previous?: QuizContent,
): void {
  const questionIds = content.questions.map((question) =>
    question.id.toLowerCase(),
  );
  if (new Set(questionIds).size !== questionIds.length) {
    throw new InvalidQuizStructureError('questions: duplicate question IDs');
  }
  content.questions.forEach((question, index) => {
    const field = `questions[${index}]`;
    const imageError = questionImageErrors(question, field)[0];
    if (imageError)
      throw new InvalidQuizStructureError(
        `${imageError.field}: ${imageError.message}`,
      );
    const oldQuestion = previous?.questions.find(
      (old) => old.id.toLowerCase() === question.id.toLowerCase(),
    );
    assertTypeConversion(question, field, oldQuestion);
    if (question.type === 'matching') assertMatchingStructure(question, field);
    else assertChoiceStructure(question, field);
  });
}
