import { z } from 'zod';

import { taxProfile } from '../../onboarding/onboarding.dto';

const AVATAR_COLORS = ['wine', 'rose', 'coral', 'amber', 'mint', 'teal', 'sky', 'indigo', 'lavender', 'stone', 'white', 'black'] as const;

export const memberInviteSchema = z.object({ name: z.string().trim().min(1).max(30), email: z.email().max(254), role: z.enum(['admin', 'member']), personId: z.uuid().optional() }).strict();
export const outsiderSchema = z.object({ name: z.string().trim().min(1).max(30) }).strict();
export const outsiderUpdateSchema = z.object({ name: z.string().trim().min(1).max(30), avatarColor: z.enum(AVATAR_COLORS).optional() }).strict();
export const memberTaxProfileSchema = taxProfile.refine((profile) => profile.businesses.every((business) => business.vatType), { message: '사업자별 부가가치세 유형을 선택해 주세요.' });
export const memberRoleSchema = z.object({ role: z.enum(['owner', 'admin', 'member']) }).strict();
export const reorderMembersSchema = z.object({ memberIds: z.array(z.uuid()).min(1).max(100) }).strict();

export type InviteLedgerMemberInput = z.infer<typeof memberInviteSchema>;
export type MemberTaxProfileInput = z.infer<typeof memberTaxProfileSchema>;
