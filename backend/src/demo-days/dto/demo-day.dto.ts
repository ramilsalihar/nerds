import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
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
