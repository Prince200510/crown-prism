import React from 'react';
import {
  ArrowRightLeft,
  Crop,
  Eraser,
  EyeOff,
  FileCheck2,
  FileCode2,
  FileImage,
  FileOutput,
  FilePenLine,
  FilePlus2,
  FileSearch,
  FileSpreadsheet,
  FileStack,
  FileText,
  FileType2,
  Files,
  Film,
  GitCompareArrows,
  Image,
  Images,
  LayoutGrid,
  Lock,
  LockOpen,
  Maximize2,
  Minimize2,
  PackageOpen,
  PenTool,
  Presentation,
  RefreshCw,
  ScanLine,
  ScanText,
  Scissors,
  ShieldCheck,
  Shrink,
  SlidersHorizontal,
  Sparkles,
  Table2,
  UserX,
  Workflow,
  Wrench,
  type LucideIcon
} from 'lucide-react';
import { CATEGORY_COLORS } from '@crownprism/design-system';
import type { ToolCategory } from '@crownprism/shared-types';

const CATEGORY_ICON_MAP: Record<ToolCategory, LucideIcon> = {
  pdf: FileText,
  word: FileType2,
  excel: FileSpreadsheet,
  powerpoint: Presentation,
  images: Image,
  privacy: ShieldCheck,
  compression: Minimize2
};

const TOOL_ICON_MAP: Record<string, LucideIcon> = {
  'merge-pdf': FileStack,
  'split-pdf': Scissors,
  'organize-pdf': LayoutGrid,
  'compress-pdf': Minimize2,
  'edit-pdf': FilePenLine,
  'redact-pdf': EyeOff,
  'pdf-to-word': FileType2,
  'word-to-pdf': FileOutput,
  'pdf-to-excel': FileSpreadsheet,
  'pdf-to-powerpoint': Presentation,
  'office-to-pdf': Files,
  'pdf-to-jpg': Images,
  'jpg-to-pdf': FileImage,
  'pdf-to-text': FileCode2,
  'pdf-extract': PackageOpen,
  'pdf-to-pdfa': Wrench,
  'protect-pdf': Lock,
  'unlock-pdf': LockOpen,
  'pdf-metadata': FileSearch,
  'compare-pdf': GitCompareArrows,
  'sign-pdf': PenTool,
  'create-document': FilePlus2,
  'edit-document': FilePenLine,
  'crown-sheets': Table2,
  'crown-slides': Presentation,
  'convert-image': RefreshCw,
  'png-to-jpg': ArrowRightLeft,
  'jpg-to-png': ArrowRightLeft,
  'webp-to-jpg': ArrowRightLeft,
  'resize-image': Maximize2,
  'crop-image': Crop,
  'compress-image': Shrink,
  'edit-image': SlidersHorizontal,
  'remove-background': Eraser,
  'upscale-image': Sparkles,
  'face-blur': UserX,
  'gif-studio': Film,
  ocr: ScanText,
  'scan-document': ScanLine,
  'application-kit': FileCheck2,
  workflows: Workflow
};

export interface CategoryIconProps {
  category: ToolCategory;
  size?: number;
  active?: boolean;
  className?: string;
}

export function CategoryIcon({ category, size = 14, active = false, className = '' }: CategoryIconProps) {
  const Icon = CATEGORY_ICON_MAP[category] ?? FileText;
  const color = active ? '#FFFFFF' : CATEGORY_COLORS[category];
  return <Icon size={size} strokeWidth={2} style={{ color }} className={`shrink-0 ${className}`} aria-hidden="true" />;
}

export interface ToolIconProps {
  toolId: string;
  category: ToolCategory;
  variant?: 'badge' | 'inline';
  size?: 'sm' | 'md';
}

export function ToolIcon({ toolId, category, variant = 'badge', size = 'md' }: ToolIconProps) {
  const Icon = TOOL_ICON_MAP[toolId] ?? CATEGORY_ICON_MAP[category] ?? FileText;
  const color = CATEGORY_COLORS[category];

  if (variant === 'inline') {
    const px = size === 'sm' ? 14 : 16;
    return <Icon size={px} strokeWidth={2} style={{ color }} className="shrink-0" aria-hidden="true" />;
  }

  const boxClass = size === 'sm' ? 'h-8 w-8 rounded-[10px]' : 'h-9 w-9 rounded-[11px]';
  const iconPx = size === 'sm' ? 16 : 18;

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center border ${boxClass}`}
      style={{
        backgroundColor: `${color}16`,
        borderColor: `${color}30`,
        color
      }}
      aria-hidden="true"
    >
      <Icon size={iconPx} strokeWidth={1.9} />
    </span>
  );
}
