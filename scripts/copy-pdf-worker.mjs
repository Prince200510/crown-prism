import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(
  path.join(repoRoot, 'packages/browser-processing/package.json')
);
const pkgPath = require.resolve('pdfjs-dist/package.json');
const workerSrc = path.join(path.dirname(pkgPath), 'build', 'pdf.worker.min.mjs');
const publicDir = path.join(repoRoot, 'apps/web/public');
fs.mkdirSync(publicDir, { recursive: true });
fs.copyFileSync(workerSrc, path.join(publicDir, 'pdf.worker.min.mjs'));
console.log('Copied pdf.worker.min.mjs to apps/web/public/');
