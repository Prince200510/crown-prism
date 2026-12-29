'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Binary,
  Check,
  CheckCircle2,
  Copy,
  Info,
  X
} from 'lucide-react';
import {
  formatBytes,
  runBinaryXRay,
  type BinaryXRayReport
} from '@crownprism/file-validation';
import { SkeletonBlock } from '@crownprism/ui';

export interface FileXRayPanelProps {
  file: File;
  onClose?: () => void;
}

export function FileXRayPanel({ file, onClose }: FileXRayPanelProps) {
  const [report, setReport] = useState<BinaryXRayReport | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setReport(null);
    file.arrayBuffer().then(async (buf) => {
      const res = await runBinaryXRay(new Uint8Array(buf), file.name);
      if (active) setReport(res);
    });
    return () => {
      active = false;
    };
  }, [file]);

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      void 0;
    }
  };

  if (!report) {
    return (
      <div className="cf-inset rounded-[16px] p-4 space-y-3" aria-busy="true" aria-label="Running binary inspection">
        <SkeletonBlock className="h-4 w-44 rounded-[8px]" />
        <div className="grid gap-2 sm:grid-cols-2">
          <SkeletonBlock className="h-14 rounded-[12px]" />
          <SkeletonBlock className="h-14 rounded-[12px]" />
        </div>
        <SkeletonBlock className="h-16 w-full rounded-[12px]" />
      </div>
    );
  }

  return (
    <div className="cf-inset rounded-[16px] p-4 space-y-4 text-left">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] bg-[#7C3AED]/14 text-[#7C3AED] dark:text-[#C4B5FD]">
            <Binary className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-xs font-semibold text-[var(--cf-text)]">
              Binary X-Ray · {report.filename}
            </h3>
            <p className="font-mono text-[10px] text-[var(--cf-text-muted)] cf-tabular">
              100% On-Device · {formatBytes(report.sizeBytes)} · Entropy {report.entropyBits.toFixed(2)} bits/B
            </p>
          </div>
        </div>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Binary X-Ray"
            className="rounded-lg p-1 text-[var(--cf-text-muted)] hover:bg-[var(--cf-subtle)] hover:text-[var(--cf-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {report.technicalProperties.map((prop) => (
          <div key={prop.key} className="rounded-[12px] border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-[var(--cf-text-muted)]">{prop.key}</div>
            <div className="mt-0.5 truncate font-mono text-xs font-medium text-[var(--cf-text)] cf-tabular" title={prop.value}>
              {prop.value}
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-1.5">
        {(
          [
            ['SHA-256', report.sha256],
            ['SHA-1', report.sha1]
          ] as const
        ).map(([label, hash]) => (
          <div
            key={label}
            className="flex items-center justify-between gap-2 rounded-[11px] border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5"
          >
            <div className="min-w-0 flex items-center gap-2">
              <span className="shrink-0 font-mono text-[10px] font-semibold text-[#7C3AED] dark:text-[#C4B5FD]">{label}</span>
              <code className="truncate font-mono text-[11px] text-[var(--cf-text-secondary)]">{hash}</code>
            </div>
            <button
              type="button"
              onClick={() => copyValue(label, hash)}
              aria-label={`Copy ${label} hash`}
              className="shrink-0 rounded-md p-1 text-[var(--cf-text-muted)] hover:bg-[var(--cf-subtle)] hover:text-[var(--cf-text)]"
            >
              {copiedKey === label ? <Check className="h-3.5 w-3.5 text-[#10B981]" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          </div>
        ))}
      </div>

      <div className="rounded-[12px] border border-[var(--cf-border)] bg-[var(--cf-surface)] p-3 space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--cf-text-muted)]">
            Magic Header Bytes (First 32 B)
          </span>
          <span className="font-mono text-[10px] text-[var(--cf-text-muted)]">{report.headerAscii}</span>
        </div>
        <div className="overflow-x-auto font-mono text-[11px] leading-relaxed text-[var(--cf-text-secondary)]">
          {report.headerHex}
        </div>
      </div>

      <div className="space-y-1.5">
        {report.flags.map((flag, i) => (
          <div
            key={i}
            className={`flex items-start gap-2 rounded-[11px] border px-3 py-2 text-xs ${
              flag.level === 'warning'
                ? 'border-[#F59E0B]/35 bg-[#F59E0B]/10 text-[#B45309] dark:text-[#FCD34D]'
                : flag.level === 'safe'
                  ? 'border-[#10B981]/30 bg-[#10B981]/8 text-[#047857] dark:text-[#34D399]'
                  : 'border-[#3B82F6]/30 bg-[#3B82F6]/8 text-[#1D4ED8] dark:text-[#93C5FD]'
            }`}
          >
            {flag.level === 'warning' ? (
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            ) : flag.level === 'safe' ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            ) : (
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            )}
            <div>
              <span className="font-semibold">{flag.label}:</span>{' '}
              <span className="opacity-90">{flag.detail}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
