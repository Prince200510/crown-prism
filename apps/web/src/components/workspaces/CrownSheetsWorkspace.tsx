'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownAZ,
  ArrowUpZA,
  Bold,
  Download,
  FileUp,
  Italic,
  Plus,
  Sparkles,
  Trash2
} from 'lucide-react';
import {
  csvToSheet,
  evaluateSheetCell,
  exportSheetsToXlsx,
  importXlsxInBrowser,
  jsonToSheet,
  sheetToCsv,
  sheetToJson,
  type CrownSheetData,
  type SheetCell
} from '@crownprism/browser-processing';
import type { ToolDefinition } from '@crownprism/shared-types';
import { ProcessingLocationBadge } from '@crownprism/ui';
import { fetchServerJobBytes, postServerFormJob } from '@/lib/apiClient';
import { bytesToFile, triggerBytesDownload } from '@/lib/download';
import { useCrownStore } from '@/lib/store';

function createDefaultSheet(): CrownSheetData {
  const rows: SheetCell[][] = [
    [{ raw: 'Item', bold: true }, { raw: 'Units', bold: true }, { raw: 'Unit Price', bold: true }, { raw: 'Revenue', bold: true }, { raw: '' }, { raw: '' }],
    [{ raw: 'PDF Toolkit' }, { raw: '120' }, { raw: '45' }, { raw: '=B2*C2' }, { raw: '' }, { raw: '' }],
    [{ raw: 'Image Studio' }, { raw: '95' }, { raw: '38' }, { raw: '=B3*C3' }, { raw: '' }, { raw: '' }],
    [{ raw: 'OCR Pipeline' }, { raw: '64' }, { raw: '52' }, { raw: '=B4*C4' }, { raw: '' }, { raw: '' }],
    [{ raw: 'Total', bold: true }, { raw: '=SUM(B2:B4)', bold: true }, { raw: '=AVERAGE(C2:C4)', bold: true }, { raw: '=SUM(D2:D4)', bold: true }, { raw: '' }, { raw: '' }],
    ...Array.from({ length: 8 }, () => Array.from({ length: 6 }, () => ({ raw: '' })))
  ];
  return { name: 'Summary', rows };
}

