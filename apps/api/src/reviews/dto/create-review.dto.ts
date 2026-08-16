import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { UserRole } from '@prisma/client';

export class CreateReviewDto {
  @IsUUID()
  orderId!: string;

  @IsUUID()
  assignmentId!: string;

  @IsUUID()
  clientId!: string;

  @IsUUID()
  workerId!: string;

  @IsInt()
  @Min(1)
  @Max(5)
  @Type(() => Number)
  rating!: number;

  @IsOptional()
  @IsString()
  comment?: string;

  @IsOptional()
  @IsEnum(UserRole)
  actorRole?: UserRole;

  @IsOptional()
  @IsUUID()
  actorUserId?: string;
}
