import {
  ArrayMaxSize,
  IsBoolean,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { DemoDayStatus } from '../../generated/prisma/enums.js';

export class CreateDemoDayDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  title!: string;

  @IsDateString()
  date!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  location?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
}

export class UpdateDemoDayDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsDateString()
  date?: string;

  // Empty string clears the field.
  @IsOptional()
  @IsString()
  @MaxLength(120)
  location?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  maxLikesPerViewer?: number;
}

export class SetDemoDayStatusDto {
  @IsEnum(DemoDayStatus)
  status!: DemoDayStatus;

  // Publish results even though some presenters are missing jury scores.
  @IsOptional()
  @IsBoolean()
  force?: boolean;
}

export class SetCurrentPresenterDto {
  // null clears the stage.
  @ValidateIf((o: SetCurrentPresenterDto) => o.presenterId !== null)
  @IsString()
  presenterId!: string | null;
}

export class AddPresenterDto {
  @IsString()
  projectId!: string;
}

export class UpdatePresenterDto {
  // Empty string clears the override and falls back to the owner's avatar.
  @IsOptional()
  @ValidateIf((o: UpdatePresenterDto) => o.photoUrl !== '')
  @IsUrl()
  photoUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(140)
  pitchNote?: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(6)
  @IsString({ each: true })
  studentIds?: string[];
}

export class ReorderPresentersDto {
  @IsArray()
  @IsString({ each: true })
  presenterIds!: string[];
}

export class JoinDemoDayDto {
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  name!: string;

  @IsString()
  @MaxLength(20)
  code!: string;
}

export class CriterionDto {
  @IsString()
  @MaxLength(60)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string | null;

  @IsInt()
  weight!: number;

  @IsInt()
  maxScore!: number;
}

// The full list, in display order. Range and sum rules live in criteriaProblem().
export class ReplaceCriteriaDto {
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => CriterionDto)
  criteria!: CriterionDto[];
}

export class JudgeDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;
}

export class UpsertScoreDto {
  @IsString()
  presenterId!: string;

  @IsString()
  judgeId!: string;

  @IsString()
  criterionId!: string;

  // null clears the cell.
  @ValidateIf((o: UpsertScoreDto) => o.value !== null)
  @IsNumber()
  value!: number | null;
}
