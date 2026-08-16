import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { loadEnvironment } from '@mover/config';

export type TelegramInlineKeyboard = {
  inline_keyboard: Array<Array<{ text: string; url?: string; callback_data?: string }>>;
};

@Injectable()
export class TelegramBotService implements OnModuleInit {
  private readonly logger = new Logger(TelegramBotService.name);
  private readonly token: string;
  private readonly baseUrl: string;
  private readonly webhookSecret: string;

  constructor() {
    const env = loadEnvironment();
    this.token = env.TELEGRAM_BOT_TOKEN ?? '';
    this.webhookSecret = env.TELEGRAM_WEBHOOK_SECRET ?? '';
    this.baseUrl = `https://api.telegram.org/bot${this.token}`;
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.registerWebhook();
    } catch (error) {
      this.logger.warn(`Telegram webhook registration skipped during startup: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  getWebhookUrl(): string | undefined {
    const configuredUrl =
      process.env.TELEGRAM_WEBHOOK_URL ??
      process.env.API_PUBLIC_URL ??
      process.env.APP_BASE_URL ??
      process.env.WEB_APP_URL ??
      'http://localhost:3000';

    if (!configuredUrl) {
      return undefined;
    }

    return `${configuredUrl.replace(/\/+$/, '')}/telegram/webhook`;
  }

  async registerWebhook(webhookUrl: string = this.getWebhookUrl() ?? ''): Promise<boolean> {
    if (!this.token || !webhookUrl || !this.webhookSecret) {
      this.logger.warn(
        `Skipping Telegram webhook registration because bot token, webhook URL or secret is missing`,
      );
      return false;
    }

    const response = await fetch(`${this.baseUrl}/setWebhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: webhookUrl,
        secret_token: this.webhookSecret,
        drop_pending_updates: true,
      }),
    });

    const content = await response.json().catch(() => null);
    if (!response.ok || !content?.ok) {
      const description = content?.description ?? 'Telegram webhook registration failed';
      this.logger.warn(`Telegram webhook registration skipped at ${webhookUrl}: ${description}`);
      return false;
    }

    this.logger.log(`Telegram webhook registered successfully: ${webhookUrl}`);
    return true;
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
        await this.sendMessage(
          chatId,
          'Добро пожаловать в Mover Platform.\nИспользуйте Mini App для создания заказов и работы с задачами.',
        );
      }
    }

    return { ok: true };
  }
}
