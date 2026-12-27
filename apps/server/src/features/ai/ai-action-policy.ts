import { metalForSubtype, METAL_UNIT_VALUES } from '@repo/domain';

import { updateAssetBalanceSchema } from '../assets/assets.dto';
import type { LedgerSettingsQueryService } from '../ledger-settings/ledger-settings-query.service';

import { MAX_AI_ACTIONS, type ActionInput, type ActionKind, type AiActionReviewDto } from './ai-actions.dto';

// 명시된 월과 두 금액 열이 있는 입력은 모델이 일부 행만 제안해도 원문 전체를 검토한다.
export function completeBudgetTable(actions: ActionInput[], message: string, categories: Map<string, string | undefined> | undefined): ActionInput[] {
  if (
    !categories ||
    !actions.some((a) => a.kind === 'monthlyBudget') ||
    !actions.some((a) => a.kind === 'carryover') ||
    actions.some((a) => !['monthlyBudget', 'carryover'].includes(a.kind) || a.mode !== 'set') ||
    /제외|빼고|말고|만\s*(반영|적용|변경|저장|수정)|기본\s*예산/.test(message)
  )
    return actions;
  const dates = [...message.matchAll(/(20\d{2})년\s*(1[0-2]|0?[1-9])월/g)];
  const date = dates[0];
  if (!date || dates.length !== 1) return actions;
  const month = date[1] + '-' + date[2]!.padStart(2, '0');
  if (actions.some((a) => a.month !== month && !(a.kind === 'carryover' && !a.month))) return actions;
  const lines = message
    .trim()
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (!/^(항목|분류)\s+예산\s+(시작\s*)?이월금$/.test(lines[0] ?? '')) return actions;
  const result: ActionInput[] = [];
  for (const line of lines.slice(1)) {
    const match = /^(.+?)\s+(\d{1,3}(?:,\d{3})+|\d+)원?\s+(-?(?:\d{1,3}(?:,\d{3})+|\d+))원?$/.exec(line);
    if (!match) {
      if (/\d\s*$/.test(line)) return actions;
      continue;
    }
    const ids = [...categories].filter(([, name]) => name === match[1]);
    const targetId = ids[0]?.[0];
    if (!targetId || ids.length !== 1 || result.some((a) => a.targetId === targetId)) return actions;
    for (const kind of ['monthlyBudget', 'carryover'] as const) {
      result.push({ kind, targetId, month, field: 'amount', mode: 'set', unit: '원', value: match[kind === 'monthlyBudget' ? 2 : 3]!.replaceAll(',', '') });
    }
  }
  if (result.length > MAX_AI_ACTIONS || actions.some((a) => !result.some((r) => r.kind === a.kind && r.targetId === a.targetId))) return actions;
  return result;
}

const countGroupedReviewTasks = (items: readonly AiActionReviewDto[]) => {
  const seenGroups = new Set<string>();
  let count = 0;
  for (const item of items) {
    if (!item.reason && item.targetId) {
      if (item.after != null && item.mode === 'set') {
        if (item.kind === 'carryover') {
          const key = `carryover:${item.month ?? ''}`;
          if (seenGroups.has(key)) continue;
          seenGroups.add(key);
        } else if (item.kind === 'monthlyBudget') {
          const key = `monthlyBudget:${item.month ?? ''}`;
          if (seenGroups.has(key)) continue;
          seenGroups.add(key);
        } else if (item.kind === 'defaultBudget') {
          const key = 'defaultBudget';
          if (seenGroups.has(key)) continue;
          seenGroups.add(key);
        }
      } else if (item.month && (item.kind === 'expenseEdit' || item.kind === 'incomeEdit')) {
        const key = item.kind;
        if (seenGroups.has(key)) continue;
        seenGroups.add(key);
      }
    }
    count += 1;
  }
  return count;
};

