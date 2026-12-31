import { HttpException, Injectable } from '@nestjs/common';
import { CREDIT_PACK_CODE_VALUES, getKstDateParts } from '@repo/domain';
import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DatabaseService } from '../../infra/database/database.service';
import { expenseOccurrences, expenses, incomeItems, incomes } from '../../infra/database/schema';
import { AssetsService } from '../assets/assets.service';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { PAYMENT_ACCOUNT_SUBTYPES } from '../expenses/expense-payment';
import { ExpensesService } from '../expenses/expenses.service';
import { FundsService } from '../funds/funds.service';
import { assertReceivedIncomeDateIsNotFuture } from '../incomes/incomes.service';
import { InstallmentsService } from '../installments/installments.service';
import { LedgerMonthsService } from '../ledger-months/ledger-months.service';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';
import { createCategorySchema } from '../ledger-settings/budget/ledger-budget.dto';
import { LedgerSettingsQueryService } from '../ledger-settings/ledger-settings-query.service';
import { LedgerMemberSettingsService } from '../ledger-settings/members/ledger-member-settings.service';
import { LedgerPlanService } from '../ledger-settings/plan/ledger-plan.service';
import { ReceivablesService } from '../receivables/receivables.service';
import { SettlementMonthlyService } from '../settlement/settlement-monthly.service';

import { actionPermission, ask, categoryRestriction, changeAmount, missingActionInput, prepareBalance, type CheckedAction } from './ai-action-policy';
import { ACTION_LABELS, type ActionInput, type AiActionReviewDto } from './ai-actions.dto';
import { prepareAssetCreation } from './ai-asset-draft';

type Auth = AuthenticatedRequest['authenticated'];
type KeyContext = Pick<Awaited<ReturnType<LedgerAccessService['resolve']>>, 'key' | 'nameVersion'>;
type Targets = Map<string, Map<string, string | undefined>>;
const targetGroups: Record<string, string> = {
  fundStatus: 'get_expenses',
  fundAdjustment: 'assets',
  assetBalance: 'assets',
  assetEdit: 'assets',
  assetDelete: 'assets',
  cardEdit: 'cards',
  cardDelete: 'cards',
  ruleEdit: 'recurringRules',
  ruleDelete: 'recurringRules',
  categoryEdit: 'categories',
  categoryDelete: 'categories',
  categoryDisable: 'categories',
  categoryRestore: 'categories',
  defaultBudget: 'categories',
  monthlyBudget: 'categories',
  carryover: 'categories',
  memberRole: 'members',
  memberRemove: 'members',
  transferOwner: 'members',
  memberTax: 'members',
  reinvite: 'members',
  outsiderEdit: 'outsiders',
  outsiderDelete: 'outsiders',
  outsiderTax: 'outsiders',
  expenseEdit: 'get_expenses',
  expenseDelete: 'get_expenses',
  incomeEdit: 'get_incomes',
  incomeDelete: 'get_incomes',
  installmentDelete: 'get_installments',
  installmentPrepay: 'get_installments',
  receive: 'get_receivables'
};
const unknownTarget = '대상을 하나로 확인할 수 없어요. 이름이나 날짜, 금액을 더 알려 주세요.';

/** 이번 대화에서 실제 반환한 항목만 기록해 다른 가계부나 다른 유형의 ID가 섞이지 않게 한다. */
export const collectActionTargets = (targets: Targets, tool: string, result: unknown) => {
  if (!result || typeof result !== 'object') return;
  for (const [field, rows] of Object.entries(result)) {
    const group = tool === 'get_ledger_settings' ? field : field === 'items' ? tool : null;
    if (!group || !Array.isArray(rows)) continue;
    const ids = targets.get(group) ?? new Map<string, string | undefined>();
    for (const row of rows) {
      const parsed = z.object({ id: z.string().uuid(), name: z.string().nullish() }).safeParse(row);
      if (!parsed.success) continue;
      // 후보 질문에는 이 요청에서 실제로 읽은 표시 정보만 사용하고 ID는 노출하지 않는다.
      if (group === 'get_incomes') {
        const candidate = z.object({ title: z.string(), payer: z.string().nullish(), paymentDate: z.string().nullish(), netAmount: z.number(), status: z.string() }).safeParse(row);
        if (candidate.success) {
          const { title, payer, paymentDate, netAmount, status } = candidate.data;
          ids.set(parsed.data.id, [paymentDate ?? '날짜 미정', title, payer, netAmount.toLocaleString('ko-KR') + '원', status === 'pending' ? '입금 예정' : '입금 완료'].filter(Boolean).join(' · '));
          continue;
        }
      }
      ids.set(parsed.data.id, parsed.data.name ?? undefined);
    }
    targets.set(group, ids);
  }
};

