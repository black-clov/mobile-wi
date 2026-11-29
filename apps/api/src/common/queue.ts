import { Global, Injectable, Logger, Module, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { env } from '../config/env';

export const QUEUE_NAME = 'wirky';

export type JobHandler = (data: Record<string, unknown>) => Promise<unknown>;

/**
 * Job names → handlers. Feature modules register their handlers at start-up;
 * the worker process (src/worker.ts) consumes the BullMQ queue and dispatches here.
 */
@Injectable()
export class JobRegistry {
  private readonly handlers = new Map<string, JobHandler>();

  register(name: string, handler: JobHandler): void {
    this.handlers.set(name, handler);
  }

  async run(name: string, data: Record<string, unknown>): Promise<unknown> {
    const handler = this.handlers.get(name);
    if (!handler) throw new Error(`No handler registered for job "${name}"`);
    return handler(data);
  }

  names(): string[] {
    return [...this.handlers.keys()];
  }
}

export function redisConnection(): IORedis {
  return new IORedis(env().REDIS_URL, { maxRetriesPerRequest: null, lazyConnect: true });
}

@Injectable()
export class QueueService implements OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name);
  private queue?: Queue;

  constructor(private readonly registry: JobRegistry) {}

  getQueue(): Queue {
    if (!this.queue) {
      this.queue = new Queue(QUEUE_NAME, {
        connection: redisConnection(),
        defaultJobOptions: {
          attempts: 5,
          backoff: { type: 'exponential', delay: 10_000 },
          removeOnComplete: { age: 7 * 24 * 3600, count: 5000 },
          removeOnFail: { age: 30 * 24 * 3600 },
        },
      });
    }
    return this.queue;
  }

  /** Enqueues a background job. In tests (QUEUE_INLINE=true) the job runs immediately. */
  async enqueue(
    name: string,
    data: Record<string, unknown>,
    opts: { jobId?: string; delayMs?: number } = {},
  ): Promise<void> {
    if (env().QUEUE_INLINE) {
      await this.registry.run(name, data);
      return;
    }
    await this.getQueue().add(name, data, { jobId: opts.jobId, delay: opts.delayMs });
  }

  async ping(): Promise<boolean> {
    try {
      const client = await this.getQueue().client;
      return (await client.ping()) === 'PONG';
    } catch (err) {
      this.logger.warn(`Redis ping failed: ${(err as Error).message}`);
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue?.close();
  }
}

@Global()
@Module({ providers: [JobRegistry, QueueService], exports: [JobRegistry, QueueService] })
export class QueueModule {}
