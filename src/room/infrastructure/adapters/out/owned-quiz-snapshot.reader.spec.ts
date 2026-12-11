import type {
  QuizAuthoringUseCasePort,
  QuizDetail,
} from '../../../../quiz/application/ports/in/quiz-authoring.use-case';
import { QuizNotHostableError } from '../../../domain/room.errors';
import { OwnedQuizSnapshotReader } from './owned-quiz-snapshot.reader';

describe('OwnedQuizSnapshotReader', () => {
  it('rejects Matching even when authoring reports that the quiz is hostable', async () => {
    const quiz: QuizDetail = {
      id: 'quiz',
      title: 'Matching draft',
      createdAt: new Date(0),
      updatedAt: new Date(0),
      hostable: true,
      errors: [],
      questions: [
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
      ],
    };
    const authoring: QuizAuthoringUseCasePort = {
      read: jest.fn().mockResolvedValue(quiz),
      create: jest.fn(),
      delete: jest.fn(),
      list: jest.fn(),
      save: jest.fn(),
    };

    await expect(
      new OwnedQuizSnapshotReader(authoring).readOwned('owner', quiz.id),
    ).rejects.toBeInstanceOf(QuizNotHostableError);
  });
});
