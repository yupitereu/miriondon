import { timingSafeEqual } from 'node:crypto';

import { UnauthorizedException } from '@nestjs/common';
export function authorize(header: string | undefined, name = 'JOB_SECRET') {
  const secret = process.env[name];
  if (!secret || secret.length < 32 || !header) throw new UnauthorizedException();
  const expected = Buffer.from('Bearer ' + secret);
  const actual = Buffer.from(header);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) throw new UnauthorizedException();
}
