import {
  ALLOWED_VIDEO_EXTENSIONS,
  MAX_VIDEO_SIZE_BYTES,
  MAX_VIDEO_SIZE_MB,
} from '../../config/env';

const ALLOWED_MIME_TYPES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'application/octet-stream',
  '',
]);

export interface VideoValidationResult {
  valid: boolean;
  error: string | null;
}

export function validateVideoFile(file: File): VideoValidationResult {
  const lowerName = file.name.toLowerCase();
  const hasAllowedExtension = ALLOWED_VIDEO_EXTENSIONS.some((ext) => lowerName.endsWith(ext));

  if (!hasAllowedExtension) {
    return {
      valid: false,
      error: `Unsupported video format "${file.name}". Please choose an .mp4, .mov, or .webm file.`,
    };
  }

  const normalizedMime = file.type.split(';')[0].trim().toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(normalizedMime)) {
    return {
      valid: false,
      error: `Unsupported file type (${normalizedMime}). Please choose an .mp4, .mov, or .webm video.`,
    };
  }

  if (file.size === 0) {
    return {
      valid: false,
      error: 'The selected video file is empty.',
    };
  }

  if (file.size > MAX_VIDEO_SIZE_BYTES) {
    const fileSizeMb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      error: `File is ${fileSizeMb} MB, which exceeds the ${MAX_VIDEO_SIZE_MB} MB upload limit.`,
    };
  }

  return { valid: true, error: null };
}
