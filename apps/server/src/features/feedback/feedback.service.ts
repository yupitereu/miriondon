import { Injectable } from '@nestjs/common';
import { z } from 'zod';

import { DatabaseService } from '../../infra/database/database.service';
import { userFeedback } from '../../infra/database/schema';
import { StorageService } from '../../infra/storage/storage.service';

export const FEEDBACK_CATEGORIES = ['bug', 'feature', 'other'] as const;
export const MAX_FEEDBACK_IMAGES = 3;

export const createFeedbackSchema = z
  .object({
    category: z.enum(FEEDBACK_CATEGORIES),
    content: z.string().trim().min(5, '내용을 5자 이상 입력해 주세요.').max(2000, '내용은 2,000자 이하로 입력해 주세요.'),
    pagePath: z.string().trim().max(200).nullable().optional()
  })
  .strict();

export type CreateFeedbackInput = z.infer<typeof createFeedbackSchema>;

@Injectable()
export class FeedbackService {
  constructor(
    private readonly db: DatabaseService,
    private readonly storage: StorageService
  ) {}

  async create(userId: string, input: CreateFeedbackInput, images: readonly { buffer: Buffer; mimetype: string }[] = [], userAgent?: string | null) {
    const safePath = input.pagePath && input.pagePath.startsWith('/') ? input.pagePath.slice(0, 200) : null;
    const safeUserAgent = userAgent?.trim() ? userAgent.trim().slice(0, 300) : null;
    const uploadedKeys: string[] = [];

    try {
      for (const image of images.slice(0, MAX_FEEDBACK_IMAGES)) {
        uploadedKeys.push(await this.storage.uploadFeedbackImage(userId, image));
      }

      const [created] = await this.db.orm
        .insert(userFeedback)
        .values({
          userId,
          category: input.category,
          content: input.content,
          imageKeys: uploadedKeys,
          pagePath: safePath,
          userAgent: safeUserAgent
        })
        .returning({ id: userFeedback.id, createdAt: userFeedback.createdAt });

      return {
        id: created!.id,
        imageCount: uploadedKeys.length,
        createdAt: created!.createdAt.toISOString()
      };
    } catch (error) {
      await Promise.allSettled(uploadedKeys.map((key) => this.storage.deleteObject(key)));
      throw error;
    }
  }
}
