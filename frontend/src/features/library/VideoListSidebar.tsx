import { useState } from 'react';

import { StatusBadge } from '../../components/StatusBadge';
import type { Video } from '../../types/domain';
import { formatCreatedAt, formatTimestamp } from '../player/formatters';

interface VideoListSidebarProps {
  videos: Video[];
  activeVideoId: string | null;
  loadingVideoId: string | null;
  isLoading: boolean;
  userEmail: string;
  onSelectVideo: (videoId: string) => void;
  onDeleteVideo: (videoId: string) => Promise<void>;
  onNewUpload: () => void;
  onLogout: () => void;
}

export function VideoListSidebar({
  videos,
  activeVideoId,
  loadingVideoId,
  isLoading,
  userEmail,
  onSelectVideo,
  onDeleteVideo,
  onNewUpload,
  onLogout,
}: VideoListSidebarProps) {
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleDelete = async (videoId: string) => {
    setDeletingId(videoId);
    try {
      await onDeleteVideo(videoId);
    } finally {
      setDeletingId(null);
      setConfirmingId(null);
    }
  };

  return (
    <aside className="sidebar" aria-label="Uploaded videos">
      <div className="sidebar__header">
        <div className="brand">
          <span className="brand__dot" aria-hidden="true" />
          <span className="brand__name">AnemoHub</span>
        </div>
        <button type="button" className="btn btn--primary btn--sm" onClick={onNewUpload}>
          + Upload
        </button>
      </div>

      <div className="sidebar__section-title">Saved Clips ({videos.length})</div>

      <div className="sidebar__body">
        {isLoading ? (
          <div className="sidebar__loading">
            <span className="spinner spinner--xs" aria-hidden="true" />
            <span>Loading clips…</span>
          </div>
        ) : videos.length === 0 ? (
          <p className="sidebar__empty">
            No clips uploaded yet. Upload your first underwater video.
          </p>
        ) : (
          <ul className="video-list">
            {videos.map((video) => {
              const isSelected = video.id === activeVideoId;
              const isConfirming = confirmingId === video.id;
              const isDeleting = deletingId === video.id;

              return (
                <li key={video.id} className="video-list__row">
                  <div
                    role="button"
                    tabIndex={0}
                    className={`video-list__item ${isSelected ? 'video-list__item--active' : ''}`}
                    onClick={() => onSelectVideo(video.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        onSelectVideo(video.id);
                      }
                    }}
                  >
                    <div className="video-list__top">
                      <span className="video-list__name" title={video.filename}>
                        {video.filename}
                      </span>
                      <div className="video-list__controls">
                        {loadingVideoId === video.id ? (
                          <span className="spinner spinner--xs" aria-label="Loading clip" />
                        ) : (
                          <StatusBadge status={video.status} />
                        )}
                        {!isConfirming ? (
                          <button
                            type="button"
                            className="delete-icon-btn"
                            title={`Delete ${video.filename}`}
                            aria-label={`Delete ${video.filename}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              setConfirmingId(video.id);
                            }}
                          >
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {isConfirming ? (
                      <div
                        className="video-list__confirm"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="btn btn--danger btn--xs"
                          disabled={isDeleting}
                          onClick={() => void handleDelete(video.id)}
                        >
                          {isDeleting ? 'Deleting…' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          className="btn btn--ghost btn--xs"
                          disabled={isDeleting}
                          onClick={() => setConfirmingId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="video-list__meta">
                        <span>{formatTimestamp(video.duration_seconds)}</span>
                        <span>·</span>
                        <span>{formatCreatedAt(video.created_at)}</span>
                      </div>
                    )}
                  </div>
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
