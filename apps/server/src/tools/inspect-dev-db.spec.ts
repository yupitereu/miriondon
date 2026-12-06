import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto';

import { ConfigService } from '@nestjs/config';

import { CryptoService } from '../infra/crypto/crypto.service';

import { assertDevelopmentTarget, inspect, inspectRow, unwrapRecoveryKey } from './inspect-dev-db';

describe('development database inspection', () => {
  it('rejects a different database target before connecting', () => {
    expect(() => assertDevelopmentTarget('postgresql://user:password@example.test:5432/postgres')).toThrow('허용된 개발 DB가 아닙니다.');
  });

  it('rejects unknown tables, malformed IDs, and unknown fields', async () => {
    await expect(inspectRow('toString', '00000000-0000-4000-8000-000000000000')).rejects.toThrow('테이블 이름 또는 레코드 ID');
    await expect(inspectRow('users', 'invalid')).rejects.toThrow('테이블 이름 또는 레코드 ID');
    await expect(inspect('unknown', '00000000-0000-4000-8000-000000000000', 'name')).rejects.toThrow('테이블 이름 또는 레코드 ID');
    await expect(inspect('users', 'invalid', 'display_name')).rejects.toThrow('테이블 이름 또는 레코드 ID');
    await expect(inspect('users', '00000000-0000-4000-8000-000000000000', 'kakao_subject')).rejects.toThrow('지원하지 않는 필드');
  });

  it('unwraps a recovery copy with the matching key, scope and version', () => {
    const pair = generateKeyPairSync('rsa', { modulusLength: 3072 });
    const der = pair.publicKey.export({ format: 'der', type: 'spki' });
    const fingerprint = createHash('sha256').update(der).digest('hex');
    const config = new ConfigService({ RECOVERY_PUBLIC_KEY_BASE64: der.toString('base64'), RECOVERY_PUBLIC_KEY_SHA256: fingerprint });
    const crypto = new CryptoService(config);
    const scope = { kind: 'account' as const, id: '00000000-0000-4000-8000-000000000000' };
    const key = randomBytes(32);
    const recovery = crypto.wrapRecoveryKey(key, scope, 3);
    expect(unwrapRecoveryKey(pair.privateKey, recovery.wrapped, recovery.fingerprint, scope, 3)).toEqual(key);
    expect(() => unwrapRecoveryKey(pair.privateKey, recovery.wrapped, recovery.fingerprint, scope, 2)).toThrow();
    expect(() => unwrapRecoveryKey(pair.privateKey, recovery.wrapped, '0'.repeat(64), scope, 3)).toThrow('일치하지 않습니다');
    key.fill(0);
  });
});
