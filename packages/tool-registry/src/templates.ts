import type { WorkflowDefinition } from '@crownprism/shared-types';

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
    description: 'Converts photos or scanned pages into a clean A4 PDF and organizes pages with clean margins.',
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
