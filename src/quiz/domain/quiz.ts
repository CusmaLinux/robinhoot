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
    if (question.type === 'matching') {
      errors.push({
        field: `${field}.type`,
        code: 'MATCHING_NOT_PLAYABLE',
        message: 'Matching is currently available for authoring only',
      });
      return;
    }
    errors.push(...questionMappingReadiness(question, field));
    if (!question.prompt.trim())
      errors.push({
        field: `${field}.prompt`,
        code: 'REQUIRED',
        message: 'Prompt is required',
      });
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
  if (sizes.some((size) => size < 2 || size > MAX_MATCHING_PAIRS))
    throw new InvalidQuizStructureError(
      `${field}: Matching requires two to six items per side and two to six pairs`,
    );
  if (!isSupportedDuration(question.durationSeconds))
    throw new InvalidQuizStructureError(
      `${field}.durationSeconds: must be 10, 20, 30, or 60 seconds`,
    );
  if (!question.prompt.trim())
    throw new InvalidQuizStructureError(`${field}.prompt: is required`);
  for (const side of ['leftItems', 'rightItems'] as const) {
    if (question[side].some(({ text }) => !text.trim()))
      throw new InvalidQuizStructureError(
        `${field}.${side}: item text is required`,
      );
  }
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
    question.correctPairs.length !== leftIds.length ||
    question.correctPairs.length !== rightIds.length ||
    !leftIds.every((id) => pairedLeft.has(id)) ||
    !rightIds.every((id) => pairedRight.has(id))
  )
    throw new InvalidQuizStructureError(
      `${field}.correctPairs: must form one-to-one pairs covering both sides`,
    );
}

function assertChoiceStructure(
  question: ChoiceQuizQuestion,
  field: string,
  previous?: ChoiceQuizQuestion,
): void {
  if (
    previous &&
    previous.type !== question.type &&
    question.options.some((option) =>
      previous.options.some(
        (old) => old.id.toLowerCase() === option.id.toLowerCase(),
      ),
    )
  )
    throw new InvalidQuizStructureError(
      `${field}.options: type conversion requires new choice IDs; stale mappings cannot be retained`,
    );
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
    if (
      oldQuestion &&
      oldQuestion.type !== question.type &&
      (oldQuestion.type === 'matching' || question.type === 'matching')
    )
      throw new InvalidQuizStructureError(
        `${field}.type: Matching type conversion is not supported yet`,
      );
    if (question.type === 'matching') {
      assertMatchingStructure(question, field);
      return;
    }
    assertChoiceStructure(
      question,
      field,
      oldQuestion?.type === 'matching' ? undefined : oldQuestion,
    );
  });
}
