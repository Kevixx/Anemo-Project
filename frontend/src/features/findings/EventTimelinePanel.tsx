import { useState } from 'react';

import { AlertBanner } from '../../components/AlertBanner';
import { deleteAnnotation, updateAnnotation } from '../../services/annotationApi';
import type { Annotation, AnnotationStatus } from '../../types/domain';
import { formatTimestamp } from '../player/formatters';
import type { TimelineEvent } from '../player/timelineEvents';
import type { DraftTimeRange } from '../player/TimelineScrubBar';
import { MarkerForm } from './MarkerForm';

interface EventTimelinePanelProps {
  videoId: string;
  currentTime: number;
  duration: number;
  events: TimelineEvent[];
  activeEventId: string | null;
  hideEmptyWater: boolean;
  onToggleHideEmptyWater: (hide: boolean) => void;
  onSeek: (seconds: number) => void;
  onDraftRangeChange: (range: DraftTimeRange | null) => void;
  onAnnotationsSynced: (removedIds: string[], upserted: Annotation[]) => void;
  onAnnotationsDeleted: (annotationIds: string[]) => void;
}

export function EventTimelinePanel({
  videoId,
  currentTime,
  duration,
  events,
  activeEventId,
  hideEmptyWater,
  onToggleHideEmptyWater,
  onSeek,
  onDraftRangeChange,
  onAnnotationsSynced,
  onAnnotationsDeleted,
}: EventTimelinePanelProps) {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<TimelineEvent | null>(null);
  const [deletingIds, setDeletingIds] = useState<Set<string>>(() => new Set());
  const [updatingIds, setUpdatingIds] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);

  const visibleEvents = hideEmptyWater ? events.filter((item) => item.isActive) : events;
  const activeCount = events.filter((item) => item.isActive).length;

  const openCreateForm = () => {
    setError(null);
    setEditingEvent(null);
    setIsFormOpen(true);
  };

  const openEditForm = (item: TimelineEvent) => {
    setError(null);
    setEditingEvent(item);
    setIsFormOpen(true);
    onSeek(item.timestampSeconds);
  };

  const closeForm = () => {
    setIsFormOpen(false);
    setEditingEvent(null);
    setError(null);
    onDraftRangeChange(null);
  };

  const handleDeleteAnnotations = async (annotationIds: string[]) => {
    if (annotationIds.length === 0) return;
    setError(null);
    setDeletingIds((prev) => new Set([...prev, ...annotationIds]));
    try {
      await Promise.all(annotationIds.map((id) => deleteAnnotation(id)));
      onAnnotationsDeleted(annotationIds);
      if (editingEvent && editingEvent.sightings.some((s) => annotationIds.includes(s.id))) {
        closeForm();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete marker.');
    } finally {
      setDeletingIds((prev) => {
        const next = new Set(prev);
        annotationIds.forEach((id) => next.delete(id));
        return next;
      });
    }
  };

  const handleSetMomentStatus = async (annotationIds: string[], status: AnnotationStatus) => {
    if (annotationIds.length === 0) return;
    setError(null);
    setUpdatingIds((prev) => new Set([...prev, ...annotationIds]));
    try {
      const updated = await Promise.all(
        annotationIds.map((id) => updateAnnotation(id, { status })),
      );
      onAnnotationsSynced([], updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update marker status.');
    } finally {
      setUpdatingIds((prev) => {
        const next = new Set(prev);
        annotationIds.forEach((id) => next.delete(id));
        return next;
      });
    }
  };

  return (
    <aside className="events-panel" aria-label="Timeline event markers">
      <div className="events-panel__header">
        <div>
          <h2>Event Markers</h2>
          <p className="events-panel__sub">{activeCount} active · click any marker to seek</p>
        </div>

        <button
          type="button"
          className={`btn btn--sm ${isFormOpen ? 'btn--ghost' : 'btn--primary'}`}
          onClick={() => (isFormOpen ? closeForm() : openCreateForm())}
        >
          {isFormOpen ? 'Close' : `+ Mark ${formatTimestamp(currentTime)}`}
        </button>
      </div>

      <div className="segmented-control" role="tablist" aria-label="Filter event markers">
        <button
          type="button"
          role="tab"
          aria-selected={hideEmptyWater}
          className={`segmented-control__btn ${
            hideEmptyWater ? 'segmented-control__btn--active' : ''
          }`}
          onClick={() => onToggleHideEmptyWater(true)}
        >
          <span>Active</span>
          <span className="segmented-control__count">{activeCount}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={!hideEmptyWater}
          className={`segmented-control__btn ${
            !hideEmptyWater ? 'segmented-control__btn--active' : ''
          }`}
          onClick={() => onToggleHideEmptyWater(false)}
        >
          <span>All</span>
          <span className="segmented-control__count">{events.length}</span>
        </button>
      </div>

      {error ? (
        <AlertBanner variant="error" message={error} onDismiss={() => setError(null)} />
      ) : null}

      {isFormOpen ? (
        <MarkerForm
          key={editingEvent ? `edit-${editingEvent.id}` : 'create-new'}
          videoId={videoId}
          currentTime={currentTime}
          duration={duration}
          editingEvent={editingEvent}
          onDraftRangeChange={onDraftRangeChange}
          onError={setError}
          onClose={closeForm}
          onSaved={onAnnotationsSynced}
        />
      ) : null}

      {visibleEvents.length === 0 ? (
        <div className="events-empty">
          <div className="events-empty__icon" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <p className="events-empty__title">No markers on this clip yet</p>
          <p className="events-empty__hint">
            Scrub to any sighting and click <strong>+ Mark</strong> to log a segment or single
            moment.
          </p>
        </div>
      ) : (
        <ul className="event-card-list">
          {visibleEvents.map((item) => {
            const isCurrent = item.id === activeEventId;
            const momentAnnotationIds = item.sightings.map((s) => s.id);
            const isDeletingMoment = momentAnnotationIds.some((id) => deletingIds.has(id));
            const isUpdatingMoment = momentAnnotationIds.some((id) => updatingIds.has(id));
            const timeLabel =
              item.endTimestampSeconds !== null
                ? `${formatTimestamp(item.timestampSeconds)} – ${formatTimestamp(
                    item.endTimestampSeconds,
                  )}`
                : formatTimestamp(item.timestampSeconds);

            return (
              <li key={item.id}>
                <div
                  role="button"
                  tabIndex={0}
                  className={`event-card event-card--${item.kind} ${
                    isCurrent ? 'event-card--current' : ''
                  }`}
                  onClick={() => onSeek(item.timestampSeconds)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onSeek(item.timestampSeconds);
                    }
                  }}
                >
                  <div className="event-card__top">
                    <span className="timestamp-chip">{timeLabel}</span>
                    {item.sightings.length === 0 ? (
                      <span className="event-card__title">{item.title}</span>
                    ) : (
                      <span className="event-card__spacer" />
                    )}
                    <span className={`event-tag event-tag--${item.kind}`}>{item.badgeLabel}</span>
                    {momentAnnotationIds.length > 0 ? (
                      <div className="event-card__actions">
                        <button
                          type="button"
                          className="edit-icon-btn"
                          title="Edit marker"
                          aria-label={`Edit marker ${timeLabel}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            openEditForm(item);
                          }}
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M12 20h9" strokeLinecap="round" />
                            <path
                              d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </button>
                        <button
                          type="button"
                          className="delete-icon-btn"
                          disabled={isDeletingMoment}
                          title="Delete marker"
                          aria-label={`Delete marker ${timeLabel}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            void handleDeleteAnnotations(momentAnnotationIds);
                          }}
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </button>
                      </div>
                    ) : null}
                  </div>

                  {item.sightings.length > 0 ? (
                    <div className="species-chip-row">
                      {item.sightings.map((s) => (
                        <span key={s.id} className="species-chip">
                          <span className="species-chip__name">{s.speciesLabel}</span>
                          <span className="species-chip__count">×{s.count}</span>
                          <button
                            type="button"
                            className="species-chip__delete"
                            disabled={deletingIds.has(s.id)}
                            title={`Remove ${s.speciesLabel}`}
                            aria-label={`Remove ${s.speciesLabel}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              void handleDeleteAnnotations([s.id]);
                            }}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : null}

                  {item.subtitle ? <p className="event-card__desc">{item.subtitle}</p> : null}

                  {item.kind === 'predicted' && momentAnnotationIds.length > 0 ? (
                    <div
                      className="event-card__verify-row"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="verify-btn verify-btn--confirm"
                        disabled={isUpdatingMoment}
                        onClick={() => void handleSetMomentStatus(momentAnnotationIds, 'verified')}
                      >
                        ✓ Verify
                      </button>
                      <button
                        type="button"
                        className="verify-btn verify-btn--dismiss"
                        disabled={isUpdatingMoment}
                        onClick={() =>
                          void handleSetMomentStatus(momentAnnotationIds, 'false_positive')
                        }
                      >
                        Dismiss
                      </button>
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
