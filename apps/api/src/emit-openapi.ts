/**
 * Writes the OpenAPI document (the API contract, section 9) to packages/api-client/openapi.json
 * without connecting to the database or Redis (Prisma and BullMQ connect lazily).
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AppModule } from './app.module';
import { buildOpenApi, configureApp } from './bootstrap';

async function main() {
  const app = await NestFactory.create(AppModule, { logger: ['error'] });
  configureApp(app);
  const doc = buildOpenApi(app);
  const out = resolve(__dirname, '../../../packages/api-client/openapi.json');
  writeFileSync(out, JSON.stringify(doc, null, 2) + '\n');
  await app.close();
  console.warn(`OpenAPI written to ${out} (${Object.keys(doc.paths).length} paths)`);
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
