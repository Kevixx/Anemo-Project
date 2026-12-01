export type MessageSegment =
  | { type: 'text'; text: string }
  | { type: 'timestamp'; label: string; seconds: number };

const TIMESTAMP_TOKEN_RE = /\[(\d{1,2}):(\d{2}(?:\.\d{1,2})?)\]|(?<!\d)(\d{1,2}):(\d{2}(?:\.\d{1,2})?)(?!\d)/g;

export function parseMessageSegments(content: string): MessageSegment[] {
  const segments: MessageSegment[] = [];
  let lastIndex = 0;

  for (const match of content.matchAll(TIMESTAMP_TOKEN_RE)) {
    const index = match.index ?? 0;
    const minsStr = match[1] ?? match[3];
    const secsStr = match[2] ?? match[4];
    if (minsStr === undefined || secsStr === undefined) continue;

    const mins = Number(minsStr);
    const secs = Number(secsStr);
    if (!Number.isFinite(mins) || !Number.isFinite(secs) || secs >= 60) {
      continue;
    }

    if (index > lastIndex) {
      segments.push({ type: 'text', text: content.slice(lastIndex, index) });
    }

    const totalSeconds = Number((mins * 60 + secs).toFixed(2));
    const displayLabel = `${minsStr.padStart(2, '0')}:${secsStr}`;
    segments.push({
      type: 'timestamp',
      label: displayLabel,
      seconds: totalSeconds,
    });
    lastIndex = index + match[0].length;
  }

  if (lastIndex < content.length) {
    segments.push({ type: 'text', text: content.slice(lastIndex) });
  }

  return segments.length > 0 ? segments : [{ type: 'text', text: content }];
}
