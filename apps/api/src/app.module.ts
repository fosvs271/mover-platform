import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { HealthModule } from './health/health.module';
import { NotificationModule } from './notifications/notification.module';
import { OrdersModule } from './orders/orders.module';
import { TelegramBotModule } from './telegram/telegram-bot.module';
import { WorkersModule } from './workers/workers.module';

@Module({
  imports: [AuthModule, HealthModule, NotificationModule, OrdersModule, TelegramBotModule, WorkersModule],
})
export class AppModule {}
