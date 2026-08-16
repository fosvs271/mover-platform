import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { TelegramAuthGuard } from './telegram-auth.guard';
import { RolesGuard } from './roles.guard';

@Module({
  imports: [PrismaModule],
  providers: [AuthService, TelegramAuthGuard, RolesGuard],
  controllers: [AuthController],
  exports: [AuthService, TelegramAuthGuard, RolesGuard],
})
export class AuthModule {}
