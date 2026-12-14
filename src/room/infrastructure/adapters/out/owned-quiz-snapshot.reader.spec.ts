import type {
  QuizAuthoringUseCasePort,
  QuizDetail,
} from '../../../../quiz/application/ports/in/quiz-authoring.use-case';
import { TRUE_FALSE_OPTIONS } from '../../../../quiz/domain/quiz';
import { QuizNotHostableError } from '../../../domain/room.errors';
import { OwnedQuizSnapshotReader } from './owned-quiz-snapshot.reader';

describe('OwnedQuizSnapshotReader', () => {
  function quizWith(questions: QuizDetail['questions']): QuizDetail {
    return {
      id: 'quiz',
      title: 'Quiz',
      createdAt: new Date(0),
      updatedAt: new Date(0),
      hostable: true,
      errors: [],
      questions,
    };
  }

  function readerFor(quiz: QuizDetail): OwnedQuizSnapshotReader {
    const authoring: QuizAuthoringUseCasePort = {
      read: jest.fn().mockResolvedValue(quiz),
      create: jest.fn(),
      delete: jest.fn(),
      list: jest.fn(),
      save: jest.fn(),
    };
    return new OwnedQuizSnapshotReader(authoring);
  }

  it('rejects Matching even when authoring reports that the quiz is hostable', async () => {
    const quiz = quizWith([
      {
        id: 'question',
        type: 'matching',
        prompt: 'Match the items',
        durationSeconds: 20,
        leftItems: [
          { id: 'left-a', text: 'A' },
          { id: 'left-b', text: 'B' },
        ],
        rightItems: [
          { id: 'right-a', text: 'Alpha' },
          { id: 'right-b', text: 'Beta' },
        ],
        correctPairs: [
          { leftId: 'left-a', rightId: 'right-a' },
          { leftId: 'left-b', rightId: 'right-b' },
        ],
      },
    ]);

    await expect(
      readerFor(quiz).readOwned('owner', quiz.id),
    ).rejects.toBeInstanceOf(QuizNotHostableError);
  });

  it('marks a true-false question as snapshot version 2', async () => {
    const quiz = quizWith([
      {
        id: 'question',
        type: 'true-false',
        prompt: 'True or false?',
        options: [...TRUE_FALSE_OPTIONS],
        correctOptionIds: [TRUE_FALSE_OPTIONS[0].id],
        durationSeconds: 20,
      },
    ]);

    const snapshot = await readerFor(quiz).readOwned('owner', quiz.id);

    expect(snapshot).toMatchObject({
      version: 2,
      questions: [
        {
          id: 'question',
          type: 'true-false',
          options: TRUE_FALSE_OPTIONS,
          correctOptionIds: [TRUE_FALSE_OPTIONS[0].id],
          durationSeconds: 20,
        },
      ],
    });
  });

  it('marks a question with an image URL as snapshot version 2', async () => {
    const quiz = quizWith([
      {
        id: 'question',
        type: 'multiple-choice',
        prompt: 'Which cell?',
        options: [
          { id: 'a', text: 'Animal' },
          { id: 'b', text: 'Bacterium' },
          { id: 'c', text: 'Plant' },
          { id: 'd', text: 'Fungus' },
        ],
        correctOptionIds: ['a'],
        durationSeconds: 20,
        imageUrl: 'https://images.example/cell.png',
      },
    ]);

    const snapshot = await readerFor(quiz).readOwned('owner', quiz.id);

    expect(snapshot.version).toBe(2);
    expect(snapshot.questions[0]).toMatchObject({
      imageUrl: 'https://images.example/cell.png',
    });
  });

  it('marks a question with only an image description as snapshot version 2', async () => {
    const quiz = quizWith([
      {
        id: 'question',
        type: 'multiple-choice',
        prompt: 'Which cell?',
        options: [
          { id: 'a', text: 'Animal' },
          { id: 'b', text: 'Bacterium' },
          { id: 'c', text: 'Plant' },
          { id: 'd', text: 'Fungus' },
        ],
        correctOptionIds: ['a'],
        durationSeconds: 20,
        imageDescription: 'A cell diagram',
      },
    ]);

    const snapshot = await readerFor(quiz).readOwned('owner', quiz.id);

    expect(snapshot.version).toBe(2);
    expect(snapshot.questions[0]).toMatchObject({
      imageDescription: 'A cell diagram',
    });
  });
});
