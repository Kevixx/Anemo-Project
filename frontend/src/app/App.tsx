import { useCallback, useEffect, useRef, useState } from 'react';

import { AlertBanner } from '../components/AlertBanner';
import { OceanFishBackground } from '../components/OceanFishBackground';
import { LoginView } from '../features/auth/LoginView';
import { VideoListSidebar } from '../features/library/VideoListSidebar';
import { VideoUploadZone } from '../features/library/VideoUploadZone';
import { VideoWorkspaceView } from '../features/player/VideoWorkspaceView';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../hooks/useTheme';
import type { AppTheme } from '../hooks/useTheme';
import { useVideoRoute } from '../hooks/useVideoRoute';
import { useVideoWorkspace } from '../hooks/useVideoWorkspace';
import { deleteVideo, listVideos } from '../services/videoApi';
import type { WorkspaceAnalysisSnapshot } from '../services/analysisApi';
import type { AuthUser } from '../types/auth';
import type { Video } from '../types/domain';

interface AuthenticatedShellProps {
  user: AuthUser;
  theme: AppTheme;
  onToggleTheme: () => void;
  onLogout: () => void;
}

function AuthenticatedShell({ user, theme, onToggleTheme, onLogout }: AuthenticatedShellProps) {
  const { activeVideoId, openVideo, openUploadView } = useVideoRoute();
  const {
    state,
    workspace,
    error: workspaceError,
    reload,
    removeAnnotations,
    syncAnnotations,
    applyAnalysisResult,
    appendChatMessages,
  } = useVideoWorkspace(activeVideoId);

  const [videos, setVideos] = useState<Video[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const uploadPickerRef = useRef<(() => void) | null>(null);

  const handleUploadAction = useCallback(() => {
    if (!activeVideoId) {
      uploadPickerRef.current?.();
      return;
    }
    openUploadView();
  }, [activeVideoId, openUploadView]);

  const refreshVideoList = useCallback(async () => {
    try {
      const items = await listVideos();
      setVideos(items);
      setListError(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to load saved videos.';
      setListError(message);
    } finally {
      setIsLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void refreshVideoList();
  }, [refreshVideoList]);

  const handleVideoUploaded = useCallback(
    (uploaded: Video) => {
      setVideos((prev) => [uploaded, ...prev.filter((item) => item.id !== uploaded.id)]);
      if (uploaded.total_parts && uploaded.total_parts > 1) {
        void refreshVideoList();
      }
      openVideo(uploaded.id);
    },
    [openVideo, refreshVideoList],
  );

  const handleDeleteVideo = useCallback(
    async (videoId: string) => {
      try {
        await deleteVideo(videoId);
        setVideos((prev) => prev.filter((item) => item.id !== videoId));
        if (activeVideoId === videoId) {
          openUploadView();
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to delete video.';
        setListError(message);
        throw err;
      }
    },
    [activeVideoId, openUploadView],
  );

  const handleAnalysisComplete = useCallback(
    (result: WorkspaceAnalysisSnapshot) => {
      applyAnalysisResult(result);
      setVideos((prev) =>
        prev.map((item) => (item.id === result.video.id ? result.video : item)),
      );
    },
    [applyAnalysisResult],
  );

  return (
    <div className={`app-shell ${isSidebarOpen ? '' : 'app-shell--sidebar-hidden'}`}>
      <div className="mobile-menu-shell">
        <div className="mobile-sidebar-bar">
          <div className="brand">
            <span className="brand__dot" aria-hidden="true" />
            <span className="brand__name">AnemoHub</span>
          </div>
          {!isSidebarOpen ? (
            <button type="button" className="btn btn--primary btn--sm" onClick={handleUploadAction}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M12 16V4m0 0-4 4m4-4 4 4" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M4 17v1a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-1" strokeLinecap="round" />
              </svg>
              <span>Upload</span>
            </button>
          ) : null}
        </div>

        {isSidebarOpen ? (
          <VideoListSidebar
            videos={videos}
            activeVideoId={activeVideoId}
            loadingVideoId={state === 'loading' ? activeVideoId : null}
            isLoading={isLoadingList}
            userEmail={user.email}
            theme={theme}
            onToggleTheme={onToggleTheme}
            onSelectVideo={openVideo}
            onDeleteVideo={handleDeleteVideo}
            onNewUpload={handleUploadAction}
            onLogout={onLogout}
          />
        ) : null}

        <button
          type="button"
          className="mobile-edge-toggle"
          onClick={() => setIsSidebarOpen((open) => !open)}
          aria-expanded={isSidebarOpen}
          aria-label={isSidebarOpen ? 'Hide clips menu' : 'Show clips menu'}
          title={isSidebarOpen ? 'Hide clips menu' : 'Show clips menu'}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
            {isSidebarOpen ? (
              <path d="m18 15-6-6-6 6" strokeLinecap="round" strokeLinejoin="round" />
            ) : (
              <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
            )}
          </svg>
        </button>
      </div>

      <button
        type="button"
        className={`sidebar-edge-toggle ${
          isSidebarOpen ? 'sidebar-edge-toggle--open' : 'sidebar-edge-toggle--closed'
        }`}
        onClick={() => setIsSidebarOpen((open) => !open)}
        title={isSidebarOpen ? 'Hide sidebar' : `Show clips (${videos.length})`}
        aria-label={isSidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
        aria-expanded={isSidebarOpen}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
          {isSidebarOpen ? (
            <path d="m15 18-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
          ) : (
            <path d="m9 18 6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
          )}
        </svg>
      </button>

      <main className="main-content">
        {listError ? (
          <AlertBanner variant="error" message={listError} onDismiss={() => setListError(null)} />
        ) : null}

        {!activeVideoId ? (
          <VideoUploadZone onUploaded={handleVideoUploaded} pickerTriggerRef={uploadPickerRef} />
        ) : state === 'loading' ? (
          <div className="state-card state-card--loading">
            <span className="spinner spinner--md" aria-hidden="true" />
            <p className="state-card__title">Loading clip workspace…</p>
            <p className="state-card__subtitle">Fetching video stream and saved event markers.</p>
          </div>
        ) : state === 'error' ? (
          <div className="state-card">
            <AlertBanner
              variant="error"
              message={workspaceError ?? 'Could not load this video workspace.'}
            />
            <div className="state-card__actions">
              <button type="button" className="btn btn--secondary" onClick={reload}>
                Try Again
              </button>
              <button type="button" className="btn btn--primary" onClick={openUploadView}>
                Upload a New Clip
              </button>
            </div>
          </div>
        ) : workspace ? (
          <VideoWorkspaceView
            workspace={workspace}
            groupParts={
              workspace.video.group_id
                ? videos
                    .filter((item) => item.group_id === workspace.video.group_id)
                    .sort((a, b) => (a.part_number ?? 0) - (b.part_number ?? 0))
                : []
            }
            onSelectVideo={openVideo}
            onUploadAnother={openUploadView}
            onDeleteVideo={handleDeleteVideo}
            onAnalysisComplete={handleAnalysisComplete}
            onAnnotationsSynced={syncAnnotations}
            onAnnotationsDeleted={removeAnnotations}
            onChatMessagesAdded={appendChatMessages}
          />
        ) : null}
      </main>
    </div>
  );
}

export function App() {
  const { status, user, login, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();

  return (
    <>
      <OceanFishBackground />
      {status === 'checking' ? (
        <div className="auth-page">
          <div className="state-card state-card--loading">
            <span className="spinner spinner--md" aria-hidden="true" />
            <p className="state-card__title">Verifying session…</p>
            <p className="state-card__subtitle">Checking your AnemoHub credentials.</p>
          </div>
        </div>
      ) : status === 'unauthenticated' || !user ? (
        <LoginView onLogin={login} />
      ) : (
        <AuthenticatedShell
          user={user}
          theme={theme}
          onToggleTheme={toggleTheme}
          onLogout={logout}
        />
      )}
    </>
  );
}
