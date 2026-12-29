import React from 'react';

export interface SkeletonBlockProps {
  className?: string;
}

export function SkeletonBlock({ className = '' }: SkeletonBlockProps) {
  return <div aria-hidden="true" className={`cf-skeleton rounded-[12px] ${className}`} />;
}

export function WorkspaceSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading workspace"
      className="mx-auto max-w-[1360px] space-y-6 px-4 py-6 lg:px-6"
    >
      <div className="flex items-center justify-between gap-4 border-b border-[var(--cf-border)] pb-5">
        <div className="space-y-2.5">
          <SkeletonBlock className="h-7 w-56 rounded-[10px]" />
          <SkeletonBlock className="h-4 w-96 max-w-[75vw] rounded-[8px]" />
        </div>
        <SkeletonBlock className="h-8 w-36 rounded-full" />
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <div className="cf-surface rounded-[20px] p-8 space-y-4">
            <div className="flex flex-col items-center gap-3 py-6">
              <SkeletonBlock className="h-12 w-12 rounded-[14px]" />
              <SkeletonBlock className="h-5 w-64 rounded-[8px]" />
              <SkeletonBlock className="h-3.5 w-80 max-w-full rounded-[8px]" />
              <div className="mt-2 flex gap-2">
                <SkeletonBlock className="h-9 w-28 rounded-[12px]" />
                <SkeletonBlock className="h-9 w-24 rounded-[12px]" />
                <SkeletonBlock className="h-9 w-24 rounded-[12px]" />
              </div>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <SkeletonBlock className="h-24 rounded-[14px]" />
            <SkeletonBlock className="h-24 rounded-[14px]" />
            <SkeletonBlock className="h-24 rounded-[14px]" />
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="cf-surface rounded-[20px] p-5 space-y-4">
            <SkeletonBlock className="h-5 w-32 rounded-[8px]" />
            <div className="space-y-3">
              <SkeletonBlock className="h-10 w-full rounded-[12px]" />
              <SkeletonBlock className="h-10 w-full rounded-[12px]" />
              <SkeletonBlock className="h-10 w-full rounded-[12px]" />
            </div>
            <SkeletonBlock className="h-11 w-full rounded-[12px]" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function HomeSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading CrownPrism"
      className="mx-auto max-w-[1320px] space-y-8 px-4 py-8 lg:px-6"
    >
      <div className="mx-auto max-w-2xl space-y-3 text-center">
        <SkeletonBlock className="mx-auto h-9 w-72 rounded-[12px]" />
        <SkeletonBlock className="mx-auto h-4 w-96 max-w-full rounded-[8px]" />
      </div>
      <div className="cf-surface mx-auto max-w-3xl rounded-[20px] p-8">
        <div className="flex flex-col items-center gap-3 py-4">
          <SkeletonBlock className="h-11 w-11 rounded-[14px]" />
          <SkeletonBlock className="h-5 w-60 rounded-[8px]" />
          <SkeletonBlock className="h-9 w-36 rounded-[12px]" />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 12 }, (_, i) => (
          <SkeletonBlock key={i} className="h-28 rounded-[16px]" />
        ))}
      </div>
    </div>
  );
}
