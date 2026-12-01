import type {
  Annotation,
  AnnotationStatus,
  BoundingBox,
  FrameAnalysis,
  LocalizedDetection,
} from '../../types/domain';

export const BOX_PALETTE = ['#38bdf8', '#34d399', '#fbbf24', '#a78bfa', '#fb7185'] as const;

function parseValidBbox(raw: unknown): BoundingBox | null {
  if (!Array.isArray(raw) || raw.length !== 4) return null;
  const nums = raw.map((value) => Number(value));
  if (nums.some((n) => !Number.isFinite(n))) return null;
  const [x1, y1, x2, y2] = nums;
  if (x1 < 0 || y1 < 0 || x2 > 1 || y2 > 1 || x2 <= x1 || y2 <= y1) {
    return null;
  }
  return [x1, y1, x2, y2];
}

export function extractFrameDetections(frame: FrameAnalysis): LocalizedDetection[] {
  const trace = frame.raw_model_output;
  if (!trace) return [];

  const candidates = Array.isArray(trace.localized_detections)
    ? trace.localized_detections
    : Array.isArray((trace.parsed as { detections?: unknown[] } | undefined)?.detections)
      ? ((trace.parsed as { detections: unknown[] }).detections as unknown[])
      : [];

  const valid: LocalizedDetection[] = [];
  for (const item of candidates) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const bbox = parseValidBbox(record.bbox);
    const label = typeof record.species_label === 'string' ? record.species_label.trim() : '';
    if (!bbox || !label) continue;
    const rawCount = Number(record.count);
    const count = Number.isFinite(rawCount) && rawCount >= 1 ? Math.round(rawCount) : 1;
    valid.push({
      species_label: label,
      count,
      notes: typeof record.notes === 'string' ? record.notes : undefined,
      bbox,
    });
  }
  return valid;
}

export interface LinkedDetection {
  boxId: string;
  frameId: string;
  annotationId: string | null;
  speciesLabel: string;
  count: number;
  notes?: string;
  status: AnnotationStatus;
  bbox: BoundingBox;
  color: string;
}

export interface ActiveLinkedFrame {
  frame: FrameAnalysis;
  detections: LinkedDetection[];
}

export function buildLinkedFrameDetections(
  frame: FrameAnalysis,
  annotations: Annotation[],
): LinkedDetection[] {
  const rawDetections = extractFrameDetections(frame);
  if (rawDetections.length === 0) return [];

  const frameAnnotations = annotations.filter(
    (ann) =>
      ann.frame_analysis_id === frame.id ||
      (ann.frame_analysis_id === null &&
        Math.abs(ann.timestamp_seconds - frame.timestamp_seconds) <= 0.15),
  );

  // If the frame originally produced detections but the biologist deleted or dismissed all of them,
  // hide stale boxes unless there are no annotations on the clip at all (e.g., raw preview).
  if (frameAnnotations.length === 0 && annotations.length > 0) {
    return [];
  }

  const activeByLabel = new Map<string, Annotation[]>();
  const dismissedLabels = new Set<string>();
  const activePool: Annotation[] = [];

  for (const ann of frameAnnotations) {
    const key = ann.species_label.trim().toLowerCase();
    if (ann.status === 'false_positive') {
      dismissedLabels.add(key);
      continue;
    }
    activePool.push(ann);
    const bucket = activeByLabel.get(key) ?? [];
    bucket.push(ann);
    activeByLabel.set(key, bucket);
  }

  // Build deterministic palette assignment per annotationId (or species key)
  const colorByKey = new Map<string, string>();
  const getColor = (key: string): string => {
    const existing = colorByKey.get(key);
    if (existing) return existing;
    const assigned = BOX_PALETTE[colorByKey.size % BOX_PALETTE.length];
    colorByKey.set(key, assigned);
    return assigned;
  };

  // Track which annotations have been matched by exact name so renamed labels can fall back cleanly
  const matchedAnnotationIds = new Set<string>();
  const directMatches: Array<Annotation | null> = rawDetections.map((det) => {
    const key = det.species_label.trim().toLowerCase();
    if (dismissedLabels.has(key) && !activeByLabel.has(key)) {
      return null;
    }
    const candidates = activeByLabel.get(key);
    if (candidates && candidates.length > 0) {
      // If multiple unmerged annotations share the same label, distribute across them;
      // otherwise all boxes of that species link to the single merged annotation.
      const unused = candidates.find((c) => !matchedAnnotationIds.has(c.id));
      const chosen = unused ?? candidates[0];
      matchedAnnotationIds.add(chosen.id);
      return chosen;
    }
    return null;
  });

  const unmatchedActive = activePool.filter((ann) => !matchedAnnotationIds.has(ann.id));
  let fallbackCursor = 0;

  const linked: LinkedDetection[] = [];
  rawDetections.forEach((det, index) => {
    const key = det.species_label.trim().toLowerCase();
    if (dismissedLabels.has(key) && !activeByLabel.has(key)) {
      return;
    }

    let matched = directMatches[index];
    if (!matched && frameAnnotations.length > 0) {
      if (fallbackCursor < unmatchedActive.length) {
        matched = unmatchedActive[fallbackCursor];
        fallbackCursor += 1;
      } else {
        // Biologist explicitly removed this species chip from the frame
        return;
      }
    }

    const colorKey = matched ? matched.id : `raw:${key}`;
    const color = getColor(colorKey);
    const label = matched ? matched.species_label : det.species_label;
    const linkedBoxCount = matched
      ? rawDetections.filter((_d, i) => directMatches[i]?.id === matched?.id).length
      : 0;
    const boxCount = matched ? (linkedBoxCount > 1 ? 1 : matched.count) : det.count;

    linked.push({
      boxId: `${frame.id}:${index}`,
      frameId: frame.id,
      annotationId: matched ? matched.id : null,
      speciesLabel: label,
      count: boxCount,
      notes: matched ? matched.notes : det.notes,
      status: matched ? matched.status : 'predicted',
      bbox: det.bbox,
      color,
    });
  });

  return linked;
}