// 검토 가능 여부만 확정된 단계다. 모델이 저장이나 삭제가 끝났다고 답해도 실행 결과로 전달하지 않는다.
export const describeActionReply = (reviews: AiActionReviewDto[]) => {
  const ready = reviews.filter((item) => !item.reason);
  if (!ready[0]) return '진행할 수 없는 이유를 확인해 주세요.';
  const totalTasks = countGroupedReviewTasks(reviews);
  const readyTasks = countGroupedReviewTasks(ready);
  if (ready.length !== reviews.length) return `${totalTasks}건 중 ${readyTasks}건을 검토할 수 있어요. 나머지는 진행할 수 없는 이유를 함께 표시했어요.`;
  if (readyTasks > 1) return `${readyTasks}건을 검토할 수 있어요. 아직 변경된 내용은 없어요.`;

  const { kind, value, assetDraft } = ready[0];
  if (kind === 'assetCreate' || kind === 'categoryCreate' || kind === 'outsiderCreate') {
    const type = kind === 'categoryCreate' ? '분류를' : kind === 'outsiderCreate' ? '미참여 구성원을' : assetDraft?.kind === 'liability' ? '부채를' : '자산을';
    const name = value && value.length <= 24 && !/[\n\r]/.test(value) ? `‘${value}’ ` : '';
    return `${name}${type} 추가할 준비가 됐어요. 아직 저장되지 않았어요.`;
  }
  if (kind === 'incomeEdit' && ready[0].previousStatus) {
    const both = ready[0].paymentDate && ready[0].paymentDate !== ready[0].previousPaymentDate && ready[0].field === 'status' && ready[0].previousStatus !== value;
    return both ? '저장 전에 입금일과 입금 상태를 확인해 주세요.' : '수입 변경 내용을 확인해 주세요. 아직 저장되지 않았어요.';
  }
  if (kind.endsWith('Delete')) return '삭제할 대상을 확인해 주세요. 아직 삭제되지 않았어요.';
  if (kind === 'invite' || kind === 'reinvite') return '초대할 정보를 확인해 주세요. 아직 초대를 보내지 않았어요.';
  if (kind === 'cardCreate') return '검색할 카드를 확인해 주세요. 아직 등록되지 않았어요.';
  if (kind === 'charge') return '충전할 크레딧을 확인해 주세요. 아직 결제되지 않았어요.';
  return '변경할 내용을 확인해 주세요. 아직 반영되지 않았어요.';
};

const ownerOnly = new Set<ActionKind>(['ledgerDelete', 'taxToggle', 'transferOwner', 'trial', 'planChange', 'planSchedule', 'planCancel', 'charge']);
const managers = new Set<ActionKind>([
  'ledgerEdit',
  'cardOrder',
  'assetOrder',
  'categoryCreate',
  'categoryEdit',
  'categoryDelete',
  'categoryOrder',
  'categoryDisable',
  'categoryRestore',
  'defaultBudget',
  'monthlyBudget',
  'carryover',
  'invite',
  'reinvite',
  'memberRole',
  'memberRemove',
  'outsiderCreate',
  'outsiderDelete',
  'outsiderEdit',
  'outsiderTax',
  'aiShared'
]);

/** 작업 화면을 열기 전의 안내용 검사다. 저장 권한은 각 도메인 API가 최신 상태로 다시 검사한다. */
export const actionPermission = (kind: ActionKind, role: string) => {
  if (ownerOnly.has(kind) && role !== 'owner') return '가계부 소유자만 할 수 있어요.';
  if (managers.has(kind) && role !== 'owner' && role !== 'admin') return '가계부 소유자 또는 관리자만 할 수 있어요.';
  if (kind === 'ledgerLeave' && role === 'owner') return '소유자는 가계부를 나갈 수 없어요. 먼저 소유권을 이전해 주세요.';
};

/** 원화와 소수점 여섯 자리까지의 보유량을 같은 정수 척도로 계산한다. 단위가 다른 증감은 추측하지 않는다. */
export const changeAmount = (before: string, value: string, mode: ActionInput['mode'], quantity: boolean) => {
  const pattern = quantity ? /^\d{1,15}(?:\.\d{1,6})?$/ : /^-?\d{1,15}$/;
  if (!mode || !pattern.test(before) || !pattern.test(value) || (mode !== 'set' && value.startsWith('-'))) return null;
  const scale = (raw: string) => {
    const [whole, part = ''] = raw.split('.');
    return BigInt(whole + part.padEnd(6, '0'));
  };
  const result = mode === 'set' ? scale(value) : scale(before) + (mode === 'add' ? 1n : -1n) * scale(value);
  if (quantity && result < 0n) return null;
  const digits = (result < 0n ? -result : result).toString().padStart(7, '0');
  const text = (result < 0n ? '-' : '') + digits.slice(0, -6) + ('.' + digits.slice(-6)).replace(/\.?0+$/, '');
  return pattern.test(text) ? text : null;
};

