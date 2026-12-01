import { useState } from "react";

import { formatPreciseTimestamp, parseTimestampInput } from "./formatters";

interface PlayerControlsProps {
  isPlaying: boolean;
  isMuted: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  hasPreviousEvent: boolean;
  hasNextEvent: boolean;
  showBoxes: boolean;
  hasLocalizedBoxes: boolean;
  isInspectOpen: boolean;
  isInspecting: boolean;
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onToggleBoxes: () => void;
  onToggleInspect: () => void;
  onSeek: (seconds: number) => void;
  onStepBy: (deltaSeconds: number) => void;
  onJumpPreviousEvent: () => void;
  onJumpNextEvent: () => void;
  onChangePlaybackRate: (rate: number) => void;
}

const PLAYBACK_RATES = [0.5, 1, 1.5, 2] as const;

export function PlayerControls({
  isPlaying,
  isMuted,
  currentTime,
  duration,
  playbackRate,
  hasPreviousEvent,
  hasNextEvent,
  showBoxes,
  hasLocalizedBoxes,
  isInspectOpen,
  isInspecting,
  onTogglePlay,
  onToggleMute,
  onToggleBoxes,
  onToggleInspect,
  onSeek,
  onStepBy,
  onJumpPreviousEvent,
  onJumpNextEvent,
  onChangePlaybackRate,
}: PlayerControlsProps) {
  const [isEditingTime, setIsEditingTime] = useState(false);
  const [timeDraft, setTimeDraft] = useState("");

  const startEditingTime = () => {
    setTimeDraft(formatPreciseTimestamp(currentTime));
    setIsEditingTime(true);
  };

  const commitTimeDraft = () => {
    const parsed = parseTimestampInput(timeDraft, duration > 0 ? duration : undefined);
    setIsEditingTime(false);
    if (parsed !== null) {
      onSeek(parsed);
    }
  };
  return (
    <div className="player-controls">
      <div className="player-controls__left">
        <button
          type="button"
          className="icon-btn icon-btn--play"
          onClick={onTogglePlay}
          aria-label={isPlaying ? "Pause video" : "Play video"}
          title={isPlaying ? "Pause (Space)" : "Play (Space)"}
        >
          {isPlaying ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <rect x="6" y="4" width="4.5" height="16" rx="1.2" />
              <rect x="13.5" y="4" width="4.5" height="16" rx="1.2" />
            </svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <path d="M7.5 4.8a1 1 0 0 1 1.52-.85l11.2 7.2a1 1 0 0 1 0 1.7l-11.2 7.2a1 1 0 0 1-1.52-.85V4.8Z" />
            </svg>
          )}
        </button>

        <div className="control-pill-group">
          <button
            type="button"
            className="icon-btn"
            onClick={() => onStepBy(-2)}
            title="Back 2 seconds (←)"
            aria-label="Back 2 seconds"
          >
            <span className="icon-btn__text">-2s</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => onStepBy(2)}
            title="Forward 2 seconds (→)"
            aria-label="Forward 2 seconds"
          >
            <span className="icon-btn__text">+2s</span>
          </button>
        </div>

        <div className="control-pill-group">
          <button
            type="button"
            className="icon-btn"
            disabled={!hasPreviousEvent}
            onClick={onJumpPreviousEvent}
            title="Jump to previous event marker"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M19 20 9 12l10-8v16Z" strokeLinejoin="round" />
              <path d="M5 19V5" strokeLinecap="round" />
            </svg>
            <span className="icon-btn__label">Prev</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            disabled={!hasNextEvent}
            onClick={onJumpNextEvent}
            title="Jump to next event marker"
          >
            <span className="icon-btn__label">Next</span>
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="m5 4 10 8-10 8V4Z" strokeLinejoin="round" />
              <path d="M19 5v14" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="control-pill-group">
          {hasLocalizedBoxes ? (
            <button
              type="button"
              className={`icon-btn ${showBoxes ? "icon-btn--active" : ""}`}
              onClick={onToggleBoxes}
              aria-pressed={showBoxes}
              title={showBoxes ? "Hide AI bounding boxes" : "Show AI bounding boxes"}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path
                  d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <rect x="8.5" y="8.5" width="7" height="7" rx="1" />
              </svg>
              <span className="icon-btn__label">Boxes</span>
            </button>
          ) : null}

          <button
            type="button"
            className={`icon-btn ${isInspectOpen ? "icon-btn--active" : ""}`}
            onClick={onToggleInspect}
            disabled={isInspecting}
            aria-expanded={isInspectOpen}
            title="Ask AI to scan this exact frame"
          >
            {isInspecting ? (
              <span className="spinner spinner--xs" aria-hidden="true" />
            ) : (
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m21 21-4.35-4.35" strokeLinecap="round" />
                <path d="M11 8v6M8 11h6" strokeLinecap="round" />
              </svg>
            )}
            <span className="icon-btn__label">
              {isInspecting ? "Scanning…" : "Inspect"}
            </span>
          </button>
        </div>
      </div>

      <div className="player-controls__right">
        <span className="timestamp-readout">
          {isEditingTime ? (
            <input
              type="text"
              className="timestamp-readout__input"
              value={timeDraft}
              autoFocus
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => setTimeDraft(event.target.value)}
              onBlur={commitTimeDraft}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  commitTimeDraft();
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  setIsEditingTime(false);
                }
              }}
              aria-label="Jump to exact timestamp"
            />
          ) : (
            <button
              type="button"
              className="timestamp-readout__btn"
              onClick={startEditingTime}
              title="Click to enter exact second (e.g. 3.6 or 00:03.6)"
              aria-label="Jump to exact timestamp"
            >
              {formatPreciseTimestamp(currentTime)}
            </button>
          )}
          <span className="timestamp-readout__sep">/</span>
          <span className="timestamp-readout__total">
            {formatPreciseTimestamp(duration)}
          </span>
        </span>

        <div className="rate-group" role="group" aria-label="Playback speed">
          {PLAYBACK_RATES.map((rate) => (
            <button
              key={rate}
              type="button"
              className={`rate-chip ${playbackRate === rate ? "rate-chip--active" : ""}`}
              onClick={() => onChangePlaybackRate(rate)}
            >
              {rate}x
            </button>
          ))}
        </div>

        <div className="control-pill-group">
          <button
            type="button"
            className="icon-btn icon-btn--square"
            onClick={onToggleMute}
            aria-label={isMuted ? "Unmute" : "Mute"}
            title={isMuted ? "Unmute" : "Mute"}
          >
            {isMuted ? (
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M11 5 6 9H2v6h4l5 4V5Z" strokeLinejoin="round" />
                <path d="m22 9-6 6m0-6 6 6" strokeLinecap="round" />
              </svg>
            ) : (
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M11 5 6 9H2v6h4l5 4V5Z" strokeLinejoin="round" />
                <path
                  d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"
                  strokeLinecap="round"
                />
              </svg>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
