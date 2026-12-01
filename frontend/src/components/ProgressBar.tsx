interface ProgressBarProps {
  percent: number;
  label: string;
  indeterminate?: boolean;
  statusText?: string;
  helperText?: string;
}

export function ProgressBar({
  percent,
  label,
  indeterminate = false,
  statusText,
  helperText,
}: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));

  return (
    <div className="progress-block">
      <div className="progress-block__header">
        <span className="progress-block__label">{label}</span>
        <span className="progress-block__value">
          {indeterminate ? (
            <span className="progress-block__status">
              <span className="spinner spinner--btn" aria-hidden="true" />
              <span>{statusText ?? 'Processing…'}</span>
            </span>
          ) : (
            `${clamped}%`
          )}
        </span>
      </div>
      <div
        className="progress-track"
        role="progressbar"
        aria-valuenow={indeterminate ? undefined : clamped}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
      >
        <div
          className={`progress-fill ${indeterminate ? 'progress-fill--indeterminate' : ''}`}
          style={indeterminate ? undefined : { width: `${clamped}%` }}
        />
      </div>
      {helperText ? <p className="progress-block__helper">{helperText}</p> : null}
    </div>
  );
}
