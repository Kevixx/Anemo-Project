import { useCallback, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';

import { formatTimestamp } from './formatters';
import type { TimelineEvent } from './timelineEvents';

export interface DraftTimeRange {
  start: number;
  end: number;
}

interface TimelineScrubBarProps {
  currentTime: number;
  duration: number;
  events: TimelineEvent[];
  activeEventId: string | null;
  draftRange?: DraftTimeRange | null;
  onSeek: (seconds: number) => void;
  onSelectEvent?: (event: TimelineEvent) => void;
}

export function TimelineScrubBar({
  currentTime,
  duration,
  events,
  activeEventId,
  draftRange = null,
  onSeek,
  onSelectEvent,
}: TimelineScrubBarProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const lastSeekMsRef = useRef<number>(0);

  const [dragTime, setDragTime] = useState<number | null>(null);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPercent, setHoverPercent] = useState<number>(0);

  const computeTimeFromClientX = useCallback(
    (clientX: number): { seconds: number; percent: number } | null => {
      const track = trackRef.current;
      if (!track || duration <= 0) return null;
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return null;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      return { seconds: ratio * duration, percent: ratio * 100 };
    },
    [duration],
  );

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('button')) return;
    const pos = computeTimeFromClientX(event.clientX);
    if (!pos) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragTime(pos.seconds);
    lastSeekMsRef.current = performance.now();
    onSeek(pos.seconds);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const pos = computeTimeFromClientX(event.clientX);
    if (!pos) return;

    setHoverTime(pos.seconds);
    setHoverPercent(pos.percent);

    if (dragTime !== null) {
      setDragTime(pos.seconds);
      const now = performance.now();
      if (now - lastSeekMsRef.current >= 80) {
        lastSeekMsRef.current = now;
        onSeek(pos.seconds);
      }
    }
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragTime === null) return;
    const pos = computeTimeFromClientX(event.clientX);
    const finalTime = pos ? pos.seconds : dragTime;
    setDragTime(null);
    onSeek(finalTime);
  };

  const displayTime = dragTime ?? currentTime;
  const progressPercent = duration > 0 ? Math.min(100, (displayTime / duration) * 100) : 0;

  const draftStartPct =
    draftRange && duration > 0
      ? Math.max(0, Math.min(100, (Math.min(draftRange.start, draftRange.end) / duration) * 100))
      : null;
  const draftEndPct =
    draftRange && duration > 0
      ? Math.max(0, Math.min(100, (Math.max(draftRange.start, draftRange.end) / duration) * 100))
      : null;

  return (
    <div className="timeline-bar">
      <div
        ref={trackRef}
        className={`timeline-track ${dragTime !== null ? 'timeline-track--dragging' : ''}`}
        role="slider"
        tabIndex={0}
        aria-label="Video timeline scrub bar"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(displayTime)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => setDragTime(null)}
        onPointerLeave={() => {
          if (dragTime === null) setHoverTime(null);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') {
            event.preventDefault();
            onSeek(Math.max(0, currentTime - 1));
          } else if (event.key === 'ArrowRight') {
            event.preventDefault();
            onSeek(Math.min(duration, currentTime + 1));
          }
        }}
      >
        {hoverTime !== null && duration > 0 ? (
          <div className="timeline-tooltip" style={{ left: `${hoverPercent}%` }}>
            {formatTimestamp(hoverTime)}
          </div>
        ) : null}

        <div className="timeline-track__rail">
          <div className="timeline-track__progress" style={{ width: `${progressPercent}%` }} />
        </div>

        {draftStartPct !== null && draftEndPct !== null && draftEndPct > draftStartPct ? (
          <div
            className="timeline-draft-range"
            style={{
              left: `${draftStartPct}%`,
              width: `${Math.max(1, draftEndPct - draftStartPct)}%`,
            }}
            aria-hidden="true"
          />
        ) : null}

        {duration > 0
          ? [...events]
              .sort((a, b) => {
                // Render longer segments underneath shorter segments & point pins so overlapping clips stay clickable
                const lenA =
                  a.endTimestampSeconds !== null
                    ? Math.max(0, a.endTimestampSeconds - a.timestampSeconds)
                    : 0;
                const lenB =
                  b.endTimestampSeconds !== null
                    ? Math.max(0, b.endTimestampSeconds - b.timestampSeconds)
                    : 0;
                return lenB - lenA;
              })
              .map((item) => {
              const startPct = Math.max(0, Math.min(100, (item.timestampSeconds / duration) * 100));
              const isHighlighted = item.id === activeEventId;
              const isSegment =
                item.endTimestampSeconds !== null && item.endTimestampSeconds > item.timestampSeconds;

              if (isSegment && item.endTimestampSeconds !== null) {
                const endPct = Math.max(
                  startPct,
                  Math.min(100, (item.endTimestampSeconds / duration) * 100),
                );
                const widthPct = Math.max(1.5, endPct - startPct);
                const tooltip = `${formatTimestamp(item.timestampSeconds)}–${formatTimestamp(
                  item.endTimestampSeconds,
                )} · ${item.title}`;

                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`timeline-segment timeline-segment--${item.kind} ${
                      isHighlighted ? 'timeline-segment--current' : ''
                    }`}
                    style={{ left: `${startPct}%`, width: `${widthPct}%` }}
                    title={tooltip}
                    aria-label={`Jump to segment ${tooltip}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      onSeek(item.timestampSeconds);
                      onSelectEvent?.(item);
                    }}
                  />
                );
              }

              const tooltip = `${formatTimestamp(item.timestampSeconds)} · ${item.title}`;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`timeline-marker timeline-marker--${item.kind} ${
                    isHighlighted ? 'timeline-marker--current' : ''
                  }`}
                  style={{ left: `${startPct}%` }}
                  title={tooltip}
                  aria-label={`Jump to ${tooltip}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    onSeek(item.timestampSeconds);
                    onSelectEvent?.(item);
                  }}
                />
              );
            })
          : null}

        <div className="timeline-playhead" style={{ left: `${progressPercent}%` }} />
      </div>

      <div className="timeline-ruler">
        <span>00:00</span>
        <span>{duration > 0 ? formatTimestamp(duration / 2) : '--:--'}</span>
        <span>{duration > 0 ? formatTimestamp(duration) : '--:--'}</span>
      </div>
    </div>
  );
}
