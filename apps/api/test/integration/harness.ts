/**
 * Integration test harness: real PostgreSQL (Testcontainers, or TEST_DATABASE_URL when Docker is not
 * available), migrations + seed data, and the full Nest app with queue and storage replaced by fakes.
 */
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { execSync } from 'node:child_process';
import { resolve } from 'node:path';
import { authenticator } from 'otplib';
import request from 'supertest';
import { resetEnvCache } from '../../src/config/env';

export const SEED_PASSWORD = 'Wirky!2026demo';
export const SEED_TOTP_SECRET = 'JBSWY3DPEHPK3PXP';
const API_DIR = resolve(__dirname, '../..');

export interface RecordedJob {
  name: string;
  data: Record<string, unknown>;
}

export interface Harness {
  app: INestApplication;
  http: () => ReturnType<typeof request>;
  jobs: RecordedJob[];
  objects: Map<string, Buffer>;
  runJob: (name: string, data?: Record<string, unknown>) => Promise<unknown>;
  login: (email: string) => Promise<string>;
  close: () => Promise<void>;
  get: <T>(token: { new (...args: never[]): T } | string) => T;
}

let cleanup: (() => Promise<void>) | undefined;

/**
 * Every test file gets a brand-new database, so tests never touch existing data:
 * a fresh Testcontainers PostgreSQL, or a uniquely named database on TEST_DATABASE_URL's server.
 */
async function databaseUrl(): Promise<string> {
  const base = process.env.TEST_DATABASE_URL;
  if (base) {
    const { PrismaClient } = await import('@prisma/client');
    const name = `wirky_it_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
    const admin = new PrismaClient({ datasources: { db: { url: base } } });
    await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
    const url = new URL(base);
    url.pathname = `/${name}`;
    cleanup = async () => {
      await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
      await admin.$disconnect();
    };
    return url.toString();
  }
  const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
  const container = await new PostgreSqlContainer('postgres:16-alpine').start();
  cleanup = async () => void (await container.stop());
  return container.getConnectionUri();
}

export async function createHarness(): Promise<Harness> {
  const url = await databaseUrl();
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: url,
    QUEUE_INLINE: 'true',
    JWT_ACCESS_SECRET: 'test-access-secret-0123456789',
    JWT_REFRESH_SECRET: 'test-refresh-secret-0123456789',
    ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
    BULL_BOARD_PASSWORD: '',
    LOG_LEVEL: 'silent',
    S3_ENDPOINT: 'http://127.0.0.1:1', // never reached: storage is faked
  });
  resetEnvCache();
  const env = { ...process.env };
  execSync('pnpm exec prisma migrate deploy', { cwd: API_DIR, env, stdio: 'pipe' });
  execSync('pnpm exec tsx prisma/seed.ts', { cwd: API_DIR, env, stdio: 'pipe' });

  const { AppModule } = await import('../../src/app.module');
  const { configureApp } = await import('../../src/bootstrap');
  const { QueueService, JobRegistry } = await import('../../src/common/queue');
  const { StorageService, sniffMime } = await import('../../src/common/storage.service');
  void sniffMime;

  const jobs: RecordedJob[] = [];
  const objects = new Map<string, Buffer>();
  const fakeQueue = {
    enqueue: async (name: string, data: Record<string, unknown>) => void jobs.push({ name, data }),
    ping: async () => true,
    getQueue: () => {
      throw new Error('No real queue in tests');
    },
    onModuleDestroy: async () => undefined,
  };
  const fakeStorage = {
    presignPut: async (key: string) => `memory://${key}`,
    presignGet: async (key: string) => `memory://${key}`,
    head: async (key: string) => (objects.has(key) ? { size: objects.get(key)!.length } : null),
    getBuffer: async (key: string) => objects.get(key) ?? Buffer.alloc(0),
    put: async (key: string, body: Buffer) => void objects.set(key, body),
    ping: async () => true,
  };

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(QueueService)
    .useValue(fakeQueue)
    .overrideProvider(StorageService)
    .useValue(fakeStorage)
    .compile();
  const app = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  await app.init();
  const server = app.getHttpServer();
  const http = () => request(server);
  const registry = app.get(JobRegistry);

  async function login(email: string): Promise<string> {
    const res = await http().post('/api/v1/auth/login').send({ email, password: SEED_PASSWORD });
    if (res.body.status === 'ok') return res.body.accessToken as string;
    if (res.body.status === '2fa_required') {
      const v = await http()
        .post('/api/v1/auth/2fa/verify')
        .send({
          challengeToken: res.body.challengeToken,
          code: authenticator.generate(SEED_TOTP_SECRET),
        });
      if (v.body.status !== 'ok')
        throw new Error(`2FA failed for ${email}: ${JSON.stringify(v.body)}`);
      return v.body.accessToken as string;
    }
    throw new Error(`Login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  }

  return {
    app,
    http,
    jobs,
    objects,
    runJob: (name, data = {}) => registry.run(name, data),
    login,
    get: (token) => app.get(token as never),
    close: async () => {
      await app.close();
      await cleanup?.();
    },
  };
}

/** Extracts the approval token from the last approval-request email sent to `to`. */
export function lastApprovalToken(jobs: RecordedJob[], to?: string): string {
  const job = [...jobs]
    .reverse()
    .find(
      (j) =>
        j.name === 'email.send' &&
        j.data.template === 'approvalRequest' &&
        (!to || j.data.to === to),
    );
  if (!job) throw new Error('No approval email recorded');
  const url = (job.data.vars as { approveUrl: string }).approveUrl;
  return decodeURIComponent(url.split('/approve/')[1]!.split('?')[0]!);
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/**
 * Creates a current collaborator of another entity, with the seed password. V1 demo data is Morocco-only
 * (ACTIVE_ENTITIES), so tests that check entity scoping make their own Portuguese colleague.
 */
export async function createColleague(
  h: Harness,
  email: string,
  opts: { firstName?: string; lastName?: string; entity?: 'WIRKY_MA' | 'WIRKY_PT' } = {},
): Promise<{ personId: string; token: string }> {
  const { PrismaService } = await import('../../src/common/prisma.service');
  const prisma = h.get(PrismaService);
  const model = await prisma.user.findUniqueOrThrow({
    where: { email: 'salma.benali@wirky.test' },
  });
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: model.passwordHash,
      locale: 'fr',
      privacyAcceptedVersion: (
        await prisma.user.findUniqueOrThrow({ where: { email: 'omar.chraibi@wirky.test' } })
      ).privacyAcceptedVersion,
      roles: { create: { role: 'collaborator' } },
    },
  });
  const person = await prisma.person.create({
    data: {
      userId: user.id,
      firstName: opts.firstName ?? 'Ana',
      lastName: opts.lastName ?? 'Costa',
      status: 'active',
      entity: opts.entity ?? 'WIRKY_PT',
    },
  });
  return { personId: person.id, token: await h.login(email) };
}
