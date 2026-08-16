import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { ReviewStatus, UserRole } from '@prisma/client';

export class UpdateReviewStatusDto {
  @IsEnum(ReviewStatus)
  status!: ReviewStatus;

  @IsOptional()
  @IsEnum(UserRole)
  actorRole?: UserRole;

  @IsOptional()
  @IsUUID()
  actorUserId?: string;
}
