import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { HealthModule } from './health/health.module';
import { OrdersModule } from './orders/orders.module';
import { WorkersModule } from './workers/workers.module';

@Module({ imports: [AuthModule, HealthModule, OrdersModule, WorkersModule] })
export class AppModule {}
