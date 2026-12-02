import { config as loadDotenv } from 'dotenv';
import { resolve } from 'node:path';
import { z } from 'zod';

// Local: the root .env (spec 12.3). Staging/prod: real environment variables (SE-08).
loadDotenv({ path: resolve(__dirname, '../../../../.env'), quiet: true });
loadDotenv({ path: resolve(process.cwd(), '.env'), quiet: true });

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  S3_ENDPOINT: z.string().default('http://localhost:9000'),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().default('wirky-connect-local'),
  S3_ACCESS_KEY: z.string().default(''),
  S3_SECRET_KEY: z.string().default(''),
  S3_FORCE_PATH_STYLE: z
    .string()
    .default('true')
    .transform((v) => v !== 'false'),
  JWT_ACCESS_SECRET: z.string().min(16),
  JWT_REFRESH_SECRET: z.string().min(16),
  ENCRYPTION_KEY: z
    .string()
    .refine(
      (v) => Buffer.from(v, 'base64').length === 32,
      'ENCRYPTION_KEY must be 32 bytes base64',
    ),
  EMAIL_PROVIDER: z.enum(['smtp', 'brevo', 'postmark']).default('smtp'),
  EMAIL_API_KEY: z.string().default(''),
  EMAIL_FROM: z.string().default('WIRKY Connect <no-reply@wirky.test>'),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().default(1025),
  APP_PUBLIC_URL: z.string().default('http://localhost:8081'),
  ADMIN_PUBLIC_URL: z.string().default('http://localhost:3001'),
  API_PUBLIC_URL: z.string().default('http://localhost:3000'),
  SENTRY_DSN: z.string().default(''),
  LOG_LEVEL: z.string().default('info'),
  DEFAULT_TIMEZONE: z.string().default('Africa/Casablanca'),
  CLAMAV_HOST: z.string().default(''),
  CLAMAV_PORT: z.coerce.number().default(3310),
  /** Section 9: auth requests per minute per IP. Only raise it for automated test environments. */
  AUTH_RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).default(10),
  BULL_BOARD_USER: z.string().default('staff'),
  BULL_BOARD_PASSWORD: z.string().default(''),
  /** Set by tests to disable queues (jobs run inline). */
  QUEUE_INLINE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

export function env(): Env {
  if (!cached) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
      throw new Error(`Invalid environment configuration:\n${issues}`);
    }
    cached = parsed.data;
  }
  return cached;
}

/** Test helper: forget the cached env so tests can override variables. */
export function resetEnvCache(): void {
  cached = undefined;
}
