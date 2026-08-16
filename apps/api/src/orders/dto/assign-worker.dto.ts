import { UserRole } from '@prisma/client';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';

export class AssignWorkerDto {
  @IsUUID()
  workerId!: string;

  @IsOptional()
  @IsEnum(UserRole)
  actorRole?: UserRole;

  @IsOptional()
  @IsUUID()
  actorUserId?: string;
}
