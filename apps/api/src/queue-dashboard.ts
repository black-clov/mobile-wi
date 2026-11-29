import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import type { INestApplication } from '@nestjs/common';
import basicAuth from 'express-basic-auth';
import { QueueService } from './common/queue';
import { env } from './config/env';

/** NF-10: job dashboard at /admin/queues, staff only (HTTP basic auth from the secret store). */
export function mountQueueDashboard(app: INestApplication): void {
  const e = env();
  if (!e.BULL_BOARD_PASSWORD) return;
  const serverAdapter = new ExpressAdapter();
  serverAdapter.setBasePath('/admin/queues');
  createBullBoard({ queues: [new BullMQAdapter(app.get(QueueService).getQueue())], serverAdapter });
  app.use(
    '/admin/queues',
    basicAuth({ users: { [e.BULL_BOARD_USER]: e.BULL_BOARD_PASSWORD }, challenge: true }),
    serverAdapter.getRouter(),
  );
}
