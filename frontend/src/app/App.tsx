import { useCallback, useEffect, useState } from 'react';

import { AlertBanner } from '../components/AlertBanner';
import { OceanFishBackground } from '../components/OceanFishBackground';
import { LoginView } from '../features/auth/LoginView';
import { VideoListSidebar } from '../features/library/VideoListSidebar';
import { VideoUploadZone } from '../features/library/VideoUploadZone';
import { VideoWorkspaceView } from '../features/player/VideoWorkspaceView';
import { useAuth } from '../hooks/useAuth';
import { useVideoRoute } from '../hooks/useVideoRoute';
import { useVideoWorkspace } from '../hooks/useVideoWorkspace';
import { deleteVideo, listVideos } from '../services/videoApi';
import type { AnalyzeVideoResponse } from '../services/analysisApi';
import type { AuthUser } from '../types/auth';
import type { Video } from '../types/domain';

interface AuthenticatedShellProps {
  user: AuthUser;
  onLogout: () => void;
}

function AuthenticatedShell({ user, onLogout }: AuthenticatedShellProps) {
  const { activeVideoId, openVideo, openUploadView } = useVideoRoute();
  const {
    state,
    workspace,
    error: workspaceError,
    reload,
    removeAnnotations,
    syncAnnotations,
    applyAnalysisResult,
  } = useVideoWorkspace(activeVideoId);

  const [videos, setVideos] = useState<Video[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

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
      openVideo(uploaded.id);
    },
    [openVideo],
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
    (result: AnalyzeVideoResponse) => {
      applyAnalysisResult(result);
      setVideos((prev) =>
        prev.map((item) => (item.id === result.video.id ? result.video : item)),
      );
    },
    [applyAnalysisResult],
  );

  return (
    <div className={`app-shell ${isSidebarOpen ? '' : 'app-shell--sidebar-hidden'}`}>
      <div className="mobile-sidebar-bar">
        <div className="brand">
          <span className="brand__dot" aria-hidden="true" />
          <span className="brand__name">AnemoHub</span>
        </div>
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          onClick={() => setIsSidebarOpen((open) => !open)}
          aria-expanded={isSidebarOpen}
          aria-label={isSidebarOpen ? 'Hide clips sidebar' : 'Show clips sidebar'}
        >
          <span>Clips ({videos.length})</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            {isSidebarOpen ? (
              <path d="m18 15-6-6-6 6" strokeLinecap="round" strokeLinejoin="round" />
            ) : (
              <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
            )}
          </svg>
        </button>
      </div>

      {isSidebarOpen ? (
        <VideoListSidebar
          videos={videos}
          activeVideoId={activeVideoId}
          loadingVideoId={state === 'loading' ? activeVideoId : null}
          isLoading={isLoadingList}
          userEmail={user.email}
          onSelectVideo={openVideo}
          onDeleteVideo={handleDeleteVideo}
          onNewUpload={openUploadView}
          onLogout={onLogout}
        />
      ) : null}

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
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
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
          <VideoUploadZone onUploaded={handleVideoUploaded} />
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
            onUploadAnother={openUploadView}
            onDeleteVideo={handleDeleteVideo}
            onAnalysisComplete={handleAnalysisComplete}
            onAnnotationsSynced={syncAnnotations}
            onAnnotationsDeleted={removeAnnotations}
          />
        ) : null}
      </main>
    </div>
  );
}

export function App() {
  const { status, user, login, logout } = useAuth();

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
        <AuthenticatedShell user={user} onLogout={logout} />
      )}
    </>
  );
}
