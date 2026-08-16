import { Injectable, Logger } from '@nestjs/common';
import { loadEnvironment } from '@mover/config';

export type TelegramInlineKeyboard = {
  inline_keyboard: Array<Array<{ text: string; url?: string; callback_data?: string }>>;
};

@Injectable()
export class TelegramBotService {
  private readonly logger = new Logger(TelegramBotService.name);
  private readonly token: string;
  private readonly baseUrl: string;

  constructor() {
    const env = loadEnvironment();
    this.token = env.TELEGRAM_BOT_TOKEN ?? '';
    this.baseUrl = `https://api.telegram.org/bot${this.token}`;
  }

  async sendMessage(chatId: string, text: string, replyMarkup?: TelegramInlineKeyboard): Promise<boolean> {
    if (!chatId || !this.token) {
      this.logger.warn(`Skipping Telegram message because chatId=${chatId ?? 'missing'} or token is missing`);
      return false;
    }

    const payload: Record<string, unknown> = {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    };

    if (replyMarkup) {
      payload.reply_markup = replyMarkup;
    }

    const response = await fetch(this.baseUrl + '/sendMessage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const content = await response.json().catch(() => null);
    if (!response.ok || !content?.ok) {
      const description = content?.description ?? 'Telegram API error';
      this.logger.error(`Telegram message failed for chat ${chatId}: ${description}`);
      throw new Error(description);
    }

    return true;
  }

  async handleUpdate(update: Record<string, unknown>): Promise<{ ok: true }> {
    const message = update.message as Record<string, unknown> | undefined;
    const text = typeof message?.text === 'string' ? message.text.trim() : undefined;

    if (!text) {
      return { ok: true };
    }

    if (text === '/start' || text.startsWith('/start')) {
      const chatId = String((message?.chat as Record<string, unknown>)?.id ?? '');
      if (chatId) {
        await this.sendMessage(chatId, 'Добро пожаловать в Mover Platform.\nИспользуйте Mini App для создания заказов и работы с задачами.');
      }
    }

    return { ok: true };
  }
}
