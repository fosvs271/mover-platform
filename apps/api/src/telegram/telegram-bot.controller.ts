import { Body, Controller, Headers, Post, UnauthorizedException } from '@nestjs/common';
import { loadEnvironment } from '@mover/config';
import { TelegramBotService } from './telegram-bot.service';

@Controller('telegram')
export class TelegramBotController {
  constructor(private readonly telegramBotService: TelegramBotService) {}

  @Post('webhook')
  async webhook(
    @Body() body: Record<string, unknown>,
    @Headers('x-telegram-bot-api-secret-token') secretHeader?: string,
  ) {
    const env = loadEnvironment();
    const expectedSecret = env.TELEGRAM_WEBHOOK_SECRET;

    if (!expectedSecret) {
      throw new UnauthorizedException('Telegram webhook secret is not configured');
    }

    if (!secretHeader || secretHeader !== expectedSecret) {
      throw new UnauthorizedException('Invalid Telegram webhook secret');
    }

    return this.telegramBotService.handleUpdate(body);
  }
}
