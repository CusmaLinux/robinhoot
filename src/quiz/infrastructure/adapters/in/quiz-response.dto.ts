import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { QuizQuestion } from '../../../domain/quiz';
import { QUIZ_QUESTION_ARRAY_SCHEMA } from './save-quiz.dto';

class ReadinessErrorDto {
  @ApiProperty({ example: 'title' })
  field!: string;

  @ApiProperty({
    enum: [
      'REQUIRED',
      'QUESTION_COUNT',
      'OPTION_COUNT',
      'CORRECT_OPTION_COUNT',
      'DURATION',
      'OPTION_MAPPING',
      'CORRECT_OPTION_MAPPING',
      'IMAGE_URL',
      'IMAGE_DESCRIPTION',
      'MATCHING_NOT_PLAYABLE',
      'MATCHING_PAIR_COUNT',
      'MATCHING_COVERAGE',
    ],
  })
  code!: string;

  @ApiProperty({ example: 'Title is required' })
  message!: string;
}

export class QuizSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ maxLength: 200 })
  title!: string;

  @ApiProperty({ format: 'date-time', type: String })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time', type: String })
  updatedAt!: Date;

  @ApiProperty()
  hostable!: boolean;

  @ApiProperty({ minimum: 0 })
  questionCount!: number;

  @ApiPropertyOptional({
    type: [ReadinessErrorDto],
    description:
      'Present when the draft contains Matching; contains the same readiness errors as detail.',
  })
  errors?: ReadinessErrorDto[];
}

export class QuizDetailDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ maxLength: 200 })
  title!: string;

  @ApiProperty({
    ...QUIZ_QUESTION_ARRAY_SCHEMA,
    description: 'Saved questions in explicit array order.',
  })
  questions!: QuizQuestion[];

  @ApiProperty({ format: 'date-time', type: String })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time', type: String })
  updatedAt!: Date;

  @ApiProperty()
  hostable!: boolean;

  @ApiProperty({ type: [ReadinessErrorDto] })
  errors!: ReadinessErrorDto[];
}
