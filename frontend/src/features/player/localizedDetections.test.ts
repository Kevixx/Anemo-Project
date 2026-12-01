import { describe, expect, it } from 'vitest';

import type { Annotation, FrameAnalysis } from '../../types/domain';
import {
  applyBoxDrag,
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

  it('resizes and moves bounding box borders within frame bounds', () => {
    const start: [number, number, number, number] = [0.2, 0.3, 0.5, 0.7];
    expect(applyBoxDrag(start, 'se', 0.1, 0.05)).toEqual([0.2, 0.3, 0.6, 0.75]);
    expect(applyBoxDrag(start, 'nw', -0.5, -0.5)).toEqual([0, 0, 0.5, 0.7]);
    expect(applyBoxDrag(start, 'move', 0.8, 0.5)).toEqual([0.7, 0.6, 1, 1]);
  });

  it('syncs biologist-added boxes on an AI frame to the exact same visibility window', () => {
    const frame1 = makeFrame('f1', 1.4, {
      localized_detections: [{ species_label: 'fish', count: 1, bbox: [0.1, 0.2, 0.3, 0.4] }],
    });
    const frame2 = makeFrame('f2', 2.0, {
      localized_detections: [{ species_label: 'crab', count: 1, bbox: [0.5, 0.5, 0.7, 0.8] }],
    });
    const annotations: Annotation[] = [
      makeAnnotation({ id: 'ann-fish', frame_analysis_id: 'f1', timestamp_seconds: 1.4, species_label: 'fish' }),
      makeAnnotation({
        id: 'ann-oct',
        frame_analysis_id: 'f1',
        timestamp_seconds: 1.4,
        species_label: 'octopus',
        status: 'verified',
        source: 'biologist',
        bbox: [0.6, 0.5, 0.8, 0.9],
      }),
      makeAnnotation({ id: 'ann-crab', frame_analysis_id: 'f2', timestamp_seconds: 2.0, species_label: 'crab' }),
    ];

    const colors = buildColorMapByAnnotationId([frame1, frame2], annotations);
    // At t=1.4 both fish and biologist-added octopus are active with distinct colors
    const atF1 = findActiveLinkedDetections([frame1, frame2], annotations, 1.4, colors);
    expect(atF1.map((d) => d.speciesLabel)).toEqual(['fish', 'octopus']);
    expect(atF1[0]?.color).not.toBe(atF1[1]?.color);

    // At t=1.9 (closer to f2=2.0 than f1=1.4), BOTH fish and octopus disappear together (no lag!)
    const atF2 = findActiveLinkedDetections([frame1, frame2], annotations, 1.9, colors);
    expect(atF2.map((d) => d.speciesLabel)).toEqual(['crab']);
  });

  it('numbers multiple individual boxes under one species annotation as #1 and #2', () => {
    const multiFish: Annotation[] = [
      makeAnnotation({
        id: 'ann-fish',
        frame_analysis_id: null,
        timestamp_seconds: 4.0,
        species_label: 'fish',
        count: 2,
        status: 'verified',
        source: 'biologist',
        bboxes: [
          [0.1, 0.2, 0.3, 0.4],
          [0.6, 0.3, 0.85, 0.6],
        ],
      }),
    ];

    const colors = buildColorMapByAnnotationId([], multiFish);
    const active = findActiveLinkedDetections([], multiFish, 4.0, colors);
    expect(active).toHaveLength(2);
    expect(active[0]?.instanceNumber).toBe(1);
    expect(active[0]?.totalInstances).toBe(2);
    expect(active[0]?.boxKey).toBe('ann-fish:0');
    expect(active[1]?.instanceNumber).toBe(2);
    expect(active[1]?.boxKey).toBe('ann-fish:1');
    expect(active[0]?.color).toBe(active[1]?.color);
  });
});
