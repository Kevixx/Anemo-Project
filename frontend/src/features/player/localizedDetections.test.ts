import { describe, expect, it } from 'vitest';

import type { Annotation, FrameAnalysis } from '../../types/domain';
import {
  buildColorMapByAnnotationId,
  buildLinkedFrameDetections,
  extractFrameDetections,
  findActiveLinkedDetections,
  findActiveLinkedFrame,
} from './localizedDetections';

function makeFrame(
  id: string,
  timestampSeconds: number,
  rawModelOutput?: FrameAnalysis['raw_model_output'],
): FrameAnalysis {
  return {
    id,
    video_id: 'vid-1',
    timestamp_seconds: timestampSeconds,
    thumbnail_url: null,
    has_marine_life: true,
    summary: 'Octopus and fish near coral.',
    raw_model_output: rawModelOutput ?? null,
    created_at: '2026-12-01T12:00:00Z',
  };
}

function makeAnnotation(overrides: Partial<Annotation> & { id: string }): Annotation {
  return {
    video_id: 'vid-1',
    frame_analysis_id: 'f1',
    timestamp_seconds: 2.0,
    end_timestamp_seconds: null,
    species_label: 'Octopus',
    count: 1,
    notes: '',
    status: 'predicted',
    source: 'auto_scan',
    updated_at: '2026-12-01T12:00:00Z',
    ...overrides,
  };
}

describe('localizedDetections', () => {
  it('extracts valid localized detections and ignores malformed boxes', () => {
    const frame = makeFrame('f1', 2.0, {
      localized_detections: [
        { species_label: 'Octopus', count: 1, bbox: [0.2, 0.3, 0.6, 0.8] },
        { species_label: 'Broken', count: 1, bbox: [0.8, 0.3, 0.2, 0.8] },
      ],
    });

    const result = extractFrameDetections(frame);
    expect(result).toHaveLength(1);
    expect(result[0]?.species_label).toBe('Octopus');
    expect(result[0]?.bbox).toEqual([0.2, 0.3, 0.6, 0.8]);
  });

  it('links multiple fish boxes to one merged annotation and reflects edits & dismissals', () => {
    const frame = makeFrame('f1', 2.0, {
      localized_detections: [
        { species_label: 'Octopus', count: 1, bbox: [0.2, 0.3, 0.5, 0.7] },
        { species_label: 'fish', count: 1, bbox: [0.1, 0.1, 0.2, 0.2] },
        { species_label: 'fish', count: 1, bbox: [0.7, 0.1, 0.8, 0.2] },
      ],
    });

    const annotations = [
      makeAnnotation({ id: 'ann-oct', species_label: 'Common Octopus', status: 'verified' }),
      makeAnnotation({ id: 'ann-fish', species_label: 'fish', count: 2, status: 'predicted' }),
    ];

    const linked = buildLinkedFrameDetections(frame, annotations);
    expect(linked).toHaveLength(3);
    // Renamed Octopus stays linked via fallback and reflects verified status
    expect(linked[0]?.annotationId).toBe('ann-oct');
    expect(linked[0]?.speciesLabel).toBe('Common Octopus');
    expect(linked[0]?.status).toBe('verified');
    // Both fish boxes share the same merged annotationId and consistent color
    expect(linked[1]?.annotationId).toBe('ann-fish');
    expect(linked[2]?.annotationId).toBe('ann-fish');
    expect(linked[1]?.color).toBe(linked[2]?.color);

    // Dismissing fish hides both fish boxes immediately
    const dismissed = buildLinkedFrameDetections(frame, [
      annotations[0]!,
      { ...annotations[1]!, status: 'false_positive' },
    ]);
    expect(dismissed).toHaveLength(1);
    expect(dismissed[0]?.annotationId).toBe('ann-oct');
  });

  it('finds the nearest linked frame within tolerance', () => {
    const frames = [
      makeFrame('f1', 2.0, {
        localized_detections: [
          { species_label: 'Octopus', count: 1, bbox: [0.2, 0.3, 0.6, 0.8] },
        ],
      }),
      makeFrame('f2', 4.0, {
        localized_detections: [],
      }),
    ];
    const annotations = [makeAnnotation({ id: 'ann-oct', species_label: 'Octopus' })];

    const match = findActiveLinkedFrame(frames, annotations, 2.4);
    expect(match?.frame.id).toBe('f1');
    expect(match?.detections[0]?.annotationId).toBe('ann-oct');
    expect(findActiveLinkedFrame(frames, annotations, 3.8)).toBeNull();
  });

  it('shows biologist-drawn bounding boxes on manual single moments and segment ranges', () => {
    const manualAnnotations: Annotation[] = [
      makeAnnotation({
        id: 'ann-manual',
        frame_analysis_id: null,
        timestamp_seconds: 1.0,
        end_timestamp_seconds: 5.0,
        species_label: 'Spider Crab',
        count: 1,
        status: 'verified',
        source: 'biologist',
        bbox: [0.2, 0.4, 0.5, 0.8],
      }),
    ];

    const colors = buildColorMapByAnnotationId([], manualAnnotations);
    expect(colors.has('ann-manual')).toBe(true);

    const activeInside = findActiveLinkedDetections([], manualAnnotations, 3.2, colors);
    expect(activeInside).toHaveLength(1);
    expect(activeInside[0]?.speciesLabel).toBe('Spider Crab');
    expect(activeInside[0]?.bbox).toEqual([0.2, 0.4, 0.5, 0.8]);

    expect(findActiveLinkedDetections([], manualAnnotations, 6.5, colors)).toHaveLength(0);
  });
});
