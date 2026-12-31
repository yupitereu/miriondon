import { NextResponse, type NextRequest } from 'next/server';

const apiUrl = new URL(process.env.NEXT_PUBLIC_API_SERVER_URL ?? 'http://localhost:8000');
if (!['http:', 'https:'].includes(apiUrl.protocol)) throw new Error('NEXT_PUBLIC_API_SERVER_URL must use HTTP or HTTPS');
const apiOrigin = apiUrl.origin;
const isDevelopment = process.env.NODE_ENV === 'development';

export const proxy = (request: NextRequest) => {
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64');
  const scriptSrc = isDevelopment
    ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
    : `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`;
  const policy = [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' https://*.storage.supabase.co blob: data:",
    "font-src 'self'",
    `connect-src 'self' ${apiOrigin}${isDevelopment ? ' ws: wss:' : ''}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'"
  ].join('; ');
  const headers = new Headers(request.headers);
  headers.set('x-nonce', nonce);
  headers.set('Content-Security-Policy', policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', policy);
  return response;
};

export const config = {
  matcher: '/((?!_next/|mp/|favicon.ico|icon.svg|robots.txt|sitemap.xml|llms.txt|opengraph-image.png|kkuli.webp).*)'
};
