import type { VideoStatus } from '../types/domain';

interface StatusBadgeProps {
  status: VideoStatus;
}

const VISIBLE_STATUS_LABELS: Partial<Record<VideoStatus, string>> = {
  processing: 'Scanning…',
  ready: 'Scanned',
  failed: 'Scan Failed',
};

export function StatusBadge({ status }: StatusBadgeProps) {
  const label = VISIBLE_STATUS_LABELS[status];
  if (!label) return null;

  return <span className={`status-badge status-badge--${status}`}>{label}</span>;
}
