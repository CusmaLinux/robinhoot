import {
  TRUE_FALSE_OPTIONS,
  assertQuizStructure,
  quizReadiness,
  type ChoiceQuizQuestion,
  type MatchingQuizQuestion,
  type Quiz,
  type QuizQuestion,
} from './quiz';

function completeQuestion(): ChoiceQuizQuestion {
  return {
    id: 'question',
    type: 'multiple-choice',
    prompt: 'Question?',
    options: ['a', 'b', 'c', 'd'].map((id) => ({ id, text: id })),
    correctOptionIds: ['a'],
    durationSeconds: 20,
  };
}
function matchingQuestion(pairCount = 2): MatchingQuizQuestion {
  const leftItems = Array.from({ length: pairCount }, (_, index) => ({
    id: `left-${index}`,
    text: `Left ${index}`,
  }));
  const rightItems = Array.from({ length: pairCount }, (_, index) => ({
    id: `right-${index}`,
    text: `Right ${index}`,
  }));
  return {
    id: 'matching-question',
    type: 'matching',
    prompt: 'Match the items',
    durationSeconds: 20,
    leftItems,
    rightItems,
    correctPairs: leftItems.map(({ id }, index) => ({
      leftId: id,
      rightId: rightItems[index].id,
    })),
  };
}

