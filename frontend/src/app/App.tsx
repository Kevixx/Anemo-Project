import { useCallback, useEffect, useState } from 'react';

import { AlertBanner } from '../components/AlertBanner';
import { LoginView } from '../features/auth/LoginView';
import { VideoListSidebar } from '../features/library/VideoListSidebar';
import { VideoUploadZone } from '../features/library/VideoUploadZone';
import { VideoWorkspaceView } from '../features/player/VideoWorkspaceView';
import { useAuth } from '../hooks/useAuth';
import { useVideoRoute } from '../hooks/useVideoRoute';
import { useVideoWorkspace } from '../hooks/useVideoWorkspace';
import { listVideos } from '../services/videoApi';
import type { AuthUser } from '../types/auth';
import type { Video } from '../types/domain';

interface AuthenticatedShellProps {
  user: AuthUser;
  onLogout: () => void;
}

function AuthenticatedShell({ user, onLogout }: AuthenticatedShellProps) {
  const { activeVideoId, openVideo, openUploadView } = useVideoRoute();
  const { state, workspace, error: workspaceError, reload } = useVideoWorkspace(activeVideoId);

  const [videos, setVideos] = useState<Video[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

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

  return (
    <div className="app-shell">
      <VideoListSidebar
        videos={videos}
        activeVideoId={activeVideoId}
        isLoading={isLoadingList}
        userEmail={user.email}
        onSelectVideo={openVideo}
        onNewUpload={openUploadView}
        onLogout={onLogout}
      />

      <main className="main-content">
        {listError ? (
          <AlertBanner variant="error" message={listError} onDismiss={() => setListError(null)} />
        ) : null}

        {!activeVideoId ? (
          <VideoUploadZone onUploaded={handleVideoUploaded} />
        ) : state === 'loading' ? (
          <div className="state-card">
            <p className="state-card__title">Loading analysis workspace…</p>
            <p className="state-card__subtitle">Fetching saved clip and analysis state.</p>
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
          <VideoWorkspaceView workspace={workspace} onUploadAnother={openUploadView} />
        ) : null}
      </main>
    </div>
  );
}

export function App() {
  const { status, user, login, logout } = useAuth();

  if (status === 'checking') {
    return (
      <div className="auth-page">
        <div className="state-card">
          <p className="state-card__title">Verifying session…</p>
          <p className="state-card__subtitle">Checking your AnemoHub credentials.</p>
        </div>
      </div>
    );
  }

  if (status === 'unauthenticated' || !user) {
    return <LoginView onLogin={login} />;
  }

  return <AuthenticatedShell user={user} onLogout={logout} />;
}
