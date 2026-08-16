import { Body, Controller, Get, Post, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { AuthService, AuthenticatedUser } from './auth.service';
import { CurrentUser } from './current-user.decorator';
import { TelegramAuthGuard } from './telegram-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('telegram/validate')
  async validateTelegram(@Body() body: { initData?: string }) {
    if (!body?.initData) {
      throw new UnauthorizedException('Telegram initData is required');
    }

    return this.authService.authenticate(body.initData);
  }

  @Get('me')
  @UseGuards(TelegramAuthGuard)
  me(@CurrentUser() user: AuthenticatedUser) {
    return user;
  }

  @Post('logout')
  @UseGuards(TelegramAuthGuard)
  logout(@Req() request: Request) {
    const authHeader = request.headers.authorization;
    if (!authHeader) {
      throw new UnauthorizedException('Missing auth token');
    }

    const token = authHeader.replace(/^Bearer\s+/i, '');
    this.authService.destroySession(token);
    return { success: true };
  }
}
