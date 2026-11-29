import { Controller, Get, HttpException, HttpStatus, Module } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../../common/auth';
import { PrismaService } from '../../common/prisma.service';
import { QueueService } from '../../common/queue';
import { StorageService } from '../../common/storage.service';

@ApiTags('health')
@Public()
@SkipThrottle()
@Controller()
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
    private readonly storage: StorageService,
  ) {}

  /** Liveness: the process answers. */
  @Get('health')
  health() {
    return { status: 'ok', release: process.env.RELEASE ?? 'dev', time: new Date().toISOString() };
  }

  /** Readiness: database, Redis and object storage are reachable. */
  @Get('ready')
  async ready() {
    const [db, redis, storage] = await Promise.all([
      this.prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false),
      this.queue.ping(),
      this.storage.ping(),
    ]);
    const checks = { db, redis, storage };
    if (!db || !redis || !storage)
      throw new HttpException(
        { title: 'Not ready', detail: JSON.stringify(checks) },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    return { status: 'ready', checks };
  }
}

@Module({ controllers: [HealthController] })
export class HealthModule {}
