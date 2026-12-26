import { chatFiles } from '@/shared/lib';

const normalize = (text: string) => text.normalize('NFC').toLowerCase().replace(/\s+/g, '');

export function previousAttachments(ledgerId: string, content: string, lastIds?: string[], awaitingReply = false) {
  const entries = chatFiles(ledgerId);
  if (!entries.length) return [];
  const text = normalize(content);
  const named = entries.filter((entry) => text.includes(normalize(entry.name)));
  if (named.length) return named;
  if (/첨부없이|파일없이|파일제외|무시해|새로올릴|이미등록|장부에있는/.test(text)) return [];
  if (awaitingReply && lastIds?.length) return entries.filter((entry) => lastIds.includes(entry.id));
  const refers = /아까|방금|앞서|직전|이전|저번|올렸|올린|첨부했|첨부한|보냈|보낸|그거|그걸|그것|그내용|해당파일|이걸|이거|그파일|다시읽|다시분석/.test(text);
  const document = /명세|영수증|파일|첨부|사진|캡처|이미지|문서|pdf|csv|엑셀/.test(text);
  const followup = /^(고정)?(수입|지출)(으?로|등록|추가)|^고정(수입|지출)화/.test(text);
  if (!((refers && (document || /그거|그걸|그것|이걸|이거|그내용|등록|다시읽|다시분석|내역/.test(text))) || (lastIds?.length && (followup || document)))) return [];
  const month = text.match(/(?:^|\D)(\d{1,2})월/)?.[1];
  const label = text.match(/급여|영수증|명세서|카드|pdf|csv|엑셀/)?.[0];
  const matches = entries.filter((entry) => {
    const name = normalize(entry.name);
    return (!month || new RegExp('(^|[^0-9])0?' + Number(month) + '월').test(name)) && (!label || name.includes(label));
  });
  if (month && !matches.length && !lastIds?.length) return [];
  const candidates = matches.length ? matches : entries;
  if (/모두|전부|전체|비교|합쳐/.test(text)) return candidates;
  if (!month && !label && lastIds?.length) return entries.filter((entry) => lastIds.includes(entry.id));
  const group = (/처음|첫번째/.test(text) ? candidates[0] : candidates.at(-1))?.group;
  return candidates.filter((entry) => entry.group === group);
}
