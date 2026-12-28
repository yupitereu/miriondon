import { metalForSubtype, METAL_UNIT_VALUES, ASSET_KIND_VALUES, ASSET_SUBTYPE_CODES_BY_KIND, CURRENCY_OPTIONS } from '@repo/domain';

import { createAssetSchema } from '../ledger-settings/assets/ledger-assets.dto';

import type { ActionInput } from './ai-actions.dto';

/** 한 자산의 초기 보유량을 모델이 기존 잔액 변경으로 분리한 경우에만 합친다.
 * 별도 변경 지시나 여러 자산이 있으면 문장 전체에서 수량·금융기관을 가져오지 않는다. */
export const normalizeAssetCreation = (actions: ActionInput[], text: string): ActionInput[] => {
  const creates = actions.filter((a) => a.kind === 'assetCreate');
  const balances = actions.filter((a) => a.kind === 'assetBalance');
  const explicit = /(?:자산|부채)(?:으로|로|에|을|를)?\s*(?:신규\s*)?(?:추가|등록)/.test(text);
  if (creates.length > 1 || balances.length > 1 || /변경|수정|보정|바꿔|늘려|줄여|차감|더해|빼줘|올려|내려/.test(text)) return actions;
  const balance = balances[0];
  if ((!creates.length || balance) && !explicit) return actions;
  const source = creates[0] ?? balance;
  if (!source) return actions;
  const single = actions.every((a) => a === source || a === balance);
  // '은행'의 첫 글자나 '입금 통장'의 마지막 글자를 귀금속으로 인식하지 않는다.
  const matches = single ? [...text.matchAll(/실버리슈|(?:골드|실버|(?<![가-힣])[금은])\s*(?:투자\s*)?(?:통장|계좌|현물|실물|바)/g)] : [];
  const ambiguousMetal = single && /금\s*[/·]\s*은\s*(통장|현물|계좌|실물)/.test(text) && !/골드바|실버바|실버리슈/.test(text);
  const product = matches.length === 1 ? matches[0]![0] : undefined;
  const silver = product && /^(?:실버|은)/.test(product);
  const physical = product && /(?:현물|실물|바)$/.test(product);
  const detected = product ? (physical ? (silver ? 'physical_silver' : 'physical_gold') : silver ? 'silver_account' : 'gold_account') : null;
  const banks = single ? [...text.matchAll(/[가-힣a-zA-Z]+은행/g)] : [];
  const weights = single ? [...text.matchAll(/(?<![\d.,-])(\d+(?:\.\d+)?)\s*(kg(?![a-z])|g(?![a-z])|킬로그램|그램|돈)/gi)] : [];
  const weight = weights.length === 1 ? weights[0] : undefined;
  const draft = source.assetDraft ?? { kind: null, subtype: null, institution: null, balance: null, quantity: null, memo: null, isPrivate: null };
  const institution = draft.institution || (banks.length === 1 ? banks[0]![0] : null);
  const metal = metalForSubtype(detected ?? draft.subtype ?? '');
  const quantity = metal !== null || draft.subtype === 'foreign_cash' || draft.subtype === 'foreign_currency_account';
  const initial = balance && balance.mode !== 'subtract' && (!quantity || (balance.unit && !['KRW', '원'].includes(balance.unit))) ? balance.value : null;
  const name = creates[0]?.value || product || null;
  const creation: ActionInput = {
    ...source,
    kind: 'assetCreate',
    targetId: null,
    field: 'name',
    mode: null,
    value: institution && name?.startsWith(institution + ' ') ? name.slice(institution.length).trim() : name,
    unit: metal && weight ? (weight[2] === '돈' ? '돈' : /^(kg|킬로그램)$/i.test(weight[2]!) ? 'kg' : 'g') : (source.unit ?? balance?.unit ?? null),
    assetDraft: {
      ...draft,
      institution,
      // 묶음 이름의 마지막 글자인 '은'을 선택했다고 간주하지 않는다.
      ...(detected ? { kind: ambiguousMetal ? 'investment' : physical ? 'other_asset' : 'investment', subtype: ambiguousMetal ? null : detected } : {}),
      balance: quantity ? null : (draft.balance ?? initial),
      quantity: quantity ? ((metal ? weight?.[1] : undefined) ?? draft.quantity ?? initial) : null,
      isPrivate: draft.isPrivate ?? null
    }
  };
  return actions.flatMap((a) => (a === source ? [creation] : a === balance ? [] : [a]));
};

/** 자산 등록 API와 같은 유형 조합·정밀도 검사를 거친다. 누락된 값을 0으로 바꾸기 전에 먼저 묻는다. */
export const prepareAssetCreation = (item: ActionInput, ownerMemberId: string) => {
  const draft = item.assetDraft;
  const subtype = draft?.subtype;
  const missing: string[] = [];
  if (!item.value || item.value.length > 80) missing.push('자산·부채 이름(80자 이내)');
  if ((draft?.kind === 'investment' || draft?.kind === 'other_asset') && !subtype && item.unit && METAL_UNIT_VALUES.some((unit) => unit === item.unit)) return '금과 은 중 어떤 귀금속을 등록할까요?';
  if (!draft || !subtype) return [...missing, '자산 구분과 세부 유형을 알려 주세요.'].join(', ');
  const kinds = ASSET_KIND_VALUES.filter((kind) => ASSET_SUBTYPE_CODES_BY_KIND[kind].includes(subtype));
  if (kinds.length === 1) draft.kind = kinds[0]!;
  if (!draft.kind || !kinds.includes(draft.kind)) missing.push('자산 용도(생활 자금 또는 저축·예비 자금)');
  const metal = metalForSubtype(subtype);
  const foreign = subtype === 'foreign_cash' || subtype === 'foreign_currency_account';
  if (metal || foreign) {
    if (!draft.quantity) missing.push('보유량');
    if (metal && !METAL_UNIT_VALUES.some((unit) => unit === item.unit)) missing.push('보유 단위(g, 돈, kg)');
    if (foreign && (!CURRENCY_OPTIONS.some((c) => c.value === item.unit) || item.unit === 'KRW')) missing.push('외화 종류');
  } else {
    if (!draft.balance || (item.unit && !['원', 'KRW'].includes(item.unit))) missing.push(draft.kind === 'liability' ? '남은 원금(원)' : '초기 잔액 또는 평가액(원)');
    item.unit = '원';
  }
  if (missing.length) return missing.join(', ') + ' 정보를 알려 주세요.';
  const parsed = createAssetSchema.safeParse({
    ...draft,
    name: item.value,
    ownerMemberId,
    institution: draft.institution ?? '',
    memo: draft.memo ?? '',
    isPrivate: Boolean(draft.isPrivate),
    currency: foreign ? item.unit : 'KRW',
    quantity: draft.quantity ?? undefined,
    quantityUnit: metal ? item.unit : undefined
  });
  if (!parsed.success) return metal || foreign ? '보유량은 0 이상, 소수점 여섯 자리 이내로 알려 주세요.' : '초기 금액을 0원 이상의 정수로 알려 주세요.';
  item.targetId = null;
  item.field = 'name';
};
