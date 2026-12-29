'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import type { ToolDefinition } from '@crownprism/shared-types';
import { WorkspaceSkeleton } from '@crownprism/ui';

const loading = () => <WorkspaceSkeleton />;

const UniversalToolWorkspace = dynamic(
  () => import('@/components/workspaces/UniversalToolWorkspace').then((m) => m.UniversalToolWorkspace),
  { ssr: false, loading }
);
const PdfOrganizerWorkspace = dynamic(
  () => import('@/components/workspaces/PdfOrganizerWorkspace').then((m) => m.PdfOrganizerWorkspace),
  { ssr: false, loading }
);
const PdfEditorWorkspace = dynamic(
  () => import('@/components/workspaces/PdfEditorWorkspace').then((m) => m.PdfEditorWorkspace),
  { ssr: false, loading }
);
const SignAndFormsWorkspace = dynamic(
  () => import('@/components/workspaces/SignAndFormsWorkspace').then((m) => m.SignAndFormsWorkspace),
  { ssr: false, loading }
);
const CrownDocsWorkspace = dynamic(
  () => import('@/components/workspaces/CrownDocsWorkspace').then((m) => m.CrownDocsWorkspace),
  { ssr: false, loading }
);
const CrownSheetsWorkspace = dynamic(
  () => import('@/components/workspaces/CrownSheetsWorkspace').then((m) => m.CrownSheetsWorkspace),
  { ssr: false, loading }
);
const CrownSlidesWorkspace = dynamic(
  () => import('@/components/workspaces/CrownSlidesWorkspace').then((m) => m.CrownSlidesWorkspace),
  { ssr: false, loading }
);
const ImageResizerWorkspace = dynamic(
  () => import('@/components/workspaces/ImageResizerWorkspace').then((m) => m.ImageResizerWorkspace),
  { ssr: false, loading }
);
const TargetCompressorWorkspace = dynamic(
  () => import('@/components/workspaces/TargetCompressorWorkspace').then((m) => m.TargetCompressorWorkspace),
  { ssr: false, loading }
);
const ImageEditorWorkspace = dynamic(
  () => import('@/components/workspaces/ImageEditorWorkspace').then((m) => m.ImageEditorWorkspace),
  { ssr: false, loading }
);
const OcrWorkspace = dynamic(
  () => import('@/components/workspaces/OcrWorkspace').then((m) => m.OcrWorkspace),
  { ssr: false, loading }
);
const ScanWorkspace = dynamic(
  () => import('@/components/workspaces/ScanWorkspace').then((m) => m.ScanWorkspace),
  { ssr: false, loading }
);
const ApplicationKitWorkspace = dynamic(
  () => import('@/components/workspaces/ApplicationKitWorkspace').then((m) => m.ApplicationKitWorkspace),
  { ssr: false, loading }
);
const CrownFlowWorkspace = dynamic(
  () => import('@/components/workspaces/CrownFlowWorkspace').then((m) => m.CrownFlowWorkspace),
  { ssr: false, loading }
);

export function ToolRouter({ tool }: { tool: ToolDefinition }) {
  if (tool.id === 'merge-pdf' || tool.id === 'split-pdf' || tool.id === 'organize-pdf') {
    return <PdfOrganizerWorkspace tool={tool} />;
  }
  if (tool.id === 'edit-pdf') {
    return <PdfEditorWorkspace tool={tool} />;
  }
  if (tool.id === 'sign-pdf') {
    return <SignAndFormsWorkspace tool={tool} />;
  }
  if (tool.id === 'create-document' || tool.id === 'edit-document') {
    return <CrownDocsWorkspace tool={tool} />;
  }
  if (tool.id === 'crown-sheets') {
    return <CrownSheetsWorkspace tool={tool} />;
  }
  if (tool.id === 'crown-slides') {
    return <CrownSlidesWorkspace tool={tool} />;
  }
  if (tool.id === 'resize-image' || tool.id === 'crop-image') {
    return <ImageResizerWorkspace tool={tool} />;
  }
  if (tool.id === 'compress-image' || tool.id === 'compress-pdf') {
    return <TargetCompressorWorkspace tool={tool} />;
  }
  if (tool.id === 'edit-image') {
    return <ImageEditorWorkspace tool={tool} />;
  }
  if (tool.id === 'ocr') {
    return <OcrWorkspace tool={tool} />;
  }
  if (tool.id === 'scan-document') {
    return <ScanWorkspace tool={tool} />;
  }
  if (tool.id === 'application-kit') {
    return <ApplicationKitWorkspace tool={tool} />;
  }
  if (tool.id === 'workflows') {
    return <CrownFlowWorkspace tool={tool} />;
  }
  return <UniversalToolWorkspace tool={tool} />;
}
