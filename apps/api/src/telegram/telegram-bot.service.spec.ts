import { TelegramBotService } from './telegram-bot.service';

describe('TelegramBotService', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    process.env.API_PORT = '3000';
    process.env.API_HOST = '0.0.0.0';
    process.env.DATABASE_URL = 'postgresql://localhost:5432/mover';
    process.env.REDIS_URL = 'redis://localhost:6379';
    process.env.WEB_APP_URL = 'http://localhost:5173';
    process.env.ADMIN_APP_URL = 'http://localhost:5174';
    process.env.JWT_ACCESS_SECRET = 'super-long-jwt-secret-for-testing-123456';
    process.env.LOG_LEVEL = 'info';
    process.env.TELEGRAM_BOT_TOKEN = '123:abc';
    process.env.TELEGRAM_WEBHOOK_SECRET = 'super-secret-webhook-token';
    process.env.TELEGRAM_WEBHOOK_URL = 'https://example.com';
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true }),
    }) as typeof fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    delete process.env.NODE_ENV;
    delete process.env.API_PORT;
    delete process.env.API_HOST;
    delete process.env.DATABASE_URL;
    delete process.env.REDIS_URL;
    delete process.env.WEB_APP_URL;
    delete process.env.ADMIN_APP_URL;
    delete process.env.JWT_ACCESS_SECRET;
    delete process.env.LOG_LEVEL;
    delete process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_WEBHOOK_SECRET;
    delete process.env.TELEGRAM_WEBHOOK_URL;
  });

  it('registers the webhook using the configured url and secret', async () => {
    const service = new TelegramBotService();

    await service.registerWebhook('https://example.com/telegram/webhook');

    expect(global.fetch).toHaveBeenCalledWith(
      'https://api.telegram.org/bot123:abc/setWebhook',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('https://example.com/telegram/webhook'),
      }),
    );
  });

  it('skips webhook registration when Telegram rejects the setup without throwing', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: false,
      json: async () => ({ ok: false, description: 'Bad Request: invalid webhook URL' }),
    });

    const service = new TelegramBotService();

    await expect(service.registerWebhook('https://example.com/telegram/webhook')).resolves.toBe(false);
  });

  it('sends a bot message when chat id and token are present', async () => {
    const service = new TelegramBotService();

    await service.sendMessage('42', 'Hello from tests');

    expect(global.fetch).toHaveBeenCalledWith(
      'https://api.telegram.org/bot123:abc/sendMessage',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('42'),
      }),
    );
  });
});
