import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';

@Injectable()
export class TelegramAuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers.authorization;
    const user = this.authService.getUserFromAuthorizationHeader(authHeader);

    if (!user) {
      throw new UnauthorizedException('Invalid or expired Telegram session');
    }

    request.user = user;
    return true;
  }
}
