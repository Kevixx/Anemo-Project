import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';

import {
  createAnnotationsBatch,
  deleteAnnotation,
  updateAnnotation,
} from '../../services/annotationApi';
import type { Annotation } from '../../types/domain';
import { formatPreciseTimestamp } from '../player/formatters';
import type { TimelineEvent } from '../player/timelineEvents';
import type { DraftTimeRange } from '../player/TimelineScrubBar';

type MarkerMode = 'point' | 'segment';

interface SightingDraft {
  key: number;
  annotationId: string | null;
  speciesLabel: string;
  count: number;
}

interface MarkerFormProps {
  videoId: string;
  currentTime: number;
  duration: number;
  editingEvent: TimelineEvent | null;
  onDraftRangeChange: (range: DraftTimeRange | null) => void;
  onError: (message: string | null) => void;
  onClose: () => void;
  onSaved: (removedIds: string[], upserted: Annotation[]) => void;
}

function buildInitialDrafts(editingEvent: TimelineEvent | null): SightingDraft[] {
  if (!editingEvent || editingEvent.sightings.length === 0) {
    return [{ key: 1, annotationId: null, speciesLabel: '', count: 1 }];
  }
  return editingEvent.sightings.map((item, idx) => ({
    key: idx + 1,
    annotationId: item.id,
    speciesLabel: item.speciesLabel,
    count: item.count,
  }));
}

