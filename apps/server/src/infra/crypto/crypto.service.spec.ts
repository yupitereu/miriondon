import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { CryptoService } from './crypto.service';

describe('CryptoService', () => {
  const service = new CryptoService({ get: () => Buffer.alloc(32, 1).toString('base64') } as unknown as ConfigService);
  it('encrypts with random nonces and authenticates the account and field', () => {
    const key = Buffer.alloc(32, 2);
    const first = service.encrypt(key, 'test', 'account:one:name:1');
    const second = service.encrypt(key, 'test', 'account:one:name:1');
    expect(first.equals(second)).toBe(false);
    expect(service.keyVersion(first)).toBe(1);
    expect(service.decrypt(key, first, 'account:one:name:1')).toBe('test');
    const rotated = service.encrypt(key, 'old data', 'account:one:name:2', 2);
    expect(service.keyVersion(rotated)).toBe(2);
    expect(service.decrypt(key, rotated, 'account:one:name:2')).toBe('old data');
    expect(() => service.decrypt(key, first, 'account:two:name:1')).toThrow();
    const tampered = Buffer.from(first);
    tampered.writeUInt8(tampered.readUInt8(tampered.length - 1) ^ 1, tampered.length - 1);
    expect(() => service.decrypt(key, tampered, 'account:one:name:1')).toThrow();
  });

  it('rejects malformed HMAC keys', () => {
    const bad = new CryptoService({ get: () => 'weak' } as unknown as ConfigService);
    expect(() => bad.hash('SECRET', 'value')).toThrow();
  });
});

describe('KMS key scopes', () => {
  it('binds wrapped keys to the account or ledger and its owner', async () => {
    const service = new CryptoService({ get: (name: string) => (name === 'GOOGLE_KMS_KEY_NAME' ? 'projects/p/locations/l/keyRings/r/cryptoKeys/k' : undefined) } as ConfigService);
    const encrypt = jest.fn(async (input: { plaintext: Buffer; additionalAuthenticatedData: Buffer }) => [
      { ciphertext: Buffer.concat([input.additionalAuthenticatedData, Buffer.from('|'), input.plaintext]) }
    ]);
    const decrypt = jest.fn(async (input: { ciphertext: Buffer; additionalAuthenticatedData: Buffer }) => {
      const prefix = Buffer.concat([input.additionalAuthenticatedData, Buffer.from('|')]);
      if (!input.ciphertext.subarray(0, prefix.length).equals(prefix)) throw new Error('scope mismatch');
      return [{ plaintext: input.ciphertext.subarray(prefix.length) }];
    });
    Object.defineProperty(service, 'client', { value: { encrypt, decrypt } });
    const account = await service.createKey({ kind: 'account', id: '11111111-1111-4111-8111-111111111111' });
    const ledger = await service.createKey({ kind: 'ledger', id: '11111111-1111-4111-8111-111111111111' });
    expect(encrypt.mock.calls[0]?.[0].additionalAuthenticatedData.toString()).toBe('account:11111111-1111-4111-8111-111111111111');
    expect(encrypt.mock.calls[1]?.[0].additionalAuthenticatedData.toString()).toBe('ledger:11111111-1111-4111-8111-111111111111');
    expect(await service.unwrap(account.name, account.wrapped, { kind: 'account', id: '11111111-1111-4111-8111-111111111111' })).toEqual(account.key);
    await expect(service.unwrap(account.name, account.wrapped, { kind: 'ledger', id: '11111111-1111-4111-8111-111111111111' })).rejects.toThrow('scope mismatch');
    await expect(service.unwrap(ledger.name, ledger.wrapped, { kind: 'ledger', id: '22222222-2222-4222-8222-222222222222' })).rejects.toThrow('scope mismatch');
    account.key.fill(0);
    ledger.key.fill(0);
  });
});

it('maps stale Google credentials to a sanitized 503 without retrying invalid_grant', async () => {
  const service = new CryptoService({} as ConfigService);
  const decrypt = jest.fn().mockRejectedValue({ code: 400, details: 'invalid_grant: private' });
  Object.defineProperty(service, 'client', { value: { decrypt } });
  const logged = jest.spyOn(Logger, 'error').mockImplementation(() => undefined);
  try {
    await expect(service.unwrap('key', Buffer.alloc(1), { kind: 'ledger', id: '11111111-1111-4111-8111-111111111111' })).rejects.toMatchObject({
      status: 503,
      response: { code: 'KMS_UNAVAILABLE' }
    });
    expect(decrypt).toHaveBeenCalledTimes(1);
    expect(logged).toHaveBeenCalledWith({ event: 'kms_request_failed', operation: 'decrypt', reason: 'invalid_grant', code: 400 }, 'CryptoService');
  } finally {
    logged.mockRestore();
  }
});
