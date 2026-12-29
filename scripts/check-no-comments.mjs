import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const targetDirs = ['apps', 'packages', 'engines'];
const extensions = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.css']);
const skipDirs = new Set(['node_modules', '.next', '.next-e2e', 'dist', 'build', '__pycache__', '.venv', 'coverage', 'public']);

const skipFiles = new Set(['next-env.d.ts']);

function walk(dir, results = []) {
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skipDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, results);
    } else if (!skipFiles.has(entry.name) && extensions.has(path.extname(entry.name))) {
      results.push(full);
    }
  }
  return results;
}

function scanTsOrJs(content, filePath) {
  const issues = [];
  const seen = new Set();
  const kind = filePath.endsWith('.tsx') || filePath.endsWith('.jsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true, kind);

  const checkRanges = (ranges) => {
    if (!ranges) return;
    for (const r of ranges) {
      const key = `${r.pos}:${r.end}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const { line } = sf.getLineAndCharacterOfPosition(r.pos);
      issues.push(`${filePath}:${line + 1} contains JS/TS comment`);
    }
  };

  const visit = (node) => {
    checkRanges(ts.getLeadingCommentRanges(content, node.pos));
    checkRanges(ts.getTrailingCommentRanges(content, node.end));
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return issues;
}

function scanCss(content, filePath) {
  const issues = [];
  let idx = content.indexOf('/*');
  while (idx !== -1) {
    const line = content.slice(0, idx).split('\n').length;
    issues.push(`${filePath}:${line} contains CSS block comment`);
    idx = content.indexOf('/*', idx + 2);
  }
  return issues;
}

function scanPython(content, filePath) {
  const issues = [];
  let inSingle = false;
  let inDouble = false;
  let tripleQuote = null;
  let escaped = false;
  let line = 1;

  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    const slice3 = content.slice(i, i + 3);
    if (ch === '\n') {
      line++;
      escaped = false;
      continue;
    }
    if (tripleQuote) {
      if (slice3 === tripleQuote) {
        tripleQuote = null;
        i += 2;
      }
      continue;
    }
    if (escaped) {
      escaped = false;
      continue;
    }
    if (inSingle) {
      if (ch === '\\') escaped = true;
      else if (ch === "'") inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '\\') escaped = true;
      else if (ch === '"') inDouble = false;
      continue;
    }
    if (slice3 === '"""' || slice3 === "'''") {
      tripleQuote = slice3;
      i += 2;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === '#') {
      issues.push(`${filePath}:${line} contains Python hash comment`);
      while (i < content.length && content[i] !== '\n') i++;
      if (content[i] === '\n') line++;
    }
  }
  return issues;
}

const allIssues = [];
for (const dir of targetDirs) {
  for (const file of walk(dir)) {
    const ext = path.extname(file);
    const content = fs.readFileSync(file, 'utf8');
    if (ext === '.py') {
      allIssues.push(...scanPython(content, file));
    } else if (ext === '.css') {
      allIssues.push(...scanCss(content, file));
    } else {
      allIssues.push(...scanTsOrJs(content, file));
    }
  }
}

if (allIssues.length > 0) {
  console.error('Comment violations detected:');
  for (const issue of allIssues) console.error('  ' + issue);
  process.exit(1);
}
console.log('Zero comments verified across all application source files.');
