import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ASSET_KIND_VALUES, ASSET_SUBTYPE_VALUES, type AssetKind, type AssetSubtype } from '@repo/domain';
import { z } from 'zod';

// 모델은 작업 종류와 입력 후보만 제안한다. 경로, 요청 메서드, 권한 판단은 모델 출력으로 받지 않는다.
export const ACTION_LABELS = {
  assetBalance: '자산·부채 잔액 또는 보유량 변경',
  assetCreate: '자산·부채 추가',
  assetEdit: '자산·부채 수정',
  assetDelete: '자산·부채 삭제',
  assetOrder: '자산 순서 변경',
  cardCreate: '카드 검색·등록',
  cardEdit: '카드 수정',
  cardDelete: '카드 삭제',
  cardOrder: '카드 순서 변경',
  expenseEdit: '지출 수정·회수 설정',
  expenseDelete: '지출 삭제',
  incomeEdit: '수입 수정·입금 상태 변경',
  incomeDelete: '수입 삭제',
  ruleEdit: '고정 거래 수정·중지·재개',
  ruleDelete: '고정 거래 삭제',
  installmentPrepay: '할부 선결제',
  installmentDelete: '할부 삭제',
  receive: '1/N 정산 입금',
  fundStatus: '납부 상태 변경',
  fundAdjustment: '납부 준비 보정액 변경',
  confirmTransactions: '입출금 확인',
  categoryCreate: '분류 추가',
  categoryEdit: '분류 수정',
  categoryDelete: '분류 삭제',
  categoryDisable: '분류 비활성화',
  categoryRestore: '분류 복원',
  categoryOrder: '분류 순서 변경',
  defaultBudget: '기본 예산 변경',
  monthlyBudget: '월별 예산 변경',
  carryover: '시작 이월금 변경',
  ledgerEdit: '가계부 기본 정보 변경',
  taxToggle: '세무 기록 설정',
  ledgerDelete: '가계부 삭제',
  ledgerLeave: '가계부 나가기',
  ledgerDefault: '기본 가계부 지정',
  invite: '구성원 초대',
  reinvite: '구성원 재초대',
  memberRole: '구성원 권한 변경',
  transferOwner: '소유권 이전',
  memberRemove: '구성원 내보내기·초대 취소',
  outsiderCreate: '미참여 구성원 추가',
  outsiderEdit: '미참여 구성원 수정',
  outsiderDelete: '미참여 구성원 삭제',
  memberTax: '구성원 세무 정보 변경',
  outsiderTax: '미참여 구성원 세무 정보 변경',
  aiPersonal: '개인 꿀이 규칙 변경',
  aiShared: '공통 꿀이 규칙 변경',
  trial: '무료 체험 시작',
  planChange: '플랜 변경',
  planSchedule: '전환 예약 변경',
  planCancel: '전환 예약 취소',
  charge: '크레딧 충전'
} as const;
export type ActionKind = keyof typeof ACTION_LABELS;
export const ACTION_KINDS = Object.keys(ACTION_LABELS) as [ActionKind, ...ActionKind[]];
export const ACTION_FIELDS = [
  'name',
  'memo',
  'institution',
  'day',
  'amount',
  'title',
  'payer',
  'paymentDate',
  'status',
  'paymentAssetId',
  'fundingAssetId',
  'lastFour',
  'categoryId',
  'cardId',
  'assetId'
] as const;
// 이름과 단위는 공통 value, unit을 사용한다. 초기 원화 잔액과 시세 자산 수량은 서로 대체할 수 없다.
export const assetDraftSchema = z
  .object({
    kind: z.enum(ASSET_KIND_VALUES).nullable(),
    subtype: z.enum(ASSET_SUBTYPE_VALUES).nullable(),
    institution: z.string().trim().max(80).nullable(),
    balance: z.string().trim().max(40).nullable(),
    quantity: z.string().trim().max(40).nullable(),
    memo: z.string().trim().max(300).nullable()
  })
  .strict();

export class AiAssetDraftDto {
  @ApiProperty({ enum: ASSET_KIND_VALUES, nullable: true }) kind!: AssetKind | null;
  @ApiProperty({ enum: ASSET_SUBTYPE_VALUES, nullable: true }) subtype!: AssetSubtype | null;
  @ApiProperty({ type: String, nullable: true }) institution!: string | null;
  @ApiProperty({ type: String, nullable: true }) balance!: string | null;
  @ApiProperty({ type: String, nullable: true }) quantity!: string | null;
  @ApiProperty({ type: String, nullable: true }) memo!: string | null;
}

