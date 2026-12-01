import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';

import type { BoundingBox } from '../../types/domain';

interface BoxDrawLayerProps {
  targetLabel: string;
  onComplete: (bbox: BoundingBox) => void;
  onCancel: () => void;
}

interface Point {
  x: number;
  y: number;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function BoxDrawLayer({ targetLabel, onComplete, onCancel }: BoxDrawLayerProps) {
  const layerRef = useRef<HTMLDivElement | null>(null);
  const [origin, setOrigin] = useState<Point | null>(null);
  const [current, setCurrent] = useState<Point | null>(null);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onCancel]);

  const toNormalizedPoint = (event: ReactPointerEvent<HTMLDivElement>): Point | null => {
    const rect = layerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: clamp01((event.clientX - rect.left) / rect.width),
      y: clamp01((event.clientY - rect.top) / rect.height),
    };
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    const pt = toNormalizedPoint(event);
    if (!pt) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setOrigin(pt);
    setCurrent(pt);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!origin) return;
    event.stopPropagation();
    const pt = toNormalizedPoint(event);
    if (pt) setCurrent(pt);
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!origin) return;
    event.stopPropagation();
    const pt = toNormalizedPoint(event) ?? current ?? origin;
    const x1 = Number(Math.min(origin.x, pt.x).toFixed(4));
    const y1 = Number(Math.min(origin.y, pt.y).toFixed(4));
    const x2 = Number(Math.max(origin.x, pt.x).toFixed(4));
    const y2 = Number(Math.max(origin.y, pt.y).toFixed(4));

    setOrigin(null);
    setCurrent(null);

    if (x2 - x1 >= 0.015 && y2 - y1 >= 0.015) {
      onComplete([x1, y1, x2, y2]);
    }
  };

  const previewStyle =
    origin && current
      ? {
          left: `${Math.min(origin.x, current.x) * 100}%`,
          top: `${Math.min(origin.y, current.y) * 100}%`,
          width: `${Math.abs(current.x - origin.x) * 100}%`,
          height: `${Math.abs(current.y - origin.y) * 100}%`,
        }
      : null;

  return (
    <div
      ref={layerRef}
      className="box-draw-layer"
      onClick={(event) => event.stopPropagation()}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      role="application"
      aria-label={`Draw bounding box for ${targetLabel}`}
    >
      <div
        className="box-draw-banner"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
      >
        <span>
          Drag on frame to box <strong>{targetLabel}</strong>
        </span>
        <button type="button" className="box-draw-banner__cancel" onClick={onCancel}>
          Cancel
        </button>
      </div>

      {previewStyle ? <div className="box-draw-preview" style={previewStyle} /> : null}
    </div>
  );
}
