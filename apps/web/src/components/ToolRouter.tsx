'use client';

import React, { Suspense, lazy, useEffect, useState } from 'react';
import type { ToolDefinition } from '@crownprism/shared-types';
import { WorkspaceSkeleton } from '@crownprism/ui';

const UniversalToolWorkspace = lazy(() => import('./workspaces/UniversalToolWorkspace'));
const PdfOrganizerWorkspace = lazy(() => import('./workspaces/PdfOrganizerWorkspace'));
const PdfEditorWorkspace = lazy(() => import('./workspaces/PdfEditorWorkspace'));
const SignAndFormsWorkspace = lazy(() => import('./workspaces/SignAndFormsWorkspace'));
const CrownDocsWorkspace = lazy(() => import('./workspaces/CrownDocsWorkspace'));
const CrownSheetsWorkspace = lazy(() => import('./workspaces/CrownSheetsWorkspace'));
const CrownSlidesWorkspace = lazy(() => import('./workspaces/CrownSlidesWorkspace'));
const ImageResizerWorkspace = lazy(() => import('./workspaces/ImageResizerWorkspace'));
const TargetCompressorWorkspace = lazy(() => import('./workspaces/TargetCompressorWorkspace'));
const ImageEditorWorkspace = lazy(() => import('./workspaces/ImageEditorWorkspace'));
const OcrWorkspace = lazy(() => import('./workspaces/OcrWorkspace'));
const ScanWorkspace = lazy(() => import('./workspaces/ScanWorkspace'));
const ApplicationKitWorkspace = lazy(() => import('./workspaces/ApplicationKitWorkspace'));
const CrownFlowWorkspace = lazy(() => import('./workspaces/CrownFlowWorkspace'));

function renderWorkspace(tool: ToolDefinition) {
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

export function ToolRouter({ tool }: { tool: ToolDefinition }) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return <WorkspaceSkeleton />;
  }

  return <Suspense fallback={<WorkspaceSkeleton />}>{renderWorkspace(tool)}</Suspense>;
}

export default ToolRouter;
