import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { NestFactory } from '@nestjs/core';

import { AppModule } from './app.module';
import { createSwaggerDocument } from './app.setup';
import { AuthModule } from './features/auth/auth.module';
import { SecurityModule } from './features/security/security.module';
import { UsersModule } from './features/users/users.module';

const DOMAIN_MODULES = {
  auth: AuthModule,
  users: UsersModule,
  security: SecurityModule
} as const;

async function exportOpenApi() {
  const app = await NestFactory.create(AppModule, { logger: false });
  const outputDir = path.resolve(process.cwd(), 'openapi');
  mkdirSync(outputDir, { recursive: true });

  for (const file of readdirSync(outputDir)) {
    if (file.endsWith('.json')) {
      rmSync(path.join(outputDir, file));
    }
  }

  for (const [domain, moduleClass] of Object.entries(DOMAIN_MODULES)) {
    const document = createSwaggerDocument(app, { include: [moduleClass] });
    const outputPath = path.join(outputDir, `${domain}.json`);
    writeFileSync(outputPath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
  }

  await app.close();
}

void exportOpenApi();
