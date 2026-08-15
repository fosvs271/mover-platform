import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { loadEnvironment } from '@mover/config';
import { createLogger } from '@mover/logger';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/http-exception.filter';

async function bootstrap(): Promise<void> {
  const env = loadEnvironment();
  const logger = createLogger(env.LOG_LEVEL);
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.enableCors({ origin: [env.WEB_APP_URL, env.ADMIN_APP_URL], credentials: true });
  app.useGlobalPipes(
    new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  await app.listen(env.API_PORT, env.API_HOST);
  logger.info({ port: env.API_PORT }, 'API started');
}

void bootstrap();
