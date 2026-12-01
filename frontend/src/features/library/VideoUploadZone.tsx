import { useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';

import { AlertBanner } from '../../components/AlertBanner';
import { ProgressBar } from '../../components/ProgressBar';
import {
  ALLOWED_VIDEO_ACCEPT,
  MAX_VIDEO_SIZE_MB,
  SPLIT_THRESHOLD_BYTES,
  SPLIT_THRESHOLD_MB,
} from '../../config/env';
import { useVideoUpload } from '../../hooks/useVideoUpload';
import type { Video } from '../../types/domain';
import { formatFileSize } from '../player/formatters';

interface VideoUploadZoneProps {
  onUploaded: (video: Video) => void;
}

export function VideoUploadZone({ onUploaded }: VideoUploadZoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const { selectedFile, isUploading, progress, error, submitFile, clearError } = useVideoUpload({
    onUploaded,
  });

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      void submitFile(file);
    }
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (isUploading) return;

    const file = event.dataTransfer.files?.[0];
    if (file) {
      void submitFile(file);
    }
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!isUploading) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = () => setIsDragging(false);

  const triggerFilePicker = () => {
    if (!isUploading) {
      inputRef.current?.click();
    }
  };

  return (
    <section className="upload-panel" aria-label="Upload underwater video">
      <div className="upload-panel__intro">
        <span className="eyebrow">Underwater Footage Analysis</span>
        <h1>Upload an underwater clip</h1>
        <p className="subtitle">
          Drop a short marine camera clip to store it in AnemoHub and open the analysis workspace
          immediately.
        </p>
      </div>

      {error ? <AlertBanner variant="error" message={error} onDismiss={clearError} /> : null}

      <div
        className={`dropzone ${isDragging ? 'dropzone--active' : ''} ${
          isUploading ? 'dropzone--busy' : ''
        }`}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onClick={triggerFilePicker}
        role="button"
        tabIndex={0}
        aria-disabled={isUploading}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            triggerFilePicker();
          }
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept={ALLOWED_VIDEO_ACCEPT}
          onChange={handleFileChange}
          hidden
          disabled={isUploading}
        />

        <div className="dropzone__icon" aria-hidden="true">
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
            <path d="M12 16V4m0 0-4 4m4-4 4 4" strokeLinecap="round" strokeLinejoin="round" />
            <path
              d="M20 16.5v1.75A2.75 2.75 0 0 1 17.25 21H6.75A2.75 2.75 0 0 1 4 18.25V16.5"
              strokeLinecap="round"
            />
          </svg>
        </div>

        <p className="dropzone__title">
          {isUploading ? 'Uploading clip to AnemoHub…' : 'Drag & drop a video clip here'}
        </p>
        <p className="dropzone__hint">
          or <span className="link-accent">browse your computer</span> · MP4, MOV, or WebM · clips
          over {SPLIT_THRESHOLD_MB} MB auto-split into parts (up to {MAX_VIDEO_SIZE_MB} MB)
        </p>

        {selectedFile ? (
          <div className="selected-file-pill">
            <span className="selected-file-pill__name">{selectedFile.name}</span>
            <span className="selected-file-pill__size">{formatFileSize(selectedFile.size)}</span>
            {selectedFile.size > SPLIT_THRESHOLD_BYTES ? (
              <span className="summary-pill summary-pill--pass">
                Auto-split (~{Math.max(2, Math.ceil(selectedFile.size / (SPLIT_THRESHOLD_BYTES * 0.88)))}{' '}
                parts)
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      {isUploading ? (
        <ProgressBar
          percent={progress}
          label={
            progress < 100
              ? `Uploading ${selectedFile?.name ?? 'video'}…`
              : selectedFile && selectedFile.size > SPLIT_THRESHOLD_BYTES
                ? 'Splitting large clip into parts & saving…'
                : 'Saving metadata & opening workspace…'
          }
        />
      ) : null}
    </section>
  );
}
