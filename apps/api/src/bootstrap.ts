import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { env } from './config/env';

/** Shared HTTP set-up for the server, tests and the OpenAPI emitter. */
export function configureApp(app: INestApplication): void {
  const e = env();
  const express = app.getHttpAdapter().getInstance() as { set: (k: string, v: unknown) => void };
  express.set('trust proxy', 1);
  app.setGlobalPrefix('api/v1', { exclude: ['health', 'ready'] });
  app.use(cookieParser());
  // SE-01 / SE-09: security headers (HSTS in production, frame-ancestors none, nosniff).
  app.use(
    helmet({
      // The API serves JSON plus two staff pages (Swagger UI, queue dashboard) that need same-origin assets.
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          imgSrc: ["'self'", 'data:'],
          styleSrc: ["'self'", "'unsafe-inline'"],
          frameAncestors: ["'none'"],
        },
      },
      hsts: e.NODE_ENV === 'production' ? { maxAge: 31536000, includeSubDomains: true } : false,
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  );
  app.enableCors({
    origin: [e.APP_PUBLIC_URL, e.ADMIN_PUBLIC_URL],
    credentials: true,
    allowedHeaders: [
      'Authorization',
      'Content-Type',
      'X-Client',
      'X-Locale',
      'Idempotency-Key',
      'X-Request-Id',
      'Accept-Language',
    ],
    exposedHeaders: ['X-Request-Id', 'Content-Disposition'],
  });
  app.enableShutdownHooks();
}

export function buildOpenApi(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('WIRKY Connect API')
    .setDescription(
      'Release 1. Errors are RFC 9457 problem details. Pagination is cursor-based: ?cursor=&limit= → {data, nextCursor}.',
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .addServer('/')
    .build();
  return SwaggerModule.createDocument(app, config, {
    operationIdFactory: (controllerKey, methodKey) =>
      `${controllerKey.replace(/Controller$/, '')}_${methodKey}`,
  });
}
