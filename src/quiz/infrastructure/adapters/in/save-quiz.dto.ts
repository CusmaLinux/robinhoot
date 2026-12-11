import { isQuestionImageUrl } from '../../../domain/question-image';
import { MAX_MATCHING_PAIRS, TRUE_FALSE_OPTIONS } from '../../../domain/quiz';
import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateBy,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  ApiProperty,
  ApiPropertyOptional,
  getSchemaPath,
} from '@nestjs/swagger';

class QuizOptionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  id!: string;

  @ApiProperty({ maxLength: 1000 })
  @IsString()
  @MaxLength(1000)
  text!: string;
}

class QuizQuestionFieldsDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  id!: string;

  @ApiProperty({ maxLength: 2000 })
  @IsString()
  @MaxLength(2000)
  prompt!: string;

  @ApiPropertyOptional({
    format: 'uri',
    maxLength: 2048,
    description:
      'Optional HTTPS URL without credentials. Stored verbatim; never fetched by the API. Omit to remove on full replacement.',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @ValidateBy({
    name: 'isQuestionImageUrl',
    validator: {
      validate: isQuestionImageUrl,
      defaultMessage: () =>
        '$property must be an HTTPS URL of at most 2048 characters without credentials',
    },
  })
  imageUrl?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MaxLength(500)
  imageDescription?: string;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    minimum: 0,
    maximum: 3600,
    description: 'Null for unset; hostable values: 10, 20, 30, 60.',
  })
  @ValidateIf((_object, value) => value !== null)
  @IsInt()
  @Min(0)
  @Max(3600)
  durationSeconds!: number | null;
}

class QuizQuestionDto extends QuizQuestionFieldsDto {
  @ApiProperty({ enum: ['multiple-choice', 'true-false'] })
  @IsIn(['multiple-choice', 'true-false'])
  type!: 'multiple-choice' | 'true-false';

  @ApiProperty({
    type: [QuizOptionDto],
    maxItems: 4,
    description: 'Multiple Choice requires four choices for readiness.',
  })
  @IsArray()
  @ArrayMaxSize(4)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => QuizOptionDto)
  options!: QuizOptionDto[];

  @ApiProperty({
    type: 'array',
    items: { type: 'string', format: 'uuid' },
    maxItems: 4,
    uniqueItems: true,
    description: 'Exactly one selection is required for readiness.',
  })
  @IsArray()
  @ArrayMaxSize(4)
  @IsUUID('all', { each: true })
  correctOptionIds!: string[];
}

// Swagger describes the two choice formats separately. They share a validation DTO.
class MultipleChoiceQuizQuestionDto extends QuizQuestionDto {
  @ApiProperty({ type: String, enum: ['multiple-choice'] })
  declare type: 'multiple-choice';
}

class TrueFalseQuizQuestionDto extends QuizQuestionDto {
  @ApiProperty({ type: String, enum: ['true-false'] })
  declare type: 'true-false';

  @ApiProperty({
    type: [QuizOptionDto],
    minItems: 2,
    maxItems: 2,
    description:
      'Fixed choices in order: True (00000000-0000-4000-8000-000000000001) and False (00000000-0000-4000-8000-000000000002).',
  })
  declare options: QuizOptionDto[];

  @ApiProperty({
    type: 'array',
    items: {
      type: 'string',
      format: 'uuid',
      enum: TRUE_FALSE_OPTIONS.map(({ id }) => id),
    },
    maxItems: 2,
    uniqueItems: true,
    description: 'Exactly one selection is required for readiness.',
  })
  declare correctOptionIds: string[];
}

class MatchingPairDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  leftId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  rightId!: string;
}

class MatchingQuizQuestionDto extends QuizQuestionFieldsDto {
  @ApiProperty({ type: String, enum: ['matching'] })
  @IsIn(['matching'])
  type!: 'matching';

  @ApiProperty({ type: [QuizOptionDto], maxItems: MAX_MATCHING_PAIRS })
  @IsArray()
  @ArrayMaxSize(MAX_MATCHING_PAIRS)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => QuizOptionDto)
  leftItems!: QuizOptionDto[];

  @ApiProperty({ type: [QuizOptionDto], maxItems: MAX_MATCHING_PAIRS })
  @IsArray()
  @ArrayMaxSize(MAX_MATCHING_PAIRS)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => QuizOptionDto)
  rightItems!: QuizOptionDto[];

  @ApiProperty({
    type: [MatchingPairDto],
    maxItems: MAX_MATCHING_PAIRS,
    description:
      'One-to-one references to the corresponding columns. Two to six complete pairs are required for readiness; hosting is disabled in this authoring slice.',
  })
  @IsArray()
  @ArrayMaxSize(MAX_MATCHING_PAIRS)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => MatchingPairDto)
  correctPairs!: MatchingPairDto[];
}

export const QUIZ_QUESTION_MODELS = [
  MultipleChoiceQuizQuestionDto,
  TrueFalseQuizQuestionDto,
  MatchingQuizQuestionDto,
];

export const QUIZ_QUESTION_ARRAY_SCHEMA = {
  type: 'array' as const,
  maxItems: 20,
  items: {
    oneOf: QUIZ_QUESTION_MODELS.map((model) => ({
      $ref: getSchemaPath(model),
    })),
    discriminator: {
      propertyName: 'type',
      mapping: {
        'multiple-choice': getSchemaPath(MultipleChoiceQuizQuestionDto),
        'true-false': getSchemaPath(TrueFalseQuizQuestionDto),
        matching: getSchemaPath(MatchingQuizQuestionDto),
      },
    },
  },
};

function toQuestionDto(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  return 'type' in value && value.type === 'matching'
    ? plainToInstance(MatchingQuizQuestionDto, value)
    : plainToInstance(QuizQuestionDto, value);
}

export class SaveQuizDto {
  @ApiProperty({ maxLength: 200 })
  @IsString()
  @MaxLength(200)
  title!: string;

  @ApiProperty({
    ...QUIZ_QUESTION_ARRAY_SCHEMA,
    description:
      'Full replacement in question order. Reuse stable client-generated UUIDs on edits. Unknown properties, including fields from another format, are rejected.',
  })
  @IsArray()
  @ArrayMaxSize(20)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Transform(
    ({ value }: { value: unknown }) =>
      Array.isArray(value) ? value.map(toQuestionDto) : value,
    { toClassOnly: true },
  )
  questions!: (QuizQuestionDto | MatchingQuizQuestionDto)[];
}
