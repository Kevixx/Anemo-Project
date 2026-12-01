import { useMemo, useState } from 'react';

import { StatusBadge } from '../../components/StatusBadge';
import type { AppTheme } from '../../hooks/useTheme';
import type { Video } from '../../types/domain';
import { formatCreatedAt, formatTimestamp } from '../player/formatters';

interface VideoListSidebarProps {
  videos: Video[];
  activeVideoId: string | null;
  loadingVideoId: string | null;
  isLoading: boolean;
  userEmail: string;
  theme: AppTheme;
  onToggleTheme: () => void;
  onSelectVideo: (videoId: string) => void;
  onDeleteVideo: (videoId: string) => Promise<void>;
  onNewUpload: () => void;
  onLogout: () => void;
}

export type SidebarEntry =
  | { type: 'single'; video: Video }
  | { type: 'group'; groupId: string; groupName: string; parts: Video[] };

export function groupSidebarVideos(videos: Video[]): SidebarEntry[] {
  const entries: SidebarEntry[] = [];
  const groupBuckets = new Map<string, { type: 'group'; groupId: string; groupName: string; parts: Video[] }>();

  for (const video of videos) {
    if (!video.group_id) {
      entries.push({ type: 'single', video });
      continue;
    }
    let bucket = groupBuckets.get(video.group_id);
    if (!bucket) {
      bucket = {
        type: 'group',
        groupId: video.group_id,
        groupName: video.group_name || video.filename,
        parts: [],
      };
      groupBuckets.set(video.group_id, bucket);
      entries.push(bucket);
    }
    bucket.parts.push(video);
  }

  for (const bucket of groupBuckets.values()) {
    bucket.parts.sort((a, b) => (a.part_number ?? 0) - (b.part_number ?? 0));
  }

  return entries.map((entry) =>
    entry.type === 'group' && entry.parts.length === 1
      ? { type: 'single', video: entry.parts[0] }
      : entry,
  );
}

export function VideoListSidebar({
  videos,
  activeVideoId,
  loadingVideoId,
  isLoading,
  userEmail,
  theme,
  onToggleTheme,
  onSelectVideo,
  onDeleteVideo,
  onNewUpload,
  onLogout,
}: VideoListSidebarProps) {
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());

  const entries = useMemo(() => groupSidebarVideos(videos), [videos]);

  const handleDelete = async (videoId: string) => {
    setDeletingId(videoId);
    try {
      await onDeleteVideo(videoId);
    } finally {
      setDeletingId(null);
      setConfirmingId(null);
    }
  };

  const toggleGroup = (groupId: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) {
        next.delete(groupId);
      } else {
        next.add(groupId);
      }
      return next;
    });
  };

  const renderVideoCard = (video: Video, displayLabel?: string, isNested = false) => {
    const isSelected = video.id === activeVideoId;
    const isConfirming = confirmingId === video.id;
    const isDeleting = deletingId === video.id;

    return (
      <div
        role="button"
        tabIndex={0}
        className={`video-list__item ${isSelected ? 'video-list__item--active' : ''} ${
          isNested ? 'video-list__item--nested' : ''
        }`}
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
            {displayLabel ?? video.filename}
          </span>
          <div className="video-list__controls">
            {isConfirming ? (
              <div
                className="video-list__confirm-icons"
                onClick={(event) => event.stopPropagation()}
              >
                <button
                  type="button"
                  className="confirm-icon-btn confirm-icon-btn--danger"
                  disabled={isDeleting}
                  title={`Confirm delete ${video.filename}`}
                  aria-label={`Confirm delete ${video.filename}`}
                  onClick={() => void handleDelete(video.id)}
                >
                  {isDeleting ? (
                    <span className="spinner spinner--btn" aria-hidden="true" />
                  ) : (
                    <svg
                      width="13"
                      height="13"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                    >
                      <path d="M20 6 9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </button>
                <button
                  type="button"
                  className="confirm-icon-btn confirm-icon-btn--cancel"
                  disabled={isDeleting}
                  title="Cancel delete"
                  aria-label="Cancel delete"
                  onClick={() => setConfirmingId(null)}
                >
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.3"
                  >
                    <path d="M18 6 6 18M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>
            ) : (
              <>
                {loadingVideoId === video.id ? (
                  <span className="spinner spinner--xs" aria-label="Loading clip" />
                ) : (
                  <StatusBadge status={video.status} />
                )}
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
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path
                      d="M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
              </>
            )}
          </div>
        </div>

        <div className="video-list__meta">
          <span>{formatTimestamp(video.duration_seconds)}</span>
          {!isNested ? (
            <>
              <span>·</span>
              <span>{formatCreatedAt(video.created_at)}</span>
            </>
          ) : null}
        </div>
      </div>
    );
  };

  return (
    <aside className="sidebar" aria-label="Uploaded videos">
      <div className="sidebar__header">
        <div className="brand">
          <span className="brand__dot" aria-hidden="true" />
          <span className="brand__name">AnemoHub</span>
        </div>
        <button type="button" className="btn btn--primary btn--sm btn--upload" onClick={onNewUpload}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <path d="M12 15V3m0 0-4 4m4-4 4 4" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M4 16v1.5A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5V16" strokeLinecap="round" />
          </svg>
          <span>Upload</span>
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
            {entries.map((entry) => {
              if (entry.type === 'single') {
                return (
                  <li key={entry.video.id} className="video-list__row">
                    {renderVideoCard(entry.video)}
                  </li>
                );
              }

              const hasActiveChild = entry.parts.some((p) => p.id === activeVideoId);
              const isExpanded = hasActiveChild || !collapsedGroups.has(entry.groupId);

              return (
                <li key={`group-${entry.groupId}`} className="video-group">
                  <button
                    type="button"
                    className={`video-group__header ${
                      hasActiveChild ? 'video-group__header--active' : ''
                    }`}
                    aria-expanded={isExpanded}
                    onClick={() => toggleGroup(entry.groupId)}
                  >
                    <svg
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      className={`video-group__chevron ${
                        isExpanded ? 'video-group__chevron--open' : ''
                      }`}
                    >
                      <path d="m9 6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <span className="video-group__name" title={entry.groupName}>
                      {entry.groupName}
                    </span>
                    <span className="video-group__count">{entry.parts.length} parts</span>
                  </button>

                  {isExpanded ? (
                    <ul className="video-group__parts">
                      {entry.parts.map((part) => (
                        <li key={part.id} className="video-list__row">
                          {renderVideoCard(
                            part,
                            `Part ${part.part_number ?? 1}${
                              part.total_parts ? ` / ${part.total_parts}` : ''
                            }`,
                            true,
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : null}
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
        <div className="sidebar__footer-actions">
          <button
            type="button"
            className="footer-icon-btn"
            onClick={onToggleTheme}
            title={theme === 'ocean-dark' ? 'Switch to light ocean theme' : 'Switch to dark ocean theme'}
            aria-label={theme === 'ocean-dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {theme === 'ocean-dark' ? (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="4" />
                <path
                  d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41"
                  strokeLinecap="round"
                />
              </svg>
            ) : (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" strokeLinejoin="round" />
              </svg>
            )}
          </button>

          <button
            type="button"
            className="footer-icon-btn footer-icon-btn--danger"
            onClick={onLogout}
            title="Sign out"
            aria-label="Sign out"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" strokeLinecap="round" strokeLinejoin="round" />
              <path d="m16 17 5-5-5-5M21 12H9" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>
    </aside>
  );
}
