import { constants, createCipheriv, createDecipheriv, createHash, createHmac, createPublicKey, publicEncrypt, randomBytes } from 'node:crypto';

import { KeyManagementServiceClient } from '@google-cloud/kms';
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleAuth, IdentityPoolClient } from 'google-auth-library';

import { getVercelOidcToken } from './vercel-oidc-context';

export type KeyScope = { kind: 'account'; id: string } | { kind: 'ledger'; id: string };
type GcpWorkloadIdentityConfig = { projectId: string; projectNumber: string; serviceAccountEmail: string; poolId: string; providerId: string };

export const assertKeyScope = (scope: KeyScope): void => {
  if ((scope.kind !== 'account' && scope.kind !== 'ledger') || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(scope.id)) throw new Error('Invalid data key scope');
};

@Injectable()
export class CryptoService {
  private client: KeyManagementServiceClient | null = null;
  constructor(private readonly config: ConfigService) {}

  private secret(name: string): Buffer {
    const encoded = this.config.get<string>(name);
    if (!encoded || !/^[A-Za-z0-9+/]{43}=$/.test(encoded)) throw new Error(`${name} must be a base64 encoded 32-byte key`);
    const value = Buffer.from(encoded, 'base64');
    if (value.length !== 32) throw new Error(`${name} must be 32 bytes`);
    return value;
  }

  hash(name: string, value: string): Buffer {
    return createHmac('sha256', this.secret(name)).update(value, 'utf8').digest();
  }

  validateKeys() {
    const names = ['SESSION_HMAC_KEY', 'USER_REF_HMAC_KEY', 'KAKAO_LOOKUP_HMAC_KEY'];
    const secrets = names.map((name) => this.secret(name));
    try {
      if (secrets.some((value, i) => secrets.some((other, j) => i !== j && value.equals(other)))) throw new Error('HMAC keys must be independent');
      if (!this.config.get<string>('GOOGLE_KMS_KEY_NAME')) throw new Error('GOOGLE_KMS_KEY_NAME is not configured');
      this.workloadIdentityConfig();
    } finally {
      secrets.forEach((value) => value.fill(0));
    }
  }

