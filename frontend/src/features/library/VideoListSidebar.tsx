import { StatusBadge } from '../../components/StatusBadge';
import type { Video } from '../../types/domain';
import { formatCreatedAt, formatTimestamp } from '../player/formatters';

interface VideoListSidebarProps {
  videos: Video[];
  activeVideoId: string | null;
  isLoading: boolean;
  userEmail: string;
  onSelectVideo: (videoId: string) => void;
  onNewUpload: () => void;
  onLogout: () => void;
}

export function VideoListSidebar({
  videos,
  activeVideoId,
  isLoading,
  userEmail,
  onSelectVideo,
  onNewUpload,
  onLogout,
}: VideoListSidebarProps) {
  return (
    <aside className="sidebar" aria-label="Uploaded videos">
      <div className="sidebar__header">
        <div className="brand">
          <span className="brand__dot" aria-hidden="true" />
          <span className="brand__name">AnemoHub</span>
        </div>
        <button type="button" className="btn btn--primary btn--sm" onClick={onNewUpload}>
          + Upload Clip
        </button>
      </div>

      <div className="sidebar__section-title">Saved Clips ({videos.length})</div>

      <div className="sidebar__body">
        {isLoading ? (
          <p className="sidebar__empty">Loading clips…</p>
        ) : videos.length === 0 ? (
          <p className="sidebar__empty">
            No clips uploaded yet. Upload your first underwater video.
          </p>
        ) : (
          <ul className="video-list">
            {videos.map((video) => {
              const isSelected = video.id === activeVideoId;
              return (
                <li key={video.id}>
                  <button
                    type="button"
                    className={`video-list__item ${isSelected ? 'video-list__item--active' : ''}`}
                    onClick={() => onSelectVideo(video.id)}
                  >
                    <div className="video-list__top">
                      <span className="video-list__name" title={video.filename}>
                        {video.filename}
                      </span>
                      <StatusBadge status={video.status} />
                    </div>
                    <div className="video-list__meta">
                      <span>{formatTimestamp(video.duration_seconds)}</span>
                      <span>·</span>
                      <span>{formatCreatedAt(video.created_at)}</span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="sidebar__footer">
        <span className="sidebar__user" title={userEmail}>
          {userEmail}
        </span>
        <button type="button" className="btn btn--secondary btn--sm" onClick={onLogout}>
          Sign Out
        </button>
      </div>
    </aside>
  );
}
