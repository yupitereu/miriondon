import { constants, createHash, generateKeyPairSync, privateDecrypt, randomBytes } from 'node:crypto';

import { ConfigService } from '@nestjs/config';

import { CryptoService } from './crypto.service';

describe('recovery key wrapping', () => {
  const pair = generateKeyPairSync('rsa', { modulusLength: 3072 });
  const der = pair.publicKey.export({ type: 'spki', format: 'der' });
  const fingerprint = createHash('sha256').update(der).digest('hex');
  const config = (pin = fingerprint) => ({ get: (name: string) => ({ RECOVERY_PUBLIC_KEY_BASE64: der.toString('base64'), RECOVERY_PUBLIC_KEY_SHA256: pin })[name] }) as unknown as ConfigService;
  const owner = '11111111-1111-4111-8111-111111111111';

  it('recovers the original data key only for the intended scope and version', () => {
    const crypto = new CryptoService(config());
    const key = randomBytes(32);
    const recovery = crypto.wrapRecoveryKey(key, { kind: 'account', id: owner }, 1);
    expect(recovery.fingerprint).toBe(fingerprint);
    const decrypt = (label: string) => privateDecrypt({ key: pair.privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256', oaepLabel: Buffer.from(label) }, recovery.wrapped);
    expect(decrypt(`miriondon:recovery:v1:account:${owner}:1`)).toEqual(key);
    expect(() => decrypt(`miriondon:recovery:v1:ledger:${owner}:1`)).toThrow();
    expect(() => decrypt(`miriondon:recovery:v1:account:${owner}:2`)).toThrow();
    const corrupted = Buffer.from(recovery.wrapped);
    corrupted.writeUInt8(corrupted.readUInt8(0) ^ 1, 0);
    expect(() =>
      privateDecrypt({ key: pair.privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256', oaepLabel: Buffer.from(`miriondon:recovery:v1:account:${owner}:1`) }, corrupted)
    ).toThrow();
    key.fill(0);
  });

  it('rejects missing, substituted, malformed, or insufficient-strength public keys', () => {
    const key = Buffer.alloc(32, 1);
    const scope = { kind: 'account' as const, id: owner };
    expect(() => new CryptoService(config('a'.repeat(64))).wrapRecoveryKey(key, scope, 1)).toThrow('fingerprint mismatch');
    expect(() => new CryptoService({ get: () => undefined } as unknown as ConfigService).wrapRecoveryKey(key, scope, 1)).toThrow('not configured');
    const weak = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'der' });
    const weakConfig = {
      get: (name: string) => ({ RECOVERY_PUBLIC_KEY_BASE64: weak.toString('base64'), RECOVERY_PUBLIC_KEY_SHA256: createHash('sha256').update(weak).digest('hex') })[name]
    } as unknown as ConfigService;
    expect(() => new CryptoService(weakConfig).wrapRecoveryKey(key, scope, 1)).toThrow('Invalid recovery public key');
    expect(() => new CryptoService(config()).wrapRecoveryKey(key, scope, 0)).toThrow('Invalid recovery key input');
    key.fill(0);
  });
});
