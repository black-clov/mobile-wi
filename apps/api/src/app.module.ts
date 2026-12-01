import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';
import { AnalyticsModule } from './common/analytics.service';
import { AuditInterceptor, AuditModule } from './common/audit';
import { AuthGuard } from './common/auth';
import { ClockModule } from './common/clock';
import { MailModule } from './common/mail.service';
import { PrismaModule } from './common/prisma.service';
import { ProblemDetailsFilter } from './common/problem.filter';
import { QueueModule } from './common/queue';
import { StorageModule } from './common/storage.service';
import { env } from './config/env';
import { AdminModule } from './modules/admin/admin.module';
import { AuthModule } from './modules/auth/auth.controller';
import { CommunityModule } from './modules/community/community.module';
import { RequestsModule } from './modules/requests/requests.module';
import { EventsModule } from './modules/events/events.module';
import { TombolaModule } from './modules/tombola/tombola.module';
import { ClubsModule } from './modules/clubs/clubs.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { HealthModule } from './modules/health/health.module';
import { MeModule } from './modules/me/me.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { TimesheetsModule } from './modules/timesheets/timesheets.module';

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        level: env().LOG_LEVEL,
        // NF-10: structured JSON logs with a request ID.
        genReqId: (req, res) => {
          const id = (req.headers['x-request-id'] as string | undefined) ?? randomUUID();
          res.setHeader('X-Request-Id', id);
          (req as unknown as { requestId: string }).requestId = id;
          return id;
        },
        redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
        transport:
          env().NODE_ENV === 'development'
            ? { target: 'pino-pretty', options: { singleLine: true } }
            : undefined,
        autoLogging: { ignore: (req) => req.url === '/health' },
      },
    }),
    JwtModule.register({ global: true }),
    // Section 9: 300 requests/min per user elsewhere (auth routes override to 10/min per IP).
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'default', ttl: 60_000, limit: 300 }],
      // Integration tests log in many times from one IP; limits are tested separately.
      skipIf: () => env().NODE_ENV === 'test',
      getTracker: (req: Record<string, unknown>) => {
        const user = req.user as { userId?: string } | undefined;
        return user?.userId ?? (req.ip as string) ?? 'anon';
      },
    }),
    PrismaModule,
    ClockModule,
    QueueModule,
    MailModule,
    StorageModule,
    AuditModule,
    AnalyticsModule,
    NotificationsModule,
    AuthModule,
    MeModule,
    TimesheetsModule,
    DocumentsModule,
    AdminModule,
    CommunityModule,
    RequestsModule,
    EventsModule,
    TombolaModule,
    ClubsModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
    { provide: APP_FILTER, useClass: ProblemDetailsFilter },
  ],
})
export class AppModule {}
