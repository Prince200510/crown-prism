import {
  compressImageToTargetInBrowser,
  convertImageInBrowser,
  imagesToPdfInBrowser,
  mergePdfsInBrowser,
  organizePdfInBrowser,
  pdfToImagesInBrowser,
  removeBackgroundLocalInBrowser,
  resizeImageInBrowser,
  splitPdfInBrowser
} from '@crownprism/browser-processing';
import { detectFileFormatFromBytes } from '@crownprism/file-validation';
import {
  WorkflowDefinitionSchema,
  type FileFormat,
  type ProcessingProgress,
  type WorkflowDefinition,
  type WorkflowStep
} from '@crownprism/shared-types';
import { areToolsWorkflowCompatible, getToolById } from '@crownprism/tool-registry';

export interface WorkflowPayloadFile {
  name: string;
  bytes: Uint8Array;
  format: FileFormat;
}

export interface WorkflowStepResult {
  stepId: string;
  toolId: string;
  status: 'completed' | 'failed' | 'cancelled';
  outputs: WorkflowPayloadFile[];
  error?: string;
  durationMs: number;
}

export const WORKFLOW_TEMPLATES: WorkflowDefinition[] = [
  {
    id: 'passport-photo-50kb',
    name: 'Portrait Photo -> White BG -> 200x230 JPG under 50 KB',
    description: 'Removes background to pure white, resizes to exact 200x230 portrait ratio, converts to JPG, and compresses under 50 KB.',
    version: 1,
    steps: [
      {
        id: 'step-bg',
        toolId: 'remove-background',
        label: 'Remove Background to White',
        config: { mode: 'backdrop', replacementBg: '#FFFFFF' }
      },
      {
        id: 'step-resize',
        toolId: 'resize-image',
        label: 'Resize to 200 x 230',
        config: { width: 200, height: 230, fit: 'cover', outputFormat: 'jpg' }
      },
      {
        id: 'step-compress',
        toolId: 'compress-image',
        label: 'Compress under 50 KB',
        config: { targetSizeKb: 50, format: 'jpg', allowResize: false }
      }
    ]
  },
  {
    id: 'images-to-merged-pdf',
    name: 'Multiple Images -> Single A4 PDF',
    description: 'Converts photos or scanned pages into a clean A4 PDF and reverses or organizes pages.',
    version: 1,
    steps: [
      {
        id: 'step-img2pdf',
        toolId: 'jpg-to-pdf',
        label: 'Images to A4 PDF',
        config: { paperSize: 'a4', orientation: 'auto', marginPt: 20 }
      },
      {
        id: 'step-org',
        toolId: 'organize-pdf',
        label: 'Add Clean Margins',
        config: { layoutMode: 'standard', marginPt: 8 }
      }
    ]
  },
  {
    id: 'web-image-optimizer',
    name: 'Batch Images -> 1200px WebP under 150 KB',
    description: 'Resizes large photos to 1200px width, converts to WebP, and compresses under 150 KB locally.',
    version: 1,
    steps: [
      {
        id: 'step-resize',
        toolId: 'resize-image',
        label: 'Resize max 1200px',
        config: { width: 1200, height: 1200, fit: 'contain', preventEnlargement: true, outputFormat: 'webp' }
      },
      {
        id: 'step-compress',
        toolId: 'compress-image',
        label: 'Compress WebP under 150 KB',
        config: { targetSizeKb: 150, format: 'webp', allowResize: true }
      }
    ]
  },
  {
    id: 'pdf-bundle-split',
    name: 'Merge PDFs -> Extract First Pages',
    description: 'Combines multiple PDFs in order and splits out selected range.',
    version: 1,
    steps: [
      {
        id: 'step-merge',
        toolId: 'merge-pdf',
        label: 'Merge PDFs',
        config: { paperSize: 'original' }
      },
      {
        id: 'step-split',
        toolId: 'split-pdf',
        label: 'Extract Pages 1-2',
        config: { mode: 'ranges', expression: '1-2' }
      }
    ]
  }
];

