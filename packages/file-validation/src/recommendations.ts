import type { FileFormat } from '@crownprism/shared-types';

export function getRecommendedToolsForFormat(format: FileFormat, isEncryptedPdf = false): string[] {
  if (format === 'pdf') {
    if (isEncryptedPdf) {
      return ['unlock-pdf', 'pdf-metadata'];
    }
    return [
      'compress-pdf',
      'merge-pdf',
      'split-pdf',
      'edit-pdf',
      'pdf-to-word',
      'pdf-extract',
      'protect-pdf',
      'unlock-pdf',
      'ocr',
      'sign-pdf',
      'redact-pdf',
      'pdf-to-jpg'
    ];
  }

  if (['jpg', 'jpeg', 'png', 'webp', 'avif', 'heic', 'heif', 'bmp', 'tiff', 'gif', 'svg', 'ico', 'jfif', 'psd'].includes(format)) {
    return [
      'resize-image',
      'crop-image',
      'compress-image',
      'convert-image',
      'remove-background',
      'edit-image',
      'jpg-to-pdf',
      'application-kit',
      'ocr'
    ];
  }

  if (['docx', 'doc', 'odt', 'rtf'].includes(format)) {
    return ['word-to-pdf', 'edit-document', 'office-to-pdf'];
  }

  if (['xlsx', 'xls', 'ods', 'csv', 'json'].includes(format)) {
    return ['crown-sheets', 'office-to-pdf'];
  }

  if (['pptx', 'ppt', 'odp'].includes(format)) {
    return ['crown-slides', 'office-to-pdf'];
  }

  if (['txt', 'html', 'md', 'epub'].includes(format)) {
    return ['office-to-pdf', 'edit-document'];
  }

  return ['workflows'];
}
