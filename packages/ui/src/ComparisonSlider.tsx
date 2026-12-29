'use client';

import React, { useRef, useState } from 'react';
import { MoveHorizontal } from 'lucide-react';

export interface ComparisonSliderProps {
  beforeUrl: string;
  afterUrl: string;
  beforeLabel?: string;
  afterLabel?: string;
  beforeMeta?: string;
  afterMeta?: string;
}

export function ComparisonSlider({
  beforeUrl,
  afterUrl,
  beforeLabel = 'Original',
  afterLabel = 'Processed',
  beforeMeta,
  afterMeta
}: ComparisonSliderProps) {
  const [position, setPosition] = useState(50);
  const stageRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  const updateFromClientX = (clientX: number) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    setPosition(Math.round(pct));
  };

  return (
    <div className="space-y-2.5">
      <div
        ref={stageRef}
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          updateFromClientX(e.clientX);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        className="cf-inset cf-stage-grid relative aspect-[16/10] w-full cursor-ew-resize overflow-hidden rounded-[16px] select-none touch-none"
      >
        <img
          src={afterUrl}
          alt={afterLabel}
          draggable={false}
          className="h-full w-full object-contain"
        />
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        >
          <img
            src={beforeUrl}
            alt={beforeLabel}
            draggable={false}
            className="h-full w-full object-contain"
          />
        </div>
        <div
          className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-[#7C3AED] shadow-[0_0_12px_rgba(124,58,237,0.75)]"
          style={{ left: `${position}%` }}
        >
          <span className="absolute top-1/2 left-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/60 bg-[#7C3AED] text-white shadow-lg">
            <MoveHorizontal className="h-4 w-4" />
          </span>
        </div>
        <div className="pointer-events-none absolute top-3 left-3 rounded-full border border-white/15 bg-[#0C0A14]/80 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-md">
          {beforeLabel}{beforeMeta ? ` · ${beforeMeta}` : ''}
        </div>
        <div className="pointer-events-none absolute top-3 right-3 rounded-full border border-[#C4B5FD]/35 bg-[#5B21B6]/90 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-md">
          {afterLabel}{afterMeta ? ` · ${afterMeta}` : ''}
        </div>
      </div>
      <div className="flex items-center gap-3">
        <span className="text-xs text-[var(--cf-text-secondary)]">{beforeLabel}</span>
        <input
          type="range"
          min={0}
          max={100}
          value={position}
          onChange={(e) => setPosition(Number(e.target.value))}
          aria-label="Before and after comparison position"
          className="h-2 flex-1 accent-[#7C3AED]"
        />
        <span className="text-xs text-[var(--cf-text-secondary)]">{afterLabel}</span>
      </div>
    </div>
  );
}
