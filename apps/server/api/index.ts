import { NestFactory } from '@nestjs/core';
import type { Request, Response } from 'express';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';

let serverPromise: Promise<(req: Request, res: Response) => void> | null = null;

async function getServer() {
  if (!serverPromise) {
    serverPromise = (async () => {
      const app = await NestFactory.create(AppModule);
      configureApp(app);
      await app.init();
      return app.getHttpAdapter().getInstance();
    })();
  }

  return serverPromise;
}

export default async function handler(req: Request, res: Response) {
  const server = await getServer();
  return server(req, res);
}
