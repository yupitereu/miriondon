import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

type CorsCallback = (error: Error | null, allow?: boolean) => void;

export const getAllowedCorsOrigins = (): string[] =>
  (process.env.CORS_ALLOW_ORIGINS ?? 'https://miriondon.vercel.app')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

export const configureApp = (app: INestApplication): { corsOrigins: string[]; swaggerEnabled: boolean } => {
  const corsOrigins = getAllowedCorsOrigins();
  const corsOriginSet = new Set(corsOrigins);

  app.enableCors({
    origin: (origin: string | undefined, callback: CorsCallback) => {
      if (!origin || corsOriginSet.has(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
    optionsSuccessStatus: 200
  });

  const swaggerEnabled = process.env.VERCEL_ENV !== 'production' && (process.env.NODE_ENV !== 'production' || process.env.VERCEL_ENV === 'preview' || process.env.ENABLE_SWAGGER === 'true');
  if (swaggerEnabled) {
    const config = new DocumentBuilder().setTitle('미리온돈 API').setDescription('미리온돈 서비스 백엔드 OpenAPI 명세').setVersion('1.0.0').addCookieAuth('session').build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('docs', app, document, {
      customSiteTitle: '미리온돈 API 명세',
      swaggerOptions: {
        withCredentials: true,
        persistAuthorization: true
      }
    });
  }

  return { corsOrigins, swaggerEnabled };
};
