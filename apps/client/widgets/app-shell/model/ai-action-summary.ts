import { ASSET_SUBTYPES_BY_KIND } from '@repo/domain';

import { PLAN_OPTIONS } from '@/features/ledger-plan';
import { formatWon } from '@/shared/lib';
import type { AiActionReviewDto } from '@/shared/types';

// 금액과 보유량은 단위와 소수점 정밀도를 유지한다. 최종 확인창도 같은 값을 사용한다.
export const describeChange = ({ before, after, unit, quantity }: AiActionReviewDto) => {
  const previous = before?.match(/^(-?\d{1,15}) 원$/);
  const from = previous ? formatWon(Number(previous[1])) : before?.replace(/ 돈$/, '돈');
  const to = unit === '원' && after && /^-?\d{1,15}$/.test(after) ? formatWon(Number(after)) : [after, unit].filter(Boolean).join(unit === '돈' ? '' : ' ');
  const subject = quantity ? '보유량' : '잔액';
  return { from, to, subject };
};

type Summary = { changes?: { field: string; from: string; to: string }[]; operation: string; title?: string; amount?: string; detail?: string };
const fields = {
  name: '새 이름',
  memo: '메모',
  institution: '금융기관',
  lastFour: '카드 끝자리',
  title: '제목',
  payer: '지급처',
  paymentDate: '입금일',
  day: '매월',
  paymentAssetId: '결제 계좌',
  fundingAssetId: '출금 계좌',
  assetId: '계좌',
  cardId: '결제 카드',
  categoryId: '분류',
  amount: '금액',
  status: '상태',
  isPrivate: '공개 여부'
};

// 서버 라벨의 첫 구분자 뒤는 대상 이름이다. 이름 자체에 포함된 구분자는 유지한다.
export const splitActionLabel = (label: string) => {
  const [operation, ...parts] = label.split(' · ');
  return { operation: operation || label, target: parts.join(' · ') };
};

