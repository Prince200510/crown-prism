'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, ClipboardPaste, FolderOpen, Upload, X } from 'lucide-react';
import { getDictionary } from '@crownprism/design-system';
import { inspectBrowserFile } from '@crownprism/file-validation';
import type { Locale } from '@crownprism/shared-types';
import { SkeletonBlock } from '@crownprism/ui';
import type { WorkspaceFileEntry } from '@/lib/store';

export interface UniversalDropzoneProps {
  locale: Locale;
  accept?: string;
  multiple?: boolean;
  compact?: boolean;
  onFilesInspected: (entries: WorkspaceFileEntry[]) => void;
}

export function UniversalDropzone({
  locale,
  accept,
  multiple = true,
  compact = false,
  onFilesInspected
}: UniversalDropzoneProps) {
  const dict = getDictionary(locale);
  const [dragging, setDragging] = useState(false);
  const [inspecting, setInspecting] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const ingestFiles = useCallback(
    async (fileList: File[]) => {
      if (fileList.length === 0) return;
      setInspecting(true);
      try {
        const entries: WorkspaceFileEntry[] = [];
        for (const file of fileList) {
          const inspected = await inspectBrowserFile(file);
          entries.push({ inspected, file });
        }
        onFilesInspected(entries);
      } finally {
        setInspecting(false);
      }
    },
    [onFilesInspected]
  );

  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      const items = e.clipboardData?.items;
      if (!items) return;
      const files: File[] = [];
      for (const item of Array.from(items)) {
        if (item.kind === 'file') {
          const f = item.getAsFile();
          if (f) files.push(f);
        } else if (item.kind === 'string' && item.type === 'text/plain') {
          const text = await new Promise<string>((resolve) => item.getAsString(resolve));
          if (text.trim().length > 0) {
            files.push(new File([text], 'clipboard-note.txt', { type: 'text/plain' }));
          }
        }
      }
      if (files.length > 0) {
        await ingestFiles(files);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [ingestFiles]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  }, []);

  const startCamera = async () => {
    setCameraError(null);
    setCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' }
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      setCameraError('Camera access was unavailable or denied on this device.');
    }
  };

  const captureCameraFrame = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    if (blob) {
      const file = new File([blob], `camera-capture-${Date.now()}.jpg`, { type: 'image/jpeg' });
      await ingestFiles([file]);
    }
    stopCamera();
  };

  const handleClipboardButton = async () => {
    try {
      if (navigator.clipboard && 'read' in navigator.clipboard) {
        const clipItems = await navigator.clipboard.read();
        const files: File[] = [];
        for (const item of clipItems) {
          const imgType = item.types.find((t) => t.startsWith('image/'));
          if (imgType) {
            const blob = await item.getType(imgType);
            const ext = imgType.split('/')[1] || 'png';
            files.push(new File([blob], `clipboard-image-${Date.now()}.${ext}`, { type: imgType }));
          } else if (item.types.includes('text/plain')) {
            const blob = await item.getType('text/plain');
            files.push(new File([blob], `clipboard-text-${Date.now()}.txt`, { type: 'text/plain' }));
          }
        }
        if (files.length > 0) {
          await ingestFiles(files);
          return;
        }
      }
      if (navigator.clipboard && 'readText' in navigator.clipboard) {
        const txt = await navigator.clipboard.readText();
        if (txt.trim()) {
          await ingestFiles([new File([txt], `clipboard-text-${Date.now()}.txt`, { type: 'text/plain' })]);
        }
      }
    } catch {
      void 0;
    }
  };

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={async (e) => {
          e.preventDefault();
          setDragging(false);
          const dropped = Array.from(e.dataTransfer.files);
          await ingestFiles(multiple ? dropped : dropped.slice(0, 1));
        }}
        className={`cf-surface relative border-2 border-dashed transition ${
          dragging
            ? 'border-[#7C3AED] bg-[#7C3AED]/10 ring-4 ring-[#7C3AED]/15'
            : 'border-[var(--cf-border-strong)] hover:border-[#7C3AED]/55'
        } ${compact ? 'rounded-[16px] px-4 py-3' : 'rounded-[22px] p-7 sm:p-8'}`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple={multiple}
          accept={accept}
          className="hidden"
          onChange={async (e) => {
            const selected = Array.from(e.target.files ?? []);
            e.target.value = '';
            await ingestFiles(selected);
          }}
        />
        <input
          ref={folderInputRef}
          type="file"
          multiple
          {...({ webkitdirectory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
          className="hidden"
          onChange={async (e) => {
            const selected = Array.from(e.target.files ?? []);
            e.target.value = '';
            await ingestFiles(selected);
          }}
        />

        {inspecting ? (
          <div className={`flex items-center justify-center gap-3 ${compact ? 'py-1' : 'flex-col py-3'}`} aria-busy="true" aria-label="Inspecting files">
            <SkeletonBlock className={`${compact ? 'h-8 w-8 rounded-[10px]' : 'h-11 w-11 rounded-[14px]'}`} />
            <SkeletonBlock className="h-4 w-52 rounded-[8px]" />
            {!compact ? <SkeletonBlock className="h-3 w-72 max-w-full rounded-[8px]" /> : null}
          </div>
        ) : compact ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border border-[#7C3AED]/20 bg-[#7C3AED]/10 text-[#7C3AED] dark:text-[#A78BFA]">
                <Upload className="h-4 w-4" />
              </div>
              <div className="min-w-0 text-left">
                <p className="truncate text-xs font-semibold text-[var(--cf-text)]">{dict.dropzoneTitle}</p>
                <p className="truncate text-[11px] text-[var(--cf-text-muted)]">Drop more files, paste from clipboard, or pick below</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="cf-btn-primary cf-focus-ring inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs"
              >
                <Upload className="h-3.5 w-3.5" />
                {dict.dropzoneBrowseFiles}
              </button>

              {multiple ? (
                <button
                  type="button"
                  onClick={() => folderInputRef.current?.click()}
                  className="cf-focus-ring inline-flex items-center gap-1 rounded-[10px] px-2.5 py-1.5 text-xs font-medium text-[var(--cf-text-secondary)] transition hover:bg-[var(--cf-subtle)] hover:text-[var(--cf-text)]"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{dict.dropzoneBrowseFolder}</span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={handleClipboardButton}
                className="cf-focus-ring inline-flex items-center gap-1 rounded-[10px] px-2.5 py-1.5 text-xs font-medium text-[var(--cf-text-secondary)] transition hover:bg-[var(--cf-subtle)] hover:text-[var(--cf-text)]"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{dict.dropzonePasteClipboard}</span>
              </button>

              <button
                type="button"
                onClick={startCamera}
                className="cf-focus-ring inline-flex items-center gap-1 rounded-[10px] px-2.5 py-1.5 text-xs font-medium text-[var(--cf-text-secondary)] transition hover:bg-[var(--cf-subtle)] hover:text-[var(--cf-text)]"
              >
                <Camera className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{dict.dropzoneCamera}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-[15px] border border-[#7C3AED]/25 bg-[#7C3AED]/10 text-[#7C3AED] shadow-sm dark:text-[#A78BFA]">
              <Upload className="h-5 w-5" />
            </div>
            <p className="mt-3 text-[15px] font-semibold text-[var(--cf-text)]">
              {dict.dropzoneTitle}
            </p>
            <p className="mt-1 max-w-lg text-xs text-[var(--cf-text-secondary)]">
              {dict.dropzoneSubtitle}
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="cf-btn-primary cf-focus-ring inline-flex items-center gap-2 px-5 py-2 text-xs sm:text-sm"
              >
                <Upload className="h-4 w-4" />
                {dict.dropzoneBrowseFiles}
              </button>

              {multiple ? (
                <button
                  type="button"
                  onClick={() => folderInputRef.current?.click()}
                  className="cf-focus-ring inline-flex items-center gap-1.5 rounded-[10px] px-2.5 py-2 text-xs font-medium text-[var(--cf-text-secondary)] transition hover:bg-[var(--cf-subtle)] hover:text-[var(--cf-text)]"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  {dict.dropzoneBrowseFolder}
                </button>
              ) : null}

              <button
                type="button"
                onClick={handleClipboardButton}
                className="cf-focus-ring inline-flex items-center gap-1.5 rounded-[10px] px-2.5 py-2 text-xs font-medium text-[var(--cf-text-secondary)] transition hover:bg-[var(--cf-subtle)] hover:text-[var(--cf-text)]"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                {dict.dropzonePasteClipboard}
              </button>

              <button
                type="button"
                onClick={startCamera}
                className="cf-focus-ring inline-flex items-center gap-1.5 rounded-[10px] px-2.5 py-2 text-xs font-medium text-[var(--cf-text-secondary)] transition hover:bg-[var(--cf-subtle)] hover:text-[var(--cf-text)]"
              >
                <Camera className="h-3.5 w-3.5" />
                {dict.dropzoneCamera}
              </button>
            </div>
          </div>
        )}
      </div>

      {cameraOpen ? (
        <div className="rounded-[16px] border border-[var(--cf-border-strong)] bg-[var(--cf-surface)] p-4">
          <div className="flex items-center justify-between pb-3">
            <span className="text-sm font-semibold">Camera Capture</span>
            <button type="button" onClick={stopCamera} className="rounded-lg p-1 hover:bg-[var(--cf-subtle)]">
              <X className="h-4 w-4" />
            </button>
          </div>
          {cameraError ? (
            <p className="text-xs text-[#EF4444]">{cameraError}</p>
          ) : (
            <div className="space-y-3">
              <video ref={videoRef} autoPlay playsInline muted className="max-h-72 w-full rounded-[12px] bg-black object-contain" />
              <button type="button" onClick={captureCameraFrame} className="cf-btn-primary px-4 py-2 text-xs">
                Capture Photo
              </button>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
