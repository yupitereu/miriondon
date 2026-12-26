import { randomUUID } from 'node:crypto';

import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class StorageService {
  private client?: S3Client;

  constructor(private readonly config: ConfigService) {}

  private read(name: string) {
    return this.config.get<string>(name)?.trim() || process.env[name]?.trim();
  }

  private configuration() {
    const endpoint = this.read('SUPABASE_S3_ENDPOINT');
    const region = this.read('SUPABASE_S3_REGION');
    const bucket = this.read('SUPABASE_S3_BUCKET');
    const accessKeyId = this.read('SUPABASE_S3_ACCESS_KEY_ID');
    const secretAccessKey = this.read('SUPABASE_S3_SECRET_ACCESS_KEY');

    if (!endpoint || !region || !bucket || !accessKeyId || !secretAccessKey) {
      throw new ServiceUnavailableException('프로필 이미지 저장소가 설정되지 않았습니다.');
    }

    return { endpoint, region, bucket, accessKeyId, secretAccessKey };
  }

  private clientFor(endpoint: string, region: string, accessKeyId: string, secretAccessKey: string) {
    if (!this.client) {
      this.client = new S3Client({
        endpoint,
        region,
        forcePathStyle: true,
        credentials: { accessKeyId, secretAccessKey }
      });
    }

    return this.client;
  }

  private objectKey(userId: string, extension: string) {
    return `${userId}/${randomUUID()}.${extension}`;
  }

  /** 사용자가 올린 프로필 이미지를 비공개 버킷에 저장하고 DB용 객체 경로를 반환한다. */
  async uploadProfileImage(userId: string, file: { buffer: Buffer; mimetype: string }) {
    return this.uploadImage(this.objectKey(userId, this.resolveImageExtension(file.mimetype, '지원하지 않는 프로필 이미지 형식입니다.')), file);
  }

  /** 사용자가 피드백·버그 제보에 첨부한 이미지를 비공개 버킷에 저장하고 DB용 객체 경로를 반환한다. */
  async uploadFeedbackImage(userId: string, file: { buffer: Buffer; mimetype: string }) {
    const extension = this.resolveImageExtension(file.mimetype, 'PNG, JPG 또는 WebP 이미지만 첨부할 수 있어요.');
    return this.uploadImage(`feedback/${userId}/${randomUUID()}.${extension}`, file);
  }

  private resolveImageExtension(mimetype: string, errorMessage: string) {
    const extensions: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
    const extension = extensions[mimetype];
    if (!extension) throw new BadRequestException(errorMessage);
    return extension;
  }

  private async uploadImage(key: string, file: { buffer: Buffer; mimetype: string }) {
    const config = this.configuration();
    await this.clientFor(config.endpoint, config.region, config.accessKeyId, config.secretAccessKey).send(
      new PutObjectCommand({ Bucket: config.bucket, Key: key, Body: file.buffer, ContentType: file.mimetype, CacheControl: 'private, max-age=300' })
    );
    return key;
  }

  /** 가계부 구성원이 볼 수 있도록 해당 프로필 이미지의 제한 시간 URL을 만든다. */
  async signedReadUrl(key: string, expiresIn = 60 * 60, cachedUrl?: string) {
    const config = this.configuration();
    if (cachedUrl && this.isReusableSignedReadUrl(cachedUrl, config.endpoint, config.region, config.bucket, config.accessKeyId, key)) return cachedUrl;
    return getSignedUrl(this.clientFor(config.endpoint, config.region, config.accessKeyId, config.secretAccessKey), new GetObjectCommand({ Bucket: config.bucket, Key: key }), { expiresIn });
  }

  private isReusableSignedReadUrl(candidate: string, endpoint: string, region: string, bucket: string, accessKeyId: string, key: string) {
    try {
      const url = new URL(candidate);
      const endpointUrl = new URL(endpoint);
      const endpointPath = decodeURIComponent(endpointUrl.pathname.replace(/\/+$/, ''));
      const expectedPath = `${endpointPath}/${bucket}/${key}`.replace(/\/{2,}/g, '/');
      const signatureDate = url.searchParams.get('X-Amz-Date') ?? '';
      const expiresIn = Number(url.searchParams.get('X-Amz-Expires'));
      const credential = (url.searchParams.get('X-Amz-Credential') ?? '').split('/');
      const date = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(signatureDate);
      if (
        url.origin !== endpointUrl.origin ||
        decodeURIComponent(url.pathname) !== expectedPath ||
        url.searchParams.get('X-Amz-Algorithm') !== 'AWS4-HMAC-SHA256' ||
        !/^[a-f\d]{64}$/i.test(url.searchParams.get('X-Amz-Signature') ?? '') ||
        credential[0] !== accessKeyId ||
        credential[1] !== signatureDate.slice(0, 8) ||
        credential[2] !== region ||
        credential[3] !== 's3' ||
        credential[4] !== 'aws4_request' ||
        !date ||
        !Number.isInteger(expiresIn) ||
        expiresIn < 1 ||
        expiresIn > 7 * 24 * 60 * 60
      ) {
        return false;
      }

      const expiresAt = Date.UTC(Number(date[1]), Number(date[2]) - 1, Number(date[3]), Number(date[4]), Number(date[5]), Number(date[6])) + expiresIn * 1000;
      return expiresAt > Date.now() + 60 * 1000;
    } catch {
      return false;
    }
  }

  /** 프로필 변경이 완료된 뒤 더는 참조되지 않는 이미지 객체를 지운다. */
  async deleteObject(key: string) {
    const config = this.configuration();
    await this.clientFor(config.endpoint, config.region, config.accessKeyId, config.secretAccessKey).send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key }));
  }
}