export function validateWorkflowChain(
  workflow: WorkflowDefinition,
  localOnlyMode = false
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const parsed = WorkflowDefinitionSchema.safeParse(workflow);
  if (!parsed.success) {
    errors.push(parsed.error.issues.map((i) => i.message).join('; '));
    return { valid: false, errors };
  }

  for (let i = 0; i < workflow.steps.length; i++) {
    const step = workflow.steps[i];
    if (!step) continue;
    const tool = getToolById(step.toolId);
    if (!tool) {
      errors.push(`Step ${i + 1}: Unknown tool "${step.toolId}".`);
      continue;
    }
    if (localOnlyMode && !tool.browserCapable) {
      errors.push(`Step ${i + 1} (${tool.title.en}): Requires server processing and is blocked in Local-Only Mode.`);
    }
    if (i > 0) {
      const prev = workflow.steps[i - 1];
      if (prev && !areToolsWorkflowCompatible(prev.toolId, step.toolId)) {
        errors.push(`Step ${i} (${prev.toolId}) output format is incompatible with Step ${i + 1} (${step.toolId}).`);
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

export function exportWorkflowJson(workflow: WorkflowDefinition): string {
  const sanitized: WorkflowDefinition = {
    id: workflow.id,
    name: workflow.name,
    description: workflow.description,
    version: 1,
    steps: workflow.steps.map((s) => {
      const safeConfig: Record<string, string | number | boolean> = {};
      for (const [k, v] of Object.entries(s.config)) {
        if (k.toLowerCase().includes('password') || k.toLowerCase().includes('secret') || k.toLowerCase().includes('token')) {
          continue;
        }
        safeConfig[k] = v;
      }
      return { id: s.id, toolId: s.toolId, label: s.label, config: safeConfig };
    }),
    createdAt: workflow.createdAt ?? new Date().toISOString()
  };
  return JSON.stringify(sanitized, null, 2);
}

export function importWorkflowJson(rawJson: string): WorkflowDefinition {
  const parsedJson = JSON.parse(rawJson) as unknown;
  const validated = WorkflowDefinitionSchema.parse(parsedJson);
  for (const step of validated.steps) {
    for (const key of Object.keys(step.config)) {
      if (key.toLowerCase().includes('password') || key.toLowerCase().includes('token')) {
        delete step.config[key];
      }
    }
  }
  return validated;
}

async function executeSingleStepInBrowser(
  step: WorkflowStep,
  inputs: WorkflowPayloadFile[],
  onProgress?: (p: ProcessingProgress) => void
): Promise<WorkflowPayloadFile[]> {
  const cfg = step.config;
  if (step.toolId === 'merge-pdf') {
    const res = await mergePdfsInBrowser(
      inputs.map((i) => ({ name: i.name, bytes: i.bytes })),
      { paperSize: (cfg.paperSize as 'original' | 'a4' | 'letter' | 'legal' | 'a3' | 'a5') ?? 'original', onProgress }
    );
    return [{ name: res.filename, bytes: res.bytes, format: 'pdf' }];
  }

  if (step.toolId === 'jpg-to-pdf') {
    const res = await imagesToPdfInBrowser(
      inputs.map((i) => ({ name: i.name, bytes: i.bytes })),
      {
        paperSize: (cfg.paperSize as 'fit' | 'a4' | 'letter' | 'legal') ?? 'a4',
        orientation: (cfg.orientation as 'auto' | 'portrait' | 'landscape') ?? 'auto',
        marginPt: Number(cfg.marginPt ?? 24),
        onProgress
      }
    );
    return [{ name: res.filename, bytes: res.bytes, format: 'pdf' }];
  }

  const outputs: WorkflowPayloadFile[] = [];
  for (let i = 0; i < inputs.length; i++) {
    const file = inputs[i];
    if (!file) continue;
    if (step.toolId === 'split-pdf') {
      const res = await splitPdfInBrowser(file.bytes, file.name, {
        mode: (cfg.mode as 'ranges' | 'every_n' | 'each_page' | 'odd' | 'even' | 'max_size') ?? 'ranges',
        expression: String(cfg.expression ?? '1'),
        everyN: Number(cfg.everyN ?? 1),
        maxSizeKb: Number(cfg.maxSizeKb ?? 500),
        onProgress
      });
      outputs.push({ name: res.filename, bytes: res.bytes, format: detectFileFormatFromBytes(res.bytes, res.filename) });
    } else if (step.toolId === 'organize-pdf') {
      const res = await organizePdfInBrowser([{ name: file.name, bytes: file.bytes }], {
        layoutMode: (cfg.layoutMode as 'standard' | 'reverse' | 'nup_2' | 'nup_4' | 'booklet' | 'interleave') ?? 'standard',
        marginPt: Number(cfg.marginPt ?? 0),
        cropInsetPt: Number(cfg.cropInsetPt ?? 0),
        onProgress
      });
      outputs.push({ name: res.filename, bytes: res.bytes, format: 'pdf' });
    } else if (step.toolId === 'pdf-to-jpg') {
      const res = await pdfToImagesInBrowser(file.bytes, file.name, {
        format: (cfg.format as 'jpg' | 'png' | 'webp') ?? 'jpg',
        dpi: Number(cfg.dpi ?? 150),
        quality: Number(cfg.quality ?? 88),
        pagesExpression: String(cfg.pages ?? ''),
        onProgress
      });
      outputs.push({ name: res.filename, bytes: res.bytes, format: detectFileFormatFromBytes(res.bytes, res.filename) });
    } else if (step.toolId === 'convert-image' || step.toolId === 'png-to-jpg' || step.toolId === 'jpg-to-png' || step.toolId === 'webp-to-jpg') {
      const targetFormat =
        step.toolId === 'png-to-jpg' || step.toolId === 'webp-to-jpg'
          ? 'jpg'
          : step.toolId === 'jpg-to-png'
            ? 'png'
            : ((cfg.targetFormat as 'jpg' | 'png' | 'webp' | 'bmp' | 'ico') ?? 'jpg');
      const res = await convertImageInBrowser(file.bytes, file.name, {
        targetFormat,
        quality: Number(cfg.quality ?? 90),
        backgroundColor: String(cfg.backgroundColor ?? '#FFFFFF'),
        index: i + 1
      });
      outputs.push({ name: res.filename, bytes: res.bytes, format: res.format });
    } else if (step.toolId === 'resize-image') {
      const res = await resizeImageInBrowser(file.bytes, file.name, {
        width: Number(cfg.width ?? 1200),
        height: Number(cfg.height ?? 800),
        fit: (cfg.fit as 'contain' | 'cover' | 'pad' | 'stretch') ?? 'contain',
        preventEnlargement: Boolean(cfg.preventEnlargement),
        outputFormat: (cfg.outputFormat as 'jpg' | 'png' | 'webp' | 'bmp') ?? 'jpg',
        backgroundColor: String(cfg.backgroundColor ?? '#FFFFFF')
      });
      outputs.push({ name: res.filename, bytes: res.bytes, format: res.format });
    } else if (step.toolId === 'compress-image') {
      const res = await compressImageToTargetInBrowser(file.bytes, file.name, {
        targetMaxBytes: Number(cfg.targetSizeKb ?? 50) * 1024,
        targetMinBytes: Number(cfg.minSizeKb ?? 0) * 1024 || undefined,
        format: (cfg.format as 'jpg' | 'webp' | 'png') ?? 'jpg',
        allowResize: cfg.allowResize !== false,
        onProgress
      });
      outputs.push({ name: res.filename, bytes: res.bytes, format: res.format });
    } else if (step.toolId === 'remove-background') {
      const res = await removeBackgroundLocalInBrowser(file.bytes, file.name, {
        mode: cfg.mode === 'signature' ? 'signature' : 'backdrop',
        replacementBg: String(cfg.replacementBg ?? 'transparent')
      });
      outputs.push({ name: res.filename, bytes: res.bytes, format: res.format });
    } else {
      throw new Error(`Step "${step.toolId}" requires temporary server worker execution.`);
    }
  }
  return outputs;
}

export async function runWorkflowInBrowser(
  workflow: WorkflowDefinition,
  initialFiles: WorkflowPayloadFile[],
  options: {
    localOnlyMode?: boolean;
    signal?: AbortSignal;
    onStepProgress?: (stepIndex: number, progress: ProcessingProgress) => void;
    onStepComplete?: (stepIndex: number, result: WorkflowStepResult) => void;
  } = {}
): Promise<WorkflowStepResult[]> {
  const check = validateWorkflowChain(workflow, options.localOnlyMode);
  if (!check.valid) {
    throw new Error(check.errors.join(' '));
  }

  let currentFiles = initialFiles;
  const results: WorkflowStepResult[] = [];

  for (let i = 0; i < workflow.steps.length; i++) {
    const step = workflow.steps[i];
    if (!step) continue;
    if (options.signal?.aborted) {
      results.push({
        stepId: step.id,
        toolId: step.toolId,
        status: 'cancelled',
        outputs: [],
        durationMs: 0
      });
      break;
    }
    const started = performance.now();
    try {
      const outputs = await executeSingleStepInBrowser(step, currentFiles, (p) =>
        options.onStepProgress?.(i, p)
      );
      const stepRes: WorkflowStepResult = {
        stepId: step.id,
        toolId: step.toolId,
        status: 'completed',
        outputs,
        durationMs: Math.round(performance.now() - started)
      };
      results.push(stepRes);
      options.onStepComplete?.(i, stepRes);
      currentFiles = outputs;
    } catch (err) {
      const failedRes: WorkflowStepResult = {
        stepId: step.id,
        toolId: step.toolId,
        status: 'failed',
        outputs: [],
        error: err instanceof Error ? err.message : 'Workflow step failed.',
        durationMs: Math.round(performance.now() - started)
      };
      results.push(failedRes);
      options.onStepComplete?.(i, failedRes);
      break;
    }
  }

  return results;
}
