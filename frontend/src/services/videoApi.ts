import type { Video, VideoWorkspace } from '../types/domain';
import { requestJson, requestVoid, uploadFileWithProgress } from './httpClient';

export function uploadVideo(
  file: File,
  onProgress?: (percent: number) => void,
): Promise<Video> {
  return uploadFileWithProgress<Video>('/videos', file, onProgress);
}

export function listVideos(): Promise<Video[]> {
  return requestJson<Video[]>('/videos');
}

export function getVideoWorkspace(videoId: string): Promise<VideoWorkspace> {
  return requestJson<VideoWorkspace>(`/videos/${encodeURIComponent(videoId)}`);
}

export function deleteVideo(videoId: string): Promise<void> {
  return requestVoid(`/videos/${encodeURIComponent(videoId)}`, {
    method: 'DELETE',
  });
}
