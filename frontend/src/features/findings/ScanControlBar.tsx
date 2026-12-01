import { useState } from 'react';

import { AlertBanner } from '../../components/AlertBanner';
import { analyzeVideo } from '../../services/analysisApi';
import type { AnalyzeVideoResponse } from '../../services/analysisApi';
import type { FrameAnalysis } from '../../types/domain';
import { AiTracePanel } from './AiTracePanel';

interface ScanControlBarProps {
  videoId: string;
  frameAnalyses: FrameAnalysis[];
  onSeek: (seconds: number) => void;
  onAnalysisComplete: (result: AnalyzeVideoResponse) => void;
}

const INTERVAL_OPTIONS = [
  { label: '1s', value: 1 },
  { label: '2s', value: 2 },
  { label: '3s', value: 3 },
] as const;

export function ScanControlBar({
  videoId,
  frameAnalyses,
  onSeek,
  onAnalysisComplete,
}: ScanControlBarProps) {
  const [intervalSeconds, setIntervalSeconds] = useState<number>(2);
  const [isScanning, setIsScanning] = useState(false);
  const [showTrace, setShowTrace] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasScan = frameAnalyses.length > 0;
  const activeFrames = frameAnalyses.filter((f) => f.has_marine_life).length;
  const emptyFrames = frameAnalyses.length - activeFrames;

  const handleScan = async () => {
    setIsScanning(true);
    setError(null);
    try {
      const result = await analyzeVideo(videoId, {
        interval_seconds: intervalSeconds,
        max_frames: 8,
      });
      onAnalysisComplete(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to complete AI frame analysis. Please try again.',
      );
    } finally {
      setIsScanning(false);
    }
  };

  return (
    <div className="scan-bar" aria-label="Automated AI frame scan">
      <div className="scan-bar__main">
        <div className="scan-bar__info">
          <div className="scan-bar__title-row">
            <span className="scan-bar__spark" aria-hidden="true">
              ✦
            </span>
            <span className="scan-bar__title">AI Empty-Water Filter &amp; Species Scan</span>
          </div>

          {isScanning ? (
            <div className="scan-bar__status">
              <span className="spinner spinner--xs" aria-hidden="true" />
              <span>Sampling keyframes &amp; analysing with Featherless.ai…</span>
            </div>
          ) : hasScan ? (
            <div className="scan-bar__summary">
              <span className="summary-pill summary-pill--active">
                {activeFrames} active {activeFrames === 1 ? 'frame' : 'frames'}
              </span>
              <span className="summary-pill summary-pill--muted">
                {emptyFrames} empty water skipped
              </span>
            </div>
          ) : (
            <p className="scan-bar__hint">
              Automatically sample frames to highlight marine life and skip empty water.
            </p>
          )}
        </div>

        <div className="scan-bar__controls">
          {hasScan ? (
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              aria-expanded={showTrace}
              onClick={() => setShowTrace((open) => !open)}
            >
              {showTrace ? 'Hide AI Trace' : `AI Trace (${frameAnalyses.length})`}
            </button>
          ) : null}

          <div className="interval-picker" role="group" aria-label="Frame sampling interval">
            <span className="interval-picker__label">Step</span>
            <div className="rate-group">
              {INTERVAL_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`rate-chip ${intervalSeconds === opt.value ? 'rate-chip--active' : ''}`}
                  disabled={isScanning}
                  onClick={() => setIntervalSeconds(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            className="btn btn--primary btn--sm"
            disabled={isScanning}
            onClick={() => void handleScan()}
          >
            {isScanning ? 'Scanning…' : hasScan ? 'Re-scan Clip' : 'Scan Video (AI)'}
          </button>
        </div>
      </div>

      {error ? (
        <AlertBanner variant="error" message={error} onDismiss={() => setError(null)} />
      ) : null}

      {showTrace && hasScan ? (
        <AiTracePanel frameAnalyses={frameAnalyses} onSeek={onSeek} />
      ) : null}
    </div>
  );
}
