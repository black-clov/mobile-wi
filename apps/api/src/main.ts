import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule } from '@nestjs/swagger';
import * as Sentry from '@sentry/node';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { buildOpenApi, configureApp } from './bootstrap';
import { env } from './config/env';
import { mountQueueDashboard } from './queue-dashboard';

async function main() {
  const e = env();
  if (e.SENTRY_DSN)
    Sentry.init({ dsn: e.SENTRY_DSN, release: process.env.RELEASE, environment: e.NODE_ENV });

  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  configureApp(app);
  SwaggerModule.setup('api/docs', app, buildOpenApi(app), { jsonDocumentUrl: 'api/docs-json' });
  mountQueueDashboard(app);
  await app.listen(e.PORT);
  app.get(Logger).log(`API listening on :${e.PORT} (docs at /api/docs)`);
}

void main();
