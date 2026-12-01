import { useEffect, useRef, useState } from 'react';

import type { VideoWorkspace } from '../../types/domain';
import { downloadAnalysisExport } from './exportSummary';
import type { ExportFormat } from './exportSummary';

interface ExportMenuProps {
  workspace: VideoWorkspace;
}

export function ExportMenu({ workspace }: ExportMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const activeSightings = workspace.annotations.filter((a) => a.status !== 'false_positive');
  const verifiedSightings = activeSightings.filter((a) => a.status === 'verified');
  const exportCount = verifiedOnly ? verifiedSightings.length : activeSightings.length;
  const hasAnySightings = activeSightings.length > 0;

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    if (verifiedOnly && verifiedSightings.length === 0) {
      setVerifiedOnly(false);
    }
  }, [verifiedOnly, verifiedSightings.length]);

  const handleExport = (format: ExportFormat) => {
    downloadAnalysisExport(workspace, format, { verifiedOnly });
    setIsOpen(false);
  };

  return (
    <div ref={menuRef} className="export-menu">
      <button
        type="button"
        className="btn btn--secondary btn--sm"
        disabled={!hasAnySightings}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        title={
          hasAnySightings
            ? 'Export species sightings as CSV or JSON'
            : 'Scan or mark sightings before exporting'
        }
        onClick={() => setIsOpen((open) => !open)}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
        >
          <path d="M12 3v12m0 0-4-4m4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M4 17v1.5A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V17" strokeLinecap="round" />
        </svg>
        <span>Export</span>
      </button>

      {isOpen ? (
        <div className="export-menu__popover" role="menu" aria-label="Export analysis summary">
          <label className="export-menu__filter">
            <input
              type="checkbox"
              checked={verifiedOnly}
              disabled={verifiedSightings.length === 0}
              onChange={(event) => setVerifiedOnly(event.target.checked)}
            />
            <span>
              Verified only ({verifiedSightings.length})
            </span>
          </label>

          <button
            type="button"
            role="menuitem"
            className="export-menu__item"
            disabled={exportCount === 0}
            onClick={() => handleExport('csv')}
          >
            <span className="export-menu__item-title">Export CSV</span>
            <span className="export-menu__item-sub">Spreadsheet · {exportCount} rows</span>
          </button>

          <button
            type="button"
            role="menuitem"
            className="export-menu__item"
            disabled={exportCount === 0}
            onClick={() => handleExport('json')}
          >
            <span className="export-menu__item-title">Export JSON</span>
            <span className="export-menu__item-sub">Pipeline &amp; bboxes · {exportCount} rows</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
