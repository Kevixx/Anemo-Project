import { useCallback, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';

import { AlertBanner } from '../../components/AlertBanner';
import { StatusBadge } from '../../components/StatusBadge';
import { inspectVideoFrame } from '../../services/analysisApi';
import type { WorkspaceAnalysisSnapshot } from '../../services/analysisApi';
import { updateAnnotation } from '../../services/annotationApi';
import type {
  Annotation,
  AnnotationStatus,
  BoundingBox,
  ChatMessage,
  VideoWorkspace,
} from '../../types/domain';
import { VideoChatPanel } from '../chat/VideoChatPanel';
import { EventTimelinePanel } from '../findings/EventTimelinePanel';
import { ExportMenu } from '../findings/ExportMenu';
import { ScanControlBar } from '../findings/ScanControlBar';
import { BoxDrawLayer } from './BoxDrawLayer';
import { DetectionOverlay } from './DetectionOverlay';
import { formatCreatedAt, formatPreciseTimestamp, formatTimestamp } from './formatters';
import {
  buildColorMapByAnnotationId,
  extractAnnotationOwnBoxes,
  findActiveLinkedDetections,
  resolveFrameAnnotationBoxes,
} from './localizedDetections';
import type { LinkedDetection } from './localizedDetections';
import { PlayerControls } from './PlayerControls';
import {
  buildTimelineEvents,
  findNearestEventId,
  findNextActiveEvent,
  findPreviousActiveEvent,
} from './timelineEvents';
import { TimelineScrubBar } from './TimelineScrubBar';
import type { DraftTimeRange } from './TimelineScrubBar';
import { useVideoPlayer } from './useVideoPlayer';

interface VideoWorkspaceViewProps {
  workspace: VideoWorkspace;
  groupParts?: VideoWorkspace['video'][];
  onSelectVideo?: (videoId: string) => void;
  onUploadAnother: () => void;
  onDeleteVideo: (videoId: string) => Promise<void>;
  onAnalysisComplete: (result: WorkspaceAnalysisSnapshot) => void;
  onAnnotationsSynced: (removedIds: string[], upserted: Annotation[]) => void;
  onAnnotationsDeleted: (annotationIds: string[]) => void;
  onChatMessagesAdded: (added: ChatMessage[]) => void;
}

export function VideoWorkspaceView({
  workspace,
  groupParts = [],
  onSelectVideo,
  onUploadAnother,
  onDeleteVideo,
  onAnalysisComplete,
  onAnnotationsSynced,
  onAnnotationsDeleted,
  onChatMessagesAdded,
}: VideoWorkspaceViewProps) {
  const { video, frame_analyses, annotations, chat_messages } = workspace;
  const [hideEmptyWater, setHideEmptyWater] = useState(true);
  const [showBoxes, setShowBoxes] = useState(true);
  const [hoveredAnnotationId, setHoveredAnnotationId] = useState<string | null>(null);
  const [hoveredBoxKey, setHoveredBoxKey] = useState<string | null>(null);
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [selectedBoxKey, setSelectedBoxKey] = useState<string | null>(null);
  const [busyBoxAnnotationId, setBusyBoxAnnotationId] = useState<string | null>(null);
  const [boxActionError, setBoxActionError] = useState<string | null>(null);
  const [editRequest, setEditRequest] = useState<{ annotationId: string; nonce: number } | null>(
    null,
  );
  const [focusEventRequest, setFocusEventRequest] = useState<{
    eventId: string;
    nonce: number;
  } | null>(null);
  const [boxDrawSession, setBoxDrawSession] = useState<{
    targetKey: string;
    label: string;
    onComplete: (bbox: BoundingBox) => void;
  } | null>(null);
  const [draftBoxes, setDraftBoxes] = useState<LinkedDetection[]>([]);
  const draftBoxUpdateRef = useRef<((boxKey: string, bbox: BoundingBox) => boolean) | null>(null);
  const [draftRange, setDraftRange] = useState<DraftTimeRange | null>(null);
  const [isInspectOpen, setIsInspectOpen] = useState(false);
  const [inspectPrompt, setInspectPrompt] = useState('');
  const [isInspectingFrame, setIsInspectingFrame] = useState(false);
  const [inspectResult, setInspectResult] = useState<{
    timestampLabel: string;
    question: string | null;
    answer: string;
  } | null>(null);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDeletingVideo, setIsDeletingVideo] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const player = useVideoPlayer({
    videoKey: video.id,
    initialDuration: video.duration_seconds,
  });

  const allEvents = useMemo(
    () => buildTimelineEvents(frame_analyses, annotations),
    [frame_analyses, annotations],
  );

  const boxColorByAnnotationId = useMemo(
    () => buildColorMapByAnnotationId(frame_analyses, annotations),
    [frame_analyses, annotations],
  );

  const hasLocalizedBoxes = boxColorByAnnotationId.size > 0;

  const activeDetections = useMemo(
    () =>
      findActiveLinkedDetections(
        frame_analyses,
        annotations,
        player.currentTime,
        boxColorByAnnotationId,
      ),
    [frame_analyses, annotations, player.currentTime, boxColorByAnnotationId],
  );

  const displayedDetections = useMemo(() => {
    if (draftBoxes.length === 0) return activeDetections;
    const draftAnnotationIds = new Set(
      draftBoxes.map((b) => b.annotationId).filter((id): id is string => id !== null),
    );
    const nonOverridden = activeDetections.filter(
      (item) => !item.annotationId || !draftAnnotationIds.has(item.annotationId),
    );
    return [...nonOverridden, ...draftBoxes];
  }, [activeDetections, draftBoxes]);

  const handleStartDrawBox = useCallback(
    (targetKey: string, label: string, onDrawn: (bbox: BoundingBox) => void) => {
      player.pause();
      setShowBoxes(true);
      setSelectedAnnotationId(null);
      setSelectedBoxKey(null);
      setBoxDrawSession({
        targetKey,
        label,
        onComplete: (bbox) => {
          onDrawn(bbox);
          setBoxDrawSession(null);
        },
      });
    },
    [player],
  );

  const handleCancelDrawBox = useCallback(() => {
    setBoxDrawSession(null);
  }, []);

  const runInspectFrame = useCallback(
    async (timestampSeconds: number, prompt?: string) => {
      player.pause();
      setIsInspectingFrame(true);
      setInspectError(null);
      setInspectResult(null);
      const askedQuestion = prompt?.trim() || null;
      try {
        const result = await inspectVideoFrame(video.id, timestampSeconds, askedQuestion ?? undefined);
        onAnalysisComplete(result);
        setShowBoxes(true);
        const tsLabel = formatPreciseTimestamp(result.frame_analysis.timestamp_seconds);
        setInspectResult({
          timestampLabel: tsLabel,
          question: askedQuestion,
          answer:
            result.frame_analysis.summary ||
            (result.new_annotations.length > 0
              ? 'Marine life detected on this frame.'
              : 'No marine life detected on this frame.'),
        });
        setInspectPrompt('');
      } catch (err) {
        setInspectError(err instanceof Error ? err.message : 'Unable to inspect frame.');
      } finally {
        setIsInspectingFrame(false);
      }
    },
    [video.id, onAnalysisComplete, player],
  );

  const handleInspectSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void runInspectFrame(player.currentTime, inspectPrompt);
  };

  const getAnnotationCurrentBoxes = (annotationId: string): BoundingBox[] => {
    const ann = annotations.find((item) => item.id === annotationId);
    if (!ann) return [];
    const own = extractAnnotationOwnBoxes(ann);
    if (own.length > 0) return own;
    const frame = ann.frame_analysis_id
      ? frame_analyses.find((f) => f.id === ann.frame_analysis_id)
      : frame_analyses.find((f) => Math.abs(f.timestamp_seconds - ann.timestamp_seconds) <= 0.05);
    if (!frame) return [];
    return resolveFrameAnnotationBoxes(frame, annotations).get(annotationId) ?? [];
  };

  const handleBoxHover = (boxKey: string | null, annotationId: string | null) => {
    setHoveredBoxKey(boxKey);
    setHoveredAnnotationId(annotationId);
  };

  const handleBoxSelect = (boxKey: string | null, annotationId: string | null) => {
    if (boxKey && player.isPlaying) {
      player.pause();
    }
    setSelectedBoxKey(boxKey);
    setSelectedAnnotationId(annotationId);
  };

  const handleChipSelect = (annotationId: string | null, timestampSeconds?: number) => {
    if (timestampSeconds !== undefined) {
      player.pause();
      player.seekTo(timestampSeconds);
    }
    if (annotationId) {
      setShowBoxes(true);
    }
    setSelectedAnnotationId(annotationId);
    setSelectedBoxKey(annotationId ? `${annotationId}:0` : null);
  };

  const handleBoxStatusUpdate = async (annotationId: string, status: AnnotationStatus) => {
    setBusyBoxAnnotationId(annotationId);
    setBoxActionError(null);
    try {
      const updated = await updateAnnotation(annotationId, { status });
      onAnnotationsSynced([], [updated]);
      if (status === 'false_positive' && selectedAnnotationId === annotationId) {
        setSelectedAnnotationId(null);
        setSelectedBoxKey(null);
      }
    } catch (err) {
      setBoxActionError(err instanceof Error ? err.message : 'Unable to update detection label.');
    } finally {
      setBusyBoxAnnotationId(null);
    }
  };

  const handleBoxEdit = (annotationId: string) => {
    player.pause();
    setSelectedAnnotationId(annotationId);
    setEditRequest({ annotationId, nonce: Date.now() });
  };

  const handleBoxResize = async (item: LinkedDetection, bbox: BoundingBox) => {
    if (draftBoxUpdateRef.current?.(item.boxKey, bbox)) {
      return;
    }
    if (!item.annotationId) return;

    const annotationId = item.annotationId;
    const boxIndex = item.boxIndex;
    const existingBoxes = getAnnotationCurrentBoxes(annotationId);
    const nextBoxes =
      existingBoxes.length > boxIndex
        ? existingBoxes.map((b, idx) => (idx === boxIndex ? bbox : b))
        : [...existingBoxes, bbox];

    setBusyBoxAnnotationId(annotationId);
    setBoxActionError(null);
    try {
      const updated = await updateAnnotation(annotationId, { bboxes: nextBoxes });
      onAnnotationsSynced([], [updated]);
    } catch (err) {
      setBoxActionError(err instanceof Error ? err.message : 'Unable to save bounding box.');
    } finally {
      setBusyBoxAnnotationId(null);
    }
  };

  const handleRemoveSingleBox = async (annotationId: string, boxIndex: number) => {
    const ann = annotations.find((item) => item.id === annotationId);
    if (!ann) return;
    const existingBoxes = getAnnotationCurrentBoxes(annotationId);
    if (existingBoxes.length <= 1) {
      await handleBoxStatusUpdate(annotationId, 'false_positive');
      return;
    }

    const nextBoxes = existingBoxes.filter((_b, idx) => idx !== boxIndex);
    const nextCount = Math.max(1, ann.count > nextBoxes.length ? ann.count - 1 : nextBoxes.length);

    setBusyBoxAnnotationId(annotationId);
    setBoxActionError(null);
    try {
      const updated = await updateAnnotation(annotationId, {
        bboxes: nextBoxes,
        count: nextCount,
      });
      onAnnotationsSynced([], [updated]);
      setSelectedBoxKey(null);
    } catch (err) {
      setBoxActionError(err instanceof Error ? err.message : 'Unable to remove bounding box.');
    } finally {
      setBusyBoxAnnotationId(null);
    }
  };

  const visibleTrackEvents = useMemo(
    () => (hideEmptyWater ? allEvents.filter((item) => item.isActive) : allEvents),
    [allEvents, hideEmptyWater],
  );

  const activeEventId = useMemo(
    () => findNearestEventId(visibleTrackEvents, player.currentTime),
    [visibleTrackEvents, player.currentTime],
  );

  const prevEvent = useMemo(
    () => findPreviousActiveEvent(allEvents, player.currentTime),
    [allEvents, player.currentTime],
  );

  const nextEvent = useMemo(
    () => findNextActiveEvent(allEvents, player.currentTime),
    [allEvents, player.currentTime],
  );

  const displayDuration = player.duration > 0 ? player.duration : (video.duration_seconds ?? 0);

  const handleConfirmDelete = async () => {
    setIsDeletingVideo(true);
    setDeleteError(null);
    try {
      await onDeleteVideo(video.id);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Unable to delete video.');
      setIsDeletingVideo(false);
      setConfirmDelete(false);
    }
  };

  return (
    <div className="workspace">
      <header className="workspace__header">
        <div className="workspace__title-group">
          <div className="workspace__title-row">
            <h1>{video.filename}</h1>
            <StatusBadge status={video.status} />
            {groupParts.length > 1 && onSelectVideo ? (
              <div className="part-switcher" role="group" aria-label="Switch video part">
                {groupParts.map((part) => (
                  <button
                    key={part.id}
                    type="button"
                    className={`rate-chip ${part.id === video.id ? 'rate-chip--active' : ''}`}
                    onClick={() => {
                      if (part.id !== video.id) onSelectVideo(part.id);
                    }}
                  >
                    Part {part.part_number ?? 1}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <p className="workspace__meta">
            Uploaded {formatCreatedAt(video.created_at)} · {formatTimestamp(displayDuration || null)}
          </p>
        </div>

        <div className="workspace__actions">
          {confirmDelete ? (
            <div className="delete-confirm-group">
              <span className="delete-confirm-group__label">Delete clip &amp; markers?</span>
              <button
                type="button"
                className="btn btn--danger btn--sm"
                disabled={isDeletingVideo}
                onClick={() => void handleConfirmDelete()}
              >
                {isDeletingVideo ? 'Deleting…' : 'Confirm Delete'}
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                disabled={isDeletingVideo}
                onClick={() => setConfirmDelete(false)}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn--danger-ghost btn--sm"
              onClick={() => setConfirmDelete(true)}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1">
                <path d="M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>Delete Clip</span>
            </button>
          )}

          <ExportMenu workspace={workspace} />

          <button type="button" className="btn btn--secondary btn--sm" onClick={onUploadAnother}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1">
              <path d="M12 15V3m0 0-4 4m4-4 4 4" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M4 16v1.5A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5V16" strokeLinecap="round" />
            </svg>
            <span>Upload Clip</span>
          </button>
        </div>
      </header>

      {deleteError ? (
        <AlertBanner variant="error" message={deleteError} onDismiss={() => setDeleteError(null)} />
      ) : null}
      {boxActionError ? (
        <AlertBanner
          variant="error"
          message={boxActionError}
          onDismiss={() => setBoxActionError(null)}
        />
      ) : null}
      {player.mediaError ? <AlertBanner variant="error" message={player.mediaError} /> : null}

      <ScanControlBar
        videoId={video.id}
        frameAnalyses={frame_analyses}
        onSeek={player.seekTo}
        onAnalysisComplete={onAnalysisComplete}
      />

      <div className="workspace__grid">
        <div className="workspace__primary">
          <section className="player-card" aria-label="Video player and event timeline">
            <div
              className={`player-frame ${!player.isMediaReady ? 'player-frame--loading' : ''}`}
              onClick={() => {
                if (!player.isMediaReady) return;
                setSelectedAnnotationId(null);
                setSelectedBoxKey(null);
                player.togglePlay();
              }}
            >
              <div className="player-media-box">
                <video
                  ref={player.videoRef}
                  key={video.id}
                  className={`player-video ${
                    player.isMediaReady ? 'player-video--ready' : 'player-video--loading'
                  }`}
                  src={video.video_url}
                  playsInline
                  preload="auto"
                  {...player.bindVideoEvents}
                />
                {player.isMediaReady && showBoxes && displayedDetections.length > 0 ? (
                  <DetectionOverlay
                    detections={displayedDetections}
                    hoveredAnnotationId={hoveredAnnotationId}
                    hoveredBoxKey={hoveredBoxKey}
                    selectedBoxKey={selectedBoxKey}
                    busyAnnotationId={busyBoxAnnotationId}
                    onHoverBox={boxDrawSession ? undefined : handleBoxHover}
                    onSelectBox={boxDrawSession ? undefined : handleBoxSelect}
                    onEditAnnotation={handleBoxEdit}
                    onRemoveBox={(id, idx) => void handleRemoveSingleBox(id, idx)}
                    onUpdateBox={(item, bbox) => void handleBoxResize(item, bbox)}
                  />
                ) : null}
                {player.isMediaReady && boxDrawSession ? (
                  <BoxDrawLayer
                    targetLabel={boxDrawSession.label}
                    onComplete={boxDrawSession.onComplete}
                    onCancel={handleCancelDrawBox}
                  />
                ) : null}
              </div>

              {!player.isMediaReady && !player.mediaError ? (
                <div className="player-loading-cover" aria-label="Loading video">
                  <span className="spinner" />
                  <span className="player-loading-cover__text">Loading video…</span>
                </div>
              ) : null}

              {player.isMediaReady &&
              !player.isPlaying &&
              !player.isBuffering &&
              !selectedAnnotationId &&
              !boxDrawSession ? (
                <div
                  className={`player-overlay ${
                    showBoxes && displayedDetections.length > 0 ? 'player-overlay--subtle' : ''
                  }`}
                  aria-hidden="true"
                >
                  <span className="player-overlay__btn">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M8 5.2a1 1 0 0 1 1.52-.85l10.5 6.8a1 1 0 0 1 0 1.7l-10.5 6.8A1 1 0 0 1 8 18.8V5.2Z" />
                    </svg>
                  </span>
                </div>
              ) : null}

              {player.isMediaReady && player.isBuffering ? (
                <div className="player-overlay" aria-label="Buffering video">
                  <span className="spinner" />
                </div>
              ) : null}
            </div>

            <TimelineScrubBar
              currentTime={player.currentTime}
              duration={displayDuration}
              events={visibleTrackEvents}
              activeEventId={activeEventId}
              draftRange={draftRange}
              onSeek={player.seekTo}
              onSelectEvent={(item) =>
                setFocusEventRequest({ eventId: item.id, nonce: Date.now() })
              }
            />

            <PlayerControls
              isPlaying={player.isPlaying}
              isMuted={player.isMuted}
              currentTime={player.currentTime}
              duration={displayDuration}
              playbackRate={player.playbackRate}
              hasPreviousEvent={prevEvent !== null}
              hasNextEvent={nextEvent !== null}
              showBoxes={showBoxes}
              hasLocalizedBoxes={hasLocalizedBoxes}
              isInspectOpen={isInspectOpen}
              isInspecting={isInspectingFrame}
              onTogglePlay={player.togglePlay}
              onToggleMute={player.toggleMute}
              onToggleBoxes={() => setShowBoxes((prev) => !prev)}
              onToggleInspect={() => {
                player.pause();
                setIsInspectOpen((open) => !open);
                setInspectError(null);
              }}
              onSeek={player.seekTo}
              onStepBy={player.stepBy}
              onJumpPreviousEvent={() => {
                if (prevEvent) {
                  player.seekTo(prevEvent.timestampSeconds);
                  setFocusEventRequest({ eventId: prevEvent.id, nonce: Date.now() });
                }
              }}
              onJumpNextEvent={() => {
                if (nextEvent) {
                  player.seekTo(nextEvent.timestampSeconds);
                  setFocusEventRequest({ eventId: nextEvent.id, nonce: Date.now() });
                }
              }}
              onChangePlaybackRate={player.setPlaybackRate}
            />

            {isInspectOpen ? (
              <form className="inspect-bar" onSubmit={handleInspectSubmit}>
                <span className="timestamp-chip">
                  {formatPreciseTimestamp(player.currentTime)}
                </span>
                <input
                  type="text"
                  className="form-input inspect-bar__input"
                  placeholder="Optional question (e.g. Is that a crab or a rock?) — or leave blank"
                  value={inspectPrompt}
                  onChange={(event) => setInspectPrompt(event.target.value)}
                  disabled={isInspectingFrame}
                  aria-label="Optional frame inspection prompt"
                />
                <button
                  type="submit"
                  className="btn btn--primary btn--sm"
                  disabled={isInspectingFrame}
                >
                  {isInspectingFrame ? (
                    <>
                      <span className="spinner spinner--btn" aria-hidden="true" />
                      <span>Scanning…</span>
                    </>
                  ) : (
                    <span>Scan Frame</span>
                  )}
                </button>
              </form>
            ) : null}

            {inspectError ? (
              <AlertBanner
                variant="error"
                message={inspectError}
                onDismiss={() => setInspectError(null)}
              />
            ) : null}

            {inspectResult ? (
              <div className="inspect-result" role="status">
                <div className="inspect-result__body">
                  {inspectResult.question ? (
                    <p className="inspect-result__question">
                      <span className="timestamp-chip">{inspectResult.timestampLabel}</span>
                      <span>
                        <strong>Q:</strong> {inspectResult.question}
                      </span>
                    </p>
                  ) : null}
                  <p className="inspect-result__answer">
                    {!inspectResult.question ? (
                      <span className="timestamp-chip">{inspectResult.timestampLabel}</span>
                    ) : null}
                    <span>{inspectResult.answer}</span>
                  </p>
                </div>
                <button
                  type="button"
                  className="scan-bar__note-close"
                  onClick={() => setInspectResult(null)}
                  aria-label="Dismiss inspection result"
                >
                  ×
                </button>
              </div>
            ) : null}
          </section>

          <VideoChatPanel
            videoId={video.id}
            messages={chat_messages}
            hasContext={frame_analyses.length > 0 || annotations.length > 0}
            onSeek={player.seekTo}
            onMessagesAdded={onChatMessagesAdded}
          />
        </div>

        <div className="events-panel-slot">
          <EventTimelinePanel
            videoId={video.id}
            currentTime={player.currentTime}
            duration={displayDuration}
            events={allEvents}
            activeEventId={activeEventId}
            hideEmptyWater={hideEmptyWater}
            hoveredAnnotationId={hoveredAnnotationId}
            selectedAnnotationId={selectedAnnotationId}
            boxColorByAnnotationId={boxColorByAnnotationId}
            editRequest={editRequest}
            focusEventRequest={focusEventRequest}
            drawingTargetKey={boxDrawSession?.targetKey ?? null}
            isInspectingFrame={isInspectingFrame}
            onInspectCurrentTime={(ts) => runInspectFrame(ts)}
            onStartDrawBox={handleStartDrawBox}
            onCancelDrawBox={handleCancelDrawBox}
            onHoverDraftBoxKey={setHoveredBoxKey}
            onDraftBoxesChange={setDraftBoxes}
            draftBoxUpdateRef={draftBoxUpdateRef}
            onToggleHideEmptyWater={setHideEmptyWater}
            onSeek={player.seekTo}
            onHoverAnnotation={setHoveredAnnotationId}
            onSelectAnnotation={handleChipSelect}
            onDraftRangeChange={setDraftRange}
            onAnnotationsSynced={onAnnotationsSynced}
            onAnnotationsDeleted={onAnnotationsDeleted}
          />
        </div>
      </div>
    </div>
  );
}
