export function getDistinctVectorContext(context, keywordPreview) {
  const text = String(context ?? '').trim();
  const normalize = (value) => String(value ?? '').replace(/\s+/gu, ' ').trim();
  const preview = normalize(String(keywordPreview ?? '').replace(/\[\[\/?H\]\]/gu, ''));

  return text && !preview.includes(normalize(text)) ? text : null;
}

export function splitVectorContext(text, query) {
  const content = String(text ?? '');
  if (!content) {
    return [];
  }

  const terms = Array.from(new Set(String(query ?? '').split(/\s+/u).filter(Boolean)))
    .sort((left, right) => right.length - left.length)
    .map((term) => term.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'));
  if (terms.length === 0) {
    return [{ text: content, highlighted: false }];
  }

  const matches = content.matchAll(new RegExp(`(?=(${terms.join('|')}))`, 'giu'));
  const ranges = [];
  for (const match of matches) {
    const start = match.index;
    const end = start + match[1].length;
    const previous = ranges.at(-1);
    if (previous && start <= previous.end) {
      previous.end = Math.max(previous.end, end);
    } else {
      ranges.push({ start, end });
    }
  }

  const segments = [];
  let offset = 0;
  for (const { start, end } of ranges) {
    if (start > offset) {
      segments.push({ text: content.slice(offset, start), highlighted: false });
    }
    segments.push({ text: content.slice(start, end), highlighted: true });
    offset = end;
  }
  if (offset < content.length) {
    segments.push({ text: content.slice(offset), highlighted: false });
  }
  return segments;
}
