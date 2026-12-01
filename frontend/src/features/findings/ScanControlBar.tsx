import { useMemo, useState } from 'react';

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
  const [lastPassNote, setLastPassNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hasScan = frameAnalyses.length > 0;
  const activeFrames = frameAnalyses.filter((f) => f.has_marine_life).length;
  const emptyFrames = frameAnalyses.length - activeFrames;

  const completedPasses = useMemo(() => {
    if (frameAnalyses.length === 0) return 0;
    let maxPass = 1;
    for (const frame of frameAnalyses) {
      const p = frame.raw_model_output?.scan_pass;
      if (typeof p === 'number' && p > maxPass) {
        maxPass = p;
      }
    }
    return maxPass;
  }, [frameAnalyses]);

  const nextPass = completedPasses + 1;

  const handleScan = async () => {
    setIsScanning(true);
    setError(null);
    setLastPassNote(null);
    try {
      const result = await analyzeVideo(videoId, {
        interval_seconds: intervalSeconds,
        max_frames: 8,
        replace_existing: false,
      });
      onAnalysisComplete(result);
      setLastPassNote(
        `Pass ${result.scan_pass} (+${result.offset_seconds.toFixed(1)}s) · +${
          result.new_frames_scanned
        } new ${result.new_frames_scanned === 1 ? 'frame' : 'frames'}`,
      );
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
              <span>
                {hasScan
                  ? `Pass ${nextPass}: sampling interleaved frames between prior timestamps…`
                  : 'Pass 1: sampling keyframes & analysing with Featherless.ai…'}
              </span>
            </div>
          ) : hasScan ? (
            <div className="scan-bar__summary">
              <span className="summary-pill summary-pill--pass">
                {completedPasses} {completedPasses === 1 ? 'pass' : 'passes'} ·{' '}
                {frameAnalyses.length} frames
              </span>
              <span className="summary-pill summary-pill--active">
                {activeFrames} active
              </span>
              <span className="summary-pill summary-pill--muted">
                {emptyFrames} empty skipped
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
            title={
              hasScan
                ? `Run pass #${nextPass}: samples midpoints between previous frames without discarding prior results`
                : 'Sample keyframes across the clip'
            }
            onClick={() => void handleScan()}
          >
            {isScanning ? (
              <>
                <span className="spinner spinner--btn" aria-hidden="true" />
                <span>Scanning…</span>
              </>
            ) : hasScan ? (
              <>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <path d="M12 3 2 8l10 5 10-5-10-5Z" strokeLinejoin="round" />
                  <path d="m2 13 10 5 10-5M2 18l10 5 10-5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span>Scan Deeper</span>
                <span className="btn-badge">#{nextPass}</span>
              </>
            ) : (
              <>
                <span>✦ Scan Video</span>
              </>
            )}
          </button>
        </div>
      </div>

      {lastPassNote ? (
        <div className="scan-bar__note" role="status">
          <span className="scan-bar__note-text">✓ {lastPassNote}</span>
          <button
            type="button"
            className="scan-bar__note-close"
            onClick={() => setLastPassNote(null)}
            aria-label="Dismiss scan note"
          >
            ×
          </button>
        </div>
      ) : null}

      {error ? (
        <AlertBanner variant="error" message={error} onDismiss={() => setError(null)} />
      ) : null}

      {showTrace && hasScan ? (
        <AiTracePanel frameAnalyses={frameAnalyses} onSeek={onSeek} />
      ) : null}
    </div>
  );
}
