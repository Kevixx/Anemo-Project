import { useCallback, useEffect, useState } from 'react';

import { getVideoWorkspace } from '../services/videoApi';
import type { VideoWorkspace } from '../types/domain';

type WorkspaceLoadState = 'idle' | 'loading' | 'ready' | 'error';

export function useVideoWorkspace(videoId: string | null) {
  const [state, setState] = useState<WorkspaceLoadState>(videoId ? 'loading' : 'idle');
  const [workspace, setWorkspace] = useState<VideoWorkspace | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchWorkspace = useCallback(async (id: string) => {
    setState('loading');
    setError(null);
    try {
      const data = await getVideoWorkspace(id);
      setWorkspace(data);
      setState('ready');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to load video workspace.';
      setError(message);
      setWorkspace(null);
      setState('error');
    }
  }, []);

  useEffect(() => {
    if (!videoId) {
      setWorkspace(null);
      setError(null);
      setState('idle');
      return;
    }
    void fetchWorkspace(videoId);
  }, [videoId, fetchWorkspace]);

  const reload = useCallback(() => {
    if (videoId) {
      void fetchWorkspace(videoId);
    }
  }, [videoId, fetchWorkspace]);

  return { state, workspace, error, reload };
}
