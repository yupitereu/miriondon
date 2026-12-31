import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';

import { proxy } from './proxy';

describe('content security policy', () => {
  it('sets a fresh nonce on each request and forwards the matching policy to Next.js', () => {
    const request = new NextRequest('http://localhost:4000/');
    const first = proxy(request);
    const second = proxy(request);
    const policy = first.headers.get('content-security-policy');
    expect(policy).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/]+=*' 'strict-dynamic'/);
    const scriptPolicy = policy?.split('; ').find((directive) => directive.startsWith('script-src '));
    expect(scriptPolicy).not.toContain("'unsafe-inline'");
    expect(scriptPolicy).not.toContain("'unsafe-eval'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("base-uri 'none'");
    expect(policy).toContain("frame-ancestors 'none'");
    const apiOrigin = new URL(process.env.NEXT_PUBLIC_API_SERVER_URL ?? 'http://localhost:8000').origin;
    expect(policy).toContain("img-src 'self' https://*.storage.supabase.co blob: data:");
    expect(policy).toContain(`connect-src 'self' ${apiOrigin}`);
    expect(first.headers.get('x-middleware-request-content-security-policy')).toBe(policy);
    expect(second.headers.get('content-security-policy')).not.toBe(policy);
  });
  it('does not trust a CSP supplied by the incoming request', () => {
    const request = new NextRequest('http://localhost:4000/', { headers: { 'x-nonce': 'external', 'content-security-policy': "script-src 'unsafe-inline'" } });
    const response = proxy(request);
    const policy = response.headers.get('content-security-policy');
    expect(policy?.split('; ').find((directive) => directive.startsWith('script-src '))).not.toContain("'unsafe-inline'");
    const nonce = response.headers.get('x-middleware-request-x-nonce');
    expect(nonce).not.toBe('external');
    expect(policy).toContain(`'nonce-${nonce}'`);
    expect(response.headers.get('x-middleware-request-content-security-policy')).toBe(policy);
  });
});
