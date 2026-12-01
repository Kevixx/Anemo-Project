import type { Annotation, FrameAnalysis, Video } from '../types/domain';
import { requestJson } from './httpClient';

export interface AnalyzeVideoPayload {
  interval_seconds?: number;
  max_frames?: number;
  replace_existing?: boolean;
}

export interface WorkspaceAnalysisSnapshot {
  video: Video;
  frame_analyses: FrameAnalysis[];
  annotations: Annotation[];
}

export interface AnalyzeVideoResponse extends WorkspaceAnalysisSnapshot {
  frames_scanned: number;
  new_frames_scanned: number;
  scan_pass: number;
  offset_seconds: number;
  active_frames_count: number;
  empty_frames_count: number;
}

export interface InspectFrameResponse extends WorkspaceAnalysisSnapshot {
  frame_analysis: FrameAnalysis;
  new_annotations: Annotation[];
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

export function inspectVideoFrame(
  videoId: string,
  timestampSeconds: number,
  prompt?: string,
): Promise<InspectFrameResponse> {
  return requestJson<InspectFrameResponse>(
    `/videos/${encodeURIComponent(videoId)}/inspect-frame`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        timestamp_seconds: Number(Math.max(0, timestampSeconds).toFixed(2)),
        prompt: prompt?.trim() || null,
      }),
    },
  );
}
