import { Button, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, cn } from '@repo/ui-core';
import { ChartBar, Table2 } from 'lucide-react';
import { memo, useState, type ComponentProps } from 'react';
import ReactMarkdown, { type Components, type ExtraProps } from 'react-markdown';
import remarkCjkFriendly from 'remark-cjk-friendly';
import remarkGfm from 'remark-gfm';

const isSafeExternalHref = (href?: string) => {
  if (!href) return false;
  try {
    const parsed = new URL(href);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

type ElementNode = NonNullable<ExtraProps['node']>;
const elements = (node: ElementNode) => node.children.filter((child) => child.type === 'element');

// 마크다운에서 이미 해석한 셀을 읽는다. 구분선·이스케이프·강조 문자를 다시 파싱하면 표와 차트의 값이 달라질 수 있다.
const cellText = (node: ElementNode): string =>
  node.children
    .map((child) => {
      if (child.type === 'text') return child.value;
      if (child.type === 'element' && ['strong', 'em'].includes(child.tagName)) return cellText(child);
      return '\uFFFD';
    })
    .join('');

const readComparison = (node?: ElementNode) => {
  if (!node) return;
  const [head, body] = elements(node);
  const header = head && elements(head)[0];
  if (!header || !body) return;
  const cells = elements(header);
  const titles = cells.map((cell) => cellText(cell).trim());
  const rows = elements(body);
  if (cells.length < 2 || cells.length > 3 || rows.length < 2 || rows.length > 12 || titles.some((title) => !title || title.includes('\uFFFD'))) return;
  const series = titles.slice(1);
  const labels = new Set<string>();
  const groups = [];
  let unit: string | undefined;
  let min = 0;
  let max = 0;
  for (const row of rows) {
    const [label, ...values] = elements(row).map((cell) => cellText(cell).trim());
    // 누락·합계·다른 단위를 같은 축에 그리지 않는다. 정확히 비교할 수 없으면 원래 표를 그대로 보여 준다.
    if (!label || /(합계|총계|소계|전체|평균|\uFFFD)/.test(label) || labels.has(label) || values.length !== series.length) return;
    labels.add(label);
    const points = [];
    for (const text of values) {
      const match = /^([+−-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*(원|건|%)$/.exec(text);
      if (!match || (unit && unit !== match[2])) return;
      unit = match[2];
      const value = Number(match[1]!.replaceAll(',', '').replace('−', '-'));
      if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER || (unit !== '%' && !Number.isInteger(value))) return;
      min = Math.min(min, value);
      max = Math.max(max, value);
      points.push({ text, value });
    }
    groups.push({ label, points });
  }
  if (min === max) return;
  // 숫자 열의 우측 정렬은 비교용 표를 뜻한다. 일반 표는 표로 시작하고 사용자가 전환할 수 있다.
  return { series, groups, min, max, preferChart: cells.slice(1).every((cell) => cell.properties.align === 'right') };
};

/** 차트와 원본 표는 한 데이터에서 전환한다. 0을 기준으로 부호와 무관하게 하나의 축척을 쓴다. */
const ComparisonTable = ({ node, children }: ComponentProps<'table'> & ExtraProps) => {
  const chart = readComparison(node);
  const [showChart, setShowChart] = useState(chart?.preferChart ?? false);
  const table = (
    <Table className="text-xs tabular-nums" containerClassName="rounded-lg border border-border bg-card">
      {children}
    </Table>
  );
  if (!chart) return table;
  const { min, max, groups, series } = chart;
  const zero = (100 * -min) / (max - min);
  return (
    <figure className="min-w-0 space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-muted-foreground">{series.join(' · ')}</span>
        <Button type="button" size="sm" variant="ghost" className="shrink-0 px-2 text-primary" onClick={() => setShowChart(!showChart)}>
          {showChart ? (
            <>
              <Table2 aria-hidden="true" />
              표로 보기
            </>
          ) : (
            <>
              <ChartBar aria-hidden="true" />
              차트로 보기
            </>
          )}
        </Button>
      </div>
      {showChart ? (
        <ol aria-label={series.join(' · ') + ' 비교'} className="space-y-3 rounded-lg border border-border bg-card p-3 text-xs">
          {groups.map(({ label, points }) => (
            <li key={label} className="space-y-1.5">
              {points.length > 1 && <p className="font-semibold">{label}</p>}
              {points.map(({ text, value }, i) => {
                const title = series[i]!;
                const tone = /지출|소비/.test(title) ? 'bg-expense' : /수입|소득/.test(title) ? 'bg-income' : i === 0 ? 'bg-primary' : 'bg-primary/55';
                return (
                  <div key={i} className="space-y-1">
                    <div className="flex justify-between gap-2">
                      <span className={points.length > 1 ? 'text-muted-foreground' : 'font-medium'}>{points.length > 1 ? title : label}</span>
                      <strong className="font-semibold whitespace-nowrap tabular-nums">{text}</strong>
                    </div>
                    <div aria-hidden="true" className="relative h-1.5 rounded-full bg-muted">
                      <div
                        className={cn('absolute h-full rounded-full', tone)}
                        style={{ left: (100 * (Math.min(value, 0) - min)) / (max - min) + '%', width: (100 * Math.abs(value)) / (max - min) + '%' }}
                      />
                      {min < 0 && <span className="absolute -inset-y-0.5 w-px bg-foreground/60" style={{ left: zero + '%' }} />}
                    </div>
                  </div>
                );
              })}
            </li>
          ))}
        </ol>
      ) : (
        table
      )}
    </figure>
  );
};

const components: Components = {
  p: ({ children }) => <p className="whitespace-pre-line">{children}</p>,
  strong: ({ children }) => <strong className="font-bold text-foreground">{children}</strong>,
  ul: ({ children }) => <ul className="list-disc space-y-1.5 pl-4 marker:text-primary">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal space-y-1.5 pl-5 marker:font-semibold marker:text-primary">{children}</ol>,
  code: ({ children }) => <code className="rounded bg-background/70 px-1 py-0.5 text-[0.85em]">{children}</code>,
  pre: ({ children }) => <pre className="overflow-x-auto">{children}</pre>,
  blockquote: ({ children }) => <blockquote className="border-l-2 border-primary/50 pl-3 text-muted-foreground">{children}</blockquote>,
  table: ComparisonTable,
  thead: ({ children }) => <TableHeader className="bg-muted/60">{children}</TableHeader>,
  tbody: ({ children }) => <TableBody>{children}</TableBody>,
  tr: ({ children }) => <TableRow>{children}</TableRow>,
  th: ({ children, style }) => (
    <TableHead scope="col" style={style} className="h-8 px-2 text-foreground">
      {children}
    </TableHead>
  ),
  td: ({ children, style, node }) => {
    const numeric = node && /[\d][원건%]?$/.test(cellText(node).trim());
    return (
      <TableCell style={style} className={cn('min-w-16 px-2 py-2 text-xs', numeric && 'text-right whitespace-nowrap')}>
        {children}
      </TableCell>
    );
  },
  img: () => null,
  a: ({ href, children }) =>
    isSafeExternalHref(href) ? (
      <a href={href} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    )
};

export const AssistantMessageBody = memo(function AssistantMessageBody({ content }: { content: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-3 text-sm leading-relaxed break-keep [overflow-wrap:anywhere] [&_:is(h1,h2,h3,h4,h5,h6)]:-mb-1.5 [&_:is(h1,h2,h3,h4,h5,h6)]:font-bold [&_:is(h1,h2,h3,h4,h5,h6)]:text-primary">
      <ReactMarkdown remarkPlugins={[remarkGfm, remarkCjkFriendly]} components={components}>
        {content}
      </ReactMarkdown>
    </div>
  );
});
