import type { Annotation, AnnotationStatus, BoundingBox } from '../types/domain';
import { requestJson, requestVoid } from './httpClient';

export interface SpeciesSightingInput {
  species_label: string;
  count: number;
  bbox?: BoundingBox | null;
  bboxes?: BoundingBox[] | null;
}

export interface CreateAnnotationsBatchPayload {
  frame_analysis_id?: string | null;
  timestamp_seconds: number;
  end_timestamp_seconds?: number | null;
  notes: string;
  sightings: SpeciesSightingInput[];
}

export interface UpdateAnnotationPayload {
  timestamp_seconds?: number;
  end_timestamp_seconds?: number | null;
  clear_end_timestamp?: boolean;
  species_label?: string;
  count?: number;
  notes?: string;
  status?: AnnotationStatus;
  bbox?: BoundingBox | null;
  bboxes?: BoundingBox[] | null;
  clear_bbox?: boolean;
}

export function createAnnotationsBatch(
  videoId: string,
  payload: CreateAnnotationsBatchPayload,
): Promise<Annotation[]> {
  return requestJson<Annotation[]>(`/videos/${encodeURIComponent(videoId)}/annotations/batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function updateAnnotation(
  annotationId: string,
  payload: UpdateAnnotationPayload,
): Promise<Annotation> {
  return requestJson<Annotation>(`/annotations/${encodeURIComponent(annotationId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function deleteAnnotation(annotationId: string): Promise<void> {
  return requestVoid(`/annotations/${encodeURIComponent(annotationId)}`, {
    method: 'DELETE',
  });
}
