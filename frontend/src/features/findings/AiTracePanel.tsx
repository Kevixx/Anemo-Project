import { useMemo, useState } from 'react';

import type { FrameAnalysis } from '../../types/domain';
import { DetectionOverlay } from '../player/DetectionOverlay';
import { formatPreciseTimestamp } from '../player/formatters';
import { extractFrameDetections } from '../player/localizedDetections';

type TraceTab = 'parsed' | 'prompt' | 'raw';

interface AiTracePanelProps {
  frameAnalyses: FrameAnalysis[];
  onSeek: (seconds: number) => void;
}

interface PassInfo {
  passNumber: number;
  offsetSeconds: number;
  count: number;
}

function getFramePass(frame: FrameAnalysis): number {
  const pass = frame.raw_model_output?.scan_pass;
  return typeof pass === 'number' && pass >= 1 ? pass : 1;
}

function FrameTraceCard({
  frame,
  onSeek,
}: {
  frame: FrameAnalysis;
  onSeek: (seconds: number) => void;
}) {
  const [tab, setTab] = useState<TraceTab>('parsed');
  const trace = frame.raw_model_output ?? {};
  const previewUrl = trace.frame_preview_data_url || frame.thumbnail_url;
  const localizedDetections = extractFrameDetections(frame);
  const latencyLabel =
    typeof trace.latency_ms === 'number' ? `${(trace.latency_ms / 1000).toFixed(2)}s` : null;
  const passNumber = getFramePass(frame);
  const offsetLabel =
    typeof trace.offset_seconds === 'number' && trace.offset_seconds > 0
      ? ` (+${trace.offset_seconds.toFixed(1)}s)`
      : '';

  return (
    <article className="trace-card">
      <div className="trace-card__header">
        <div className="trace-card__meta">
          <button
            type="button"
            className="timestamp-chip trace-card__seek"
            onClick={() => onSeek(frame.timestamp_seconds)}
            title="Seek video to this frame"
          >
            {formatPreciseTimestamp(frame.timestamp_seconds)}
          </button>
          <span className="pass-badge">
            {trace.inspection_mode === 'single_frame'
              ? 'Inspect'
              : `Pass ${passNumber}${offsetLabel}`}
          </span>
          <span
            className={`event-tag ${
              frame.has_marine_life ? 'event-tag--active_frame' : 'event-tag--empty_water'
            }`}
          >
            {frame.has_marine_life ? 'Marine life' : 'Empty water'}
          </span>
          {localizedDetections.length > 0 ? (
            <span className="pass-badge">
              {localizedDetections.length}{' '}
              {localizedDetections.length === 1 ? 'box' : 'boxes'}
            </span>
          ) : null}
          {trace.model ? <span className="trace-card__model">{trace.model}</span> : null}
          {latencyLabel ? <span className="trace-card__latency">{latencyLabel}</span> : null}
        </div>

        <div className="rate-group" role="tablist" aria-label="Trace view">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'parsed'}
            className={`rate-chip ${tab === 'parsed' ? 'rate-chip--active' : ''}`}
            onClick={() => setTab('parsed')}
          >
            Parsed
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'prompt'}
            className={`rate-chip ${tab === 'prompt' ? 'rate-chip--active' : ''}`}
            onClick={() => setTab('prompt')}
          >
            Prompt
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'raw'}
            className={`rate-chip ${tab === 'raw' ? 'rate-chip--active' : ''}`}
            onClick={() => setTab('raw')}
          >
            Raw AI
          </button>
        </div>
      </div>

      <div className="trace-card__body">
        {previewUrl ? (
          <button
            type="button"
            className="trace-thumb-btn"
            onClick={() => onSeek(frame.timestamp_seconds)}
            title="Jump to this frame"
          >
            <div className="trace-thumb-wrap">
              <img
                src={previewUrl}
                alt={`Sampled frame at ${formatPreciseTimestamp(frame.timestamp_seconds)}`}
                className="trace-thumb"
                loading="lazy"
              />
              <DetectionOverlay rawDetections={localizedDetections} compact />
            </div>
          </button>
        ) : null}

        <div className="trace-card__content">
          {tab === 'parsed' ? (
            <>
              {trace.custom_prompt ? (
                <p className="event-card__prompt">
                  <span className="event-card__prompt-tag">Q:</span> {trace.custom_prompt}
                </p>
              ) : null}
              <p className="trace-card__summary">{frame.summary}</p>
              <pre className="trace-code">
                {JSON.stringify(
                  trace.parsed ?? {
                    has_marine_life: frame.has_marine_life,
                    summary: frame.summary,
                  },
                  null,
                  2,
                )}
              </pre>
            </>
          ) : tab === 'prompt' ? (
            <pre className="trace-code">
              {trace.prompt ||
                'Prompt text was not recorded for this older scan. Run a fresh scan to capture full trace.'}
            </pre>
          ) : (
            <pre className="trace-code">
              {trace.raw_response ||
                'Raw model response was not recorded for this older scan. Run a fresh scan to capture full trace.'}
            </pre>
          )}
        </div>
      </div>
    </article>
  );
}

export function AiTracePanel({ frameAnalyses, onSeek }: AiTracePanelProps) {
  const [selectedPass, setSelectedPass] = useState<number | 'all'>('all');

  const passes = useMemo<PassInfo[]>(() => {
    const map = new Map<number, PassInfo>();
    for (const frame of frameAnalyses) {
      const passNumber = getFramePass(frame);
      const offsetSeconds =
        typeof frame.raw_model_output?.offset_seconds === 'number'
          ? frame.raw_model_output.offset_seconds
          : 0;
      const existing = map.get(passNumber);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(passNumber, { passNumber, offsetSeconds, count: 1 });
      }
    }
    return [...map.values()].sort((a, b) => a.passNumber - b.passNumber);
  }, [frameAnalyses]);

  const visibleFrames = useMemo(
    () =>
      selectedPass === 'all'
        ? frameAnalyses
        : frameAnalyses.filter((frame) => getFramePass(frame) === selectedPass),
    [frameAnalyses, selectedPass],
  );

  return (
    <section className="trace-panel" aria-label="AI frame analysis trace">
      <div className="trace-panel__intro">
        <strong>Frame-by-Frame AI Exchange</strong>
        <span>
          Interleaved passes accumulate automatically without discarding previous scans.
        </span>
      </div>

      {passes.length > 1 ? (
        <div className="trace-pass-bar" role="tablist" aria-label="Filter trace by scan pass">
          <button
            type="button"
            role="tab"
            aria-selected={selectedPass === 'all'}
            className={`rate-chip ${selectedPass === 'all' ? 'rate-chip--active' : ''}`}
            onClick={() => setSelectedPass('all')}
          >
            All Passes ({frameAnalyses.length})
          </button>
          {passes.map((pass) => (
            <button
              key={pass.passNumber}
              type="button"
              role="tab"
              aria-selected={selectedPass === pass.passNumber}
              className={`rate-chip ${selectedPass === pass.passNumber ? 'rate-chip--active' : ''}`}
              onClick={() => setSelectedPass(pass.passNumber)}
            >
              Pass {pass.passNumber} (+{pass.offsetSeconds.toFixed(1)}s) · {pass.count}
            </button>
          ))}
        </div>
      ) : null}

      <div className="trace-list">
        {visibleFrames.map((frame) => (
          <FrameTraceCard key={frame.id} frame={frame} onSeek={onSeek} />
        ))}
      </div>
    </section>
  );
}
