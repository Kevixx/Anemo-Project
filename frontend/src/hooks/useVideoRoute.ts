import { useCallback, useEffect, useState } from 'react';

function extractVideoIdFromLocation(): string | null {
  const pathMatch = window.location.pathname.match(/^\/videos\/([^/]+)\/?$/);
  if (pathMatch) {
    return decodeURIComponent(pathMatch[1]);
  }
  const queryVideo = new URLSearchParams(window.location.search).get('video');
  return queryVideo || null;
}

export function useVideoRoute() {
  const [activeVideoId, setActiveVideoId] = useState<string | null>(() =>
    extractVideoIdFromLocation(),
  );

  useEffect(() => {
    const handlePopState = () => {
      setActiveVideoId(extractVideoIdFromLocation());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const openVideo = useCallback((videoId: string) => {
    const targetPath = `/videos/${encodeURIComponent(videoId)}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setActiveVideoId(videoId);
  }, []);

  const openUploadView = useCallback(() => {
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    setActiveVideoId(null);
  }, []);

  return { activeVideoId, openVideo, openUploadView };
}
