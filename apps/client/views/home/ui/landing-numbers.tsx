export function renderLandingNumbers(text: string) {
  const pattern = /((?:(?<!\d)[+−-])?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)(만|억)?(원|포인트|[PC%])?/g;
  const parts = [];
  let offset = 0;

  for (const match of text.matchAll(pattern)) {
    const [label, , scale] = match;
    const digits = match[1]!;
    const index = match.index;
    const value = Number(digits.replaceAll(',', '').replace('−', '-')) * (scale === '억' ? 100_000_000 : scale === '만' ? 10_000 : 1);
    parts.push(text.slice(offset, index));
    parts.push(
      <span key={index} data-calculator-value={value}>
        {label}
      </span>
    );
    offset = index + label.length;
  }

  return offset ? [...parts, text.slice(offset)] : text;
}
