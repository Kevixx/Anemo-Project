import { describe, expect, it } from 'vitest';

import { MAX_VIDEO_SIZE_BYTES } from '../../config/env';
import { validateVideoFile } from './videoValidation';

function makeFakeFile(name: string, size: number, type: string): File {
  return { name, size, type } as unknown as File;
}

describe('validateVideoFile', () => {
  it('accepts valid mp4, mov, and webm clips within size cap', () => {
    expect(validateVideoFile(makeFakeFile('harbour-01.mp4', 1024, 'video/mp4')).valid).toBe(true);
    expect(
      validateVideoFile(makeFakeFile('windfarm.MOV', 2048, 'application/octet-stream')).valid,
    ).toBe(true);
    expect(validateVideoFile(makeFakeFile('clip.webm', 500, 'video/webm')).valid).toBe(true);
  });

  it('rejects unsupported extensions and empty files', () => {
    const badExt = validateVideoFile(makeFakeFile('notes.txt', 100, 'text/plain'));
    expect(badExt.valid).toBe(false);
    expect(badExt.error).toContain('.mp4');

    const empty = validateVideoFile(makeFakeFile('empty.mp4', 0, 'video/mp4'));
    expect(empty.valid).toBe(false);
  });

  it('rejects clips exceeding the 50 MB Supabase free-tier cap', () => {
    const oversized = validateVideoFile(
      makeFakeFile('huge.mp4', MAX_VIDEO_SIZE_BYTES + 1, 'video/mp4'),
    );
    expect(oversized.valid).toBe(false);
    expect(oversized.error).toContain('50 MB');
  });
});