export const prepareBalance = (
  review: AiActionReviewDto,
  asset: Awaited<ReturnType<LedgerSettingsQueryService['get']>>['assets'][number],
  state: { balance: string | null; quantity: string | null; quantityUnit: string | null; version: string }
) => {
  const quantity = state.balance === null;
  const metal = metalForSubtype(asset.subtype);
  const unit = quantity ? (metal ? (state.quantityUnit ?? '돈') : asset.currency) : '원';
  const before = quantity ? (state.quantity ?? '0') : (state.balance ?? '0');
  const desired = review.unit === 'KRW' ? '원' : review.unit;
  if (!unit || (desired && desired !== unit && !(metal && review.mode === 'set' && METAL_UNIT_VALUES.some((unit) => unit === desired))))
    return ask(review, '현재 보유 단위와 요청한 단위가 달라요. 단위와 수량을 확인해 주세요.');
  if (quantity && !desired) return ask(review, '보유량과 단위를 함께 알려 주세요.');
  const after = changeAmount(before, review.value ?? '', review.mode, quantity);
  if (after === null || !updateAssetBalanceSchema.safeParse({ version: state.version, ...(quantity ? { quantity: after } : { balance: after }) }).success)
    return ask(review, '변경할 금액 또는 수량과 증감 방향을 확인해 주세요.');
  if (before === after && (!desired || desired === unit)) return '이미 요청한 값과 같아요.';
  Object.assign(review, { before: before + ' ' + unit, after, quantity, unit: desired ?? unit, version: state.version });
};

export const categoryRestriction = (
  kind: ActionKind,
  category: Awaited<ReturnType<LedgerSettingsQueryService['get']>>['categories'][number],
  settings: Awaited<ReturnType<LedgerSettingsQueryService['get']>>
) => {
  const linked = settings.recurringRules.some((rule) => rule.categoryId === category.id);
  if (kind === 'categoryDelete') {
    if (linked) return '고정 지출에 연결된 분류는 삭제할 수 없어요.';
    if (category.hasTransactions) return '거래 내역이 있는 분류는 삭제할 수 없어요.';
    if (category.hasInitialCarryover) return '시작 이월금이 기록된 분류는 삭제할 수 없어요.';
  }
  if (kind === 'categoryDisable') {
    if (linked) return '고정 지출에 연결된 분류는 비활성화할 수 없어요.';
    if (category.hasFutureTransactions) return '미래 월 예정 거래가 있어 비활성화할 수 없어요.';
    if (category.hasActiveInstallments) return '진행 중인 할부가 있어 비활성화할 수 없어요.';
    if (!settings.categories.some((c) => c.id !== category.id && c.status === 'active')) return '다른 활성 분류가 최소 한 개 필요해요.';
  }
  if (kind === 'categoryRestore' && category.status === 'active') return '이미 사용 중인 분류예요.';
  if (kind !== 'categoryRestore' && category.status !== 'active') return '사용 중지된 분류예요. 먼저 복원해 주세요.';
};

// 확인만 필요한 삭제·복원 등은 대상과 권한 검사로 충분하다. 그 외에는 빈 편집기를 열지 않는다.
const requiredValues: Partial<Record<ActionKind, string>> = {
  assetOrder: '원하는 자산 순서',
  cardOrder: '원하는 카드 순서',
  categoryOrder: '원하는 분류 순서',
  cardCreate: '카드사 또는 카드 상품명',
  installmentPrepay: '선결제 금액',
  fundAdjustment: '보정할 금액',
  categoryEdit: '새 분류명',
  ledgerEdit: '새 가계부 이름',
  ledgerDefault: '현재 가계부 또는 마지막으로 본 가계부 중 기본으로 사용할 항목',
  themeChange: '변경할 화면 테마(시스템, 라이트, 다크)',
  memberRole: '변경할 역할(관리자 또는 구성원)',
  outsiderCreate: '추가할 구성원 이름',
  outsiderEdit: '변경할 구성원 이름',
  memberTax: '변경할 세무 항목과 값',
  outsiderTax: '변경할 세무 항목과 값',
  aiPersonal: '추가할 개인 규칙',
  aiShared: '추가할 공통 규칙',
  planChange: '변경할 플랜',
  planSchedule: '유지할 구성원',
  charge: '충전할 크레딧 수'
};

