export type VideoStatus = 'uploaded' | 'processing' | 'ready' | 'failed';
export type AnnotationStatus = 'predicted' | 'verified' | 'false_positive';
export type AnnotationSource = 'auto_scan' | 'frame_inspect' | 'biologist';
export type ChatRole = 'user' | 'assistant';

export interface Video {
  id: string;
  filename: string;
  video_url: string;
  duration_seconds: number | null;
  status: VideoStatus;
  group_id?: string | null;
  group_name?: string | null;
  part_number?: number | null;
  total_parts?: number | null;
  created_at: string;
}

export type BoundingBox = [number, number, number, number];

export interface LocalizedDetection {
  species_label: string;
  count: number;
  notes?: string;
  bbox: BoundingBox;
}

export interface FrameTraceOutput {
  model?: string;
  latency_ms?: number;
  scan_pass?: number;
  offset_seconds?: number;
  inspection_mode?: string;
  custom_prompt?: string;
  prompt?: string;
  raw_response?: string;
  parsed?: Record<string, unknown>;
  frame_preview_data_url?: string;
  localized_detections?: LocalizedDetection[];
  [key: string]: unknown;
}

export interface FrameAnalysis {
  id: string;
  video_id: string;
  timestamp_seconds: number;
  thumbnail_url: string | null;
  has_marine_life: boolean;
  summary: string;
  raw_model_output?: FrameTraceOutput | null;
  created_at: string;
}

export interface Annotation {
  id: string;
  video_id: string;
  frame_analysis_id: string | null;
  timestamp_seconds: number;
  end_timestamp_seconds: number | null;
  species_label: string;
  count: number;
  notes: string;
  bbox?: BoundingBox | null;
  bboxes?: BoundingBox[];
  status: AnnotationStatus;
  source: AnnotationSource;
  updated_at: string;
}

export interface ChatMessage {
  id: string;
  video_id: string;
  role: ChatRole;
  content: string;
  cited_timestamps: number[];
  created_at: string;
}

export interface VideoWorkspace {
  video: Video;
  frame_analyses: FrameAnalysis[];
  annotations: Annotation[];
  chat_messages: ChatMessage[];
}

export interface ApiErrorPayload {
  detail?: string;
  code?: string;
}
