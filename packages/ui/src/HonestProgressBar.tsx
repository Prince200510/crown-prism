import React from 'react';
import { Loader2 } from 'lucide-react';
import type { ProcessingProgress } from '@crownprism/shared-types';

export interface HonestProgressBarProps {
  progress: ProcessingProgress;
}

export function HonestProgressBar({ progress }: HonestProgressBarProps) {
  const hasRatio =
    progress.determinate &&
    typeof progress.current === 'number' &&
    typeof progress.total === 'number' &&
    progress.total > 0;
  const pct = hasRatio ? Math.min(100, Math.max(0, Math.round(((progress.current ?? 0) / (progress.total ?? 1)) * 100))) : null;

  return (
    <div
      className="cf-surface rounded-[16px] p-4"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center justify-between gap-3 text-sm">
        <div className="flex items-center gap-2 font-medium text-[var(--cf-text)]">
          <Loader2 className="h-4 w-4 animate-spin text-[#7C3AED]" />
          <span>{progress.stage}</span>
        </div>
        {hasRatio ? (
          <span className="font-mono text-xs text-[var(--cf-text-secondary)] cf-tabular">
            {progress.current}/{progress.total} ({pct}%)
          </span>
        ) : (
          <span className="font-mono text-xs text-[var(--cf-text-muted)]">Working</span>
        )}
      </div>
      {progress.detail ? (
        <p className="mt-1.5 text-xs text-[var(--cf-text-secondary)]">{progress.detail}</p>
      ) : null}
      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[var(--cf-subtle)]">
        {hasRatio ? (
          <div
            className="h-full rounded-full bg-[#7C3AED] transition-all duration-150"
            style={{ width: `${pct}%` }}
          />
        ) : (
          <div className="h-full w-1/3 animate-pulse rounded-full bg-[#7C3AED]" />
        )}
      </div>
    </div>
  );
}
