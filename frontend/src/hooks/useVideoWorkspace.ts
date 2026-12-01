import { useCallback, useEffect, useState } from 'react';

import { getVideoWorkspace } from '../services/videoApi';
import type { WorkspaceAnalysisSnapshot } from '../services/analysisApi';
import type { Annotation, ChatMessage, VideoWorkspace } from '../types/domain';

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

  const appendAnnotations = useCallback((created: Annotation[]) => {
    if (created.length === 0) return;
    const targetVideoId = created[0].video_id;
    setWorkspace((prev) => {
      if (!prev || prev.video.id !== targetVideoId) return prev;
      const existingIds = new Set(prev.annotations.map((item) => item.id));
      const merged = [
        ...prev.annotations,
        ...created.filter((item) => !existingIds.has(item.id)),
      ].sort((a, b) => a.timestamp_seconds - b.timestamp_seconds);
      return { ...prev, annotations: merged };
    });
  }, []);

  const removeAnnotations = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    const toRemove = new Set(ids);
    setWorkspace((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        annotations: prev.annotations.filter((item) => !toRemove.has(item.id)),
      };
    });
  }, []);

  const syncAnnotations = useCallback((removedIds: string[], upserted: Annotation[]) => {
    const removedSet = new Set(removedIds);
    const upsertedById = new Map(upserted.map((item) => [item.id, item]));
    setWorkspace((prev) => {
      if (!prev) return prev;
      const kept = prev.annotations
        .filter((item) => !removedSet.has(item.id) && !upsertedById.has(item.id));
      const merged = [...kept, ...upserted].sort(
        (a, b) => a.timestamp_seconds - b.timestamp_seconds,
      );
      return { ...prev, annotations: merged };
    });
  }, []);

  const applyAnalysisResult = useCallback((result: WorkspaceAnalysisSnapshot) => {
    setWorkspace((prev) => {
      if (!prev || prev.video.id !== result.video.id) return prev;
      return {
        ...prev,
        video: {
          ...result.video,
          video_url: prev.video.video_url || result.video.video_url,
        },
        frame_analyses: result.frame_analyses,
        annotations: result.annotations,
      };
    });
  }, []);

  const appendChatMessages = useCallback((added: ChatMessage[]) => {
    if (added.length === 0) return;
    const targetVideoId = added[0].video_id;
    setWorkspace((prev) => {
      if (!prev || prev.video.id !== targetVideoId) return prev;
      const existingIds = new Set(prev.chat_messages.map((item) => item.id));
      return {
        ...prev,
        chat_messages: [
          ...prev.chat_messages,
          ...added.filter((item) => !existingIds.has(item.id)),
        ],
      };
    });
  }, []);

  return {
    state,
    workspace,
    error,
    reload,
    appendAnnotations,
    removeAnnotations,
    syncAnnotations,
    applyAnalysisResult,
    appendChatMessages,
  };
}