// 작업마다 대표 정보만 고른다. 그리기와 실행은 모든 종류가 같은 카드에서 처리한다.
export const actionSummary = (item: AiActionReviewDto): Summary => {
  const { kind, field, assetDraft } = item;
  const value = item.value ?? '';
  const { operation, target } = splitActionLabel(item.label);
  const summary = { operation, title: target };
  if (item.reason) return { ...summary, title: target || (kind === 'assetCreate' || kind === 'categoryCreate' ? value : '') };
  if (kind === 'incomeEdit' && item.previousStatus) {
    const changes: NonNullable<Summary['changes']> = [];
    if (item.paymentDate && item.paymentDate !== item.previousPaymentDate) changes.push({ field: '입금일', from: item.previousPaymentDate ?? '미정', to: item.paymentDate });
    const states = { received: '입금 완료', pending: '입금 예정' };
    if (field === 'status' && (value === 'received' || value === 'pending') && item.previousStatus !== value)
      changes.push({ field: '입금 상태', from: states[item.previousStatus], to: states[value] });
    return {
      operation: '수입 변경',
      title: target,
      detail: [item.payer, !item.paymentDate && item.previousPaymentDate].filter(Boolean).join(' · '),
      amount: item.netAmount ? formatWon(Number(item.netAmount)) : undefined,
      changes
    };
  }
  if (kind === 'assetCreate' && assetDraft) {
    const { kind: group, subtype, institution, quantity, balance } = assetDraft;
    const type = group && ASSET_SUBTYPES_BY_KIND[group].find((option) => option.value === subtype)?.label;
    return {
      operation: group === 'liability' ? '부채 추가' : '자산 추가',
      title: value,
      amount: quantity != null ? [quantity, item.unit].filter(Boolean).join(item.unit === '돈' ? '' : ' ') : balance != null ? formatWon(Number(balance)) : undefined,
      detail: [institution, type, assetDraft.isPrivate ? '비공개' : null].filter(Boolean).join(' · ')
    };
  }
  if (kind === 'categoryCreate')
    return { operation, title: value, amount: formatWon(Number(item.defaultBudget ?? 0)), detail: (item.categoryType === 'saving_investment' ? '저축성' : '소비성') + ' · 기본 예산' };
  if (kind === 'invite') return { operation, title: value, detail: item.inviteEmail ?? undefined };
  if (kind === 'ledgerDefault') return { operation, title: value === 'last' ? '마지막으로 본 가계부' : '현재 가계부' };
  if (kind === 'themeChange') return { operation, title: value === 'dark' ? '다크 모드' : value === 'light' ? '라이트 모드' : '시스템 설정' };
  if (kind === 'openProfile') return { operation, title: '내 정보' };
  if (kind === 'charge') return { operation, title: Number(value).toLocaleString('ko-KR') + ' 크레딧' };
  if (kind === 'planChange') return { operation, title: PLAN_OPTIONS.find((plan) => plan.code === value)?.name ?? '플랜 선택' };
  if (kind === 'taxToggle') return { operation: '세무 기록 설정', title: value === 'true' ? '세무 기록 켜기' : '세무 기록 끄기' };
  if (item.before) {
    const { from, to, subject } = describeChange(item);
    return { ...summary, operation: kind === 'assetBalance' ? subject + ' 변경' : operation, amount: to, detail: '변경 전 ' + from };
  }
  // 상태 코드는 작업별로 해석하되, 이름으로 입력된 같은 단어는 원문을 유지한다.
  if (kind === 'fundStatus' || field === 'status' || (!field && ['assetEdit', 'cardEdit', 'ruleEdit'].includes(kind) && ['active', 'inactive', 'paused'].includes(value))) {
    let detail = '상태 확인';
    if (kind === 'assetEdit' || kind === 'cardEdit') detail = value === 'active' ? '사용 중지 → 다시 사용' : value === 'inactive' ? '사용 중 → 사용 중지' : detail;
    if (kind === 'ruleEdit') detail = value === 'active' ? '일시 중지 → 재개' : value === 'paused' ? '사용 중 → 일시 중지' : detail;
    if (kind === 'incomeEdit') detail = value === 'received' ? '입금 완료' : value === 'pending' ? '입금 예정' : detail;
    if (kind === 'fundStatus') detail = value === 'paid' ? '납부 완료' : value === 'pending' ? '납부 대기' : value === 'needs_preparation' ? '납부 준비' : detail;
    return { ...summary, detail };
  }
  if (kind === 'assetEdit' && field === 'isPrivate') return { ...summary, detail: value === 'true' ? '공개 → 비공개' : value === 'false' ? '비공개 → 공개' : '공개 여부 확인' };
  if (kind === 'memberRole') return { ...summary, detail: '변경할 역할 · ' + value };
  if (field === 'cardPoints') return { ...summary, detail: '적립 포인트 · ' + Number(value).toLocaleString('ko-KR') + 'P' };
  if (field === 'day') return { ...summary, detail: (kind === 'cardEdit' ? '결제일' : '실행일') + ' · 매월 ' + value + '일' };
  if ((field === 'amount' || kind === 'installmentPrepay' || kind === 'receive') && /^-?\d{1,15}$/.test(value))
    return { ...summary, amount: (item.mode === 'subtract' ? '차감 ' : item.mode === 'add' ? '추가 ' : '') + formatWon(Number(value)) };
  // 연결 대상의 ID는 화면에 노출하지 않는다. 서버가 확인한 표시명만 사용한다.
  if (field?.endsWith('Id')) return { ...summary, detail: fields[field] + ' 변경' };
  if (kind === 'aiPersonal' || kind === 'aiShared') return { ...summary, detail: value };
  if (!target) return { operation, title: value };
  return { ...summary, detail: value && field ? fields[field] + ' · ' + value : value };
};
