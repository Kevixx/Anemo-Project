import { useCallback, useEffect, useState } from 'react';

import { AlertBanner } from '../components/AlertBanner';
import { VideoListSidebar } from '../features/library/VideoListSidebar';
import { VideoUploadZone } from '../features/library/VideoUploadZone';
import { VideoWorkspaceView } from '../features/player/VideoWorkspaceView';
import { useVideoRoute } from '../hooks/useVideoRoute';
import { useVideoWorkspace } from '../hooks/useVideoWorkspace';
import { listVideos } from '../services/videoApi';
import type { Video } from '../types/domain';

export function App() {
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
        onSelectVideo={openVideo}
        onNewUpload={openUploadView}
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
