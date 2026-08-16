import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { UserRole, UserStatus } from '@prisma/client';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { loadEnvironment } from '@mover/config';
import { PrismaService } from '../prisma/prisma.service';

export type AuthenticatedUser = {
  id: string;
  telegramId: string | null;
  username: string | null;
  role: UserRole;
  status: UserStatus;
};

export type AuthSession = {
  token: string;
  user: AuthenticatedUser;
  createdAt: Date;
  expiresAt: Date;
};

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class AuthService {
  private readonly sessions = new Map<string, AuthSession>();
  private readonly botToken: string;

  constructor(private readonly prisma: PrismaService) {
    const env = loadEnvironment();
    this.botToken = env.TELEGRAM_BOT_TOKEN ?? '';

    if (!this.botToken) {
      throw new Error('TELEGRAM_BOT_TOKEN is required for Telegram auth');
    }
  }

  private parseTelegramUser(initData: string): Record<string, unknown> {
    if (!initData || typeof initData !== 'string') {
      throw new BadRequestException('Telegram initData is required');
    }

    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    const authDate = Number(params.get('auth_date'));

    if (!hash) {
      throw new UnauthorizedException('Telegram hash is missing');
    }

    if (!authDate || Date.now() / 1000 - authDate > 86400) {
      throw new UnauthorizedException('Telegram auth data is expired');
    }

    const dataCheck = Array.from(params.entries())
      .filter(([key]) => key !== 'hash')
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, value]) => `${key}=${value}`)
      .join('\n');

    const secretKey = createHash('sha256').update(`WebAppData${this.botToken}`).digest();
    const expectedHash = createHmac('sha256', secretKey).update(dataCheck).digest('hex');

    if (expectedHash !== hash) {
      throw new UnauthorizedException('Invalid Telegram signature');
    }

    const userJson = params.get('user');
    if (!userJson) {
      throw new UnauthorizedException('Telegram user payload is missing');
    }

    try {
      const user = JSON.parse(userJson) as Record<string, unknown>;
      if (!user.id || typeof user.id !== 'number') {
        throw new UnauthorizedException('Telegram user is invalid');
      }
      return user;
    } catch {
      throw new UnauthorizedException('Telegram user payload is invalid');
    }
  }

  async authenticate(initData: string): Promise<{ token: string; user: AuthenticatedUser; expiresAt: Date }> {
    const telegramUser = this.parseTelegramUser(initData);
    const telegramId = String(telegramUser.id);

    const user = await this.prisma.user.upsert({
      where: { telegramId },
      update: {
        username: (telegramUser.username as string | undefined) ?? null,
        status: UserStatus.ACTIVE,
      },
      create: {
        telegramId,
        username: (telegramUser.username as string | undefined) ?? null,
        role: UserRole.CLIENT,
        status: UserStatus.ACTIVE,
      },
      include: {
        clientProfile: true,
        workerProfile: true,
      },
    });

    if (!user.clientProfile && user.role === UserRole.CLIENT) {
      await this.prisma.clientProfile.create({
        data: {
          userId: user.id,
          firstName: (telegramUser.first_name as string | undefined) ?? 'Telegram',
          lastName: (telegramUser.last_name as string | undefined) ?? null,
        },
      });
    }

    const sessionToken = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    const sessionUser: AuthenticatedUser = {
      id: user.id,
      telegramId: user.telegramId,
      username: user.username,
      role: user.role,
      status: user.status,
    };

    this.sessions.set(sessionToken, {
      token: sessionToken,
      user: sessionUser,
      createdAt: new Date(),
      expiresAt,
    });

    return { token: sessionToken, user: sessionUser, expiresAt };
  }

  getSession(token: string): AuthenticatedUser | null {
    const session = this.sessions.get(token);
    if (!session) {
      return null;
    }

    if (session.expiresAt.getTime() <= Date.now()) {
      this.sessions.delete(token);
      return null;
    }

    return session.user;
  }

  destroySession(token: string): void {
    this.sessions.delete(token);
  }

  getUserFromAuthorizationHeader(authorizationHeader?: string): AuthenticatedUser | null {
    if (!authorizationHeader) {
      return null;
    }

    const match = authorizationHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return null;
    }

    const token = match[1];
    if (!token) {
      return null;
    }

    return this.getSession(token);
  }
}