/** 모델의 작업 제안을 실제 데이터에 대조한다. 각 제안의 차단 사유만 반환하고 변경 API는 호출하지 않는다. */
@Injectable()
export class AiActionsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly monthly: SettlementMonthlyService,
    private readonly months: LedgerMonthsService,
    private readonly funds: FundsService,
    private readonly receipts: ReceivablesService,
    private readonly crypto: CryptoService,
    private readonly access: LedgerAccessService,
    private readonly settings: LedgerSettingsQueryService,
    private readonly plans: LedgerPlanService,
    private readonly assets: AssetsService,
    private readonly members: LedgerMemberSettingsService,
    private readonly expensesService: ExpensesService,
    private readonly installmentsService: InstallmentsService
  ) {}

  async review(auth: Auth, ledgerId: string, secret: string, requests: ActionInput[], targets?: Targets, chatKey?: KeyContext) {
    const raw = await this.settings.get(auth, ledgerId, secret);
    const settings = { ...raw, ledger: { ...raw.ledger, role: raw.ledger.role === 'admin' || raw.ledger.role === 'owner' ? raw.ledger.role : ('member' as const) } };
    const plan = requests.some((r) => ['invite', 'trial', 'planChange', 'planSchedule', 'planCancel', 'charge'].includes(r.kind)) ? await this.plans.getPlan(auth, ledgerId, secret) : null;
    const states = requests.some((r) => r.kind === 'assetBalance' || r.kind === 'assetDelete' || (r.kind === 'assetEdit' && r.value === 'inactive' && (!r.field || r.field === 'status')))
      ? await this.assets.getAssetStates(auth, ledgerId, secret)
      : [];
    const results: CheckedAction[] = [];
    const monthlyData = new Map<string, Awaited<ReturnType<SettlementMonthlyService['getMonthly']>>>();
    let createdMonths: string[] | undefined;
    // 채팅은 이미 복호화한 키를 빌린다. 독립적인 재검사에서 발급받은 키만 이 요청이 폐기한다.
    let context = chatKey;
    try {
      for (const input of requests) {
        const { kind, targetId: id } = input;
        const item: CheckedAction = { ...input, label: ACTION_LABELS[kind] };
        const group = targetGroups[kind];
        const denied = actionPermission(kind, settings.ledger.role);
        try {
          if (denied) item.reason = denied;
          else if (item.paymentDate && (kind !== 'incomeEdit' || !['paymentDate', 'status'].includes(item.field ?? ''))) item.reason = ask(item, '입금일과 함께 변경할 입금 상태를 확인해 주세요.');
          else if (
            kind !== 'assetBalance' &&
            (input.field === 'amount' || ['fundAdjustment', 'monthlyBudget', 'carryover', 'defaultBudget'].includes(kind)) &&
            input.unit &&
            !['원', 'KRW'].includes(input.unit)
          )
            item.reason = ask(item, '원화로 변경할 금액을 알려 주세요.');
          else if (group && (!id || (targets && !targets.get(group)?.has(id)))) {
            const candidates = group === 'get_incomes' ? Array.from(targets?.get(group)?.values() ?? []).filter(Boolean) : [];
            item.reason = ask(
              item,
              candidates.length > 1 && candidates.length <= 5 ? '어느 수입인지 번호로 알려 주세요.\n' + candidates.map((name, index) => `${index + 1}. ${name}`).join('\n') : unknownTarget
            );
          } else if (
            input.field &&
            ['paymentAssetId', 'fundingAssetId', 'assetId', 'cardId', 'categoryId'].includes(input.field) &&
            targets &&
            !targets.get(input.field === 'cardId' ? 'cards' : input.field === 'categoryId' ? 'categories' : 'assets')?.has(input.value ?? '')
          )
            item.reason = ask(item, '연결할 항목을 확인할 수 없어요. 이름을 더 구체적으로 알려 주세요.');
          else if (group?.startsWith('get_') && id) {
            context ??= await this.access.resolve(auth, ledgerId, secret);
            item.reason = await this.checkTransaction(auth, ledgerId, secret, item, id, context);
            // 거래와 연결할 대상 모두 재검사한다. 이전 대화에서 선택한 카드·계좌가 사용 중지됐을 수 있다.
            if (!item.reason && (kind === 'expenseEdit' || kind === 'incomeEdit')) {
              if (item.field === 'cardId') {
                const card = settings.cards.find((c) => c.id === item.value);
                if (!card || card.status !== 'active') item.reason = ask(item, '사용 중인 결제 카드를 알려 주세요.');
                else item.label += ' → ' + card.name;
              } else if (item.field === 'assetId') {
                const asset = settings.assets.find((a) => a.id === item.value);
                if (!asset || asset.inactive || (kind === 'incomeEdit' ? asset.subtype !== 'bank_account' : !PAYMENT_ACCOUNT_SUBTYPES.has(asset.subtype)))
                  item.reason = ask(item, '사용 중인 입출금 계좌를 알려 주세요.');
                else item.label += ' → ' + asset.name;
              } else if (item.field === 'categoryId') {
                const category = settings.categories.find((c) => c.id === item.value);
                if (!category || category.status !== 'active') item.reason = ask(item, '사용 중인 분류를 알려 주세요.');
                else item.label += ' → ' + category.name;
              }
            }
          } else if (kind === 'confirmTransactions' && !(await this.funds.getConfirmations(auth, ledgerId, secret)).items.length) item.reason = '확인할 입출금이 없어요.';
          else if (kind === 'planChange' && plan?.plan === input.value && plan.status !== 'trial') item.reason = '이미 사용 중인 플랜이에요.';
          else if (kind === 'trial' && !plan?.trialEligible) item.reason = '무료 플랜과 사용 가능한 체험 이용권이 필요해요.';
          else if (kind === 'planSchedule' && plan?.scheduledChange?.targetPlan !== 'plus') item.reason = '예약된 플러스 플랜 전환이 없어요.';
          else if (kind === 'planCancel' && !plan?.scheduledChange) item.reason = '취소할 플랜 전환 예약이 없어요.';
          else if (kind === 'charge' && plan?.plan === 'free' && plan.status !== 'trial') item.reason = '유료 플랜이나 무료 체험 중에만 충전할 수 있어요.';
          else if (kind === 'invite' && plan && settings.members.filter((m) => !m.invitationExpired).length >= plan.seatLimit) item.reason = '현재 플랜의 참여 정원에 도달했어요.';
          else {
            item.reason = await this.checkSettings(item, settings, states);
            // 고정 거래 수정은 예약 기능이 없다. 지정한 월이 실제 다음 생성월인 경우만 제안한다.
            if (!item.reason && kind === 'ruleEdit' && item.month) {
              createdMonths ??= (await this.months.getLedgerMonthKeys(auth, ledgerId, secret)).createdMonthKeys;
              const last = createdMonths.at(-1);
              if (createdMonths.includes(item.month)) item.reason = '이미 생성된 장부예요. 해당 월의 거래와 이후 고정 거래를 따로 수정해 주세요.';
              else if (!last || new Date(Date.UTC(Number(last.slice(0, 4)), Number(last.slice(5)), 1)).toISOString().slice(0, 7) !== item.month)
                item.reason = '고정 거래는 새로 만드는 장부부터 바뀌어요. 특정 월부터 변경하도록 예약할 수 없어요.';
            }
            if (!item.reason && (kind === 'monthlyBudget' || kind === 'carryover' || kind === 'fundAdjustment')) {
              item.reason = await this.checkPeriod(auth, ledgerId, secret, item, monthlyData);
            }
          }
        } catch (error) {
          if (!(error instanceof HttpException) || ![400, 403, 404, 409].includes(error.getStatus())) throw error;
          item.reason = error.message;
        }
        // 이름이 별도 프로필에 있는 구성원은 조회 도구가 반환한 표시명만 쓴다.
        if (id && (group === 'members' || group === 'outsiders')) {
          const name = targets?.get(group)?.get(id);
          if (name) item.label += ' · ' + name;
        }
        if (!item.reason && kind === 'incomeEdit' && id && requests.filter((a) => a.kind === kind && a.targetId === id && (a.field === 'paymentDate' || a.field === 'status')).length > 1)
          item.reason = ask(item, '입금일과 입금 상태를 하나로 확인해 주세요.');
        if (!item.reason) {
          const question = missingActionInput(item);
          if (question) item.reason = ask(item, question);
        }
        if (!targets) delete item.needsInput;
        results.push(item);
      }
      this.applyBatchCrossChecks(results);
      return results;
    } finally {
      if (!chatKey) context?.key.fill(0);
    }
  }

  /** 월별 금액은 해당 화면과 같은 조회 결과를 기준으로 계산한다. 기본 예산과 월별 예산을 섞지 않는다. */
  private applyBatchCrossChecks(results: CheckedAction[]) {
    const claimedCategoryNames = new Set<string>();
    const seenDestructiveTargets = new Set<string>();
    for (const item of results) {
      if (item.reason) continue;
      if ((item.kind === 'categoryCreate' || (item.kind === 'categoryEdit' && item.field === 'name')) && item.value) {
        const normalized = item.value.trim();
        if (claimedCategoryNames.has(normalized)) {
          item.reason = '같은 요청 안에 같은 이름의 분류 변경이 중복되어 있어요.';
          continue;
        }
        claimedCategoryNames.add(normalized);
      }
      if (item.targetId && ['categoryDelete', 'categoryDisable', 'expenseDelete', 'incomeDelete', 'ruleDelete'].includes(item.kind)) {
        const key = `${item.kind}:${item.targetId}`;
        if (seenDestructiveTargets.has(key)) {
          item.reason = '같은 대상에 대한 작업이 중복되어 있어요.';
          continue;
        }
        seenDestructiveTargets.add(key);
      }
    }
  }

  private async checkPeriod(auth: Auth, ledgerId: string, secret: string, item: AiActionReviewDto, monthlyData: Map<string, Awaited<ReturnType<SettlementMonthlyService['getMonthly']>>>) {
    if (!item.month) return ask(item, '대상 장부의 연월을 알려 주세요.');
    const period = { year: Number(item.month.slice(0, 4)), month: Number(item.month.slice(5)) };
    if (item.kind === 'fundAdjustment') {
      const data = await this.funds.getFunds(auth, ledgerId, period, secret);
      const account = data.accounts.find((a) => a.id === item.targetId);
      if (!account) return '별도 납부 준비가 필요한 계좌만 보정할 수 있어요.';
      // 보정액의 실제 식별자는 출금 계좌와 납부 계좌의 조합이다.
      const sources = new Set(data.items.filter((r) => r.status === 'needs_preparation' && r.paymentAssetId === item.targetId).map((r) => r.fundingAssetId));
      for (const row of data.adjustments) if (row.assetId === item.targetId) sources.add(row.sourceAssetId);
      sources.delete(account.id);
      if (!sources.size) return '해당 계좌에 보정할 납부 준비 내역이 없어요.';
      if (sources.size > 1) return '연결된 출금 계좌가 여러 개예요. 납부 관리에서 출금 계좌별로 확인해 주세요.';
      const [source] = sources;
      const before = data.adjustments.find((row) => row.assetId === account.id && row.sourceAssetId === source)?.amount ?? '0';
      if (item.value) {
        const after = changeAmount(before, item.value, item.mode, false);
        if (!after) return ask(item, '변경할 납부 보정액을 원 단위로 알려 주세요.');
        Object.assign(item, { before: before + ' 원', after, unit: '원' });
      }
      return;
    }
    const data = monthlyData.get(item.month) ?? (await this.monthly.getMonthly(auth, ledgerId, period, secret));
    monthlyData.set(item.month, data);
    // 결산은 미생성 월에도 기본 예산을 반환하므로 실제 장부 존재 여부를 별도로 확인한다.
    if (!data.createdMonths.includes(period.month)) return '해당 월의 장부를 먼저 생성해 주세요.';
    const initial = item.kind === 'carryover';
    const before = initial ? data.initialCarryover?.categories.find((c) => c.id === item.targetId)?.amount : data.categories.find((c) => c.id === item.targetId)?.budget;
    if ((!initial && !data.hasMonthBudgets) || before === undefined) return '해당 월에 변경할 분류가 없어요. 장부와 분류를 확인해 주세요.';
    const after = changeAmount(String(before ?? 0), item.value ?? '', item.mode, false);
    if (!after || (!initial && after.startsWith('-'))) return ask(item, '변경할 금액을 확인해 주세요.');
    item.before = before === null ? '미입력' : before + ' 원';
    item.after = after;
    item.unit = '원';
  }

  private async checkSettings(item: AiActionReviewDto, settings: Awaited<ReturnType<LedgerSettingsQueryService['get']>>, states: Awaited<ReturnType<AssetsService['getAssetStates']>>) {
    const { kind, targetId: id } = item;
    // 이전 대화에서 field 없이 반환된 상태값도 재검사한다. 이름·메모에 직접 입력한 같은 단어는 보존한다.
    if (!item.field && ['assetEdit', 'cardEdit', 'ruleEdit'].includes(kind) && ['active', 'inactive', 'paused'].includes(item.value ?? '')) item.field = 'status';
    const ledger = settings.ledger;
    const group = targetGroups[kind];
    if (kind === 'ledgerDefault' && ((id && id !== ledger.id) || (item.value && !['last', 'current', ledger.name].includes(item.value)))) return '기본으로 지정할 가계부로 전환한 뒤 요청해 주세요.';
    if (kind === 'charge' && item.value && !CREDIT_PACK_CODE_VALUES.some((code) => code === item.value)) return ask(item, '충전 가능한 크레딧 팩을 선택해 주세요.');
    if (kind === 'assetCreate') {
      const question = prepareAssetCreation(item, ledger.memberId);
      if (question) return ask(item, question);
    }
    if (kind === 'categoryCreate') {
      // 신규 분류는 아직 ID가 없다. 최초 예산까지 생성 요청 하나로 검증해 저장 전 기존 예산에 섞이지 않게 한다.
      if (!item.value || (item.field && item.field !== 'name')) return ask(item, '추가할 분류 이름을 알려 주세요.');
      if (item.value.length > 24) return ask(item, '분류명은 24자 이내로 입력해 주세요.');
      const existing = settings.categories.find((c) => c.name === item.value);
      if (existing) return existing.status === 'active' ? '같은 이름의 분류가 이미 있어요.' : '사용 중지된 분류예요. 기존 분류를 복원해 주세요.';
      const parsed = createCategorySchema.safeParse({ name: item.value, type: item.categoryType ?? 'consumption', defaultBudget: item.defaultBudget ?? '0' });
      if (!parsed.success || (item.unit && !['원', 'KRW'].includes(item.unit))) return ask(item, '기본 예산은 0원 이상의 원화 정수로 알려 주세요.');
      item.field = 'name';
      item.categoryType = parsed.data.type;
      item.defaultBudget = parsed.data.defaultBudget;
    }
    if (kind === 'invite' && item.inviteEmail && !z.email().safeParse(item.inviteEmail).success) return ask(item, '초대할 이메일 주소를 확인해 주세요.');
    if (kind === 'cardCreate' && !settings.assets.some((a) => a.kind === 'cash_account' && a.subtype === 'bank_account' && !a.inactive)) return '카드를 등록하려면 사용 중인 생활비 통장이 필요해요.';
    if (kind === 'taxToggle') {
      if (item.value !== 'true' && item.value !== 'false') return ask(item, '세무 기록을 켤지 끌지 알려 주세요.');
      if (ledger.taxEnabled === (item.value === 'true')) return '이미 요청한 상태예요.';
      item.label = item.value === 'true' ? '세무 기록 켜기' : '세무 기록 끄기';
    }
    if (kind === 'categoryOrder') {
      const active = settings.categories.filter((c) => c.status === 'active');
      if (active.length < 2) return '활성 분류가 두 개 이상 있어야 순서를 변경할 수 있어요.';
      if (id && item.value && /^[1-9]\d*$/.test(item.value.trim())) {
        const fromIndex = active.findIndex((c) => c.id === id);
        const target = fromIndex >= 0 ? active[fromIndex] : undefined;
        if (!target) return ask(item, unknownTarget);
        const toIndex = Math.min(Number(item.value.trim()), active.length) - 1;
        if (fromIndex === toIndex) return '이미 요청한 순서예요.';
        const reordered = [...active];
        reordered.splice(fromIndex, 1);
        reordered.splice(toIndex, 0, target);
        item.label += ' · ' + target.name;
        item.value = reordered.map((c) => c.name).join(' > ');
      }
    }
    if (kind === 'cardOrder' || kind === 'assetOrder') {
      const isCard = kind === 'cardOrder';
      const rows = isCard ? settings.cards.map((row) => ({ id: row.id, name: row.name, group: row.cardType })) : settings.assets.map((row) => ({ id: row.id, name: row.name, group: row.kind }));
      const groups = rows.map((row) => row.group);
      if (new Set(groups).size === groups.length) return '같은 구분에 항목이 두 개 이상 있어야 순서를 변경할 수 있어요.';
      if (id && item.value && /^[1-9]\d*$/.test(item.value.trim())) {
        const target = rows.find((row) => row.id === id);
        if (!target) return ask(item, unknownTarget);
        const siblings = rows.filter((row) => row.group === target.group);
        if (siblings.length < 2) return '같은 구분에 항목이 두 개 이상 있어야 순서를 변경할 수 있어요.';
        const fromIndex = siblings.findIndex((row) => row.id === id);
        const toIndex = Math.min(Number(item.value.trim()), siblings.length) - 1;
        if (fromIndex === toIndex) return '이미 요청한 순서예요.';
        const reordered = [...siblings];
        reordered.splice(fromIndex, 1);
        reordered.splice(toIndex, 0, target);
        item.label += ' · ' + target.name;
        item.value = reordered.map((row) => row.name).join(' > ');
      }
    }
    if (group === 'assets') {
      const asset = settings.assets.find((a) => a.id === id);
      if (!asset) return ask(item, unknownTarget);
      item.label += ' · ' + asset.name;
      if (kind === 'fundAdjustment') {
        if (asset.inactive || !['bank_account', 'cash'].includes(asset.subtype)) return ask(item, '사용 중인 납부 계좌를 선택해 주세요.');
        return;
      }
      if (kind === 'assetBalance') {
        const state = states.find((s) => s.id === id);
        if (!state || state.version !== asset.version) return '자산 정보가 변경되었어요. 다시 확인해 주세요.';
        return prepareBalance(item, asset, state);
      }
      if (ledger.role === 'member' && asset.ownerMemberId !== ledger.memberId) return '본인 자산만 관리할 수 있어요.';
      if (kind === 'assetEdit' && item.field === 'isPrivate') {
        if (item.value !== 'true' && item.value !== 'false') return ask(item, '비공개로 전환할지 공개로 전환할지 알려 주세요.');
        const nextPrivate = item.value === 'true';
        if (asset.isPrivate === nextPrivate) return nextPrivate ? '이미 비공개 자산이에요.' : '이미 공개 자산이에요.';
        if (nextPrivate) {
          if (asset.ownerMemberId !== ledger.memberId) return '비공개 자산은 본인 명의로만 설정할 수 있어요.';
          if (settings.cards.some((c) => c.paymentAssetId === id || c.fundingAssetId === id)) return '연결된 카드가 있어 비공개로 전환할 수 없어요.';
          if (settings.recurringRules.some((r) => r.assetId === id || r.fundingAssetId === id)) return '연결된 고정 거래가 있어 비공개로 전환할 수 없어요.';
        }
      }
      if (kind === 'assetEdit' && item.field === 'status') {
        if (item.value !== 'active' && item.value !== 'inactive') return ask(item, '다시 사용할지 사용을 중지할지 알려 주세요.');
        if (asset.inactive === (item.value === 'inactive')) return asset.inactive ? '이미 사용 중지된 항목이에요.' : '이미 사용 중인 항목이에요.';
      }
      if (kind === 'assetDelete' || (kind === 'assetEdit' && item.field === 'status' && item.value === 'inactive')) {
        const state = states.find((s) => s.id === id);
        if (!state || state.version !== asset.version) return '자산 정보가 변경되었어요. 다시 확인해 주세요.';
        if (Number(state.balance) !== 0) {
          return kind === 'assetDelete' ? '잔액이 남아 있어 삭제할 수 없어요. 잔액을 먼저 확인해 주세요.' : '잔액이 남아 있어 사용을 중지할 수 없어요. 잔액을 먼저 확인해 주세요.';
        }
        if (settings.cards.some((c) => c.paymentAssetId === id || c.fundingAssetId === id)) return '연결된 카드가 있어요. 먼저 결제·출금 계좌를 변경해 주세요.';
        if (settings.recurringRules.some((r) => r.assetId === id)) return '연결된 고정 거래가 있어요. 먼저 고정 거래의 계좌를 변경해 주세요.';
      }
    } else if (group === 'cards') {
      const card = settings.cards.find((c) => c.id === id);
      if (!card) return ask(item, unknownTarget);
      item.label += ' · ' + card.name;
      if (ledger.role === 'member' && card.ownerMemberId !== ledger.memberId) return '본인 카드만 관리할 수 있어요.';
      if (kind === 'cardEdit' && item.field === 'status') {
        if (item.value !== 'active' && item.value !== 'inactive') return ask(item, '카드를 다시 사용할지 사용을 중지할지 알려 주세요.');
        if (card.status === item.value) return card.status === 'active' ? '이미 사용 중인 카드예요.' : '이미 사용 중지된 카드예요.';
        if (item.value === 'active' && settings.assets.some((a) => a.inactive && (a.id === card.paymentAssetId || a.id === card.fundingAssetId)))
          return '연결된 계좌가 사용 중지되어 있어요. 먼저 계좌를 다시 사용해 주세요.';
      }
      if (kind === 'cardEdit' && item.field === 'day' && card.cardType === 'debit') return '체크카드에는 결제일을 설정할 수 없어요.';
      if (kind === 'cardEdit' && item.field === 'day') {
        const days = settings.cardPaymentDaysByIssuer;
        const allowed = days?.[card.issuer] ?? (['BC카드', '비씨카드'].includes(card.issuer) ? days?.['BC바로카드'] : undefined);
        if (!/^(?:[1-9]|[12]\d|3[01])$/.test(item.value ?? '') || (allowed?.length && !allowed.includes(Number(item.value)))) return ask(item, '카드사에서 선택할 수 있는 결제일을 확인해 주세요.');
      }
      if (kind === 'cardEdit' && (item.field === 'paymentAssetId' || item.field === 'fundingAssetId')) {
        const account = settings.assets.find((a) => a.id === item.value && !a.inactive && a.subtype === 'bank_account');
        if (!account) return ask(item, '사용 중인 계좌를 선택해 주세요.');
        if (card.cardType === 'debit' && item.field === 'fundingAssetId') return '체크카드의 결제계좌와 출금계좌는 같아야 해요.';
        item.label += ' → ' + account.name;
      }
      if (kind === 'cardEdit' && item.field === 'status' && item.value === 'inactive' && settings.recurringRules.some((r) => r.cardId === id && r.status !== 'deleted')) {
        return '고정 지출에 연결된 카드는 사용 중지할 수 없어요.';
      }
      if (kind === 'cardDelete' && (card.futureInstallmentCount ?? 0) > 0) return '남은 할부 회차가 있는 카드는 삭제할 수 없어요.';
      if (kind === 'cardDelete' && settings.recurringRules.some((r) => r.cardId === id && r.status !== 'deleted')) return '고정 지출에 연결된 카드는 삭제할 수 없어요.';
    } else if (group === 'categories') {
      const category = settings.categories.find((c) => c.id === id);
      if (!category) return ask(item, unknownTarget);
      item.label += ' · ' + category.name;
      if (kind === 'carryover') item.month = ledger.firstMonth;
      if ((kind === 'monthlyBudget' || kind === 'carryover') && !item.month) return ask(item, '대상 장부의 연월을 알려 주세요.');
      if (['defaultBudget', 'monthlyBudget', 'carryover'].includes(kind) && (!item.value || !item.mode || !/^[-]?\d{1,15}$/.test(item.value))) return ask(item, '변경할 금액을 원 단위로 알려 주세요.');
      if (kind === 'defaultBudget' && item.value) {
        const after = changeAmount(category.defaultBudget ?? '0', item.value, item.mode, false);
        if (!after || after.startsWith('-')) return ask(item, '변경할 예산을 원 단위로 알려 주세요.');
        item.before = (category.defaultBudget ?? '0') + ' 원';
        item.after = after;
        item.unit = '원';
      }
      const restriction = categoryRestriction(kind, category, settings);
      if (restriction && kind === 'categoryDelete' && !categoryRestriction('categoryDisable', category, settings)) return restriction + ' 대신 사용을 중지하면 기존 내역을 유지할 수 있어요.';
      return restriction;
    } else if (group === 'recurringRules') {
      const rule = settings.recurringRules.find((r) => r.id === id);
      if (!rule) return ask(item, unknownTarget);
      item.ruleKind = rule.kind === 'income' ? 'income' : 'expense';
      item.label += ' · ' + (rule.title || rule.payer || '고정 거래');
      if (kind === 'ruleEdit' && item.field === 'status') {
        if (item.value !== 'active' && item.value !== 'paused') return ask(item, '고정 거래를 재개할지 일시 중지할지 알려 주세요.');
        if (item.value === rule.status) return rule.status === 'active' ? '이미 사용 중인 고정 거래예요.' : '이미 일시 중지된 고정 거래예요.';
      }
      if (kind === 'ruleEdit' && item.field === 'amount' && rule.kind === 'expense') {
        const before = String(rule.amount ?? 0);
        const after = changeAmount(before, item.value ?? '', item.mode, false);
        if (!after || after.startsWith('-')) return ask(item, '변경할 고정 지출 금액을 원 단위로 알려 주세요.');
        Object.assign(item, { before: before + ' 원', after, unit: '원' });
      }
    } else if (group === 'members') {
      const member = settings.members.find((m) => m.id === id);
      if (!member) return ask(item, unknownTarget);
      if (kind === 'memberTax') {
        if (!ledger.taxEnabled) return '가계부에서 먼저 세무 기록을 켜 주세요.';
        if (!member.pending && member.id !== ledger.memberId) return '참여 중인 구성원의 세무 정보는 본인만 변경할 수 있어요.';
        if (member.pending && ledger.role === 'member') return '초대 중인 구성원의 세무 정보는 소유자 또는 관리자만 변경할 수 있어요.';
      } else {
        if (member.role === '소유자' || member.id === ledger.memberId) return '본인 또는 소유자는 이 작업의 대상이 될 수 없어요.';
        if (kind === 'memberRole' && item.value && !['관리자', '구성원'].includes(item.value)) return ask(item, '역할은 관리자 또는 구성원으로 변경할 수 있어요. 소유권 이전은 별도로 요청해 주세요.');
        if (kind === 'memberRole' && member.role === item.value) return '이미 요청한 역할이에요.';
        if (kind === 'memberRemove' && !member.pending && member.role === '관리자' && ledger.role !== 'owner') return '소유자만 관리자를 내보낼 수 있어요.';
        if (kind === 'transferOwner' && member.pending) return '참여 중인 구성원에게만 소유권을 이전할 수 있어요.';
        if (kind === 'reinvite' && !member.pending) return '이미 참여 중인 구성원이에요.';
      }
    } else if (group === 'outsiders') {
      if (!id || !settings.outsiders.some((m) => m.id === id)) return ask(item, unknownTarget);
      if (kind === 'outsiderTax' && !ledger.taxEnabled) return '가계부에서 먼저 세무 기록을 켜 주세요.';
      if (kind === 'outsiderDelete') await this.db.orm.transaction((tx) => this.members.checkOutsiderLinks(tx, ledger.id, id));
    }
  }

  /** 거래일과 귀속 장부 월이 다를 수 있으므로 화면에 전달할 월은 원본 레코드에서 읽는다. */
  private async checkTransaction(auth: Auth, ledgerId: string, secret: string, item: AiActionReviewDto, id: string, { key, nameVersion }: KeyContext) {
    const group = targetGroups[item.kind];
    if (group === 'get_expenses') {
      const [row] = await this.db.orm
        .select({ month: expenseOccurrences.budgetMonth, status: expenseOccurrences.status, expense: expenses })
        .from(expenseOccurrences)
        .innerJoin(expenses, and(eq(expenses.ledgerId, ledgerId), eq(expenses.id, expenseOccurrences.expenseId)))
        .where(and(eq(expenseOccurrences.ledgerId, ledgerId), eq(expenseOccurrences.id, id), isNull(expenseOccurrences.deletedAt), isNull(expenses.deletedAt)))
        .limit(1);
      if (!row) return ask(item, unknownTarget);
      item.month = row.month.slice(0, 7);
      item.label += ' · ' + row.expense.transactionDate + ' ' + this.crypto.decrypt(key, row.expense.merchantCipher, `ledger:${ledgerId}:expenses:${row.expense.id}:merchant:${nameVersion}`);
      if (item.field === 'cardPoints' && !row.expense.cardId) return '카드로 결제한 지출만 적립 포인트를 수정할 수 있어요.';
      if (item.kind === 'fundStatus') {
        if (!['paid', 'pending', 'needs_preparation'].includes(item.value ?? '')) return ask(item, '변경할 납부 상태를 알려 주세요.');
        if (row.status === item.value) return '이미 요청한 납부 상태예요.';
        if (item.value === 'paid' && row.expense.transactionDate > getKstDateParts().iso) return '미래 거래일은 납부 완료로 변경할 수 없어요.';
      }
      if (item.kind === 'expenseDelete') await this.expensesService.checkExpenseDeletion(ledgerId, id, key, nameVersion);
    } else if (group === 'get_incomes') {
      const [row] = await this.db.orm
        .select()
        .from(incomes)
        .where(and(eq(incomes.ledgerId, ledgerId), eq(incomes.id, id), isNull(incomes.deletedAt)))
        .limit(1);
      if (!row) return ask(item, unknownTarget);
      item.month = row.budgetMonth.slice(0, 7);
      const title = this.crypto.decrypt(key, row.titleCipher, `ledger:${ledgerId}:incomes:${id}:title:${nameVersion}`);
      const changingPayment = item.kind === 'incomeEdit' && (item.field === 'status' || item.field === 'paymentDate');
      item.label += ' · ' + (changingPayment ? title : (row.paymentDate ?? '입금일 미정') + ' ' + title);
      if (changingPayment) {
        if (row.status !== 'received' && row.status !== 'pending') return '현재 입금 상태를 확인할 수 없어요.';
        // 장부 귀속월은 원본을 유지하고 실제로 저장할 날짜와 상태의 조합에 도메인 검증을 적용한다.
        const status = item.field === 'status' ? item.value : row.status;
        if (status !== 'pending' && status !== 'received') return ask(item, '입금 예정 또는 입금 완료 중 선택해 주세요.');
        const date = item.field === 'paymentDate' ? item.value : (item.paymentDate ?? row.paymentDate);
        if (!date || !z.iso.date().safeParse(date).success || !/^20/.test(date)) return ask(item, '입금일을 알려 주세요.');
        if (item.field === 'paymentDate' && item.paymentDate && date !== item.paymentDate) return ask(item, '어느 날짜로 입금일을 바꿀까요?');
        if (date === row.paymentDate && status === row.status) return '이미 요청한 입금일과 상태예요.';
        try {
          assertReceivedIncomeDateIsNotFuture(date, status);
        } catch (error) {
          if (!(error instanceof HttpException) || error.getStatus() !== 400) throw error;
          return ask(item, '미래 날짜로는 입금 완료 처리할 수 없어요. 실제로 받은 날짜를 알려 주세요.');
        }
        const lines = await this.db.orm
          .select({ id: incomeItems.id, type: incomeItems.itemType, amount: incomeItems.amountCipher })
          .from(incomeItems)
          .where(and(eq(incomeItems.ledgerId, ledgerId), eq(incomeItems.incomeId, id)));
        if (lines.length && lines.every((line) => line.amount)) {
          item.netAmount = lines
            .reduce((sum, line) => {
              const amount = BigInt(this.crypto.decrypt(key, line.amount!, `ledger:${ledgerId}:income_items:${line.id}:amount:${nameVersion}`));
              return line.type === 'payment' ? sum + amount : sum - amount;
            }, BigInt(0))
            .toString();
        }
        item.previousPaymentDate = row.paymentDate;
        item.previousStatus = row.status;
        if (item.field === 'paymentDate') item.paymentDate = date;
        if (row.payerCipher) item.payer = this.crypto.decrypt(key, row.payerCipher, `ledger:${ledgerId}:incomes:${id}:payer:${this.crypto.keyVersion(row.payerCipher)}`);
      }
    } else if (group === 'get_installments') {
      const { joined } =
        item.kind === 'installmentDelete'
          ? await this.db.orm.transaction((tx) => this.installmentsService.checkInstallmentDeletion(tx, ledgerId, id))
          : await this.db.orm.transaction((tx) => this.installmentsService.checkPrepayment(tx, ledgerId, id));
      item.label += ' · ' + joined.expense.transactionDate + ' ' + this.crypto.decrypt(key, joined.expense.merchantCipher, `ledger:${ledgerId}:expenses:${joined.expense.id}:merchant:${nameVersion}`);
    } else {
      const { records } = await this.receipts.getReceivables(auth, ledgerId, secret);
      const record = records.find((row) => row.entries.some((entry) => entry.id === id));
      const entry = record?.entries.find((row) => row.id === id);
      if (!record || !entry || BigInt(entry.targetAmount) <= BigInt(entry.receivedAmount)) return '입금 처리할 정산 잔액이 없어요.';
      item.label += ' · ' + record.merchant + ' · ' + entry.counterpartyName;
      // 정산 확인창은 미수금 전액만 처리한다. 일부 입금 요청을 전액 처리로 넘기지 않는다.
      const remaining = String(BigInt(entry.targetAmount) - BigInt(entry.receivedAmount));
      if (item.value && item.value !== remaining) return '미수금 전액만 입금 처리할 수 있어요. 남은 금액은 ' + Number(remaining).toLocaleString('ko-KR') + '원이에요.';
      if (!item.value) return ask(item, '남은 ' + Number(remaining).toLocaleString('ko-KR') + '원을 전액 입금 처리할까요?');
      item.field = 'amount';
    }
  }
}