export const actionSchema = z
  .object({
    kind: z.enum(ACTION_KINDS),
    assetDraft: assetDraftSchema.nullish(),
    paymentDate: z.string().trim().max(20).nullish(),
    categoryType: z.enum(['consumption', 'saving_investment']).nullish(),
    defaultBudget: z.string().max(40).nullish(),
    inviteEmail: z.string().trim().max(254).nullish(),
    field: z.enum(ACTION_FIELDS).nullish(),
    targetId: z.string().uuid().nullable(),
    month: z
      .string()
      .regex(/^20\d\d-(0[1-9]|1[0-2])$/)
      .nullable(),
    value: z.string().trim().min(1).max(1000).nullable(),
    mode: z.enum(['set', 'add', 'subtract']).nullable(),
    unit: z.string().trim().max(12).nullable()
  })
  .strict();
export type ActionInput = z.infer<typeof actionSchema>;

export class AiActionDto {
  @ApiPropertyOptional({ type: String, nullable: true }) paymentDate?: string | null;
  @ApiPropertyOptional({ type: AiAssetDraftDto, nullable: true }) assetDraft?: AiAssetDraftDto | null;
  @ApiPropertyOptional({ enum: ['consumption', 'saving_investment'], nullable: true }) categoryType?: ActionInput['categoryType'];
  @ApiPropertyOptional({ type: String, nullable: true }) defaultBudget?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) inviteEmail?: string | null;
  @ApiPropertyOptional({ enum: ACTION_FIELDS, nullable: true }) field?: ActionInput['field'];
  @ApiProperty({ enum: ACTION_KINDS }) kind!: ActionKind;
  @ApiProperty({ type: String, nullable: true }) targetId!: string | null;
  @ApiProperty({ type: String, nullable: true }) month!: string | null;
  @ApiProperty({ type: String, nullable: true }) value!: string | null;
  @ApiProperty({ enum: ['set', 'add', 'subtract'], nullable: true }) mode!: ActionInput['mode'];
  @ApiProperty({ type: String, nullable: true }) unit!: string | null;
}

export class AiActionReviewDto extends AiActionDto {
  @ApiProperty() label!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) previousPaymentDate?: string | null;
  @ApiPropertyOptional({ enum: ['pending', 'received'] }) previousStatus?: 'pending' | 'received';
  @ApiPropertyOptional() payer?: string;
  @ApiPropertyOptional() netAmount?: string;
  @ApiPropertyOptional() reason?: string;
  @ApiPropertyOptional() before?: string;
  @ApiPropertyOptional() after?: string;
  @ApiPropertyOptional() version?: string;
  @ApiPropertyOptional() quantity?: boolean;
}

export const BATCH_APPLICABLE_ACTION_KINDS = [
  'categoryCreate',
  'categoryEdit',
  'categoryDelete',
  'categoryRestore',
  'defaultBudget',
  'monthlyBudget',
  'ruleEdit',
  'ruleDelete',
  'expenseDelete',
  'incomeDelete',
  'assetBalance',
  'assetCreate',
  'assetEdit',
  'assetDelete',
  'cardDelete',
  'fundStatus',
  'receive',
  'outsiderCreate',
  'outsiderEdit',
  'outsiderDelete'
] as const;

export type BatchApplicableActionKind = (typeof BATCH_APPLICABLE_ACTION_KINDS)[number];

export const applyAiActionsSchema = z
  .object({
    actions: z.array(actionSchema).min(1).max(100)
  })
  .strict();

export type ApplyAiActionsInput = z.infer<typeof applyAiActionsSchema>;

export class AiActionApplyRequestDto {
  @ApiProperty({ type: [AiActionDto] }) actions!: AiActionDto[];
}

export class AiActionApplyItemResultDto {
  @ApiProperty() index!: number;
  @ApiProperty({ enum: ACTION_KINDS }) kind!: ActionKind;
  @ApiProperty() ok!: boolean;
  @ApiPropertyOptional() message?: string;
}

export class AiActionApplyResponseDto {
  @ApiProperty() appliedCount!: number;
  @ApiProperty() failedCount!: number;
  @ApiProperty({ type: [AiActionApplyItemResultDto] }) results!: AiActionApplyItemResultDto[];
}
