import React from 'react';
import { HardDrive, ShieldCheck } from 'lucide-react';
import type { Locale, ProcessingLocation } from '@crownprism/shared-types';
import { getDictionary } from '@crownprism/design-system';

export interface ProcessingLocationBadgeProps {
  location: ProcessingLocation;
  locale?: Locale;
  compact?: boolean;
}

export function ProcessingLocationBadge({
  location,
  locale = 'en',
  compact = false
}: ProcessingLocationBadgeProps) {
  const dict = getDictionary(locale);
  const isBrowser = location === 'browser';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium backdrop-blur-md ${
        isBrowser
          ? 'border-[#10B981]/30 bg-[#10B981]/10 text-[#059669] dark:text-[#34D399]'
          : 'border-[#3B82F6]/30 bg-[#3B82F6]/10 text-[#2563EB] dark:text-[#60A5FA]'
      }`}
    >
      {isBrowser ? <HardDrive className="h-3.5 w-3.5 shrink-0" /> : <ShieldCheck className="h-3.5 w-3.5 shrink-0" />}
      <span>{compact ? (isBrowser ? 'Device' : 'Temp Server') : isBrowser ? dict.processedOnDevice : dict.serverProcessingRequired}</span>
    </span>
  );
}
