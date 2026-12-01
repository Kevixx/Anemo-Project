import type {
  Annotation,
  AnnotationStatus,
  BoundingBox,
  FrameAnalysis,
  LocalizedDetection,
} from '../../types/domain';

export const BOX_PALETTE = ['#38bdf8', '#34d399', '#fbbf24', '#a78bfa', '#fb7185'] as const;

export type BoxDragHandle = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

const MIN_BOX_SIZE = 0.025;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function applyBoxDrag(
  startBox: BoundingBox,
  handle: BoxDragHandle,
  dx: number,
  dy: number,
): BoundingBox {
  let [x1, y1, x2, y2] = startBox;

  if (handle === 'move') {
    const width = x2 - x1;
    const height = y2 - y1;
    x1 = clamp(x1 + dx, 0, 1 - width);
    y1 = clamp(y1 + dy, 0, 1 - height);
    x2 = x1 + width;
    y2 = y1 + height;
  } else {
    if (handle.includes('w')) {
      x1 = clamp(x1 + dx, 0, x2 - MIN_BOX_SIZE);
    }
    if (handle.includes('e')) {
      x2 = clamp(x2 + dx, x1 + MIN_BOX_SIZE, 1);
    }
    if (handle.includes('n')) {
      y1 = clamp(y1 + dy, 0, y2 - MIN_BOX_SIZE);
    }
    if (handle.includes('s')) {
      y2 = clamp(y2 + dy, y1 + MIN_BOX_SIZE, 1);
    }
  }

  return [
    Number(x1.toFixed(4)),
    Number(y1.toFixed(4)),
    Number(x2.toFixed(4)),
    Number(y2.toFixed(4)),
  ];
}

