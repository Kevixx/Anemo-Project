import { describe, expect, it } from 'vitest';

import type { Annotation, FrameAnalysis } from '../../types/domain';
import {
  buildTimelineEvents,
  findNearestEventId,
  findNextActiveEvent,
  findPreviousActiveEvent,
} from './timelineEvents';

function makeAnnotation(overrides: Partial<Annotation>): Annotation {
  return {
    id: 'ann-1',
    video_id: 'vid-1',
    frame_analysis_id: null,
    timestamp_seconds: 2.0,
    end_timestamp_seconds: null,
    species_label: 'Octopus',
    count: 1,
    notes: '',
    status: 'verified',
    source: 'biologist',
    updated_at: '2026-12-01T12:00:00Z',
    ...overrides,
  };
}

function makeFrame(overrides: Partial<FrameAnalysis>): FrameAnalysis {
  return {
    id: 'frame-1',
    video_id: 'vid-1',
    timestamp_seconds: 0.0,
    thumbnail_url: null,
    has_marine_life: false,
    summary: 'Empty water',
    created_at: '2026-12-01T12:00:00Z',
    ...overrides,
  };
}

describe('timelineEvents', () => {
  it('groups multi-species annotations sharing a segment into one event', () => {
    const events = buildTimelineEvents(
      [makeFrame({ id: 'f-empty', timestamp_seconds: 1.0, has_marine_life: false })],
      [
        makeAnnotation({
          id: 'a1',
          timestamp_seconds: 2.0,
          end_timestamp_seconds: 6.0,
          species_label: 'Octopus',
          count: 1,
          notes: 'Center rock',
        }),
        makeAnnotation({
          id: 'a2',
          timestamp_seconds: 2.0,
          end_timestamp_seconds: 6.0,
          species_label: 'Fish',
          count: 3,
        }),
      ],
    );

    expect(events).toHaveLength(2);
    expect(events[0].isActive).toBe(false);
    expect(events[1].isActive).toBe(true);
    expect(events[1].endTimestampSeconds).toBe(6.0);
    expect(events[1].sightings).toHaveLength(2);
    expect(events[1].title).toBe('Octopus ×1, Fish ×3');
  });

  it('highlights an active segment whenever playhead is inside [start, end]', () => {
    const events = buildTimelineEvents(
      [],
      [
        makeAnnotation({
          id: 'a1',
          timestamp_seconds: 1.0,
          end_timestamp_seconds: 5.5,
          species_label: 'Octopus',
        }),
      ],
    );

    expect(findNearestEventId(events, 3.2)).toBe(events[0].id);
    expect(findNearestEventId(events, 7.5)).toBeNull();
  });

  it('navigates between active events while skipping empty water', () => {
    const events = buildTimelineEvents(
      [
        makeFrame({ id: 'f1', timestamp_seconds: 2.0, has_marine_life: false }),
        makeFrame({ id: 'f2', timestamp_seconds: 4.0, has_marine_life: true, summary: 'Crab' }),
      ],
      [makeAnnotation({ id: 'a1', timestamp_seconds: 0.5, species_label: 'Octopus' })],
    );

    expect(findNextActiveEvent(events, 0.5)?.timestampSeconds).toBe(4.0);
    expect(findPreviousActiveEvent(events, 4.0)?.timestampSeconds).toBe(0.5);
  });
});
