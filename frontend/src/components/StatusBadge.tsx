import type { VideoStatus } from '../types/domain';

interface StatusBadgeProps {
  status: VideoStatus;
}

const STATUS_LABELS: Record<VideoStatus, string> = {
  uploaded: 'Uploaded',
  processing: 'Processing',
  ready: 'Ready',
  failed: 'Failed',
};

export function StatusBadge({ status }: StatusBadgeProps) {
  return <span className={`status-badge status-badge--${status}`}>{STATUS_LABELS[status]}</span>;
}
