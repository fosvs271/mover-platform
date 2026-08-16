import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { TelegramBotController } from './telegram-bot.controller';
import { TelegramBotService } from './telegram-bot.service';

@Module({
  imports: [PrismaModule],
  providers: [TelegramBotService],
  controllers: [TelegramBotController],
  exports: [TelegramBotService],
})
export class TelegramBotModule {}
