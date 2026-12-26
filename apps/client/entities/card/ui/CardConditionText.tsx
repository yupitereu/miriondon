/** 카드 혜택·실적 안내 문구를 설정 상세와 같은 문단·목록 형식으로 표시한다. */
const renderInlineEmphasis = (content: string) => {
  const colonIdx = content.indexOf(':');
  if (colonIdx > 0 && colonIdx <= 18 && !/^https?$/i.test(content.slice(0, colonIdx).trim())) {
    const label = content.slice(0, colonIdx).trim();
    const rest = content.slice(colonIdx + 1).trim();
    if (label && rest) {
      return (
        <>
          <span className="font-semibold text-foreground">{label}</span>
          <span className="mx-1 text-muted-foreground/60">·</span>
          <span className="text-foreground/85">{rest}</span>
        </>
      );
    }
  }
  return content;
};

export const CardConditionText = ({ text, fallback }: { text: string | null | undefined; fallback: string }) => {
  const raw = text?.trim();
  if (!raw) return <p className="text-xs leading-relaxed text-muted-foreground">{fallback}</p>;

  const lines = (raw.includes('\n') ? raw : raw.length >= 60 ? raw.replace(/\.\s+(?=[가-힣A-Za-z0-9[(-])/g, '.\n') : raw)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  return (
    <div className="flex flex-col gap-1.5 text-[13px] leading-relaxed text-foreground/90">
      {lines.map((line, index) => {
        if (/^\[.+\]$/.test(line)) {
          return (
            <p key={index} className="mt-2.5 rounded-md bg-muted/55 px-2.5 py-1 text-xs font-bold text-foreground first:mt-0">
              {line.slice(1, -1)}
            </p>
          );
        }

        const bulletMatch = line.match(/^(?:[-•▪◦*])\s+(.+)$/);
        if (bulletMatch) {
          return (
            <div key={index} className="flex items-start gap-2 pl-0.5">
              <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-primary/60" />
              <p className="min-w-0 flex-1 break-keep">{renderInlineEmphasis(bulletMatch[1]!)}</p>
            </div>
          );
        }

        return (
          <p key={index} className="break-keep">
            {renderInlineEmphasis(line)}
          </p>
        );
      })}
    </div>
  );
};