export function parseValidBbox(raw: unknown): BoundingBox | null {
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

export function extractAnnotationOwnBoxes(annotation: Annotation): BoundingBox[] {
  const result: BoundingBox[] = [];
  if (Array.isArray(annotation.bboxes)) {
    for (const raw of annotation.bboxes) {
      const valid = parseValidBbox(raw);
      if (valid) result.push(valid);
    }
  }
  if (result.length === 0) {
    const single = parseValidBbox(annotation.bbox);
    if (single) result.push(single);
  }
  return result;
}

export interface LinkedDetection {
  boxId: string;
  boxKey: string;
  frameId: string;
  annotationId: string | null;
  boxIndex: number;
  instanceNumber: number;
  totalInstances: number;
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

function belongsToFrame(ann: Annotation, frame: FrameAnalysis): boolean {
  if (ann.frame_analysis_id !== null) {
    return ann.frame_analysis_id === frame.id;
  }
  return (
    ann.end_timestamp_seconds === null &&
    Math.abs(ann.timestamp_seconds - frame.timestamp_seconds) <= 0.05
  );
}

/**
 * Resolve the canonical list of bounding boxes for each active annotation on a frame:
 * 1. If the annotation itself stores persisted `bboxes` / `bbox`, use those directly.
 * 2. Otherwise (for older AI scans before `Annotation.bboxes` existed), match raw AI frame detections.
 */
export function resolveFrameAnnotationBoxes(
  frame: FrameAnalysis,
  annotations: Annotation[],
): Map<string, BoundingBox[]> {
  const result = new Map<string, BoundingBox[]>();
  const frameAnnotations = annotations.filter(
    (ann) => ann.status !== 'false_positive' && belongsToFrame(ann, frame),
  );
  if (frameAnnotations.length === 0) return result;

  const rawDetections = extractFrameDetections(frame);
  const needLegacyFallback: Annotation[] = [];

  for (const ann of frameAnnotations) {
    const ownBoxes = extractAnnotationOwnBoxes(ann);
    if (ownBoxes.length > 0) {
      result.set(ann.id, ownBoxes);
    } else if (ann.source !== 'biologist' && rawDetections.length > 0) {
      needLegacyFallback.push(ann);
    } else {
      result.set(ann.id, []);
    }
  }

  if (needLegacyFallback.length === 0) return result;

  const byLabel = new Map<string, Annotation[]>();
  for (const ann of needLegacyFallback) {
    const key = ann.species_label.trim().toLowerCase();
    const list = byLabel.get(key) ?? [];
    list.push(ann);
    byLabel.set(key, list);
    result.set(ann.id, []);
  }

  const assignedIndices = new Set<number>();
  rawDetections.forEach((det, idx) => {
    const key = det.species_label.trim().toLowerCase();
    const candidates = byLabel.get(key);
    if (candidates && candidates.length > 0) {
      const target = candidates[0];
      result.get(target.id)?.push(det.bbox);
      assignedIndices.add(idx);
    }
  });

  // Fallback for renamed legacy AI annotations
  const stillEmpty = needLegacyFallback.filter((ann) => (result.get(ann.id)?.length ?? 0) === 0);
  const unusedRaw = rawDetections.filter((_d, idx) => !assignedIndices.has(idx));
  stillEmpty.forEach((ann, i) => {
    if (unusedRaw[i]) {
      result.set(ann.id, [unusedRaw[i].bbox]);
    }
  });

  // Trim legacy AI fallback boxes to annotation.count if user reduced count
  for (const ann of needLegacyFallback) {
    const boxes = result.get(ann.id) ?? [];
    if (boxes.length > ann.count && ann.count >= 1) {
      result.set(ann.id, boxes.slice(0, ann.count));
    }
  }

  return result;
}

export function buildLinkedFrameDetections(
  frame: FrameAnalysis,
  annotations: Annotation[],
): LinkedDetection[] {
  const frameAnnotations = annotations.filter((ann) => belongsToFrame(ann, frame));
  const rawDetections = extractFrameDetections(frame);

  // Raw preview fallback only when a clip has zero annotations at all
  if (frameAnnotations.length === 0 && annotations.length === 0 && rawDetections.length > 0) {
    return rawDetections.map((det, idx) => ({
      boxId: `${frame.id}:raw:${idx}`,
      boxKey: `raw:${frame.id}:${idx}`,
      frameId: frame.id,
      annotationId: null,
      boxIndex: idx,
      instanceNumber: 1,
      totalInstances: 1,
      speciesLabel: det.species_label,
      count: det.count,
      notes: det.notes,
      status: 'predicted',
      bbox: det.bbox,
      color: BOX_PALETTE[idx % BOX_PALETTE.length],
    }));
  }

  const activeAnnotations = frameAnnotations.filter((ann) => ann.status !== 'false_positive');
  if (activeAnnotations.length === 0) return [];

  const boxesByAnnId = resolveFrameAnnotationBoxes(frame, annotations);
  const colorByAnnId = new Map<string, string>();
  const getColor = (id: string): string => {
    const existing = colorByAnnId.get(id);
    if (existing) return existing;
    const assigned = BOX_PALETTE[colorByAnnId.size % BOX_PALETTE.length];
    colorByAnnId.set(id, assigned);
    return assigned;
  };

  const linked: LinkedDetection[] = [];
  for (const ann of activeAnnotations) {
    const boxes = boxesByAnnId.get(ann.id) ?? [];
    if (boxes.length === 0) continue;
    const color = getColor(ann.id);
    boxes.forEach((bbox, idx) => {
      linked.push({
        boxId: `ann:${ann.id}:${idx}`,
        boxKey: `${ann.id}:${idx}`,
        frameId: frame.id,
        annotationId: ann.id,
        boxIndex: idx,
        instanceNumber: idx + 1,
        totalInstances: boxes.length,
        speciesLabel: ann.species_label,
        count: ann.count,
        notes: ann.notes,
        status: ann.status,
        bbox,
        color,
      });
    });
  }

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
    if (ann.status === 'false_positive') continue;
    if (extractAnnotationOwnBoxes(ann).length === 0) continue;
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
  const frameBoxes = activeFrame?.detections ?? [];

  const standaloneBoxes: LinkedDetection[] = [];
  for (const ann of annotations) {
    if (ann.status === 'false_positive') continue;
    const boxes = extractAnnotationOwnBoxes(ann);
    if (boxes.length === 0) continue;

    if (frameAnalyses.some((frame) => belongsToFrame(ann, frame))) {
      continue;
    }

    const inRange =
      ann.end_timestamp_seconds !== null && ann.end_timestamp_seconds > ann.timestamp_seconds
        ? currentTime >= ann.timestamp_seconds - 0.05 &&
          currentTime <= ann.end_timestamp_seconds + 0.05
        : Math.abs(ann.timestamp_seconds - currentTime) <= maxDistanceSeconds;
    if (!inRange) continue;

    const color = colorByAnnotationId.get(ann.id) ?? BOX_PALETTE[0];
    boxes.forEach((bbox, idx) => {
      standaloneBoxes.push({
        boxId: `ann:${ann.id}:${idx}`,
        boxKey: `${ann.id}:${idx}`,
        frameId: `manual:${ann.id}`,
        annotationId: ann.id,
        boxIndex: idx,
        instanceNumber: idx + 1,
        totalInstances: boxes.length,
        speciesLabel: ann.species_label,
        count: ann.count,
        notes: ann.notes,
        status: ann.status,
        bbox,
        color,
      });
    });
  }

  return [...frameBoxes, ...standaloneBoxes];
}
