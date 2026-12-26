// 모델에게 전달하는 원문은 신뢰하지 않는다. 서버가 작성하는 문구에는 명시적으로 선택된 말투만 적용한다.
export const prefersCasual = (preferences?: { shared?: string; personal?: string }) => {
  for (const rule of [preferences?.shared, preferences?.personal]) {
    if (!rule) continue;
    const tone = /(반말|존댓말|존대말|경어체|해요체|해체)(?:로|을|은|는)?\s*(?:사용)?\s*(금지|하지\s*마|쓰지\s*마|말고|대신|아니)/.exec(rule);
    if (tone) return !['반말', '해체'].includes(tone[1] ?? '');
    if (/존댓말|존대말|경어체|해요체/.test(rule)) return false;
    if (/반말|해체로/.test(rule)) return true;
  }
  return false;
};

// 인용된 거래명, 코드, 표 등은 말투 보정 대상에서 제외한다.
// 미등록 어미는 추측해서 바꾸지 않고, 모델에 전달한 가계부 규칙을 따른다.
const endings: Record<string, string> = {
  주세요: '줘',
  까요: '까',
  이에요: '이야',
  예요: '야',
  입니다: '이야',
  있습니다: '있어',
  없습니다: '없어',
  않습니다: '않아',
  합니다: '해',
  됩니다: '돼',
  하세요: '해',
  어요: '어',
  아요: '아',
  해요: '해',
  돼요: '돼',
  려요: '려',
  워요: '워',
  게요: '게',
  네요: '네',
  봐요: '봐',
  줘요: '줘',
  나요: '나'
};
const endingPattern = new RegExp('(?:' + Object.keys(endings).join('|') + ')(?=[.!?]|$)', 'g');
export const casualNotice = (text: string) =>
  text.replace(/^\s*(?:\||\d+\.\s).*|\x60[^\x60\n]*\x60|‘[^’\n]*’|“[^”\n]*”|"[^"\n]*"|[^\n\x60‘“"|]+/gm, (part) =>
    /^\s*(?:\||\d+\.\s|\x60|‘|“|")/.test(part) ? part : part.replace(endingPattern, (ending) => endings[ending] ?? ending)
  );
