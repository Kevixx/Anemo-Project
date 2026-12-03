import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, MutableRefObject } from 'react';

import { AlertBanner } from '../../components/AlertBanner';
import { deleteAnnotation, updateAnnotation } from '../../services/annotationApi';
import type { Annotation, AnnotationStatus, BoundingBox } from '../../types/domain';
import { formatTimestamp } from '../player/formatters';
import type { LinkedDetection } from '../player/localizedDetections';
import type { TimelineEvent } from '../player/timelineEvents';
import type { DraftTimeRange } from '../player/TimelineScrubBar';
import { MarkerForm } from './MarkerForm';

interface EditAnnotationRequest {
  annotationId: string;
  nonce: number;
}

interface FocusEventRequest {
  eventId: string;
  nonce: number;
}

interface EventTimelinePanelProps {
  videoId: string;
  currentTime: number;
  duration: number;
  events: TimelineEvent[];
  activeEventId: string | null;
  hideEmptyWater: boolean;
  hoveredAnnotationId: string | null;
  selectedAnnotationId: string | null;
  boxColorByAnnotationId: Map<string, string>;
  editRequest: EditAnnotationRequest | null;
  focusEventRequest: FocusEventRequest | null;
  drawingTargetKey: string | null;
  isInspectingFrame: boolean;
  onInspectCurrentTime: (timestampSeconds: number) => Promise<void>;
  onStartDrawBox: (
    targetKey: string,
    speciesLabel: string,
    onDrawn: (bbox: BoundingBox) => void,
  ) => void;
  onCancelDrawBox: () => void;
  onHoverDraftBoxKey: (boxKey: string | null) => void;
  onDraftBoxesChange: (boxes: LinkedDetection[]) => void;
  draftBoxUpdateRef?: MutableRefObject<((boxKey: string, bbox: BoundingBox) => boolean) | null>;
  onToggleHideEmptyWater: (hide: boolean) => void;
  onSeek: (seconds: number) => void;
  onHoverAnnotation: (annotationId: string | null) => void;
  onSelectAnnotation: (annotationId: string | null, timestampSeconds?: number) => void;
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
  hoveredAnnotationId,
  selectedAnnotationId,
  boxColorByAnnotationId,
  editRequest,
  focusEventRequest,
  drawingTargetKey,
  isInspectingFrame,
  onInspectCurrentTime,
  onStartDrawBox,
  onCancelDrawBox,
  onHoverDraftBoxKey,
  onDraftBoxesChange,
  draftBoxUpdateRef,
  onToggleHideEmptyWater,
  onSeek,
  onHoverAnnotation,
  onSelectAnnotation,
  onDraftRangeChange,
  onAnnotationsSynced,
  onAnnotationsDeleted,
}: EventTimelinePanelProps) {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<TimelineEvent | null>(null);
  const [focusAnnotationId, setFocusAnnotationId] = useState<string | null>(null);
  const [focusNonce, setFocusNonce] = useState(0);
  const [deletingIds, setDeletingIds] = useState<Set<string>>(() => new Set());
  const [updatingIds, setUpdatingIds] = useState<Set<string>>(() => new Set());
  const [lastDismissed, setLastDismissed] = useState<{
    ids: string[];
    previousStatus: AnnotationStatus;
    label: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const cardRefs = useRef<Map<string, HTMLLIElement>>(new Map());
  const handledEditNonceRef = useRef<number | null>(null);

  const visibleEvents = hideEmptyWater ? events.filter((item) => item.isActive) : events;
  const activeCount = events.filter((item) => item.isActive).length;
  const isCreating = isFormOpen && editingEvent === null;
  const editingEventId = isFormOpen && editingEvent ? editingEvent.id : null;

  const scrollCardIntoPanel = (eventId: string) => {
    const node = cardRefs.current.get(eventId);
    const list = listRef.current;
    if (!node) return;
    if (list && list.scrollHeight > list.clientHeight) {
      const targetTop =
        node.offsetTop - list.offsetTop - Math.max(0, (list.clientHeight - node.offsetHeight) / 2);
      list.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
      return;
    }
    node.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  useEffect(() => {
    if (!focusEventRequest) return;
    scrollCardIntoPanel(focusEventRequest.eventId);
  }, [focusEventRequest]);

  useEffect(() => {
    if (!editingEventId) return;
    const rafId = window.requestAnimationFrame(() => {
      scrollCardIntoPanel(editingEventId);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [editingEventId, focusNonce]);

  useEffect(() => {
    if (!selectedAnnotationId) return;
    const targetEvent = events.find((ev) =>
      ev.sightings.some((s) => s.id === selectedAnnotationId),
    );
    if (!targetEvent) return;
    scrollCardIntoPanel(targetEvent.id);
  }, [selectedAnnotationId, events]);

  useEffect(() => {
    if (!editRequest || handledEditNonceRef.current === editRequest.nonce) return;
    const targetEvent = events.find((ev) =>
      ev.sightings.some((s) => s.id === editRequest.annotationId),
    );
    if (!targetEvent) return;
    handledEditNonceRef.current = editRequest.nonce;
    if (!targetEvent.isActive && hideEmptyWater) {
      onToggleHideEmptyWater(false);
    }
    setError(null);
    setEditingEvent(targetEvent);
    setFocusAnnotationId(editRequest.annotationId);
    setFocusNonce(editRequest.nonce);
    setIsFormOpen(true);
    onSeek(targetEvent.timestampSeconds);
  }, [editRequest, events, hideEmptyWater, onSeek, onToggleHideEmptyWater]);

  const openCreateForm = () => {
    setError(null);
    setEditingEvent(null);
    setFocusAnnotationId(null);
    setFocusNonce((n) => n + 1);
    setIsFormOpen(true);
  };

  const openEditForm = (item: TimelineEvent, targetAnnotationId: string | null = null) => {
    if (!item.isActive && hideEmptyWater) {
      onToggleHideEmptyWater(false);
    }
    setError(null);
    setEditingEvent(item);
    setFocusAnnotationId(targetAnnotationId);
    setFocusNonce((n) => n + 1);
    setIsFormOpen(true);
    onSeek(item.timestampSeconds);
  };

  const closeForm = () => {
    setIsFormOpen(false);
    setEditingEvent(null);
    setFocusAnnotationId(null);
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

  const handleSetMomentStatus = async (
    annotationIds: string[],
    status: AnnotationStatus,
    undoContext?: { previousStatus: AnnotationStatus; label: string },
  ) => {
    if (annotationIds.length === 0) return;
    setError(null);
    setUpdatingIds((prev) => new Set([...prev, ...annotationIds]));
    try {
      const updated = await Promise.all(
        annotationIds.map((id) => updateAnnotation(id, { status })),
      );
      onAnnotationsSynced([], updated);
      if (status === 'false_positive' && undoContext) {
        setLastDismissed({
          ids: annotationIds,
          previousStatus: undoContext.previousStatus,
          label: undoContext.label,
        });
      } else {
        setLastDismissed(null);
      }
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
          className={`btn btn--sm ${isCreating ? 'btn--ghost' : 'btn--primary'}`}
          onClick={() => (isCreating ? closeForm() : openCreateForm())}
        >
          {isCreating ? 'Close' : `+ Mark ${formatTimestamp(currentTime)}`}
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

      {lastDismissed ? (
        <div className="undo-banner" role="status">
          <span>Dismissed {lastDismissed.label}</span>
          <div className="undo-banner__actions">
            <button
              type="button"
              className="undo-banner__btn"
              onClick={() =>
                void handleSetMomentStatus(lastDismissed.ids, lastDismissed.previousStatus)
              }
            >
              Undo
            </button>
            <button
              type="button"
              className="scan-bar__note-close"
              aria-label="Dismiss notice"
              onClick={() => setLastDismissed(null)}
            >
              ×
            </button>
          </div>
        </div>
      ) : null}

      {isCreating ? (
        <MarkerForm
          key="create-new"
          videoId={videoId}
          currentTime={currentTime}
          duration={duration}
          editingEvent={null}
          focusAnnotationId={null}
          focusNonce={focusNonce}
          drawingTargetKey={drawingTargetKey}
          isInspectingFrame={isInspectingFrame}
          onInspectCurrentTime={onInspectCurrentTime}
          onStartDrawBox={onStartDrawBox}
          onCancelDrawBox={onCancelDrawBox}
          onHoverDraftBoxKey={onHoverDraftBoxKey}
          onDraftBoxesChange={onDraftBoxesChange}
          draftBoxUpdateRef={draftBoxUpdateRef}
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
        <ul ref={listRef} className="event-card-list">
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

            const hasHighlightedSighting = item.sightings.some(
              (s) => s.id === hoveredAnnotationId || s.id === selectedAnnotationId,
            );
            const isEditingThisCard = editingEventId === item.id;

            return (
              <li
                key={item.id}
                ref={(node) => {
                  if (node) {
                    cardRefs.current.set(item.id, node);
                  } else {
                    cardRefs.current.delete(item.id);
                  }
                }}
              >
                {isEditingThisCard ? (
                  <MarkerForm
                    key={`edit-${item.id}`}
                    videoId={videoId}
                    currentTime={currentTime}
                    duration={duration}
                    editingEvent={item}
                    focusAnnotationId={focusAnnotationId}
                    focusNonce={focusNonce}
                    drawingTargetKey={drawingTargetKey}
                    isInspectingFrame={isInspectingFrame}
                    onInspectCurrentTime={onInspectCurrentTime}
                    onStartDrawBox={onStartDrawBox}
                    onCancelDrawBox={onCancelDrawBox}
                    onHoverDraftBoxKey={onHoverDraftBoxKey}
                    onDraftBoxesChange={onDraftBoxesChange}
                    draftBoxUpdateRef={draftBoxUpdateRef}
                    onDraftRangeChange={onDraftRangeChange}
                    onError={setError}
                    onClose={closeForm}
                    onSaved={onAnnotationsSynced}
                  />
                ) : (
                <div
                  role="button"
                  tabIndex={0}
                  className={`event-card event-card--${item.kind} ${
                    isCurrent ? 'event-card--current' : ''
                  } ${hasHighlightedSighting ? 'event-card--linked' : ''}`}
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
                    <div className="event-card__actions">
                      <button
                        type="button"
                        className="edit-icon-btn"
                        title={
                          momentAnnotationIds.length > 0
                            ? 'Edit marker'
                            : 'Add sighting to this frame'
                        }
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
                      {momentAnnotationIds.length > 0 ? (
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
                      ) : null}
                    </div>
                  </div>

                  {item.sightings.length > 0 ? (
                    <div className="species-chip-row">
                      {item.sightings.map((s) => {
                        const boxColor = boxColorByAnnotationId.get(s.id);
                        const isFocused =
                          hoveredAnnotationId === s.id || selectedAnnotationId === s.id;
                        return (
                          <span
                            key={s.id}
                            className={`species-chip ${
                              boxColor ? 'species-chip--localized' : ''
                            } ${isFocused ? 'species-chip--highlighted' : ''}`}
                            style={
                              boxColor
                                ? ({ ['--chip-box-color' as string]: boxColor } as CSSProperties)
                                : undefined
                            }
                            onMouseEnter={() => onHoverAnnotation(s.id)}
                            onMouseLeave={() => onHoverAnnotation(null)}
                            onClick={(event) => {
                              event.stopPropagation();
                              onSelectAnnotation(
                                selectedAnnotationId === s.id ? null : s.id,
                                item.timestampSeconds,
                              );
                            }}
                            onDoubleClick={(event) => {
                              event.stopPropagation();
                              openEditForm(item, s.id);
                            }}
                            title={
                              boxColor
                                ? `Highlight ${s.speciesLabel} on video frame`
                                : `Seek to ${s.speciesLabel}`
                            }
                          >
                            {boxColor ? (
                              <span className="species-chip__dot" aria-hidden="true" />
                            ) : null}
                            <span className="species-chip__name">{s.speciesLabel}</span>
                            <span className="species-chip__count">x{s.count}</span>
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
                              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                                <path d="M18 6 6 18M6 6l12 12" strokeLinecap="round" />
                              </svg>
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  ) : null}

                  {item.customPrompt ? (
                    <p className="event-card__prompt">
                      <span className="event-card__prompt-tag">Q:</span> {item.customPrompt}
                    </p>
                  ) : null}

                  {item.subtitle ? <p className="event-card__desc">{item.subtitle}</p> : null}

                  {momentAnnotationIds.length > 0 && item.kind === 'predicted' ? (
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
                          void handleSetMomentStatus(momentAnnotationIds, 'false_positive', {
                            previousStatus: 'predicted',
                            label: timeLabel,
                          })
                        }
                      >
                        Dismiss
                      </button>
                    </div>
                  ) : null}

                  {momentAnnotationIds.length > 0 &&
                  item.kind === 'verified' &&
                  item.hasAiSource ? (
                    <div
                      className="event-card__verify-row"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="verify-btn verify-btn--neutral"
                        disabled={isUpdatingMoment}
                        onClick={() =>
                          void handleSetMomentStatus(momentAnnotationIds, 'predicted')
                        }
                      >
                        Unverify
                      </button>
                      <button
                        type="button"
                        className="verify-btn verify-btn--dismiss"
                        disabled={isUpdatingMoment}
                        onClick={() =>
                          void handleSetMomentStatus(momentAnnotationIds, 'false_positive', {
                            previousStatus: 'verified',
                            label: timeLabel,
                          })
                        }
                      >
                        Dismiss
                      </button>
                    </div>
                  ) : null}

                  {momentAnnotationIds.length > 0 && item.kind === 'false_positive' ? (
                    <div
                      className="event-card__verify-row"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="verify-btn verify-btn--restore"
                        disabled={isUpdatingMoment}
                        onClick={() =>
                          void handleSetMomentStatus(
                            momentAnnotationIds,
                            item.hasAiSource ? 'predicted' : 'verified',
                          )
                        }
                      >
                        ↺ Restore
                      </button>
                      <button
                        type="button"
                        className="verify-btn verify-btn--confirm"
                        disabled={isUpdatingMoment}
                        onClick={() => void handleSetMomentStatus(momentAnnotationIds, 'verified')}
                      >
                        ✓ Verify
                      </button>
                    </div>
                  ) : null}
                </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
