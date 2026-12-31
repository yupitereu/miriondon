import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

export const businessVatTypeOptions = ['간이과세자', '일반과세자', '면세사업자'] as const;
export const businessVatType = z.enum(businessVatTypeOptions);

export const taxProfile = z
  .object({
    taxStatus: z.enum(['해당 없음', '근로자', '근로자의 부양가족']).optional(),
    isFreelancer: z.boolean().optional(),
    businesses: z
      .array(z.object({ id: z.string().max(100), name: z.string().trim().min(1).max(100), businessNumber: z.string().max(30).optional(), vatType: businessVatType.optional(), active: z.boolean() }))
      .max(100)
  })
  .strict()
  .refine((profile) => profile.taxStatus !== '근로자의 부양가족' || !profile.businesses.some((business) => business.active), { message: '활성 사업자는 부양가족으로 설정할 수 없습니다.' });

export const onboardingSchema = z
  .object({
    ledgerId: z.uuid(),
    name: z.string().trim().min(1).max(30),
    icon: z.enum(['home', 'book', 'user', 'users', 'heart', 'baby', 'wallet', 'piggy-bank', 'briefcase', 'plane', 'graduation', 'sparkles']),
    taxEnabled: z.boolean(),
    ownerTaxProfile: taxProfile.optional(),
    invitees: z
      .array(z.object({ id: z.uuid(), name: z.string().trim().min(1).max(30), email: z.email().max(254), role: z.enum(['admin', 'member']), taxProfile: taxProfile.optional() }).strict())
      .max(0, '구성원 초대는 가계부 시작 후 설정에서 진행해 주세요.')
      .default([]),
    outsiders: z.array(z.object({ id: z.uuid(), name: z.string().trim().min(1).max(30), taxProfile: taxProfile.optional() }).strict()).max(100),
    assets: z
      .array(
        z
          .object({
            kind: z.enum(['bank_account', 'cash']),
            ownerId: z.string().optional(),
            name: z.string().trim().min(1).max(30),
            institution: z.string().trim().max(30).optional(),
            memo: z.string().trim().max(80).optional(),
            balance: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)
          })
          .strict()
      )
      .min(1)
      .max(100)
  })
  .strict()
  .superRefine((value, ctx) => {
    const profiles = [value.ownerTaxProfile, ...value.invitees.map((person) => person.taxProfile), ...value.outsiders.map((person) => person.taxProfile)];
    if (profiles.some((profile) => profile?.businesses.some((business) => !business.vatType))) ctx.addIssue({ code: 'custom', message: '사업자별 부가가치세 유형을 선택해 주세요.' });
    if (profiles.some((profile) => profile?.businesses.some((business) => business.businessNumber && !/^\d{3}-\d{2}-\d{5}$/.test(business.businessNumber)))) {
      ctx.addIssue({ code: 'custom', message: '사업자 번호 10자리를 확인해 주세요.' });
    }
    if (value.taxEnabled && (!value.ownerTaxProfile?.taxStatus || value.outsiders.some((person) => !person.taxProfile?.taxStatus) || value.invitees.some((person) => !person.taxProfile?.taxStatus))) {
      ctx.addIssue({ code: 'custom', message: '세무 설정을 완료해 주세요.' });
    }
    const ids = new Set(value.invitees.map((person) => person.id));
    const outsiderIds = new Set(value.outsiders.map((person) => person.id));
    if (outsiderIds.size !== value.outsiders.length || value.outsiders.some((person) => ids.has(person.id))) ctx.addIssue({ code: 'custom', message: '구성원 정보를 확인해 주세요.' });
    if (ids.size !== value.invitees.length || value.assets.some((asset) => asset.ownerId && asset.ownerId !== 'me' && !outsiderIds.has(asset.ownerId)))
      ctx.addIssue({ code: 'custom', message: '구성원 정보를 확인해 주세요.' });
  });
export type OnboardingInput = z.infer<typeof onboardingSchema>;

export class BusinessDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ required: false }) businessNumber?: string;
  @ApiProperty({ enum: businessVatTypeOptions, required: false }) vatType?: string;
  @ApiProperty() active!: boolean;
}

export class TaxProfileDto {
  @ApiProperty({ enum: ['해당 없음', '근로자', '근로자의 부양가족'], required: false }) taxStatus?: string;
  @ApiProperty({ required: false }) isFreelancer?: boolean;
  @ApiProperty({ type: [BusinessDto] }) businesses!: BusinessDto[];
}

export class OnboardingResponseDto {
  @ApiProperty({ format: 'uuid' }) ledgerId!: string;
}

export class OnboardingTaxProfileResponseDto {
  @ApiProperty({ type: TaxProfileDto, nullable: true }) profile!: TaxProfileDto | null;
}
