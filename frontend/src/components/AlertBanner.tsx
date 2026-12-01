interface AlertBannerProps {
  variant?: 'error' | 'info';
  message: string;
  onDismiss?: () => void;
}

export function AlertBanner({ variant = 'error', message, onDismiss }: AlertBannerProps) {
  return (
    <div className={`alert-banner alert-banner--${variant}`} role="alert">
      <span className="alert-banner__text">{message}</span>
      {onDismiss ? (
        <button
          type="button"
          className="alert-banner__close"
          onClick={onDismiss}
          aria-label="Dismiss message"
        >
          ×
        </button>
      ) : null}
    </div>
  );
}
