'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  Download,
  FileUp,
  Play,
  Plus,
  Save,
  Trash2,
  XCircle
} from 'lucide-react';
import JSZip from 'jszip';
import { formatBytes } from '@crownprism/file-validation';
import type {
  ProcessingProgress,
  ToolDefinition,
  WorkflowDefinition,
  WorkflowStep
} from '@crownprism/shared-types';
import { getToolById, getWorkflowCompatibleTools } from '@crownprism/tool-registry';
import { HonestProgressBar, ProcessingLocationBadge } from '@crownprism/ui';
import {
  WORKFLOW_TEMPLATES,
  exportWorkflowJson,
  importWorkflowJson,
  runWorkflowInBrowser,
  validateWorkflowChain,
  type WorkflowPayloadFile,
  type WorkflowStepResult
} from '@crownprism/workflow-engine';
import { UniversalDropzone } from '@/components/UniversalDropzone';
import { triggerBytesDownload } from '@/lib/download';
import { useCrownStore, type WorkspaceFileEntry } from '@/lib/store';

const SAVED_WORKFLOWS_KEY = 'crownprism_saved_workflows_v1';

export function CrownFlowWorkspace({ tool }: { tool: ToolDefinition }) {
  const locale = useCrownStore((s) => s.locale);
  const localOnlyMode = useCrownStore((s) => s.localOnlyMode);
  const recordRecentTool = useCrownStore((s) => s.recordRecentTool);

  const [workflow, setWorkflow] = useState<WorkflowDefinition>(() => structuredClone(WORKFLOW_TEMPLATES[0]!));
  const [savedList, setSavedList] = useState<WorkflowDefinition[]>([]);
  const [files, setFiles] = useState<WorkspaceFileEntry[]>([]);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<ProcessingProgress | null>(null);
  const [stepResults, setStepResults] = useState<WorkflowStepResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  const browserWorkflowTools = getWorkflowCompatibleTools().filter((t) => t.browserCapable);

  useEffect(() => {
    recordRecentTool(tool.id);
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(SAVED_WORKFLOWS_KEY);
        if (raw) setSavedList(JSON.parse(raw) as WorkflowDefinition[]);
      } catch {
        void 0;
      }
      const params = new URLSearchParams(window.location.search);
      const tplId = params.get('template');
      if (tplId) {
        const found = WORKFLOW_TEMPLATES.find((w) => w.id === tplId);
        if (found) setWorkflow(structuredClone(found));
      }
    }
  }, [tool.id, recordRecentTool]);

  const validation = validateWorkflowChain(workflow, localOnlyMode);

  const addStep = (toolId: string) => {
    const def = getToolById(toolId);
    if (!def) return;
    const cfg: Record<string, string | number | boolean> = {};
    for (const f of def.configFields) cfg[f.key] = f.defaultValue;
    const step: WorkflowStep = {
      id: `step-${Date.now()}`,
      toolId: def.id,
      label: def.shortTitle.en,
      config: cfg
    };
    setWorkflow((w) => ({ ...w, steps: [...w.steps, step] }));
  };

  const moveStep = (idx: number, delta: number) => {
    const target = idx + delta;
    if (target < 0 || target >= workflow.steps.length) return;
    setWorkflow((w) => {
      const next = [...w.steps];
      const [moved] = next.splice(idx, 1);
      if (moved) next.splice(target, 0, moved);
      return { ...w, steps: next };
    });
  };

  const duplicateStep = (idx: number) => {
    const src = workflow.steps[idx];
    if (!src) return;
    const clone: WorkflowStep = { ...structuredClone(src), id: `step-${Date.now()}` };
    setWorkflow((w) => ({
      ...w,
      steps: [...w.steps.slice(0, idx + 1), clone, ...w.steps.slice(idx + 1)]
    }));
  };

  const removeStep = (id: string) => {
    setWorkflow((w) => ({ ...w, steps: w.steps.filter((s) => s.id !== id) }));
  };

  const updateStepConfig = (stepId: string, key: string, val: string | number | boolean) => {
    setWorkflow((w) => ({
      ...w,
      steps: w.steps.map((s) => (s.id === stepId ? { ...s, config: { ...s.config, [key]: val } } : s))
    }));
  };

  const handleSaveLocal = () => {
    const updated = [workflow, ...savedList.filter((w) => w.id !== workflow.id)].slice(0, 12);
    setSavedList(updated);
    window.localStorage.setItem(SAVED_WORKFLOWS_KEY, JSON.stringify(updated));
    setNotice('Workflow template saved locally (no user files or passwords stored).');
  };

  const handleExportJson = () => {
    const text = exportWorkflowJson(workflow);
    triggerBytesDownload(new TextEncoder().encode(text), `${workflow.id}.crownflow.json`, 'application/json');
  };

  const handleImportJson = async (file: File) => {
    try {
      const imported = importWorkflowJson(await file.text());
      setWorkflow(imported);
      setError(null);
      setNotice(`Imported validated workflow "${imported.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid workflow JSON.');
    }
  };

  const handleRun = async () => {
    if (files.length === 0) {
      setError('Add at least one input file to execute the workflow.');
      return;
    }
    setError(null);
    setNotice(null);
    setStepResults([]);
    setRunning(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const payloads: WorkflowPayloadFile[] = await Promise.all(
        files.map(async (f) => ({
          name: f.file.name,
          bytes: new Uint8Array(await f.file.arrayBuffer()),
          format: f.inspected.detectedFormat
        }))
      );
      const results = await runWorkflowInBrowser(workflow, payloads, {
        localOnlyMode,
        signal: controller.signal,
        onStepProgress: (stepIdx, p) => setProgress({ ...p, stage: `Step ${stepIdx + 1}: ${p.stage}` }),
        onStepComplete: (_idx, res) => setStepResults((prev) => [...prev, res])
      });
      const failed = results.find((r) => r.status === 'failed');
      if (failed?.error) setError(failed.error);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Workflow failed.');
    } finally {
      setRunning(false);
      setProgress(null);
      abortRef.current = null;
    }
  };

  const finalOutputs = stepResults.length > 0 ? stepResults[stepResults.length - 1]?.outputs ?? [] : [];

  const handleDownloadFinal = async () => {
    if (finalOutputs.length === 0) return;
    if (finalOutputs.length === 1 && finalOutputs[0]) {
      triggerBytesDownload(finalOutputs[0].bytes, finalOutputs[0].name, 'application/octet-stream');
      return;
    }
    const zip = new JSZip();
    for (const out of finalOutputs) zip.file(out.name, out.bytes);
    const zipBytes = await zip.generateAsync({ type: 'uint8array' });
    triggerBytesDownload(zipBytes, `${workflow.id}-outputs.zip`, 'application/zip');
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-6 px-4 py-6 lg:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cf-border)] pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{tool.title[locale]}</h1>
          <p className="mt-1 text-sm text-[var(--cf-text-secondary)]">{tool.description[locale]}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ProcessingLocationBadge location="browser" locale={locale} compact />
          <button type="button" onClick={handleSaveLocal} className="cf-btn-secondary inline-flex items-center gap-1 px-3 py-1.5 text-xs"><Save className="h-3.5 w-3.5" /> Save Local</button>
          <button type="button" onClick={handleExportJson} className="cf-btn-secondary inline-flex items-center gap-1 px-3 py-1.5 text-xs"><Download className="h-3.5 w-3.5" /> Export JSON</button>
          <input ref={jsonInputRef} type="file" accept=".json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleImportJson(f); e.target.value = ''; }} />
          <button type="button" onClick={() => jsonInputRef.current?.click()} className="cf-btn-secondary inline-flex items-center gap-1 px-3 py-1.5 text-xs"><FileUp className="h-3.5 w-3.5" /> Import JSON</button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {[...WORKFLOW_TEMPLATES, ...savedList].map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            onClick={() => {
              setWorkflow(structuredClone(tpl));
              setStepResults([]);
            }}
            className={`rounded-[10px] px-3 py-1.5 text-xs font-medium ${
              workflow.id === tpl.id ? 'bg-[#7C3AED] text-white' : 'cf-btn-secondary'
            }`}
          >
            {tpl.name}
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <div className="cf-surface rounded-[16px] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <input
                value={workflow.name}
                onChange={(e) => setWorkflow({ ...workflow, name: e.target.value, id: `custom-${Date.now()}` })}
                className="cf-input flex-1 px-3 py-1.5 text-sm font-semibold"
              />
              <select
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) addStep(e.target.value);
                  e.target.value = '';
                }}
                className="cf-input px-3 py-1.5 text-xs"
              >
                <option value="">+ Add Step…</option>
                {browserWorkflowTools.map((t) => (
                  <option key={t.id} value={t.id}>{t.title.en}</option>
                ))}
              </select>
            </div>

            {!validation.valid ? (
              <div className="rounded-[12px] border border-[#EF4444]/40 bg-[#EF4444]/10 p-3 text-xs text-[#DC2626] dark:text-[#FCA5A5]">
                {validation.errors.join(' ')}
              </div>
            ) : null}

            <div className="space-y-3">
              {workflow.steps.map((step, idx) => {
                const def = getToolById(step.toolId);
                const res = stepResults.find((r) => r.stepId === step.id);
                return (
                  <div key={step.id} className="rounded-[14px] border border-[var(--cf-border)] bg-[var(--cf-bg)] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#7C3AED] font-mono text-xs font-bold text-white">
                          {idx + 1}
                        </span>
                        <span className="text-sm font-semibold">{step.label}</span>
                        <span className="font-mono text-[11px] text-[var(--cf-text-muted)]">({step.toolId})</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button type="button" onClick={() => moveStep(idx, -1)} aria-label="Move step up" className="rounded p-1 hover:bg-[var(--cf-subtle)]"><ArrowUp className="h-3.5 w-3.5" /></button>
                        <button type="button" onClick={() => moveStep(idx, 1)} aria-label="Move step down" className="rounded p-1 hover:bg-[var(--cf-subtle)]"><ArrowDown className="h-3.5 w-3.5" /></button>
                        <button type="button" onClick={() => duplicateStep(idx)} aria-label="Duplicate step" className="rounded p-1 hover:bg-[var(--cf-subtle)]"><Copy className="h-3.5 w-3.5" /></button>
                        <button type="button" onClick={() => removeStep(step.id)} aria-label="Remove step" className="rounded p-1 text-[#EF4444] hover:bg-[var(--cf-subtle)]"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    </div>

                    {def && def.configFields.length > 0 ? (
                      <div className="grid gap-2 sm:grid-cols-2 text-xs">
                        {def.configFields.slice(0, 4).map((field) => {
                          const v = step.config[field.key] ?? field.defaultValue;
                          return (
                            <label key={field.key} className="space-y-1">
                              <span className="text-[11px] text-[var(--cf-text-secondary)]">{field.label.en}</span>
                              {field.type === 'select' && field.options ? (
                                <select value={String(v)} onChange={(e) => updateStepConfig(step.id, field.key, e.target.value)} className="cf-input w-full px-2 py-1 text-xs">
                                  {field.options.map((o) => <option key={o.value} value={o.value}>{o.label.en}</option>)}
                                </select>
                              ) : field.type === 'boolean' ? (
                                <div className="pt-1">
                                  <input type="checkbox" checked={Boolean(v)} onChange={(e) => updateStepConfig(step.id, field.key, e.target.checked)} className="accent-[#7C3AED]" />
                                </div>
                              ) : field.type === 'number' || field.type === 'range' ? (
                                <input type="number" value={Number(v)} onChange={(e) => updateStepConfig(step.id, field.key, Number(e.target.value))} className="cf-input w-full px-2 py-1 font-mono text-xs" />
                              ) : (
                                <input type="text" value={String(v)} onChange={(e) => updateStepConfig(step.id, field.key, e.target.value)} className="cf-input w-full px-2 py-1 text-xs" />
                              )}
                            </label>
                          );
                        })}
                      </div>
                    ) : null}

                    {res ? (
                      <div className="flex items-center justify-between border-t border-[var(--cf-border)] pt-2 text-[11px]">
                        <span className={`inline-flex items-center gap-1 font-medium ${res.status === 'completed' ? 'text-[#10B981]' : 'text-[#EF4444]'}`}>
                          {res.status === 'completed' ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
                          {res.status === 'completed'
                            ? `${res.outputs.length} intermediate file(s) · ${formatBytes(res.outputs.reduce((s, f) => s + f.bytes.length, 0))} · ${res.durationMs} ms`
                            : res.error}
                        </span>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="space-y-4 lg:col-span-5">
          <UniversalDropzone
            locale={locale}
            multiple
            compact={files.length > 0}
            onFilesInspected={(entries) => setFiles((prev) => [...prev, ...entries])}
          />

          <div className="cf-surface rounded-[16px] p-5 space-y-3">
            <div className="text-xs text-[var(--cf-text-secondary)]">
              Queued Batch Inputs: <strong className="font-mono text-[var(--cf-text)]">{files.length}</strong>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={!validation.valid || files.length === 0 || running}
                onClick={handleRun}
                className="cf-btn-primary inline-flex flex-1 items-center justify-center gap-2 py-2.5 text-sm"
              >
                <Play className="h-4 w-4" /> {running ? 'Running Pipeline…' : 'Execute Workflow'}
              </button>
              {running ? (
                <button type="button" onClick={() => abortRef.current?.abort()} className="cf-btn-secondary px-3 py-2 text-xs">
                  Cancel
                </button>
              ) : null}
            </div>

            {running && progress ? <HonestProgressBar progress={progress} /> : null}
            {notice ? <p className="text-xs text-[#10B981]">{notice}</p> : null}
            {error ? <p className="text-xs text-[#EF4444]">{error}</p> : null}

            {finalOutputs.length > 0 ? (
              <div className="rounded-[12px] border border-[#10B981]/30 bg-[#10B981]/10 p-3.5 space-y-2">
                <p className="text-xs font-semibold">
                  Pipeline Complete — {finalOutputs.length} output file(s) ({formatBytes(finalOutputs.reduce((s, f) => s + f.bytes.length, 0))})
                </p>
                <button type="button" onClick={handleDownloadFinal} className="cf-btn-primary inline-flex w-full items-center justify-center gap-1.5 py-2 text-xs">
                  <Download className="h-4 w-4" /> Download {finalOutputs.length > 1 ? 'Batch ZIP' : finalOutputs[0]?.name}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

export default CrownFlowWorkspace;
