import type { Annotation, BoundingBox, VideoWorkspace } from '../../types/domain';
import { formatPreciseTimestamp } from '../player/formatters';

export type ExportFormat = 'csv' | 'json';

export interface ExportOptions {
  verifiedOnly?: boolean;
}

export interface ExportSightingRow {
  id: string;
  video: string;
  timestamp_seconds: number;
  timestamp: string;
  end_timestamp_seconds: number | null;
  species: string;
  count: number;
  status: Annotation['status'];
  verified: boolean;
  source: Annotation['source'];
  notes: string;
  bboxes: BoundingBox[];
}

export interface ExportArtifact {
  filename: string;
  mimeType: string;
  content: string;
}

type ExportFormatter = (
  workspace: VideoWorkspace,
  rows: ExportSightingRow[],
  exportedAtIso: string,
) => ExportArtifact;

function sanitizeFileStem(filename: string): string {
  const withoutExt = filename.replace(/\.[^/.]+$/, '');
  const slug = withoutExt
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'anemohub-clip';
}

function resolveBoxes(annotation: Annotation): BoundingBox[] {
  if (Array.isArray(annotation.bboxes) && annotation.bboxes.length > 0) {
    return annotation.bboxes;
  }
  return annotation.bbox ? [annotation.bbox] : [];
}

function escapeCsvCell(value: string | number | boolean | null): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function buildExportSummaryRows(
  workspace: VideoWorkspace,
  options: ExportOptions = {},
): ExportSightingRow[] {
  const { verifiedOnly = false } = options;

  return workspace.annotations
    .filter((ann) => {
      if (ann.status === 'false_positive') return false;
      if (verifiedOnly) return ann.status === 'verified';
      return true;
    })
    .slice()
    .sort(
      (a, b) =>
        a.timestamp_seconds - b.timestamp_seconds ||
        a.species_label.localeCompare(b.species_label),
    )
    .map((ann) => ({
      id: ann.id,
      video: workspace.video.filename,
      timestamp_seconds: ann.timestamp_seconds,
      timestamp: formatPreciseTimestamp(ann.timestamp_seconds),
      end_timestamp_seconds: ann.end_timestamp_seconds,
      species: ann.species_label,
      count: ann.count,
      status: ann.status,
      verified: ann.status === 'verified',
      source: ann.source,
      notes: ann.notes,
      bboxes: resolveBoxes(ann),
    }));
}

function formatSummaryAsCsv(
  workspace: VideoWorkspace,
  rows: ExportSightingRow[],
): ExportArtifact {
  const headers = [
    'video',
    'timestamp_seconds',
    'timestamp',
    'end_timestamp_seconds',
    'species',
    'count',
    'status',
    'verified',
    'source',
    'bboxes_count',
    'bboxes',
    'notes',
  ];

  const lines = [
    headers.join(','),
    ...rows.map((row) =>
      [
        row.video,
        row.timestamp_seconds,
        row.timestamp,
        row.end_timestamp_seconds,
        row.species,
        row.count,
        row.status,
        row.verified,
        row.source,
        row.bboxes.length,
        row.bboxes.length > 0 ? JSON.stringify(row.bboxes) : '',
        row.notes,
      ]
        .map(escapeCsvCell)
        .join(','),
    ),
  ];

  return {
    filename: `${sanitizeFileStem(workspace.video.filename)}-analysis.csv`,
    mimeType: 'text/csv;charset=utf-8',
    content: lines.join('\r\n'),
  };
}

function formatSummaryAsJson(
  workspace: VideoWorkspace,
  rows: ExportSightingRow[],
  exportedAtIso: string,
): ExportArtifact {
  const speciesTotals: Record<string, number> = {};
  let verifiedCount = 0;
  let predictedCount = 0;

  for (const row of rows) {
    const key = row.species.trim().toLowerCase();
    speciesTotals[key] = (speciesTotals[key] ?? 0) + row.count;
    if (row.verified) {
      verifiedCount += 1;
    } else {
      predictedCount += 1;
    }
  }

  const payload = {
    exported_at: exportedAtIso,
    video: {
      id: workspace.video.id,
      filename: workspace.video.filename,
      duration_seconds: workspace.video.duration_seconds,
      status: workspace.video.status,
    },
    summary: {
      total_sightings: rows.length,
      verified_sightings: verifiedCount,
      predicted_sightings: predictedCount,
      species_totals: speciesTotals,
    },
    sightings: rows,
  };

  return {
    filename: `${sanitizeFileStem(workspace.video.filename)}-analysis.json`,
    mimeType: 'application/json;charset=utf-8',
    content: JSON.stringify(payload, null, 2),
  };
}

const EXPORT_FORMATTERS: Record<ExportFormat, ExportFormatter> = {
  csv: formatSummaryAsCsv,
  json: formatSummaryAsJson,
};

export function createExportArtifact(
  workspace: VideoWorkspace,
  format: ExportFormat,
  options: ExportOptions = {},
  exportedAtIso: string = new Date().toISOString(),
): ExportArtifact {
  const rows = buildExportSummaryRows(workspace, options);
  return EXPORT_FORMATTERS[format](workspace, rows, exportedAtIso);
}

export function downloadAnalysisExport(
  workspace: VideoWorkspace,
  format: ExportFormat,
  options: ExportOptions = {},
): ExportArtifact {
  const artifact = createExportArtifact(workspace, format, options);
  const blob = new Blob([artifact.content], { type: artifact.mimeType });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = artifact.filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
  return artifact;
}
