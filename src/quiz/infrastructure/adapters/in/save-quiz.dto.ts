import { isQuestionImageUrl } from '../../../domain/question-image';
import { MAX_MATCHING_PAIRS } from '../../../domain/quiz';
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
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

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

export class QuizQuestionDto extends QuizQuestionFieldsDto {
  @ApiProperty({ enum: ['multiple-choice', 'true-false'] })
  @IsIn(['multiple-choice', 'true-false'])
  type!: 'multiple-choice' | 'true-false';

  @ApiProperty({
    type: [QuizOptionDto],
    maxItems: 4,
    description:
      'Multiple-choice: four choices when hostable. True/False: fixed ordered True/False UUIDs 00000000-0000-4000-8000-000000000001 and 00000000-0000-4000-8000-000000000002 with exact text True and False.',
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
  })
  @IsArray()
  @ArrayMaxSize(4)
  @IsUUID('all', { each: true })
  correctOptionIds!: string[];
}

class MatchingPairDto {
  @IsUUID()
  leftId!: string;

  @IsUUID()
  rightId!: string;
}

class MatchingQuizQuestionDto extends QuizQuestionFieldsDto {
  @IsIn(['matching'])
  type!: 'matching';

  @IsArray()
  @ArrayMaxSize(MAX_MATCHING_PAIRS)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => QuizOptionDto)
  leftItems!: QuizOptionDto[];

  @IsArray()
  @ArrayMaxSize(MAX_MATCHING_PAIRS)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => QuizOptionDto)
  rightItems!: QuizOptionDto[];

  @IsArray()
  @ArrayMaxSize(MAX_MATCHING_PAIRS)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => MatchingPairDto)
  correctPairs!: MatchingPairDto[];
}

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
    type: [QuizQuestionDto],
    maxItems: 20,
    description:
      'Full replacement; array order is question order. Reuse stable client-generated UUIDs on edits.',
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
