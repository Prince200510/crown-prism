export function sanitizeFilename(rawName: string): string {
  const base = rawName.replace(/[/\\]/g, '_').replace(/\.\.+/g, '.');
  const cleaned = base.replace(/[^a-zA-Z0-9._\-\s()]/g, '_').trim();
  const collapsed = cleaned.replace(/\s+/g, ' ').slice(0, 180);
  return collapsed.length > 0 ? collapsed : 'crownprism-file';
}

export function stripExtension(filename: string): string {
  const safe = sanitizeFilename(filename);
  const idx = safe.lastIndexOf('.');
  return idx > 0 ? safe.slice(0, idx) : safe;
}

export function buildOutputFilename(
  originalName: string,
  newExtension: string,
  pattern = '{name}',
  index = 1
): string {
  const stem = stripExtension(originalName);
  const ext = newExtension.replace(/^\./, '').toLowerCase();
  const rendered = pattern
    .replaceAll('{name}', stem)
    .replaceAll('{index}', String(index).padStart(3, '0'))
    .replaceAll('{ext}', ext);
  return `${sanitizeFilename(rendered)}.${ext}`;
}

export function sanitizeSvgContent(svgText: string): string {
  let clean = svgText;
  clean = clean.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '');
  clean = clean.replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, '');
  clean = clean.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  clean = clean.replace(/(href|xlink:href)\s*=\s*("\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, '');
  clean = clean.replace(/<!ENTITY[\s\S]*?>/gi, '');
  return clean;
}

export function parsePageExpression(expression: string, totalPages: number): number[] {
  const trimmed = expression.trim();
  if (!trimmed) {
    throw new Error('Page expression cannot be empty.');
  }
  const pages: number[] = [];
  const tokens = trimmed.split(',').map((t) => t.trim()).filter(Boolean);
  for (const token of tokens) {
    if (token.includes('-')) {
      const parts = token.split('-').map((p) => p.trim());
      if (parts.length !== 2) {
        throw new Error(`Invalid range "${token}". Use format such as 1-5,8,12-16.`);
      }
      const start = Number(parts[0]);
      const end = Number(parts[1]);
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < 1) {
        throw new Error(`Invalid page numbers in range "${token}".`);
      }
      if (start > totalPages || end > totalPages) {
        throw new Error(`Range "${token}" exceeds document page count (${totalPages}).`);
      }
      if (start <= end) {
        for (let p = start; p <= end; p++) pages.push(p);
      } else {
        for (let p = start; p >= end; p--) pages.push(p);
      }
    } else {
      const num = Number(token);
      if (!Number.isInteger(num) || num < 1 || num > totalPages) {
        throw new Error(`Page "${token}" is outside valid range 1-${totalPages}.`);
      }
      pages.push(num);
    }
  }
  return pages;
}

export function formatBytes(bytes: number): string {
  if (bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