const editFields: Partial<Record<ActionKind, string[]>> = {
  assetEdit: ['name', 'institution', 'memo', 'status', 'isPrivate'],
  cardEdit: ['name', 'lastFour', 'day', 'paymentAssetId', 'fundingAssetId', 'status'],
  expenseEdit: ['name', 'memo', 'cardId', 'assetId', 'categoryId', 'amount', 'cardPoints'],
  incomeEdit: ['title', 'payer', 'paymentDate', 'assetId', 'status', 'amount'],
  ruleEdit: ['name', 'title', 'payer', 'day', 'amount', 'status', 'categoryId', 'assetId', 'cardId', 'memo']
};

/** 권한·상태 제한과 사용자 답변으로 해결 가능한 누락을 구분한다. 재검사 API에서도 같은 사유로 실행을 막는다. */
export type CheckedAction = AiActionReviewDto & { needsInput?: boolean };
export const ask = (item: CheckedAction, question: string) => {
  item.needsInput = true;
  return question;
};

export const missingActionInput = (item: AiActionReviewDto) => {
  const { kind, value, field } = item;
  if (kind === 'invite' && (!value || !item.inviteEmail))
    return !value && !item.inviteEmail ? '초대할 분의 이름과 이메일 주소를 알려 주세요.' : !value ? '초대할 분의 이름을 알려 주세요.' : '초대할 분의 이메일 주소를 알려 주세요.';
  if (requiredValues[kind] && !value) return requiredValues[kind] + ' 정보를 알려 주세요.';
  if (kind === 'categoryEdit' || kind === 'ledgerEdit') item.field = 'name';
  if (editFields[kind] && (!field || !editFields[kind].includes(field) || !value)) return '어떤 항목을 어떤 값으로 바꿀까요?';
  if (field === 'cardPoints') {
    const points = value?.trim().replace(/\s*(?:P|포인트)$/i, '');
    if (kind !== 'expenseEdit' || (item.mode && item.mode !== 'set') || !points || !/^(?:\d{1,15}|\d{1,3}(?:,\d{3}){1,4})$/.test(points)) return '변경 후 적립 포인트를 0 이상의 정수로 알려 주세요.';
    item.value = points.replaceAll(',', '');
  }
  if (field === 'lastFour' && !/^\d{4}$/.test(value ?? '')) return '카드 끝 네 자리를 알려 주세요.';
  if (field === 'day' && !/^(?:[1-9]|[12]\d|3[01])$/.test(value ?? '')) return '1일부터 31일 사이의 날짜를 알려 주세요.';
  if (kind === 'planChange' && !['free', 'basic', 'plus', 'family'].includes(value ?? '')) return '변경할 플랜을 알려 주세요.';
  if (kind === 'themeChange' && !['system', 'light', 'dark'].includes(value ?? '')) return '변경할 화면 테마(시스템, 라이트, 다크)를 알려 주세요.';
  if (kind === 'installmentPrepay') {
    if (!/^[1-9]\d{0,14}$/.test(value ?? '') || (item.unit && !['원', 'KRW'].includes(item.unit))) return '금액을 1원 이상의 원화 정수로 알려 주세요.';
  } else if (kind === 'fundAdjustment' || (field === 'amount' && kind !== 'assetBalance' && kind !== 'receive')) {
    if (!item.mode || !/^-?\d{1,15}$/.test(value ?? '')) return '금액과 변경 방법(지정·추가·차감)을 알려 주세요.';
  }
};

// 모델이 한 수입의 날짜와 상태를 나눠 제안해도 검증과 저장은 같은 편집기에서 한 번만 한다.
export const mergeIncomeChanges = (actions: ActionInput[], text: string, today: string) => {
  const edits = actions.filter((a) => a.kind === 'incomeEdit');
  const merged = new Map<ActionInput, ActionInput>();
  const consumed = new Set<ActionInput>();
  for (const status of edits) {
    if (status.field !== 'status' || !status.targetId) continue;
    const same = edits.filter((item) => item.targetId === status.targetId);
    const date = same.find((a) => a.field === 'paymentDate');
    if (same.length === 2 && date?.value && (!status.paymentDate || status.paymentDate === date.value)) {
      merged.set(status, { ...status, paymentDate: date.value });
      consumed.add(date);
    } else if (
      actions.length === 1 &&
      status.value === 'received' &&
      !status.paymentDate &&
      /오늘.{0,12}(받았|입금됐|입금받|선입금|들어왔)/.test(text) &&
      !/어제|내일|아니|말고|못\s*받|않았/.test(text)
    ) {
      merged.set(status, { ...status, paymentDate: today });
    }
  }
  return actions.filter((item) => !consumed.has(item)).map((item) => merged.get(item) ?? item);
};
