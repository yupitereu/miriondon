export const cardLinkedDetailUrl = (source: URL, html: string): URL | null => {
  if (source.hostname !== 'hyundaicard.com' && !source.hostname.endsWith('.hyundaicard.com')) return null;
  const name = /\b(?:var|let|const)\s+cmsLoadFileName\s*=\s*["']([a-z0-9_-]+\.html)["']/i.exec(html)?.[1];
  if (!name || !/["']\/docfiles\/resources\/pc\/html\/carDtl\/["']\s*\+\s*cmsLoadFileName/i.test(html)) return null;
  return new URL(`/docfiles/resources/pc/html/carDtl/${name}`, source.origin);
};
