import { BadRequestException, Body, Controller, Post, Req, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiCreatedResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import 'multer';

import type { AuthenticatedRequest } from '../auth/session.guard';

import { createFeedbackSchema, FEEDBACK_CATEGORIES, FeedbackService, MAX_FEEDBACK_IMAGES } from './feedback.service';

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_FEEDBACK_IMAGE_BYTES = 4 * 1024 * 1024;

class CreateFeedbackDto {
  @ApiProperty({ enum: FEEDBACK_CATEGORIES }) category!: (typeof FEEDBACK_CATEGORIES)[number];
  @ApiProperty({ minLength: 5, maxLength: 2000 }) content!: string;
  @ApiProperty({ type: String, nullable: true, required: false }) pagePath?: string | null;
  @ApiProperty({ type: 'array', items: { type: 'string', format: 'binary' }, required: false }) images?: string[];
}

class CreatedFeedbackDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() imageCount!: number;
  @ApiProperty() createdAt!: string;
}

@ApiTags('Feedback')
@ApiCookieAuth('session')
@Controller('feedback')
export class FeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Post()
  @UseInterceptors(
    FilesInterceptor('images', MAX_FEEDBACK_IMAGES, {
      limits: { fileSize: MAX_FEEDBACK_IMAGE_BYTES, files: MAX_FEEDBACK_IMAGES },
      fileFilter: (_req, file, callback) => {
        if (ALLOWED_IMAGE_MIMES.has(file.mimetype)) callback(null, true);
        else callback(new BadRequestException('PNG, JPG 또는 WebP 이미지만 첨부할 수 있어요.'), false);
      }
    })
  )
  @ApiOperation({ operationId: 'createFeedback', summary: '피드백·버그 제보 등록' })
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiBody({ type: CreateFeedbackDto })
  @ApiCreatedResponse({ type: CreatedFeedbackDto })
  create(@Req() req: AuthenticatedRequest, @Body() body: unknown, @UploadedFiles() images: Express.Multer.File[] | undefined) {
    const normalizedBody =
      body && typeof body === 'object' && 'pagePath' in body && (body as { pagePath?: unknown }).pagePath === ''
        ? { ...(body as Record<string, unknown>), pagePath: null }
        : body;
    const parsed = createFeedbackSchema.safeParse(normalizedBody);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? '입력값을 확인해 주세요.');
    }
    const files = images ?? [];
    const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
    if (totalBytes > MAX_FEEDBACK_IMAGE_BYTES) {
      throw new BadRequestException('첨부 이미지는 총 4MB 이하로 올려 주세요.');
    }
    const rawUa = req.headers['user-agent'];
    const userAgent = Array.isArray(rawUa) ? rawUa[0] : rawUa;
    return this.feedback.create(req.authenticated.user.id, parsed.data, files, userAgent);
  }
}
