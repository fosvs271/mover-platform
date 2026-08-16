import { Module } from '@nestjs/common';
import { HealthModule } from './health/health.module';
import { OrdersModule } from './orders/orders.module';
import { WorkersModule } from './workers/workers.module';

@Module({ imports: [HealthModule, OrdersModule, WorkersModule] })
export class AppModule {}