  private workloadIdentityConfig(): GcpWorkloadIdentityConfig | null {
    const config = {
      projectId: this.config.get<string>('GCP_PROJECT_ID')?.trim(),
      projectNumber: this.config.get<string>('GCP_PROJECT_NUMBER')?.trim(),
      serviceAccountEmail: this.config.get<string>('GCP_SERVICE_ACCOUNT_EMAIL')?.trim(),
      poolId: this.config.get<string>('GCP_WORKLOAD_IDENTITY_POOL_ID')?.trim(),
      providerId: this.config.get<string>('GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID')?.trim()
    };
    const configured = Object.values(config).filter(Boolean).length;
    if (configured === 0) return null;
    const { projectId, projectNumber, serviceAccountEmail, poolId, providerId } = config;
    if (!projectId || !projectNumber || !serviceAccountEmail || !poolId || !providerId) throw new Error('Google Cloud Workload Identity Federation configuration is incomplete');
    if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)) throw new Error('GCP_PROJECT_ID is invalid');
    if (!/^\d{6,20}$/.test(projectNumber)) throw new Error('GCP_PROJECT_NUMBER is invalid');
    if (!/^[a-z][a-z0-9-]{3,29}[a-z0-9]@[^\s@]+\.iam\.gserviceaccount\.com$/.test(serviceAccountEmail)) throw new Error('GCP_SERVICE_ACCOUNT_EMAIL is invalid');
    if (!/^[a-z][a-z0-9-]{3,31}$/.test(poolId)) throw new Error('GCP_WORKLOAD_IDENTITY_POOL_ID is invalid');
    if (!/^[a-z][a-z0-9-]{3,31}$/.test(providerId)) throw new Error('GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID is invalid');
    return { projectId, projectNumber, serviceAccountEmail, poolId, providerId };
  }

  private createKmsAuth(): GoogleAuth | undefined {
    const config = this.workloadIdentityConfig();
    if (!config) return undefined;

    const audience = `//iam.googleapis.com/projects/${config.projectNumber}/locations/global/workloadIdentityPools/${config.poolId}/providers/${config.providerId}`;
    const authClient = new IdentityPoolClient({
      type: 'external_account',
      audience,
      subject_token_type: 'urn:ietf:params:oauth:token-type:jwt',
      token_url: 'https://sts.googleapis.com/v1/token',
      service_account_impersonation_url: `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${config.serviceAccountEmail}:generateAccessToken`,
      subject_token_supplier: { getSubjectToken: getVercelOidcToken }
    });

    return new GoogleAuth({ projectId: config.projectId, authClient });
  }

  wrapRecoveryKey(key: Buffer, scope: KeyScope, keyVersion: number): { wrapped: Buffer; fingerprint: string } {
    assertKeyScope(scope);
    if (key.length !== 32 || !Number.isInteger(keyVersion) || keyVersion < 1 || keyVersion > 2147483647) throw new Error('Invalid recovery key input');
    const encoded = this.config.get<string>('RECOVERY_PUBLIC_KEY_BASE64');
    const expected = this.config.get<string>('RECOVERY_PUBLIC_KEY_SHA256');
    if (!encoded || !expected || !/^[0-9a-f]{64}$/.test(expected)) throw new Error('Recovery public key is not configured');
    const der = Buffer.from(encoded, 'base64');
    if (der.toString('base64') !== encoded) throw new Error('Invalid recovery public key encoding');
    const publicKey = createPublicKey({ key: der, format: 'der', type: 'spki' });
    if (publicKey.asymmetricKeyType !== 'rsa' || (publicKey.asymmetricKeyDetails?.modulusLength ?? 0) < 3072) throw new Error('Invalid recovery public key');
    const fingerprint = createHash('sha256').update(der).digest('hex');
    if (fingerprint !== expected) throw new Error('Recovery public key fingerprint mismatch');
    const wrapped = publicEncrypt(
      { key: publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256', oaepLabel: Buffer.from(`miriondon:recovery:v1:${scope.kind}:${scope.id}:${keyVersion}`) },
      key
    );
    return { wrapped, fingerprint };
  }

  private kms() {
    if (!this.client) {
      const auth = this.createKmsAuth();
      this.client = new KeyManagementServiceClient(auth ? { auth } : {});
    }
    return this.client;
  }

  private async callKms<T>(operation: 'encrypt' | 'decrypt', request: () => Promise<T>): Promise<T> {
    try {
      return await request();
    } catch (error) {
      if (!error || typeof error !== 'object') throw error;
      const code = 'code' in error ? Number(error.code) : undefined;
      const message = [error instanceof Error ? error.message : '', 'details' in error ? error.details : ''].filter((part) => typeof part === 'string').join(' ');
      const reason = message.match(/OIDC_HEADER_MISSING|OIDC_LOCAL_REFRESH_FAILED|invalid_grant/)?.[0];
      if (!reason && ![4, 7, 8, 14, 16, 401, 403, 429, 500, 502, 503, 504].includes(code ?? 0)) throw error;
      Logger.error({ event: 'kms_request_failed', operation, reason: reason ?? 'kms_upstream', code }, CryptoService.name);
      throw new ServiceUnavailableException({ code: 'KMS_UNAVAILABLE', message: '일시적으로 데이터를 처리할 수 없어요. 잠시 후 다시 시도해 주세요.' });
    }
  }

  async createKey(scope: KeyScope): Promise<{ key: Buffer; wrapped: Buffer; name: string }> {
    assertKeyScope(scope);
    const name = this.config.get<string>('GOOGLE_KMS_KEY_NAME');
    if (!name || !/^projects\/[^/]+\/locations\/[^/]+\/keyRings\/[^/]+\/cryptoKeys\/[^/]+$/.test(name)) throw new Error('GOOGLE_KMS_KEY_NAME is not configured');
    const key = randomBytes(32);
    try {
      const [response] = await this.callKms('encrypt', () => this.kms().encrypt({ name, plaintext: key, additionalAuthenticatedData: Buffer.from(`${scope.kind}:${scope.id}`) }, { timeout: 10_000 }));
      if (!response.ciphertext) throw new Error('KMS returned no ciphertext');
      return { key, wrapped: Buffer.from(response.ciphertext as Uint8Array), name };
    } catch (error) {
      key.fill(0);
      throw error;
    }
  }

  async unwrap(name: string, wrapped: Buffer, scope: KeyScope): Promise<Buffer> {
    assertKeyScope(scope);
    const [response] = await this.callKms('decrypt', () =>
      this.kms().decrypt({ name, ciphertext: wrapped, additionalAuthenticatedData: Buffer.from(`${scope.kind}:${scope.id}`) }, { timeout: 10_000 })
    );
    if (!response.plaintext) throw new Error('KMS returned no plaintext');
    const key = Buffer.from(response.plaintext as Uint8Array);
    if (key.length !== 32) throw new Error('Invalid account key');
    return key;
  }

  encrypt(key: Buffer, value: string, aad: string, keyVersion = 1): Buffer {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    if (!Number.isInteger(keyVersion) || keyVersion < 1 || keyVersion > 2147483647) throw new Error('Invalid key version');
    const header = Buffer.alloc(5);
    header[0] = 1;
    header.writeUInt32BE(keyVersion, 1);
    cipher.setAAD(Buffer.concat([header, Buffer.from(aad)]));
    const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return Buffer.concat([header, iv, cipher.getAuthTag(), data]);
  }

  keyVersion(value: Buffer): number {
    if (value.length < 33 || value[0] !== 1 || value.readUInt32BE(1) < 1) throw new Error('Invalid ciphertext');
    return value.readUInt32BE(1);
  }

  decrypt(key: Buffer, value: Buffer, aad: string): string {
    this.keyVersion(value);
    const decipher = createDecipheriv('aes-256-gcm', key, value.subarray(5, 17));
    decipher.setAAD(Buffer.concat([value.subarray(0, 5), Buffer.from(aad)]));
    decipher.setAuthTag(value.subarray(17, 33));
    return Buffer.concat([decipher.update(value.subarray(33)), decipher.final()]).toString('utf8');
  }
}
