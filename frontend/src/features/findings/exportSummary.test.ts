import { describe, expect, it } from 'vitest';

import type { VideoWorkspace } from '../../types/domain';
import { buildExportSummaryRows, createExportArtifact } from './exportSummary';

const SAMPLE_WORKSPACE: VideoWorkspace = {
  video: {
    id: 'vid-123',
    filename: 'Harbour 01 (Part 1/2).mp4',
    video_url: 'https://storage.test/signed/vid-123.mp4',
    duration_seconds: 18.5,
    status: 'ready',
    group_id: null,
    group_name: null,
    part_number: null,
    total_parts: null,
    created_at: '2026-12-01T10:00:00Z',
  },
  frame_analyses: [],
  chat_messages: [],
  annotations: [
    {
      id: 'ann-2',
      video_id: 'vid-123',
      frame_analysis_id: 'frame-2',
      timestamp_seconds: 8.4,
      end_timestamp_seconds: null,
      species_label: 'octopus',
      count: 1,
      status: 'predicted',
      source: 'auto_scan',
      notes: 'Hiding under "rock", left corner',
      bbox: [0.1, 0.2, 0.3, 0.4],
      bboxes: [[0.1, 0.2, 0.3, 0.4]],
      updated_at: '2026-12-01T10:01:00Z',
    },
    {
      id: 'ann-1',
      video_id: 'vid-123',
      frame_analysis_id: 'frame-1',
      timestamp_seconds: 2.0,
      end_timestamp_seconds: 5.5,
      species_label: 'fish',
      count: 3,
      status: 'verified',
      source: 'biologist',
      notes: 'School swimming past pier',
      bbox: [0.2, 0.2, 0.4, 0.4],
      bboxes: [
        [0.2, 0.2, 0.4, 0.4],
        [0.5, 0.3, 0.6, 0.5],
      ],
      updated_at: '2026-12-01T10:00:30Z',
    },
    {
      id: 'ann-fp',
      video_id: 'vid-123',
      frame_analysis_id: 'frame-3',
      timestamp_seconds: 12.0,
      end_timestamp_seconds: null,
      species_label: 'kelp',
      count: 1,
      status: 'false_positive',
      source: 'auto_scan',
      notes: 'Dismissed false positive',
      bbox: null,
      bboxes: [],
      updated_at: '2026-12-01T10:02:00Z',
    },
  ],
};

describe('exportSummary', () => {
  it('sorts active sightings chronologically, excludes false positives, and supports verifiedOnly', () => {
    const allActive = buildExportSummaryRows(SAMPLE_WORKSPACE);
    expect(allActive.map((r) => r.id)).toEqual(['ann-1', 'ann-2']);
    expect(allActive[0].verified).toBe(true);
    expect(allActive[1].verified).toBe(false);

    const verifiedOnly = buildExportSummaryRows(SAMPLE_WORKSPACE, { verifiedOnly: true });
    expect(verifiedOnly.map((r) => r.id)).toEqual(['ann-1']);
  });

  it('produces RFC 4180 escaped CSV with safe filename', () => {
    const artifact = createExportArtifact(SAMPLE_WORKSPACE, 'csv');

    expect(artifact.filename).toBe('harbour-01-part-1-2-analysis.csv');
    expect(artifact.mimeType).toContain('text/csv');

    const lines = artifact.content.split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe(
      'video,timestamp_seconds,timestamp,end_timestamp_seconds,species,count,status,verified,source,bboxes_count,bboxes,notes',
    );
    expect(lines[1]).toContain(',2,00:02.0,5.5,fish,3,verified,true,biologist,2,');
    expect(lines[2]).toContain('"Hiding under ""rock"", left corner"');
  });

  it('produces structured JSON with summary totals and bounding boxes', () => {
    const artifact = createExportArtifact(
      SAMPLE_WORKSPACE,
      'json',
      {},
      '2026-12-01T21:50:00.000Z',
    );

    expect(artifact.filename).toBe('harbour-01-part-1-2-analysis.json');
    const parsed = JSON.parse(artifact.content);
    expect(parsed.exported_at).toBe('2026-12-01T21:50:00.000Z');
    expect(parsed.video.id).toBe('vid-123');
    expect(parsed.summary).toEqual({
      total_sightings: 2,
      verified_sightings: 1,
      predicted_sightings: 1,
      species_totals: { fish: 3, octopus: 1 },
    });
    expect(parsed.sightings[0].bboxes).toHaveLength(2);
  });
});
