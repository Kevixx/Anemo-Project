import { useMemo, useState } from 'react';

import { AlertBanner } from '../../components/AlertBanner';
import { StatusBadge } from '../../components/StatusBadge';
import type { AnalyzeVideoResponse } from '../../services/analysisApi';
import type { Annotation, VideoWorkspace } from '../../types/domain';
import { EventTimelinePanel } from '../findings/EventTimelinePanel';
import { ScanControlBar } from '../findings/ScanControlBar';
import { formatCreatedAt, formatTimestamp } from './formatters';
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
  onUploadAnother: () => void;
  onDeleteVideo: (videoId: string) => Promise<void>;
  onAnalysisComplete: (result: AnalyzeVideoResponse) => void;
  onAnnotationsSynced: (removedIds: string[], upserted: Annotation[]) => void;
  onAnnotationsDeleted: (annotationIds: string[]) => void;
}

export function VideoWorkspaceView({
  workspace,
  onUploadAnother,
  onDeleteVideo,
  onAnalysisComplete,
  onAnnotationsSynced,
  onAnnotationsDeleted,
}: VideoWorkspaceViewProps) {
  const { video, frame_analyses, annotations } = workspace;
  const [hideEmptyWater, setHideEmptyWater] = useState(true);
  const [draftRange, setDraftRange] = useState<DraftTimeRange | null>(null);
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
              Delete Clip
            </button>
          )}

          <button type="button" className="btn btn--secondary btn--sm" onClick={onUploadAnother}>
            + Upload Clip
          </button>
        </div>
      </header>

      {deleteError ? (
        <AlertBanner variant="error" message={deleteError} onDismiss={() => setDeleteError(null)} />
      ) : null}
      {player.mediaError ? <AlertBanner variant="error" message={player.mediaError} /> : null}

      <ScanControlBar
        videoId={video.id}
        frameAnalyses={frame_analyses}
        onSeek={player.seekTo}
        onAnalysisComplete={onAnalysisComplete}
      />

      <div className="workspace__grid">
        <section className="player-card" aria-label="Video player and event timeline">
          <div className="player-frame" onClick={player.togglePlay}>
            <video
              ref={player.videoRef}
              key={video.id}
              className="player-video"
              src={video.video_url}
              playsInline
              preload="auto"
              {...player.bindVideoEvents}
            />

            {!player.isPlaying && !player.isBuffering ? (
              <div className="player-overlay" aria-hidden="true">
                <span className="player-overlay__btn">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M8 5.2a1 1 0 0 1 1.52-.85l10.5 6.8a1 1 0 0 1 0 1.7l-10.5 6.8A1 1 0 0 1 8 18.8V5.2Z" />
                  </svg>
                </span>
              </div>
            ) : null}

            {player.isBuffering ? (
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
          />

          <PlayerControls
            isPlaying={player.isPlaying}
            isMuted={player.isMuted}
            currentTime={player.currentTime}
            duration={displayDuration}
            playbackRate={player.playbackRate}
            hasPreviousEvent={prevEvent !== null}
            hasNextEvent={nextEvent !== null}
            onTogglePlay={player.togglePlay}
            onToggleMute={player.toggleMute}
            onStepBy={player.stepBy}
            onJumpPreviousEvent={() => {
              if (prevEvent) player.seekTo(prevEvent.timestampSeconds);
            }}
            onJumpNextEvent={() => {
              if (nextEvent) player.seekTo(nextEvent.timestampSeconds);
            }}
            onChangePlaybackRate={player.setPlaybackRate}
          />
        </section>

        <EventTimelinePanel
          videoId={video.id}
          currentTime={player.currentTime}
          duration={displayDuration}
          events={allEvents}
          activeEventId={activeEventId}
          hideEmptyWater={hideEmptyWater}
          onToggleHideEmptyWater={setHideEmptyWater}
          onSeek={player.seekTo}
          onDraftRangeChange={setDraftRange}
          onAnnotationsSynced={onAnnotationsSynced}
          onAnnotationsDeleted={onAnnotationsDeleted}
        />
      </div>
    </div>
  );
}