export function MarkerForm({
  videoId,
  currentTime,
  duration,
  editingEvent,
  onDraftRangeChange,
  onError,
  onClose,
  onSaved,
}: MarkerFormProps) {
  const isEditing = editingEvent !== null;
  const [markerMode, setMarkerMode] = useState<MarkerMode>(() =>
    editingEvent
      ? editingEvent.endTimestampSeconds !== null
        ? 'segment'
        : 'point'
      : 'segment',
  );
  const [pointTime, setPointTime] = useState<number>(() =>
    editingEvent ? editingEvent.timestampSeconds : Number(currentTime.toFixed(2)),
  );
  const [segmentStart, setSegmentStart] = useState<number>(() =>
    editingEvent ? editingEvent.timestampSeconds : Number(currentTime.toFixed(2)),
  );
  const [segmentEnd, setSegmentEnd] = useState<number | null>(() =>
    editingEvent ? editingEvent.endTimestampSeconds : null,
  );
  const [drafts, setDrafts] = useState<SightingDraft[]>(() => buildInitialDrafts(editingEvent));
  const [nextKey, setNextKey] = useState<number>(() =>
    editingEvent ? editingEvent.sightings.length + 2 : 2,
  );
  const [notes, setNotes] = useState<string>(() => editingEvent?.subtitle ?? '');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (markerMode !== 'segment') {
      onDraftRangeChange(null);
      return;
    }
    const previewEnd = segmentEnd ?? Math.max(segmentStart, currentTime);
    onDraftRangeChange(previewEnd > segmentStart ? { start: segmentStart, end: previewEnd } : null);
  }, [markerMode, segmentStart, segmentEnd, currentTime, onDraftRangeChange]);

  useEffect(() => () => onDraftRangeChange(null), [onDraftRangeChange]);

  const addSpeciesRow = () => {
    setDrafts((prev) => [...prev, { key: nextKey, annotationId: null, speciesLabel: '', count: 1 }]);
    setNextKey((k) => k + 1);
  };

  const removeSpeciesRow = (key: number) => {
    setDrafts((prev) => (prev.length > 1 ? prev.filter((row) => row.key !== key) : prev));
  };

  const updateSpeciesRow = (key: number, patch: Partial<Omit<SightingDraft, 'key'>>) => {
    setDrafts((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanedDrafts = drafts
      .map((row) => ({
        ...row,
        speciesLabel: row.speciesLabel.trim(),
        count: Math.max(1, row.count || 1),
      }))
      .filter((row) => row.speciesLabel.length > 0);

    if (cleanedDrafts.length === 0) {
      onError('Add at least one species name.');
      return;
    }

    let startSec = isEditing ? pointTime : Number(currentTime.toFixed(2));
    let endSec: number | null = null;

    if (markerMode === 'segment') {
      const chosenEnd = segmentEnd ?? Number(currentTime.toFixed(2));
      if (chosenEnd <= segmentStart) {
        onError('Scrub past the start time and click "Set Out" (or switch to Single Moment).');
        return;
      }
      startSec = segmentStart;
      endSec = duration > 0 ? Math.min(Number(duration.toFixed(2)), chosenEnd) : chosenEnd;
    }

    setIsSaving(true);
    onError(null);

    try {
      const trimmedNotes = notes.trim();

      if (!editingEvent) {
        const created = await createAnnotationsBatch(videoId, {
          timestamp_seconds: startSec,
          end_timestamp_seconds: endSec,
          notes: trimmedNotes,
          sightings: cleanedDrafts.map((row) => ({
            species_label: row.speciesLabel,
            count: row.count,
          })),
        });
        onSaved([], created);
        onClose();
        return;
      }

      const originalIds = new Set(editingEvent.sightings.map((s) => s.id));
      const keptIds = new Set(
        cleanedDrafts
          .map((row) => row.annotationId)
          .filter((id): id is string => id !== null),
      );
      const removedIds = [...originalIds].filter((id) => !keptIds.has(id));
      const existingToUpdate = cleanedDrafts.filter((row) => row.annotationId !== null);
      const newToCreate = cleanedDrafts.filter((row) => row.annotationId === null);

      const [updatedRecords, createdRecords] = await Promise.all([
        Promise.all(
          existingToUpdate.map((row) =>
            updateAnnotation(row.annotationId!, {
              timestamp_seconds: startSec,
              end_timestamp_seconds: endSec,
              clear_end_timestamp: endSec === null,
              species_label: row.speciesLabel,
              count: row.count,
              notes: trimmedNotes,
            }),
          ),
        ),
        newToCreate.length > 0
          ? createAnnotationsBatch(videoId, {
              timestamp_seconds: startSec,
              end_timestamp_seconds: endSec,
              notes: trimmedNotes,
              sightings: newToCreate.map((row) => ({
                species_label: row.speciesLabel,
                count: row.count,
              })),
            })
          : Promise.resolve([]),
        Promise.all(removedIds.map((id) => deleteAnnotation(id))),
      ]);

      onSaved(removedIds, [...updatedRecords, ...createdRecords]);
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save marker changes.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form className="marker-form" onSubmit={handleSubmit}>
      <div className="marker-form__header">
        <span className="marker-form__title">{isEditing ? 'Edit marker' : 'New marker'}</span>
      </div>

      <div className="segmented-control segmented-control--sm" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={markerMode === 'segment'}
          className={`segmented-control__btn ${
            markerMode === 'segment' ? 'segmented-control__btn--active' : ''
          }`}
          onClick={() => {
            setMarkerMode('segment');
            if (!isEditing) setSegmentStart(Number(currentTime.toFixed(2)));
            onError(null);
          }}
        >
          Segment (Range)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={markerMode === 'point'}
          className={`segmented-control__btn ${
            markerMode === 'point' ? 'segmented-control__btn--active' : ''
          }`}
          onClick={() => {
            setMarkerMode('point');
            onError(null);
          }}
        >
          Single Moment
        </button>
      </div>

      {markerMode === 'segment' ? (
        <div className="range-picker">
          <div className="range-picker__col">
            <span className="range-picker__label">Start</span>
            <div className="range-picker__control">
              <span className="timestamp-chip">{formatPreciseTimestamp(segmentStart)}</span>
              <button
                type="button"
                className="btn btn--ghost btn--xs"
                onClick={() => {
                  const nextStart = Number(currentTime.toFixed(2));
                  setSegmentStart(nextStart);
                  if (segmentEnd !== null && segmentEnd <= nextStart) {
                    setSegmentEnd(null);
                  }
                }}
                disabled={isSaving}
              >
                Set In
              </button>
            </div>
          </div>

          <div className="range-picker__col">
            <span className="range-picker__label">End</span>
            <div className="range-picker__control">
              <span className="timestamp-chip">
                {segmentEnd !== null
                  ? formatPreciseTimestamp(segmentEnd)
                  : formatPreciseTimestamp(Math.max(segmentStart, currentTime))}
              </span>
              <button
                type="button"
                className="btn btn--ghost btn--xs"
                onClick={() => setSegmentEnd(Number(currentTime.toFixed(2)))}
                disabled={isSaving}
              >
                Set Out
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="marker-form__header">
          <span className="range-picker__label">Timestamp</span>
          <div className="range-picker__control">
            <span className="timestamp-chip">
              {formatPreciseTimestamp(isEditing ? pointTime : currentTime)}
            </span>
            {isEditing ? (
              <button
                type="button"
                className="btn btn--ghost btn--xs"
                onClick={() => setPointTime(Number(currentTime.toFixed(2)))}
                disabled={isSaving}
              >
                Set Here
              </button>
            ) : null}
          </div>
        </div>
      )}

      <div className="marker-form__rows">
        <div className="marker-form__col-labels">
          <span>Species</span>
          <span>Count</span>
        </div>

        {drafts.map((row, index) => (
          <div key={row.key} className="marker-form__species-row">
            <input
              type="text"
              className="form-input"
              placeholder={index === 0 ? 'e.g. Octopus' : 'e.g. Sea Bream'}
              value={row.speciesLabel}
              onChange={(event) =>
                updateSpeciesRow(row.key, { speciesLabel: event.target.value })
              }
              disabled={isSaving}
              autoFocus={index === 0}
              required={index === 0}
            />
            <input
              type="number"
              className="form-input marker-form__count"
              min={1}
              max={999}
              value={row.count}
              onChange={(event) =>
                updateSpeciesRow(row.key, {
                  count: Math.max(1, Number(event.target.value) || 1),
                })
              }
              disabled={isSaving}
              aria-label={`Count for species row ${index + 1}`}
            />
            {drafts.length > 1 ? (
              <button
                type="button"
                className="marker-form__remove"
                onClick={() => removeSpeciesRow(row.key)}
                aria-label="Remove species row"
                disabled={isSaving}
              >
                ×
              </button>
            ) : null}
          </div>
        ))}

        <button
          type="button"
          className="btn btn--ghost btn--sm marker-form__add-row"
          onClick={addSpeciesRow}
          disabled={isSaving}
        >
          + Add another species
        </button>
      </div>

      <label className="form-field">
        <span className="form-field__label">Notes (optional)</span>
        <input
          type="text"
          className="form-input"
          placeholder="Behaviour, habitat, interactions…"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          disabled={isSaving}
        />
      </label>

      <div className="marker-form__actions">
        <button type="button" className="btn btn--ghost btn--sm" onClick={onClose} disabled={isSaving}>
          Cancel
        </button>
        <button type="submit" className="btn btn--primary btn--sm" disabled={isSaving}>
          {isSaving
            ? 'Saving…'
            : isEditing
              ? 'Save Changes'
              : markerMode === 'segment'
                ? 'Save Segment'
                : 'Save Marker'}
        </button>
      </div>
    </form>
  );
}
