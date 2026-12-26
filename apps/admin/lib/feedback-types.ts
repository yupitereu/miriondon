import { z } from 'zod';

export const FEEDBACK_CATEGORIES = ['bug', 'feature', 'other'] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export const FEEDBACK_STATUSES = ['open', 'reviewed', 'resolved'] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

export const feedbackStatusUpdateSchema = z
  .object({
    status: z.enum(FEEDBACK_STATUSES)
  })
  .strict();

export type AdminFeedbackItem = {
  id: string;
  userId: string | null;
  accountStatus: string | null;
  category: FeedbackCategory;
  content: string;
  imageKeys: string[];
  pagePath: string | null;
  userAgent: string | null;
  status: FeedbackStatus;
  createdAt: string;
};
