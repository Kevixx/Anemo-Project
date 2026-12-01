import { useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';

import type { BoundingBox, LocalizedDetection } from '../../types/domain';
import { applyBoxDrag, BOX_PALETTE } from './localizedDetections';
import type { BoxDragHandle, LinkedDetection } from './localizedDetections';

interface DetectionOverlayProps {
  detections?: LinkedDetection[];
  rawDetections?: LocalizedDetection[];
  compact?: boolean;
  hoveredAnnotationId?: string | null;
  selectedAnnotationId?: string | null;
  busyAnnotationId?: string | null;
  onHoverAnnotation?: (annotationId: string | null) => void;
  onSelectAnnotation?: (annotationId: string | null) => void;
  onVerifyAnnotation?: (annotationId: string) => void;
  onEditAnnotation?: (annotationId: string) => void;
  onDismissAnnotation?: (annotationId: string) => void;
  onUpdateAnnotationBox?: (annotationId: string, bbox: BoundingBox) => void;
}

interface ActiveBoxDrag {
  boxId: string;
  annotationId: string;
  handle: BoxDragHandle;
  startClientX: number;
  startClientY: number;
  startBox: BoundingBox;
  currentBox: BoundingBox;
  moved: boolean;
}

const RESIZE_HANDLES: BoxDragHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

export function DetectionOverlay({
  detections,
  rawDetections,
  compact = false,
  hoveredAnnotationId = null,
  selectedAnnotationId = null,
  busyAnnotationId = null,
  onHoverAnnotation,
  onSelectAnnotation,
  onVerifyAnnotation,
  onEditAnnotation,
  onDismissAnnotation,
  onUpdateAnnotationBox,
}: DetectionOverlayProps) {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const [drag, setDrag] = useState<ActiveBoxDrag | null>(null);
  const suppressNextClickRef = useRef(false);

  const items: LinkedDetection[] =
    detections ??
    (rawDetections ?? []).map((det, idx) => ({
      boxId: `raw:${idx}`,
      frameId: 'raw',
      annotationId: null,
      speciesLabel: det.species_label,
      count: det.count,
      notes: det.notes,
      status: 'predicted',
      bbox: det.bbox,
      color: BOX_PALETTE[idx % BOX_PALETTE.length],
    }));

  if (items.length === 0) return null;

  const interactive = !compact && Boolean(onSelectAnnotation);
  const focusId = hoveredAnnotationId ?? selectedAnnotationId;
  const shownToolbarFor = new Set<string>();

  const startDrag = (
    event: ReactPointerEvent<HTMLElement>,
    item: LinkedDetection,
    handle: BoxDragHandle,
  ) => {
    if (!item.annotationId || !onUpdateAnnotationBox) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({
      boxId: item.boxId,
      annotationId: item.annotationId,
      handle,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startBox: item.bbox,
      currentBox: item.bbox,
      moved: false,
    });
  };

  const handleDragMove = (event: ReactPointerEvent<HTMLElement>) => {
    if (!drag) return;
    event.stopPropagation();
    const rect = overlayRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;

    const pixelDelta = Math.hypot(
      event.clientX - drag.startClientX,
      event.clientY - drag.startClientY,
    );
    if (!drag.moved && pixelDelta < 3) return;

    const dx = (event.clientX - drag.startClientX) / rect.width;
    const dy = (event.clientY - drag.startClientY) / rect.height;
    const nextBox = applyBoxDrag(drag.startBox, drag.handle, dx, dy);
    setDrag((prev) => (prev ? { ...prev, currentBox: nextBox, moved: true } : null));
  };

  const finishDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (!drag) return;
    event.stopPropagation();
    const completed = drag;
    setDrag(null);
    if (completed.moved) {
      suppressNextClickRef.current = true;
      onUpdateAnnotationBox?.(completed.annotationId, completed.currentBox);
    }
  };

  return (
    <div
      ref={overlayRef}
      className={`detection-overlay ${compact ? 'detection-overlay--compact' : ''}`}
      aria-hidden={!interactive}
    >
      {items.map((item) => {
        const isDraggingThis = drag?.boxId === item.boxId;
        const [x1, y1, x2, y2] = isDraggingThis ? drag.currentBox : item.bbox;
        const isMatchedFocus =
          Boolean(focusId) && item.annotationId !== null && item.annotationId === focusId;
        const isDimmed = Boolean(focusId) && !isMatchedFocus;
        const isSelected =
          Boolean(selectedAnnotationId) &&
          item.annotationId !== null &&
          item.annotationId === selectedAnnotationId;

        const showToolbar =
          interactive &&
          isSelected &&
          item.annotationId !== null &&
          !shownToolbarFor.has(item.annotationId);
        if (showToolbar && item.annotationId) {
          shownToolbarFor.add(item.annotationId);
        }

        const canEditBorders =
          interactive && isSelected && item.annotationId !== null && Boolean(onUpdateAnnotationBox);
        const labelInside = y1 < 0.13;
        const alignRight = x1 > 0.68;
        const isBusy = item.annotationId !== null && busyAnnotationId === item.annotationId;

        const style: CSSProperties = {
          left: `${x1 * 100}%`,
          top: `${y1 * 100}%`,
          width: `${(x2 - x1) * 100}%`,
          height: `${(y2 - y1) * 100}%`,
          ['--box-color' as string]: item.color,
        };
        const labelText =
          item.count > 1 ? `${item.speciesLabel} x${item.count}` : item.speciesLabel;

        return (
          <div
            key={item.boxId}
            role={interactive ? 'button' : undefined}
            tabIndex={interactive ? 0 : undefined}
            aria-label={interactive ? `${labelText} bounding box` : undefined}
            className={[
              'detection-box',
              interactive ? 'detection-box--interactive' : '',
              canEditBorders ? 'detection-box--resizable' : '',
              isDraggingThis ? 'detection-box--dragging' : '',
              isMatchedFocus ? 'detection-box--active' : '',
              isSelected ? 'detection-box--selected' : '',
              isDimmed ? 'detection-box--dimmed' : '',
              item.status === 'verified' ? 'detection-box--verified' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            style={style}
            onMouseEnter={
              interactive && item.annotationId && !drag
                ? () => onHoverAnnotation?.(item.annotationId)
                : undefined
            }
            onMouseLeave={interactive && !drag ? () => onHoverAnnotation?.(null) : undefined}
            onPointerDown={
              canEditBorders ? (event) => startDrag(event, item, 'move') : undefined
            }
            onPointerMove={isDraggingThis ? handleDragMove : undefined}
            onPointerUp={isDraggingThis ? finishDrag : undefined}
            onClick={
              interactive
                ? (event) => {
                    event.stopPropagation();
                    if (suppressNextClickRef.current) {
                      suppressNextClickRef.current = false;
                      return;
                    }
                    if (!item.annotationId) return;
                    onSelectAnnotation?.(
                      selectedAnnotationId === item.annotationId ? null : item.annotationId,
                    );
                  }
                : undefined
            }
            onKeyDown={
              interactive
                ? (event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      event.stopPropagation();
                      if (!item.annotationId) return;
                      onSelectAnnotation?.(
                        selectedAnnotationId === item.annotationId ? null : item.annotationId,
                      );
                    }
                  }
                : undefined
            }
          >
            {canEditBorders
              ? RESIZE_HANDLES.map((handle) => (
                  <span
                    key={handle}
                    className={`box-handle box-handle--${handle}`}
                    title="Drag to adjust border"
                    onPointerDown={(event) => startDrag(event, item, handle)}
                    onPointerMove={isDraggingThis ? handleDragMove : undefined}
                    onPointerUp={isDraggingThis ? finishDrag : undefined}
                    onClick={(event) => event.stopPropagation()}
                  />
                ))
              : null}

            {!compact ? (
              <div
                className={[
                  'detection-box__header',
                  labelInside ? 'detection-box__header--inside' : '',
                  alignRight ? 'detection-box__header--right' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onPointerDown={(event) => event.stopPropagation()}
              >
                <span className="detection-box__label">
                  {item.status === 'verified' ? (
                    <span className="detection-box__check" aria-hidden="true">
                      ✓
                    </span>
                  ) : null}
                  <span>{labelText}</span>
                </span>

                {showToolbar && item.annotationId ? (
                  <div
                    className="detection-box__actions"
                    onClick={(event) => event.stopPropagation()}
                  >
                    {item.status === 'predicted' && onVerifyAnnotation ? (
                      <button
                        type="button"
                        className="box-action-btn box-action-btn--verify"
                        disabled={isBusy}
                        title={`Verify ${item.speciesLabel}`}
                        aria-label={`Verify ${item.speciesLabel}`}
                        onClick={() => onVerifyAnnotation(item.annotationId!)}
                      >
                        <svg
                          width="12"
                          height="12"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.6"
                        >
                          <path
                            d="M20 6 9 17l-5-5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </button>
                    ) : null}

                    {onEditAnnotation ? (
                      <button
                        type="button"
                        className="box-action-btn"
                        disabled={isBusy}
                        title={`Edit ${item.speciesLabel}`}
                        aria-label={`Edit ${item.speciesLabel}`}
                        onClick={() => onEditAnnotation(item.annotationId!)}
                      >
                        <svg
                          width="11"
                          height="11"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                        >
                          <path
                            d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </button>
                    ) : null}

                    {onDismissAnnotation ? (
                      <button
                        type="button"
                        className="box-action-btn box-action-btn--danger"
                        disabled={isBusy}
                        title={`Dismiss ${item.speciesLabel}`}
                        aria-label={`Dismiss ${item.speciesLabel}`}
                        onClick={() => onDismissAnnotation(item.annotationId!)}
                      >
                        <svg
                          width="11"
                          height="11"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.5"
                        >
                          <path
                            d="M18 6 6 18M6 6l12 12"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
