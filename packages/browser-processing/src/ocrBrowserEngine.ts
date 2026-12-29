import { createWorker } from 'tesseract.js';
import type { ProcessingProgress } from '@crownprism/shared-types';

export interface BrowserOcrResult {
  text: string;
  confidence: number;
  language: string;
  lines: Array<{ text: string; confidence: number }>;
}

export async function runBrowserOcr(
  imageInput: Uint8Array | Blob | string,
  language = 'eng',
  onProgress?: (progress: ProcessingProgress) => void
): Promise<BrowserOcrResult> {
  onProgress?.({
    stage: `Initializing OCR engine (${language})`,
    determinate: false
  });

  const worker = await createWorker(language, 1, {
    logger: (msg) => {
      if (typeof msg.progress === 'number') {
        onProgress?.({
          stage: msg.status || 'Recognizing text',
          determinate: true,
          current: Math.round(msg.progress * 100),
          total: 100
        });
      }
    }
  });

  try {
    const source = imageInput instanceof Uint8Array ? new Blob([imageInput.slice().buffer]) : imageInput;
    const { data } = await worker.recognize(source);
    const overallConf = Math.round(data.confidence);
    const lines = data.text
      .split('\n')
      .map((lineText) => lineText.trim())
      .filter((lineText) => lineText.length > 0)
      .map((lineText) => ({
        text: lineText,
        confidence: overallConf
      }));
    return {
      text: data.text.trim(),
      confidence: overallConf,
      language,
      lines
    };
  } finally {
    await worker.terminate();
  }
}
