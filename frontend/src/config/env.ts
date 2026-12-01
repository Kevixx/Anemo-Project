function normalizeApiBaseUrl(rawUrl: string | undefined): string {
  const trimmed = (rawUrl || "http://localhost:8000")
    .trim()
    .replace(/\/+$/, "");
  if (!trimmed) {
    return "http://localhost:8000";
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

export const API_BASE_URL = normalizeApiBaseUrl(import.meta.env.VITE_API_URL);

export const MAX_VIDEO_SIZE_MB = 500;
export const MAX_VIDEO_SIZE_BYTES = MAX_VIDEO_SIZE_MB * 1024 * 1024;
export const SPLIT_THRESHOLD_MB = 50;
export const SPLIT_THRESHOLD_BYTES = SPLIT_THRESHOLD_MB * 1024 * 1024;

export const ALLOWED_VIDEO_EXTENSIONS = [".mp4", ".mov", ".webm"] as const;
export const ALLOWED_VIDEO_ACCEPT =
  ".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm";
