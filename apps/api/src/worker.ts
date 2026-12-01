import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import * as Sentry from '@sentry/node';
import { Worker } from 'bullmq';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { JobRegistry, QUEUE_NAME, QueueService, redisConnection } from './common/queue';
import { env } from './config/env';

/** Recurring jobs (BullMQ job schedulers). Every handler is idempotent, so frequent runs are safe. */
const SCHEDULES: { name: string; every: number }[] = [
  { name: 'timesheets.create-periods', every: 60 * 60_000 }, // TS-01
  { name: 'timesheets.reminders', every: 15 * 60_000 }, // TS-09
  { name: 'timesheets.escalations', every: 60 * 60_000 }, // TS-08
  { name: 'documents.expiry-reminders', every: 6 * 60 * 60_000 }, // DO-05
  { name: 'people.activate-new-hires', every: 60 * 60_000 }, // ADR 0011: new hire → active after day one
];

/** The `worker` process: same code as the API, consumes the queue and runs schedules (section 12.1). */
async function main() {
  const e = env();
  if (e.SENTRY_DSN)
    Sentry.init({ dsn: e.SENTRY_DSN, release: process.env.RELEASE, environment: e.NODE_ENV });
  const app = await NestFactory.createApplicationContext(AppModule, { bufferLogs: true });
  const logger = app.get(Logger);
  app.useLogger(logger);
  await app.init();

  const registry = app.get(JobRegistry);
  const queue = app.get(QueueService).getQueue();
  for (const s of SCHEDULES) {
    await queue.upsertJobScheduler(
      `schedule:${s.name}`,
      { every: s.every },
      { name: s.name, data: {} },
    );
  }

  const worker = new Worker(
    QUEUE_NAME,
    async (job) => {
      const started = Date.now();
      const result = await registry.run(job.name, job.data as Record<string, unknown>);
      logger.log({ job: job.name, id: job.id, ms: Date.now() - started, result }, 'job done');
      return result;
    },
    { connection: redisConnection(), concurrency: 5 },
  );
  // NF-10: failed jobs are reported (Sentry alert rules notify on these).
  worker.on('failed', (job, err) => {
    logger.error(
      { job: job?.name, id: job?.id, attempts: job?.attemptsMade, err: err.message },
      'job failed',
    );
    Sentry.captureException(err, { tags: { job: job?.name ?? 'unknown' } });
  });
  logger.log(`Worker started: ${registry.names().length} job types, ${SCHEDULES.length} schedules`);

  const shutdown = async () => {
    await worker.close();
    await app.close();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

void main();
