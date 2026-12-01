import { useCallback, useState } from 'react';

import { validateVideoFile } from '../features/library/videoValidation';
import { uploadVideo } from '../services/videoApi';
import type { Video } from '../types/domain';

interface UseVideoUploadOptions {
  onUploaded: (video: Video) => void;
}

export function useVideoUpload({ onUploaded }: UseVideoUploadOptions) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const clearError = useCallback(() => setError(null), []);

  const submitFile = useCallback(
    async (file: File) => {
      const validation = validateVideoFile(file);
      if (!validation.valid) {
        setSelectedFile(null);
        setProgress(0);
        setError(validation.error);
        return;
      }

      setSelectedFile(file);
      setError(null);
      setIsUploading(true);
      setProgress(0);

      try {
        const uploaded = await uploadVideo(file, setProgress);
        setProgress(100);
        onUploaded(uploaded);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'An unexpected error occurred during upload.';
        setError(message);
        setProgress(0);
      } finally {
        setIsUploading(false);
      }
    },
    [onUploaded],
  );

  return {
    selectedFile,
    isUploading,
    progress,
    error,
    submitFile,
    clearError,
  };
}