function colIndexToLetters(idx: number): string {
  let n = idx + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export function CrownSheetsWorkspace({ tool }: { tool: ToolDefinition }) {
  const locale = useCrownStore((s) => s.locale);
  const localOnlyMode = useCrownStore((s) => s.localOnlyMode);
  const recordRecentTool = useCrownStore((s) => s.recordRecentTool);

  const [sheets, setSheets] = useState<CrownSheetData[]>([createDefaultSheet()]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [selectedCell, setSelectedCell] = useState<{ r: number; c: number }>({ r: 0, c: 0 });
  const [filterText, setFilterText] = useState('');
  const [freezeHeader, setFreezeHeader] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    recordRecentTool(tool.id);
  }, [tool.id, recordRecentTool]);

  const activeSheet = sheets[activeSheetIdx] ?? sheets[0]!;

  const updateActiveSheet = (updater: (sheet: CrownSheetData) => CrownSheetData) => {
    setSheets((prev) => prev.map((s, idx) => (idx === activeSheetIdx ? updater(s) : s)));
  };

  const setCellRaw = (r: number, c: number, raw: string) => {
    updateActiveSheet((s) => ({
      ...s,
      rows: s.rows.map((row, ri) => (ri === r ? row.map((cell, ci) => (ci === c ? { ...cell, raw } : cell)) : row))
    }));
  };

  const toggleCellFormat = (prop: 'bold' | 'italic') => {
    const { r, c } = selectedCell;
    updateActiveSheet((s) => ({
      ...s,
      rows: s.rows.map((row, ri) =>
        ri === r ? row.map((cell, ci) => (ci === c ? { ...cell, [prop]: !cell[prop] } : cell)) : row
      )
    }));
  };

  const addRow = () => {
    const cols = activeSheet.rows[0]?.length ?? 6;
    updateActiveSheet((s) => ({
      ...s,
      rows: [...s.rows, Array.from({ length: cols }, () => ({ raw: '' }))]
    }));
  };

  const addColumn = () => {
    updateActiveSheet((s) => ({
      ...s,
      rows: s.rows.map((row) => [...row, { raw: '' }])
    }));
  };

  const sortBySelectedColumn = (ascending: boolean) => {
    const col = selectedCell.c;
    updateActiveSheet((s) => {
      const [header, ...body] = s.rows;
      const nonEmpty = body.filter((r) => r.some((cell) => cell.raw.trim() !== ''));
      const empty = body.filter((r) => !r.some((cell) => cell.raw.trim() !== ''));
      nonEmpty.sort((a, b) => {
        const va = evaluateSheetCell(s.rows, a[col]?.raw ?? '');
        const vb = evaluateSheetCell(s.rows, b[col]?.raw ?? '');
        const na = Number(va);
        const nb = Number(vb);
        if (Number.isFinite(na) && Number.isFinite(nb) && va !== '' && vb !== '') {
          return ascending ? na - nb : nb - na;
        }
        return ascending ? va.localeCompare(vb) : vb.localeCompare(va);
      });
      return { ...s, rows: header ? [header, ...nonEmpty, ...empty] : [...nonEmpty, ...empty] };
    });
  };

  const removeDuplicateRows = () => {
    updateActiveSheet((s) => {
      const seen = new Set<string>();
      const kept: SheetCell[][] = [];
      for (const row of s.rows) {
        const key = row.map((c) => c.raw.trim()).join('|');
        if (key.replaceAll('|', '') === '') {
          kept.push(row);
          continue;
        }
        if (!seen.has(key)) {
          seen.add(key);
          kept.push(row);
        }
      }
      return { ...s, rows: kept };
    });
    setStatusMsg('Removed duplicate rows.');
  };

  const cleanWhitespace = () => {
    updateActiveSheet((s) => ({
      ...s,
      rows: s.rows.map((row) => row.map((c) => ({ ...c, raw: c.raw.trim().replace(/\s+/g, ' ') })))
    }));
    setStatusMsg('Cleaned leading, trailing, and repeated whitespace.');
  };

  const splitSelectedColumn = () => {
    const col = selectedCell.c;
    updateActiveSheet((s) => ({
      ...s,
      rows: s.rows.map((row) => {
        const parts = (row[col]?.raw ?? '').split(/[,;\s]+/);
        const left = { ...row[col], raw: parts[0] ?? '' };
        const right = { raw: parts.slice(1).join(' ') };
        return [...row.slice(0, col), left, right, ...row.slice(col + 1)];
      })
    }));
    setStatusMsg(`Split column ${colIndexToLetters(col)}.`);
  };

  const handleImport = async (file: File) => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.xlsx')) {
      const imported = await importXlsxInBrowser(bytes);
      if (imported.length > 0) {
        setSheets(imported);
        setActiveSheetIdx(0);
      }
    } else if (lower.endsWith('.json')) {
      const imported = jsonToSheet(new TextDecoder().decode(bytes), file.name.replace(/\.json$/i, ''));
      setSheets([imported]);
      setActiveSheetIdx(0);
    } else {
      const imported = csvToSheet(new TextDecoder().decode(bytes), file.name.replace(/\.csv$/i, ''));
      setSheets([imported]);
      setActiveSheetIdx(0);
    }
    setStatusMsg(`Imported ${file.name} (macros disabled).`);
  };

  const handleExport = async (fmt: 'xlsx' | 'csv' | 'json' | 'pdf') => {
    if (fmt === 'xlsx') {
      const bytes = await exportSheetsToXlsx(sheets);
      triggerBytesDownload(bytes, 'crown-sheets.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    } else if (fmt === 'csv') {
      triggerBytesDownload(new TextEncoder().encode(sheetToCsv(activeSheet)), `${activeSheet.name}.csv`, 'text/csv');
    } else if (fmt === 'json') {
      triggerBytesDownload(new TextEncoder().encode(sheetToJson(activeSheet)), `${activeSheet.name}.json`, 'application/json');
    } else if (fmt === 'pdf') {
      if (localOnlyMode) {
        setStatusMsg('PDF spreadsheet export requires disabling Local-Only Mode.');
        return;
      }
      const xlsxBytes = await exportSheetsToXlsx(sheets);
      const fd = new FormData();
      fd.append('file', bytesToFile(xlsxBytes, 'crown-sheets.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'));
      const job = await postServerFormJob('/api/v1/convert/to-pdf', fd);
      const pdfBytes = await fetchServerJobBytes(job.download_url, job.job_token);
      triggerBytesDownload(pdfBytes, 'crown-sheets.pdf', 'application/pdf');
    }
  };

  const chartSeries = useMemo(() => {
    const pts: Array<{ label: string; value: number }> = [];
    for (let r = 1; r < activeSheet.rows.length; r++) {
      const row = activeSheet.rows[r];
      if (!row) continue;
      const label = evaluateSheetCell(activeSheet.rows, row[0]?.raw ?? '');
      const val = Number(evaluateSheetCell(activeSheet.rows, row[3]?.raw ?? row[1]?.raw ?? ''));
      if (label && label.toLowerCase() !== 'total' && Number.isFinite(val) && val > 0) {
        pts.push({ label, value: val });
      }
    }
    return pts;
  }, [activeSheet]);

  const maxChartVal = Math.max(1, ...chartSeries.map((p) => p.value));
  const currentRaw = activeSheet.rows[selectedCell.r]?.[selectedCell.c]?.raw ?? '';

  return (
    <div className="mx-auto max-w-[1440px] space-y-4 px-4 py-5 lg:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cf-border)] pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{tool.title[locale]}</h1>
          <p className="text-xs text-[var(--cf-text-secondary)]">
            Safe formula grid (SUM, AVERAGE, MIN, MAX, COUNT, arithmetic). VBA macros are never executed.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <ProcessingLocationBadge location="browser" locale={locale} compact />
          <input ref={fileInputRef} type="file" accept=".xlsx,.csv,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleImport(f); e.target.value = ''; }} />
          <button type="button" onClick={() => fileInputRef.current?.click()} className="cf-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs">
            <FileUp className="h-3.5 w-3.5" /> Import XLSX/CSV/JSON
          </button>
          <button type="button" onClick={() => handleExport('xlsx')} className="cf-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-xs">
            <Download className="h-3.5 w-3.5" /> XLSX
          </button>
          <button type="button" onClick={() => handleExport('csv')} className="cf-btn-secondary px-2.5 py-1.5 font-mono text-xs">CSV</button>
          <button type="button" onClick={() => handleExport('json')} className="cf-btn-secondary px-2.5 py-1.5 font-mono text-xs">JSON</button>
          <button type="button" onClick={() => handleExport('pdf')} className="cf-btn-secondary px-2.5 py-1.5 font-mono text-xs">PDF</button>
        </div>
      </div>

      <div className="cf-surface flex flex-wrap items-center gap-2 rounded-[14px] p-2.5 text-xs">
        <span className="rounded bg-[var(--cf-subtle)] px-2 py-1 font-mono font-semibold">
          {colIndexToLetters(selectedCell.c)}{selectedCell.r + 1}
        </span>
        <input
          value={currentRaw}
          onChange={(e) => setCellRaw(selectedCell.r, selectedCell.c, e.target.value)}
          placeholder="Value or formula e.g. =SUM(B2:B4)"
          className="cf-input min-w-[220px] flex-1 px-3 py-1 font-mono text-xs"
        />
        <button type="button" onClick={() => toggleCellFormat('bold')} aria-label="Bold cell" className="cf-btn-secondary p-1.5"><Bold className="h-3.5 w-3.5" /></button>
        <button type="button" onClick={() => toggleCellFormat('italic')} aria-label="Italic cell" className="cf-btn-secondary p-1.5"><Italic className="h-3.5 w-3.5" /></button>
        <button type="button" onClick={() => sortBySelectedColumn(true)} className="cf-btn-secondary inline-flex items-center gap-1 px-2 py-1"><ArrowDownAZ className="h-3.5 w-3.5" /> Sort</button>
        <button type="button" onClick={() => sortBySelectedColumn(false)} className="cf-btn-secondary inline-flex items-center gap-1 px-2 py-1"><ArrowUpZA className="h-3.5 w-3.5" /> Desc</button>
        <button type="button" onClick={addRow} className="cf-btn-secondary px-2 py-1">+ Row</button>
        <button type="button" onClick={addColumn} className="cf-btn-secondary px-2 py-1">+ Col</button>
        <button type="button" onClick={removeDuplicateRows} className="cf-btn-secondary inline-flex items-center gap-1 px-2 py-1"><Trash2 className="h-3.5 w-3.5" /> Dedupe</button>
        <button type="button" onClick={cleanWhitespace} className="cf-btn-secondary inline-flex items-center gap-1 px-2 py-1"><Sparkles className="h-3.5 w-3.5" /> Trim</button>
        <button type="button" onClick={splitSelectedColumn} className="cf-btn-secondary px-2 py-1">Split Col</button>
        <input value={filterText} onChange={(e) => setFilterText(e.target.value)} placeholder="Filter rows…" className="cf-input w-36 px-2.5 py-1 text-xs" />
        <label className="inline-flex items-center gap-1.5">
          <input type="checkbox" checked={freezeHeader} onChange={(e) => setFreezeHeader(e.target.checked)} className="accent-[#7C3AED]" />
          Freeze Row 1
        </label>
      </div>

      {statusMsg ? <p className="text-xs text-[#10B981]">{statusMsg}</p> : null}

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="overflow-auto rounded-[14px] border border-[var(--cf-border)] bg-[var(--cf-surface)] lg:col-span-9 max-h-[540px]">
          <table className="w-full border-collapse text-xs">
            <thead className={freezeHeader ? 'sticky top-0 z-10 bg-[var(--cf-subtle)]' : 'bg-[var(--cf-subtle)]'}>
              <tr>
                <th className="w-10 border border-[var(--cf-border)] px-2 py-1.5 font-mono text-[var(--cf-text-muted)]">#</th>
                {(activeSheet.rows[0] ?? []).map((_, cIdx) => (
                  <th key={cIdx} className="min-w-[115px] border border-[var(--cf-border)] px-2 py-1.5 font-mono text-[var(--cf-text-secondary)]">
                    {colIndexToLetters(cIdx)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {activeSheet.rows.map((row, rIdx) => {
                if (
                  filterText &&
                  rIdx > 0 &&
                  !row.some((cell) => evaluateSheetCell(activeSheet.rows, cell.raw).toLowerCase().includes(filterText.toLowerCase()))
                ) {
                  return null;
                }
                return (
                  <tr key={rIdx}>
                    <td className="border border-[var(--cf-border)] bg-[var(--cf-subtle)] px-2 py-1 text-center font-mono text-[11px] text-[var(--cf-text-muted)]">
                      {rIdx + 1}
                    </td>
                    {row.map((cell, cIdx) => {
                      const isSel = selectedCell.r === rIdx && selectedCell.c === cIdx;
                      const displayVal = isSel ? cell.raw : evaluateSheetCell(activeSheet.rows, cell.raw);
                      return (
                        <td
                          key={cIdx}
                          onClick={() => setSelectedCell({ r: rIdx, c: cIdx })}
                          className={`border border-[var(--cf-border)] p-0 ${isSel ? 'ring-2 ring-[#7C3AED] ring-inset' : ''}`}
                        >
                          <input
                            value={displayVal}
                            onFocus={() => setSelectedCell({ r: rIdx, c: cIdx })}
                            onChange={(e) => setCellRaw(rIdx, cIdx, e.target.value)}
                            className={`w-full bg-transparent px-2 py-1.5 focus:outline-none cf-tabular ${
                              cell.bold ? 'font-semibold' : ''
                            } ${cell.italic ? 'italic' : ''}`}
                          />
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="cf-surface rounded-[14px] p-4 space-y-3 lg:col-span-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--cf-text-secondary)]">
            Live Data Chart
          </h2>
          {chartSeries.length === 0 ? (
            <p className="text-xs text-[var(--cf-text-muted)]">Enter labels in column A and numeric values to plot.</p>
          ) : (
            <div className="space-y-2.5">
              {chartSeries.map((pt, i) => (
                <div key={i} className="space-y-1 text-xs">
                  <div className="flex justify-between font-mono cf-tabular">
                    <span className="truncate">{pt.label}</span>
                    <span>{pt.value.toLocaleString()}</span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--cf-subtle)]">
                    <div
                      className="h-full rounded-full bg-[#7C3AED]"
                      style={{ width: `${Math.max(4, (pt.value / maxChartVal) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {sheets.map((s, idx) => (
          <button
            key={`${s.name}-${idx}`}
            type="button"
            onClick={() => setActiveSheetIdx(idx)}
            className={`rounded-[10px] px-3 py-1.5 text-xs font-medium ${
              idx === activeSheetIdx ? 'bg-[#7C3AED] text-white' : 'border border-[var(--cf-border)] bg-[var(--cf-surface)]'
            }`}
          >
            {s.name}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            setSheets((prev) => [
              ...prev,
              {
                name: `Sheet${prev.length + 1}`,
                rows: Array.from({ length: 12 }, () => Array.from({ length: 6 }, () => ({ raw: '' })))
              }
            ]);
            setActiveSheetIdx(sheets.length);
          }}
          className="cf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs"
        >
          <Plus className="h-3.5 w-3.5" /> Add Worksheet
        </button>
      </div>
    </div>
  );
}

export default CrownSheetsWorkspace;
