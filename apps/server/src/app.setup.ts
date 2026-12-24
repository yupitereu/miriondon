import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type SwaggerDocumentOptions } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';

import { runWithVercelOidcToken } from './infra/crypto/vercel-oidc-context';

type CorsCallback = (error: Error | null, allow?: boolean) => void;

const API_FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" fill="none">
  <rect width="48" height="48" rx="12" fill="#19364A" />
  <rect x="8.5" y="10" width="18.5" height="28" rx="4.5" transform="rotate(-10 17.75 24)" fill="#F8FAFC" />
  <rect x="12.5" y="17" width="8" height="3.2" rx="1.6" transform="rotate(-10 16.5 18.6)" fill="#19364A" />
  <path d="M30 16H35M30 24H35M30 32H35" stroke="#5EEAD4" stroke-width="2.8" stroke-linecap="round" />
  <circle cx="38" cy="16" r="2.5" fill="#5EEAD4" />
  <circle cx="38" cy="24" r="2.5" fill="#5EEAD4" />
  <circle cx="38" cy="32" r="2.5" fill="#5EEAD4" />
</svg>`;
const API_FAVICON_URL = `data:image/svg+xml,${encodeURIComponent(API_FAVICON_SVG)}`;

export const getAllowedCorsOrigins = (): string[] =>
  (process.env.CORS_ALLOW_ORIGINS ?? 'https://miriondon.com')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

export const createSwaggerDocument = (app: INestApplication, options?: SwaggerDocumentOptions) => {
  const config = new DocumentBuilder().setTitle('미리온돈 API').setDescription('미리온돈 서비스 백엔드 OpenAPI 명세').setVersion('1.0.0').addCookieAuth('session').build();
  return SwaggerModule.createDocument(app, config, options);
};

export const configureApp = (app: INestApplication): { corsOrigins: string[]; swaggerEnabled: boolean } => {
  const corsOrigins = getAllowedCorsOrigins();
  const corsOriginSet = new Set(corsOrigins);
  const swaggerEnabled = process.env.VERCEL_ENV !== 'production' && (process.env.NODE_ENV !== 'production' || process.env.VERCEL_ENV === 'preview' || process.env.ENABLE_SWAGGER === 'true');
  app.use((req: Request, _res: Response, next: NextFunction) => {
    const token = req.headers['x-vercel-oidc-token'];
    runWithVercelOidcToken(typeof token === 'string' ? token : undefined, next);
  });
  app.use(
    helmet({
      contentSecurityPolicy: false,
      xFrameOptions: { action: 'deny' },
      strictTransportSecurity: process.env.NODE_ENV === 'production' ? { maxAge: 31536000, includeSubDomains: false } : false
    })
  );
  const apiCsp = helmet.contentSecurityPolicy({
    useDefaults: false,
    directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"], formAction: ["'none'"] }
  });
  const swaggerCsp = helmet.contentSecurityPolicy({
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:'],
      objectSrc: ["'none'"],
      baseUri: ["'none'"],
      frameAncestors: ["'none'"]
    }
  });
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Permissions-Policy', 'browsing-topics=(), camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    const middleware = swaggerEnabled && (req.path === '/docs' || req.path.startsWith('/docs/')) ? swaggerCsp : apiCsp;
    middleware(req, res, next);
  });

  app.enableCors({
    origin: (origin: string | undefined, callback: CorsCallback) => {
      if (!origin || corsOriginSet.has(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Demo-Session', 'X-Demo-Key'],
    optionsSuccessStatus: 200
  });

  if (swaggerEnabled) {
    const document = createSwaggerDocument(app);
    SwaggerModule.setup('docs', app, document, {
      customSiteTitle: '미리온돈 API 명세',
      customfavIcon: API_FAVICON_URL,
      swaggerOptions: {
        withCredentials: true,
        persistAuthorization: true
      }
    });
  }

  return { corsOrigins, swaggerEnabled };
};
