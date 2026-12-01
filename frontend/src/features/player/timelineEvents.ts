import type { Annotation, BoundingBox, FrameAnalysis } from '../../types/domain';
import {
  extractAnnotationOwnBoxes,
  resolveFrameAnnotationBoxes,
} from './localizedDetections';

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
  bboxes: BoundingBox[];
}

export interface TimelineEvent {
  id: string;
  frameAnalysisId: string | null;
  timestampSeconds: number;
  endTimestampSeconds: number | null;
  title: string;
  subtitle: string;
  customPrompt?: string | null;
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
  const hasPredicted = activeItems.some((item) => item.status === 'predicted');
  const hasVerified = activeItems.some((item) => item.status === 'verified');
  if (hasPredicted && hasVerified) {
    return { kind: 'predicted', badgeLabel: 'ML + Biologist', isActive: true };
  }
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

function findMatchingFrameForAnnotation(
  annotation: Annotation,
  frames: FrameAnalysis[],
  frameById: Map<string, FrameAnalysis>,
): FrameAnalysis | undefined {
  if (annotation.frame_analysis_id) {
    return frameById.get(annotation.frame_analysis_id);
  }
  if (annotation.end_timestamp_seconds !== null) {
    return undefined;
  }
  return frames.find(
    (frame) => Math.abs(frame.timestamp_seconds - annotation.timestamp_seconds) <= 0.05,
  );
}

function groupAnnotationsByMoment(
  annotations: Annotation[],
  frames: FrameAnalysis[],
  frameById: Map<string, FrameAnalysis>,
): { events: TimelineEvent[]; coveredFrameIds: Set<string> } {
  const groups = new Map<string, { frameId: string | null; items: Annotation[] }>();
  const coveredFrameIds = new Set<string>();

  for (const annotation of annotations) {
    const matchedFrame = findMatchingFrameForAnnotation(annotation, frames, frameById);
    const endKey =
      annotation.end_timestamp_seconds !== null
        ? annotation.end_timestamp_seconds.toFixed(1)
        : 'pt';
    const key = matchedFrame
      ? `frame:${matchedFrame.id}`
      : `ts:${annotation.timestamp_seconds.toFixed(1)}:${endKey}`;
    if (matchedFrame) {
      coveredFrameIds.add(matchedFrame.id);
    }
    const bucket = groups.get(key) ?? { frameId: matchedFrame?.id ?? null, items: [] };
    bucket.items.push(annotation);
    groups.set(key, bucket);
  }

  const events: TimelineEvent[] = [];
  for (const [groupKey, { frameId, items }] of groups.entries()) {
    const { kind, badgeLabel, isActive } = resolveGroupKindAndBadge(items);
    const activeItems = isActive
      ? items.filter((item) => item.status !== 'false_positive')
      : items;
    const linkedFrame = frameId ? frameById.get(frameId) : undefined;
    const frameBoxMap = linkedFrame
      ? resolveFrameAnnotationBoxes(linkedFrame, activeItems)
      : null;

    const sightings: TimelineSighting[] = activeItems.map((item) => {
      const boxes = frameBoxMap?.get(item.id) ?? extractAnnotationOwnBoxes(item);
      return {
        id: item.id,
        speciesLabel: item.species_label,
        count: item.count,
        bbox: boxes[0] ?? null,
        bboxes: boxes,
      };
    });

    const firstNote = items.find((item) => item.notes.trim().length > 0)?.notes.trim();
    const customPrompt =
      typeof linkedFrame?.raw_model_output?.custom_prompt === 'string' &&
      linkedFrame.raw_model_output.custom_prompt.trim().length > 0
        ? linkedFrame.raw_model_output.custom_prompt.trim()
        : null;
    const subtitle = customPrompt
      ? linkedFrame?.summary || firstNote || ''
      : firstNote || linkedFrame?.summary || '';

    const summaryTitle = sightings.map((s) => `${s.speciesLabel} x${s.count}`).join(', ');
    const startSec = linkedFrame ? linkedFrame.timestamp_seconds : items[0].timestamp_seconds;
    const endSec =
      items[0].end_timestamp_seconds !== null && items[0].end_timestamp_seconds > startSec
        ? items[0].end_timestamp_seconds
        : null;

    const hasAiSource = items.some((item) => item.source !== 'biologist');

    events.push({
      id: `moment-${groupKey}`,
      frameAnalysisId: frameId,
      timestampSeconds: startSec,
      endTimestampSeconds: endSec,
      title: summaryTitle,
      subtitle,
      customPrompt,
      kind,
      isActive,
      hasAiSource,
      sightings,
      badgeLabel,
    });
  }

  return { events, coveredFrameIds };
}

function mapUnannotatedFrameEvent(frame: FrameAnalysis): TimelineEvent {
  const customPrompt =
    typeof frame.raw_model_output?.custom_prompt === 'string' &&
    frame.raw_model_output.custom_prompt.trim().length > 0
      ? frame.raw_model_output.custom_prompt.trim()
      : null;

  return {
    id: `frame-${frame.id}`,
    frameAnalysisId: frame.id,
    timestampSeconds: frame.timestamp_seconds,
    endTimestampSeconds: null,
    title: frame.has_marine_life ? 'Marine life detected' : 'Empty water',
    subtitle:
      frame.summary || (frame.has_marine_life ? 'Activity flagged by scan.' : 'No species detected.'),
    customPrompt,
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
  const { events: groupedAnnotations, coveredFrameIds } = groupAnnotationsByMoment(
    annotations,
    frameAnalyses,
    frameById,
  );
  const frameEvents = frameAnalyses
    .filter((frame) => !coveredFrameIds.has(frame.id))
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
