import { describe, expect, it } from 'vitest';

import { parseMessageSegments } from './timestampLinks';

describe('parseMessageSegments', () => {
  it('turns bracketed and bare MM:SS citations into clickable timestamp tokens', () => {
    const segments = parseMessageSegments(
      'An octopus appears at [00:04] and swims left around 01:02.5.',
    );
    expect(segments).toEqual([
      { type: 'text', text: 'An octopus appears at ' },
      { type: 'timestamp', label: '00:04', seconds: 4 },
      { type: 'text', text: ' and swims left around ' },
      { type: 'timestamp', label: '01:02.5', seconds: 62.5 },
      { type: 'text', text: '.' },
    ]);
  });

  it('keeps plain text intact when no timestamps are present', () => {
    expect(parseMessageSegments('No marine life observed yet.')).toEqual([
      { type: 'text', text: 'No marine life observed yet.' },
    ]);
  });
});
