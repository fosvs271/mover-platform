import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { TelegramBotModule } from '../telegram/telegram-bot.module';
import { NotificationService } from './notification.service';

@Module({
  imports: [PrismaModule, TelegramBotModule],
  providers: [NotificationService],
  exports: [NotificationService],
})
export class NotificationModule {}
