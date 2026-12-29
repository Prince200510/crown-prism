import React from 'react';
import type { FileFormat } from '@crownprism/shared-types';

const FORMAT_BADGE_COLORS: Record<string, string> = {
  pdf: '#EF4444',
  docx: '#2563EB',
  doc: '#2563EB',
  odt: '#2563EB',
  rtf: '#2563EB',
  xlsx: '#16A34A',
  xls: '#16A34A',
  ods: '#16A34A',
  csv: '#16A34A',
  pptx: '#F97316',
  ppt: '#F97316',
  odp: '#F97316',
  jpg: '#8B5CF6',
  jpeg: '#8B5CF6',
  png: '#8B5CF6',
  webp: '#8B5CF6',
  avif: '#8B5CF6',
  heic: '#8B5CF6',
  svg: '#8B5CF6',
  gif: '#8B5CF6',
  tiff: '#8B5CF6',
  bmp: '#8B5CF6',
  ico: '#8B5CF6',
  psd: '#8B5CF6',
  zip: '#0D9488'
};

export interface FileTypeIconProps {
  format: FileFormat;
  size?: number;
}

export function FileTypeIcon({ format, size = 38 }: FileTypeIconProps) {
  const color = FORMAT_BADGE_COLORS[format] ?? '#635E75';
  const label = format === 'unknown' ? '?' : format.slice(0, 4).toUpperCase();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M9 4.5C9 3.67157 9.67157 3 10.5 3H24.5L32 10.5V35.5C32 36.3284 31.3284 37 30.5 37H10.5C9.67157 37 9 36.3284 9 35.5V4.5Z"
        fill="var(--cf-surface)"
        stroke="var(--cf-border-strong)"
        strokeWidth="1.5"
      />
      <path d="M24 3V10.5H31.5" stroke="var(--cf-border-strong)" strokeWidth="1.5" />
      <rect x="6" y="21" width="28" height="12" rx="4" fill={color} />
      <text
        x="20"
        y="29.5"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="8.5"
        fontWeight="700"
        fontFamily="JetBrains Mono, ui-monospace, monospace"
      >
        {label}
      </text>
    </svg>
  );
}
