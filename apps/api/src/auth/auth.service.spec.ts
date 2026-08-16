import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { UserRole, UserStatus } from '@prisma/client';
import { createHash, createHmac } from 'node:crypto';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  const botToken = '123:abcdef';

  function createTelegramInitData(user: Record<string, unknown>, authDate: number, hashOverride?: string) {
    const secret = createHash('sha256').update(`WebAppData${botToken}`).digest();
    const params = new URLSearchParams();
    params.set('auth_date', String(authDate));
    params.set('user', JSON.stringify(user));

    const dataCheck = Array.from(params.entries())
      .filter(([key]) => key !== 'hash')
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, value]) => `${key}=${value}`)
      .join('\n');

    const hash = hashOverride ?? createHmac('sha256', secret).update(dataCheck).digest('hex');
    params.set('hash', hash);
    return params.toString();
  }

  let prismaMock: any;
  let service: AuthService;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = 'postgresql://localhost:5432/mover';
    process.env.REDIS_URL = 'redis://localhost:6379';
    process.env.WEB_APP_URL = 'http://localhost:5173';
    process.env.ADMIN_APP_URL = 'http://localhost:5174';
    process.env.TELEGRAM_BOT_TOKEN = botToken;
    process.env.TELEGRAM_WEBHOOK_SECRET = 'webhook-secret-12345';
    process.env.JWT_ACCESS_SECRET = 'super-long-jwt-secret-for-testing-123456';
    process.env.LOG_LEVEL = 'info';
    process.env.API_PORT = '3000';
    process.env.API_HOST = '0.0.0.0';

    prismaMock = {
      user: {
        upsert: jest.fn(),
      },
      clientProfile: {
        create: jest.fn(),
      },
    };

    service = new AuthService(prismaMock);
  });

  it('accepts valid Telegram initData and creates a session', async () => {
    prismaMock.user.upsert.mockResolvedValue({
      id: 'user-1',
      telegramId: '42',
      username: 'alice',
      role: UserRole.CLIENT,
      status: UserStatus.ACTIVE,
      clientProfile: null,
      workerProfile: null,
    });

    const initData = createTelegramInitData({ id: 42, username: 'alice', first_name: 'Alice' }, Math.floor(Date.now() / 1000));
    const result = await service.authenticate(initData);

    expect(result.user.role).toBe(UserRole.CLIENT);
    expect(service.getSession(result.token)?.telegramId).toBe('42');
    expect(prismaMock.user.upsert).toHaveBeenCalled();
  });

  it('rejects invalid Telegram hashes', async () => {
    const initData = createTelegramInitData({ id: 42 }, Math.floor(Date.now() / 1000), 'invalid-hash');

    await expect(service.authenticate(initData)).rejects.toThrow(UnauthorizedException);
  });

  it('rejects expired Telegram auth data', async () => {
    const initData = createTelegramInitData({ id: 42 }, Math.floor(Date.now() / 1000) - 90000);

    await expect(service.authenticate(initData)).rejects.toThrow(UnauthorizedException);
  });

  it('creates a client profile for a new Telegram user', async () => {
    prismaMock.user.upsert.mockResolvedValue({
      id: 'user-1',
      telegramId: '42',
      username: 'alice',
      role: UserRole.CLIENT,
      status: UserStatus.ACTIVE,
      clientProfile: null,
      workerProfile: null,
    });
    prismaMock.clientProfile.create.mockResolvedValue({ id: 'profile-1' });

    const initData = createTelegramInitData({ id: 42, username: 'alice', first_name: 'Alice', last_name: 'Smith' }, Math.floor(Date.now() / 1000));
    await service.authenticate(initData);

    expect(prismaMock.clientProfile.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'user-1',
          firstName: 'Alice',
          lastName: 'Smith',
        }),
      }),
    );
  });

  it('reuses the same user across repeated auth attempts', async () => {
    prismaMock.user.upsert.mockResolvedValue({
      id: 'user-1',
      telegramId: '42',
      username: 'alice',
      role: UserRole.CLIENT,
      status: UserStatus.ACTIVE,
      clientProfile: null,
      workerProfile: null,
    });

    const initData = createTelegramInitData({ id: 42, username: 'alice' }, Math.floor(Date.now() / 1000));
    const first = await service.authenticate(initData);
    const second = await service.authenticate(initData);

    expect(first.user.id).toBe(second.user.id);
    expect(prismaMock.user.upsert).toHaveBeenCalledTimes(2);
  });

  it('requires Telegram initData payload to be present', async () => {
    await expect(service.authenticate('')).rejects.toThrow(BadRequestException);
  });
});
