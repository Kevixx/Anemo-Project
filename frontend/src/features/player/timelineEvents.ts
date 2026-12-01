import type { Annotation, BoundingBox, FrameAnalysis } from '../../types/domain';

export type TimelineEventKind =
  | 'verified'
  | 'predicted'
  | 'active_frame'
  | 'empty_water'
  | 'false_positive';

export interface TimelineSighting {
  id: string;
  speciesLabel: string;
  count: number;
  bbox?: BoundingBox | null;
}

export interface TimelineEvent {
  id: string;
  timestampSeconds: number;
  endTimestampSeconds: number | null;
  title: string;
  subtitle: string;
  kind: TimelineEventKind;
  isActive: boolean;
  hasAiSource: boolean;
  sightings: TimelineSighting[];
  badgeLabel: string;
}

function resolveGroupKindAndBadge(items: Annotation[]): {
  kind: TimelineEventKind;
  badgeLabel: string;
  isActive: boolean;
} {
  const activeItems = items.filter((item) => item.status !== 'false_positive');
  if (activeItems.length === 0) {
    return { kind: 'false_positive', badgeLabel: 'False positive', isActive: false };
  }
  const hasVerified = activeItems.some((item) => item.status === 'verified');
  if (hasVerified) {
    const allBiologist = activeItems.every((item) => item.source === 'biologist');
    return {
      kind: 'verified',
      badgeLabel: allBiologist ? 'Biologist' : 'Verified',
      isActive: true,
    };
  }
  return { kind: 'predicted', badgeLabel: 'ML predicted', isActive: true };
}

function groupAnnotationsByMoment(
  annotations: Annotation[],
  frameById: Map<string, FrameAnalysis>,
): TimelineEvent[] {
  const groups = new Map<string, Annotation[]>();

  for (const annotation of annotations) {
    const endKey =
      annotation.end_timestamp_seconds !== null
        ? annotation.end_timestamp_seconds.toFixed(1)
        : 'pt';
    const key = annotation.frame_analysis_id
      ? `frame:${annotation.frame_analysis_id}`
      : `ts:${annotation.timestamp_seconds.toFixed(1)}:${endKey}`;
    const bucket = groups.get(key) ?? [];
    bucket.push(annotation);
    groups.set(key, bucket);
  }

  const events: TimelineEvent[] = [];
  for (const [groupKey, items] of groups.entries()) {
    const { kind, badgeLabel, isActive } = resolveGroupKindAndBadge(items);
    const activeItems = isActive
      ? items.filter((item) => item.status !== 'false_positive')
      : items;
    const sightings: TimelineSighting[] = activeItems.map((item) => ({
      id: item.id,
      speciesLabel: item.species_label,
      count: item.count,
      bbox: item.bbox ?? null,
    }));

    const firstNote = items.find((item) => item.notes.trim().length > 0)?.notes.trim();
    const linkedFrame = items[0].frame_analysis_id
      ? frameById.get(items[0].frame_analysis_id)
      : undefined;
    const subtitle = firstNote || linkedFrame?.summary || '';

    const summaryTitle = sightings.map((s) => `${s.speciesLabel} x${s.count}`).join(', ');
    const startSec = items[0].timestamp_seconds;
    const endSec =
      items[0].end_timestamp_seconds !== null && items[0].end_timestamp_seconds > startSec
        ? items[0].end_timestamp_seconds
        : null;

    const hasAiSource = items.some((item) => item.source !== 'biologist');

    events.push({
      id: `moment-${groupKey}`,
      timestampSeconds: startSec,
      endTimestampSeconds: endSec,
      title: summaryTitle,
      subtitle,
      kind,
      isActive,
      hasAiSource,
      sightings,
      badgeLabel,
    });
  }

  return events;
}

function mapUnannotatedFrameEvent(frame: FrameAnalysis): TimelineEvent {
  return {
    id: `frame-${frame.id}`,
    timestampSeconds: frame.timestamp_seconds,
    endTimestampSeconds: null,
    title: frame.has_marine_life ? 'Marine life detected' : 'Empty water',
    subtitle:
      frame.summary || (frame.has_marine_life ? 'Activity flagged by scan.' : 'No species detected.'),
    kind: frame.has_marine_life ? 'active_frame' : 'empty_water',
    isActive: frame.has_marine_life,
    hasAiSource: true,
    sightings: [],
    badgeLabel: frame.has_marine_life ? 'Active frame' : 'Empty water',
  };
}

export function buildTimelineEvents(
  frameAnalyses: FrameAnalysis[],
  annotations: Annotation[],
): TimelineEvent[] {
  const frameById = new Map(frameAnalyses.map((frame) => [frame.id, frame]));
  const annotatedFrameIds = new Set(
    annotations
      .map((item) => item.frame_analysis_id)
      .filter((id): id is string => Boolean(id)),
  );

  const groupedAnnotations = groupAnnotationsByMoment(annotations, frameById);
  const frameEvents = frameAnalyses
    .filter((frame) => !annotatedFrameIds.has(frame.id))
    .map(mapUnannotatedFrameEvent);

  return [...groupedAnnotations, ...frameEvents].sort(
    (a, b) => a.timestampSeconds - b.timestampSeconds,
  );
}

export function findNextActiveEvent(
  events: TimelineEvent[],
  currentTime: number,
): TimelineEvent | null {
  return events.find((item) => item.isActive && item.timestampSeconds > currentTime + 0.35) ?? null;
}

export function findPreviousActiveEvent(
  events: TimelineEvent[],
  currentTime: number,
): TimelineEvent | null {
  const candidates = events.filter(
    (item) => item.isActive && item.timestampSeconds < currentTime - 0.35,
  );
  return candidates.length > 0 ? candidates[candidates.length - 1] : null;
}

export function findNearestEventId(events: TimelineEvent[], currentTime: number): string | null {
  for (const event of events) {
    if (
      event.endTimestampSeconds !== null &&
      currentTime >= event.timestampSeconds &&
      currentTime <= event.endTimestampSeconds
    ) {
      return event.id;
    }
  }

  let bestId: string | null = null;
  let bestDelta = 1.25;

  for (const event of events) {
    const delta = Math.abs(event.timestampSeconds - currentTime);
    if (delta <= bestDelta) {
      bestDelta = delta;
      bestId = event.id;
    }
  }
  return bestId;
}
