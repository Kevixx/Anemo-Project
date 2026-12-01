import { describe, expect, it } from 'vitest';

import { formatFileSize, formatPreciseTimestamp, formatTimestamp } from './formatters';

describe('formatters', () => {
  it('formats timestamps cleanly', () => {
    expect(formatTimestamp(0)).toBe('00:00');
    expect(formatTimestamp(65.9)).toBe('01:05');
    expect(formatTimestamp(null)).toBe('--:--');
    expect(formatPreciseTimestamp(4.25)).toBe('00:04.3');
  });

  it('formats file sizes in B, KB, and MB', () => {
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(2048)).toBe('2.0 KB');
    expect(formatFileSize(5 * 1024 * 1024)).toBe('5.0 MB');
  });
});
