import { ArrayMaxSize, IsArray, IsBoolean, IsEnum, IsNumber, IsOptional, IsString, IsUrl, Min, ValidateIf } from 'class-validator';
import { ProjectType } from '../../generated/prisma/enums.js';

export class CreateProjectDto {
  @IsOptional()
  @IsString()
  studentId?: string;

  @IsString()
  title!: string;

  @IsString()
  description!: string;

  @IsOptional()
  @IsUrl()
  repoUrl?: string;

  @IsOptional()
  @IsUrl()
  liveUrl?: string;

  @IsOptional()
  @IsUrl()
  videoUrl?: string;

  // A PDF we host (from POST /uploads/deck); null removes it.
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsUrl()
  deckUrl?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @IsUrl({}, { each: true })
  imageUrls?: string[];

  @IsOptional()
  @IsEnum(ProjectType)
  type?: ProjectType;

  @IsOptional()
  @IsBoolean()
  deployed?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  usersCount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  revenueAmount?: number;


}