export function buildColorMapByAnnotationId(
  frameAnalyses: FrameAnalysis[],
  annotations: Annotation[],
): Map<string, string> {
  const map = new Map<string, string>();
  for (const frame of frameAnalyses) {
    const linked = buildLinkedFrameDetections(frame, annotations);
    for (const item of linked) {
      if (item.annotationId && !map.has(item.annotationId)) {
        map.set(item.annotationId, item.color);
      }
    }
  }
  for (const ann of annotations) {
    if (ann.status === 'false_positive' || !parseValidBbox(ann.bbox)) continue;
    if (!map.has(ann.id)) {
      map.set(ann.id, BOX_PALETTE[map.size % BOX_PALETTE.length]);
    }
  }
  return map;
}

export function findActiveLinkedFrame(
  frameAnalyses: FrameAnalysis[],
  annotations: Annotation[],
  currentTime: number,
  maxDistanceSeconds = 0.75,
): ActiveLinkedFrame | null {
  let best: ActiveLinkedFrame | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const frame of frameAnalyses) {
    const distance = Math.abs(frame.timestamp_seconds - currentTime);
    if (distance > maxDistanceSeconds || distance >= bestDistance) continue;
    const detections = buildLinkedFrameDetections(frame, annotations);
    if (detections.length === 0) continue;
    best = { frame, detections };
    bestDistance = distance;
  }

  return best;
}

export function findActiveLinkedDetections(
  frameAnalyses: FrameAnalysis[],
  annotations: Annotation[],
  currentTime: number,
  colorByAnnotationId: Map<string, string>,
  maxDistanceSeconds = 0.75,
): LinkedDetection[] {
  const activeFrame = findActiveLinkedFrame(
    frameAnalyses,
    annotations,
    currentTime,
    maxDistanceSeconds,
  );
  const directManualBoxes: LinkedDetection[] = [];
  const overriddenAnnotationIds = new Set<string>();

  for (const ann of annotations) {
    if (ann.status === 'false_positive') continue;
    const bbox = parseValidBbox(ann.bbox);
    if (!bbox) continue;

    const inRange =
      ann.end_timestamp_seconds !== null && ann.end_timestamp_seconds > ann.timestamp_seconds
        ? currentTime >= ann.timestamp_seconds - 0.05 &&
          currentTime <= ann.end_timestamp_seconds + 0.05
        : Math.abs(ann.timestamp_seconds - currentTime) <= maxDistanceSeconds;
    if (!inRange) continue;

    overriddenAnnotationIds.add(ann.id);
    directManualBoxes.push({
      boxId: `ann:${ann.id}`,
      frameId: ann.frame_analysis_id ?? `manual:${ann.id}`,
      annotationId: ann.id,
      speciesLabel: ann.species_label,
      count: ann.count,
      notes: ann.notes,
      status: ann.status,
      bbox,
      color: colorByAnnotationId.get(ann.id) ?? BOX_PALETTE[0],
    });
  }

  const frameBoxes = (activeFrame?.detections ?? []).filter(
    (item) => !item.annotationId || !overriddenAnnotationIds.has(item.annotationId),
  );

  return [...frameBoxes, ...directManualBoxes];
}
