import type { Annotation, FrameAnalysis, Video } from '../types/domain';
import { requestJson } from './httpClient';

export interface AnalyzeVideoPayload {
  interval_seconds?: number;
  max_frames?: number;
}

export interface AnalyzeVideoResponse {
  video: Video;
  frame_analyses: FrameAnalysis[];
  annotations: Annotation[];
  frames_scanned: number;
  active_frames_count: number;
  empty_frames_count: number;
}

export function analyzeVideo(
  videoId: string,
  payload: AnalyzeVideoPayload = {},
): Promise<AnalyzeVideoResponse> {
  return requestJson<AnalyzeVideoResponse>(`/videos/${encodeURIComponent(videoId)}/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}
