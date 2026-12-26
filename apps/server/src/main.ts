import { NestFactory } from '@nestjs/core';

import { AppModule } from './app.module';
import { configureApp } from './app.setup';

const port = Number(process.env.PORT ?? 8000);

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  const { corsOrigins, swaggerEnabled } = configureApp(app);
  await app.listen(port);
  console.log(`CORS allowed origins: ${corsOrigins.join(', ')}`);
  console.log(`\n  Server running on http://localhost:${port}`);
  if (swaggerEnabled) {
    console.log(`  Swagger docs: http://localhost:${port}/docs`);
  }
  console.log('');
}
bootstrap();