function quiz(questions: QuizQuestion[] = [completeQuestion()]): Quiz {
  return {
    id: 'quiz',
    title: 'Biology',
    questions,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

describe('Matching question structure', () => {
  it.each(['leftItems', 'rightItems'] as const)(
    'rejects reusing an ID from %s when converting Matching to Multiple Choice',
    (side) => {
      const previous = matchingQuestion();
      const choice = { ...completeQuestion(), id: previous.id.toUpperCase() };
      choice.options[0].id = previous[side][0].id.toUpperCase();
      choice.correctOptionIds = [choice.options[0].id];

      expect(() =>
        assertQuizStructure(quiz([choice]), quiz([previous])),
      ).toThrow('type conversion requires new choice IDs');
    },
  );

  it.each([10, 20, 30, 60])(
    'accepts six complete Matching pairs at %i seconds',
    (durationSeconds) => {
      const matching = { ...matchingQuestion(6), durationSeconds };
      expect(() => assertQuizStructure(quiz([matching]))).not.toThrow();
    },
  );

  it('rejects a Matching question with seven pairs', () => {
    expect(() => assertQuizStructure(quiz([matchingQuestion(7)]))).toThrow(
      'at most six',
    );
  });

  it.each([0, 1])(
    'saves a draft with %i Matching pairs but requires more for readiness',
    (pairCount) => {
      const draft = quiz([matchingQuestion(pairCount)]);
      expect(() => assertQuizStructure(draft)).not.toThrow();
      const { hostable, errors } = quizReadiness(draft);
      expect(hostable).toBe(false);
      expect(errors.map(({ field, code }) => ({ field, code }))).toContainEqual(
        {
          field: 'questions[0].correctPairs',
          code: 'MATCHING_PAIR_COUNT',
        },
      );
    },
  );

  it('rejects duplicate Matching item IDs across the two sides', () => {
    const matching = matchingQuestion();
    matching.rightItems[0].id = matching.leftItems[0].id.toUpperCase();
    expect(() => assertQuizStructure(quiz([matching]))).toThrow(
      'duplicate item IDs',
    );
  });

  it.each(['leftId', 'rightId'] as const)(
    'rejects a repeated %s in Matching pairs',
    (side) => {
      const matching = matchingQuestion();
      matching.correctPairs[1][side] = matching.correctPairs[0][side];
      expect(() => assertQuizStructure(quiz([matching]))).toThrow('one-to-one');
    },
  );

  it.each(['unknown', 'wrong-side'] as const)(
    'rejects a Matching mapping with an item that is %s',
    (problem) => {
      const matching = matchingQuestion(3);
      matching.correctPairs[0].rightId =
        problem === 'wrong-side' ? matching.leftItems[0].id : 'absent';
      expect(() => assertQuizStructure(quiz([matching]))).toThrow('one-to-one');
    },
  );

  it.each([null, 15])(
    'reports Matching duration %s as pending',
    (durationSeconds) => {
      const matching = { ...matchingQuestion(), durationSeconds };
      const draft = quiz([matching]);
      expect(() => assertQuizStructure(draft)).not.toThrow();
      const { errors } = quizReadiness(draft);
      expect(errors.map(({ field, code }) => ({ field, code }))).toContainEqual(
        {
          field: 'questions[0].durationSeconds',
          code: 'DURATION',
        },
      );
    },
  );

  it.each(['prompt', 'leftItems', 'rightItems'] as const)(
    'reports blank Matching text in %s as pending',
    (field) => {
      const matching = matchingQuestion();
      if (field === 'prompt') matching.prompt = ' ';
      else matching[field][0].text = ' ';
      const draft = quiz([matching]);
      expect(() => assertQuizStructure(draft)).not.toThrow();
      const path = field === 'prompt' ? field : `${field}[0].text`;
      const { errors } = quizReadiness(draft);
      expect(errors.map(({ field, code }) => ({ field, code }))).toContainEqual(
        {
          field: `questions[0].${path}`,
          code: 'REQUIRED',
        },
      );
    },
  );
});

describe('Quiz readiness', () => {
  it('prevents hosting or saving a persisted credential-bearing image reference', () => {
    const content = quiz([
      {
        ...completeQuestion(),
        imageUrl: 'https://teacher:password@images.example/cell.png',
      },
    ]);
    expect(quizReadiness(content)).toMatchObject({
      hostable: false,
      errors: [{ field: 'questions[0].imageUrl', code: 'IMAGE_URL' }],
    });
    expect(() => assertQuizStructure(content)).toThrow('questions[0].imageUrl');
  });
  it('keeps legacy multiple-choice UUIDs valid even when they match new truth IDs', () => {
    const original = quiz([
      {
        ...completeQuestion(),
        options: [
          ...TRUE_FALSE_OPTIONS,
          ...completeQuestion().options.slice(2),
        ],
        correctOptionIds: [TRUE_FALSE_OPTIONS[0].id],
      },
    ]);
    expect(quizReadiness(original)).toEqual({ hostable: true, errors: [] });
    expect(() => assertQuizStructure(original)).not.toThrow();
  });
  it.each([
    { prompt: ' ', code: 'REQUIRED' },
    { correctOptionIds: [], code: 'CORRECT_OPTION_COUNT' },
    {
      correctOptionIds: TRUE_FALSE_OPTIONS.map((option) => option.id),
      code: 'CORRECT_OPTION_COUNT',
    },
    { durationSeconds: null, code: 'DURATION' },
    { durationSeconds: 15, code: 'DURATION' },
  ])(
    'keeps an incomplete truth question unhostable: $code',
    ({ code, ...changes }) => {
      const truth: QuizQuestion = {
        ...completeQuestion(),
        type: 'true-false',
        options: [...TRUE_FALSE_OPTIONS],
        correctOptionIds: [TRUE_FALSE_OPTIONS[0].id],
        ...changes,
      };
      expect(quizReadiness(quiz([truth]))).toMatchObject({
        hostable: false,
        errors: [expect.objectContaining({ code })],
      });
    },
  );
  it.each([10, 20, 30, 60])(
    'accepts truth questions at %i seconds',
    (durationSeconds) => {
      const truth: QuizQuestion = {
        ...completeQuestion(),
        type: 'true-false',
        options: [...TRUE_FALSE_OPTIONS],
        correctOptionIds: [TRUE_FALSE_OPTIONS[1].id],
        durationSeconds,
      };
      expect(quizReadiness(quiz([truth]))).toEqual({
        hostable: true,
        errors: [],
      });
    },
  );
  it.each([
    [],
    [...TRUE_FALSE_OPTIONS].reverse(),
    [{ ...TRUE_FALSE_OPTIONS[0], text: 'Yes' }, TRUE_FALSE_OPTIONS[1]],
    [{ ...TRUE_FALSE_OPTIONS[0], id: 'stale' }, TRUE_FALSE_OPTIONS[1]],
    [TRUE_FALSE_OPTIONS[0], TRUE_FALSE_OPTIONS[0]],
  ])('rejects invalid fixed truth choices %#', (...options) => {
    // Jest expands array rows into arguments.
    const truth: QuizQuestion = {
      ...completeQuestion(),
      type: 'true-false',
      options,
      correctOptionIds: [],
    };
    expect(() => assertQuizStructure(quiz([truth]))).toThrow();
    expect(quizReadiness(quiz([truth])).hostable).toBe(false);
  });
  it('cannot host a persisted truth question whose correct ID is not a choice', () => {
    const truth: QuizQuestion = {
      ...completeQuestion(),
      type: 'true-false',
      options: [...TRUE_FALSE_OPTIONS],
      correctOptionIds: ['stale-id'],
    };
    expect(quizReadiness(quiz([truth]))).toMatchObject({
      hostable: false,
      errors: [
        {
          field: 'questions[0].correctOptionIds',
          code: 'CORRECT_OPTION_MAPPING',
        },
      ],
    });
  });
  it.each(['question', 'QUESTION'])(
    'rejects stale truth choices on conversion for question ID %s',
    (id) => {
      const content = quiz([
        {
          ...completeQuestion(),
          id,
          correctOptionIds: [TRUE_FALSE_OPTIONS[0].id],
          options: [
            ...TRUE_FALSE_OPTIONS,
            ...completeQuestion().options.slice(2),
          ],
        },
      ]);
      expect(() =>
        assertQuizStructure(
          content,
          quiz([
            {
              ...completeQuestion(),
              type: 'true-false',
              options: [...TRUE_FALSE_OPTIONS],
              correctOptionIds: [TRUE_FALSE_OPTIONS[0].id],
            },
          ]),
        ),
      ).toThrow('stale');
    },
  );
  it('rejects stale multiple-choice mappings on conversion to True/False', () => {
    const content = quiz([{ ...completeQuestion(), type: 'true-false' }]);
    expect(() => assertQuizStructure(content)).toThrow('fixed True/False');
  });
  it('accepts a True/False question with fixed choices', () => {
    expect(
      quizReadiness(
        quiz([
          {
            ...completeQuestion(),
            type: 'true-false',
            options: [
              { id: '00000000-0000-4000-8000-000000000001', text: 'True' },
              { id: '00000000-0000-4000-8000-000000000002', text: 'False' },
            ],
            correctOptionIds: ['00000000-0000-4000-8000-000000000001'],
          },
        ]),
      ),
    ).toEqual({ hostable: true, errors: [] });
  });
  it.each([10, 20, 30, 60])(
    'accepts the supported %i-second duration',
    (durationSeconds) => {
      expect(
        quizReadiness(quiz([{ ...completeQuestion(), durationSeconds }])),
      ).toEqual({ hostable: true, errors: [] });
    },
  );
  it.each([0, 21])('reports %i questions as not hostable', (count) => {
    expect(
      quizReadiness(quiz(Array.from({ length: count }, completeQuestion))),
    ).toMatchObject({
      hostable: false,
      errors: [{ field: 'questions', code: 'QUESTION_COUNT' }],
    });
  });
  it('accepts the twenty-question boundary', () => {
    expect(
      quizReadiness(quiz(Array.from({ length: 20 }, completeQuestion))),
    ).toEqual({ hostable: true, errors: [] });
  });
  it.each([{ correctOptionIds: [] }, { correctOptionIds: ['a', 'b'] }])(
    'reports an invalid correct-option count $correctOptionIds',
    ({ correctOptionIds }) => {
      expect(
        quizReadiness(quiz([{ ...completeQuestion(), correctOptionIds }])),
      ).toMatchObject({
        hostable: false,
        errors: [
          {
            field: 'questions[0].correctOptionIds',
            code: 'CORRECT_OPTION_COUNT',
          },
        ],
      });
    },
  );
  it.each([null, 0, 15, 3600])(
    'reports unsupported duration %s',
    (durationSeconds) => {
      expect(
        quizReadiness(quiz([{ ...completeQuestion(), durationSeconds }])),
      ).toMatchObject({
        hostable: false,
        errors: [{ field: 'questions[0].durationSeconds', code: 'DURATION' }],
      });
    },
  );
  it('identifies a blank option in the second question by its array position', () => {
    const second = completeQuestion();
    second.options[2].text = '  ';
    expect(quizReadiness(quiz([completeQuestion(), second]))).toEqual({
      hostable: false,
      errors: [
        {
          field: 'questions[1].options[2].text',
          code: 'REQUIRED',
          message: 'Option text is required',
        },
      ],
    });
  });
  it('reports fewer than four options', () => {
    const q = completeQuestion();
    q.options.pop();
    expect(quizReadiness(quiz([q]))).toMatchObject({
      hostable: false,
      errors: [{ field: 'questions[0].options', code: 'OPTION_COUNT' }],
    });
  });
});
