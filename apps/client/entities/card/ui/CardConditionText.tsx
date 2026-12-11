/** 카드 혜택·실적 안내 문구를 설정 상세와 같은 문단·목록 형식으로 표시한다. */
export const CardConditionText = ({ text, fallback }: { text: string | null | undefined; fallback: string }) => {
  const raw = text?.trim();
  if (!raw) return <p className="text-sm leading-relaxed text-muted-foreground">{fallback}</p>;

  const lines = (raw.includes('\n') ? raw : raw.length >= 60 ? raw.replace(/\.\s+(?=[가-힣A-Za-z0-9[(-])/g, '.\n') : raw)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  return (
    <div className="flex flex-col gap-1.5 text-sm leading-relaxed text-foreground">
      {lines.map((line, index) => {
        if (/^\[.+\]$/.test(line)) {
          return (
            <p key={index} className="mt-2 text-xs font-bold text-foreground first:mt-0">
              {line.slice(1, -1)}
            </p>
          );
        }

        const bulletMatch = line.match(/^(?:[-•▪◦*])\s+(.+)$/);
        if (bulletMatch) {
          return (
            <div key={index} className="flex items-start gap-2">
              <span aria-hidden="true" className="mt-2 size-1 shrink-0 rounded-full bg-muted-foreground/70" />
              <p className="min-w-0 flex-1 break-keep">{bulletMatch[1]}</p>
            </div>
          );
        }

        return (
          <p key={index} className="break-keep">
            {line}
          </p>
        );
      })}
    </div>
  );
};
