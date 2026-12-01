import { useState } from 'react';

import { StatusBadge } from '../../components/StatusBadge';
import type { VideoWorkspace } from '../../types/domain';
import { formatCreatedAt, formatTimestamp } from './formatters';

interface VideoWorkspaceViewProps {
  workspace: VideoWorkspace;
  onUploadAnother: () => void;
}

export function VideoWorkspaceView({ workspace, onUploadAnother }: VideoWorkspaceViewProps) {
  const { video } = workspace;
  const [currentTime, setCurrentTime] = useState(0);
  const [loadedDuration, setLoadedDuration] = useState<number | null>(video.duration_seconds);

  const displayDuration = loadedDuration ?? video.duration_seconds;

  return (
    <div className="workspace">
      <header className="workspace__header">
        <div className="workspace__title-group">
          <div className="workspace__title-row">
            <h1>{video.filename}</h1>
            <StatusBadge status={video.status} />
          </div>
          <p className="workspace__meta">
            Uploaded {formatCreatedAt(video.created_at)} · Duration {formatTimestamp(displayDuration)}
          </p>
        </div>

        <button type="button" className="btn btn--secondary" onClick={onUploadAnother}>
          Upload Another Clip
        </button>
      </header>

      <div className="workspace__grid">
        <section className="player-card" aria-label="Video player">
          <div className="player-frame">
            <video
              key={video.id}
              className="player-video"
              src={video.video_url}
              controls
              playsInline
              preload="metadata"
              onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
              onLoadedMetadata={(event) => {
                const duration = event.currentTarget.duration;
                if (Number.isFinite(duration) && duration > 0) {
                  setLoadedDuration(duration);
                }
              }}
            />
          </div>

          <div className="player-footer">
            <div className="timestamp-readout">
              <span className="timestamp-readout__label">Current position</span>
              <span className="timestamp-readout__value">
                {formatTimestamp(currentTime)} / {formatTimestamp(displayDuration)}
              </span>
            </div>
            <span className="player-footer__note">
              Saved clip URL restored automatically on page reload
            </span>
          </div>
        </section>

        <aside className="analysis-placeholder" aria-label="Analysis panel">
          <h2>Analysis Workspace</h2>
          <p>
            Video stored and ready. Next stories will plug in sampled keyframe markers (skip empty
            water), Featherless.ai interactive Q&amp;A, paused-frame inspection, and verified
            species annotations here.
          </p>
          <dl className="metadata-list">
            <div>
              <dt>Clip ID</dt>
              <dd className="mono">{video.id}</dd>
            </div>
            <div>
              <dt>Saved Findings</dt>
              <dd>{workspace.frame_analyses.length} sampled frames</dd>
            </div>
            <div>
              <dt>Annotations</dt>
              <dd>{workspace.annotations.length} labels</dd>
            </div>
          </dl>
        </aside>
      </div>
    </div>
  );
}
