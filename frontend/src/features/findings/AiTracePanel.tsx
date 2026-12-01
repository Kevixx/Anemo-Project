import { useState } from 'react';

import type { FrameAnalysis } from '../../types/domain';
import { formatPreciseTimestamp } from '../player/formatters';

type TraceTab = 'parsed' | 'prompt' | 'raw';

interface AiTracePanelProps {
  frameAnalyses: FrameAnalysis[];
  onSeek: (seconds: number) => void;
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
  const latencyLabel =
    typeof trace.latency_ms === 'number' ? `${(trace.latency_ms / 1000).toFixed(2)}s` : null;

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
          <span
            className={`event-tag ${
              frame.has_marine_life ? 'event-tag--active_frame' : 'event-tag--empty_water'
            }`}
          >
            {frame.has_marine_life ? 'Marine life' : 'Empty water'}
          </span>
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
            <img
              src={previewUrl}
              alt={`Sampled frame at ${formatPreciseTimestamp(frame.timestamp_seconds)}`}
              className="trace-thumb"
              loading="lazy"
            />
          </button>
        ) : null}

        <div className="trace-card__content">
          {tab === 'parsed' ? (
            <>
              <p className="trace-card__summary">{frame.summary}</p>
              <pre className="trace-code">
                {JSON.stringify(trace.parsed ?? { has_marine_life: frame.has_marine_life, summary: frame.summary }, null, 2)}
              </pre>
            </>
          ) : tab === 'prompt' ? (
            <pre className="trace-code">
              {trace.prompt || 'Prompt text was not recorded for this older scan. Re-scan to capture full trace.'}
            </pre>
          ) : (
            <pre className="trace-code">
              {trace.raw_response ||
                'Raw model response was not recorded for this older scan. Re-scan to capture full trace.'}
            </pre>
          )}
        </div>
      </div>
    </article>
  );
}

export function AiTracePanel({ frameAnalyses, onSeek }: AiTracePanelProps) {
  return (
    <section className="trace-panel" aria-label="AI frame analysis trace">
      <div className="trace-panel__intro">
        <strong>Frame-by-Frame AI Exchange</strong>
        <span>
          Exact sampled JPEG frames sent to Featherless.ai alongside prompts, latency, and verbatim
          model outputs.
        </span>
      </div>

      <div className="trace-list">
        {frameAnalyses.map((frame) => (
          <FrameTraceCard key={frame.id} frame={frame} onSeek={onSeek} />
        ))}
      </div>
    </section>
  );
}
