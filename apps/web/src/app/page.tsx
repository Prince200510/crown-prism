'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  Binary,
  Clock,
  FileCheck2,
  HardDrive,
  LayoutGrid,
  Search,
  ShieldCheck,
  Star,
  Trash2,
  Workflow
} from 'lucide-react';
import { getDictionary } from '@crownprism/design-system';
import { formatBytes } from '@crownprism/file-validation';
import type { ToolCategory } from '@crownprism/shared-types';
import {
  TOOL_CATEGORIES,
  TOOL_REGISTRY,
  getToolById,
  searchTools
} from '@crownprism/tool-registry';
import { CategoryIcon, FileTypeIcon, ToolIcon } from '@crownprism/ui';
import { FileXRayPanel } from '@/components/FileXRayPanel';
import { UniversalDropzone } from '@/components/UniversalDropzone';
import { useCrownStore } from '@/lib/store';

export default function HomePage() {
  const router = useRouter();
  const locale = useCrownStore((s) => s.locale);
  const localOnlyMode = useCrownStore((s) => s.localOnlyMode);
  const stagedFiles = useCrownStore((s) => s.stagedFiles);
  const addStagedFiles = useCrownStore((s) => s.addStagedFiles);
  const removeStagedFile = useCrownStore((s) => s.removeStagedFile);
  const clearStagedFiles = useCrownStore((s) => s.clearStagedFiles);
  const recentToolIds = useCrownStore((s) => s.recentToolIds);
  const favoriteToolIds = useCrownStore((s) => s.favoriteToolIds);
  const toggleFavoriteTool = useCrownStore((s) => s.toggleFavoriteTool);

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<ToolCategory | 'all'>('all');
  const [xrayFileId, setXrayFileId] = useState<string | null>(null);

  const dict = getDictionary(locale);

  const recommendedTools = useMemo(() => {
    if (stagedFiles.length === 0) return [];
    const ids = new Set<string>();
    for (const entry of stagedFiles) {
      for (const id of entry.inspected.recommendedToolIds) {
        ids.add(id);
      }
    }
    return [...ids]
      .map((id) => getToolById(id))
      .filter((t): t is NonNullable<typeof t> => t !== undefined)
      .slice(0, 8);
  }, [stagedFiles]);

  const filteredTools = useMemo(() => {
    const matches = searchTools(query, locale);
    return matches.filter((tool) => {
      if (selectedCategory !== 'all' && tool.category !== selectedCategory) return false;
      if (localOnlyMode && !tool.browserCapable) return false;
      return true;
    });
  }, [query, locale, selectedCategory, localOnlyMode]);

  const quickPins = useMemo(() => {
    const combined = [...new Set([...recentToolIds.slice(0, 4), ...favoriteToolIds.slice(0, 4)])];
    return combined
      .map((id) => getToolById(id))
      .filter((t): t is NonNullable<typeof t> => Boolean(t))
      .slice(0, 6);
  }, [recentToolIds, favoriteToolIds]);

  return (
    <div className="mx-auto max-w-[1320px] space-y-10 px-4 py-8 lg:px-6 lg:py-10">
      <section className="mx-auto max-w-3xl space-y-6 text-center">
        <div className="space-y-3">
          <div className="cf-glass-pill mx-auto inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-[11px] font-medium text-[var(--cf-text-secondary)]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#10B981]" />
            <span>{TOOL_REGISTRY.length} Tools · Device-First Privacy · Zero Accounts</span>
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--cf-text)] sm:text-4xl">
            {dict.heroTitle}
          </h1>
          <p className="text-sm text-[var(--cf-text-secondary)] sm:text-base">
            {dict.heroSubtitle}
          </p>
        </div>

        <UniversalDropzone
          locale={locale}
          onFilesInspected={(entries) => addStagedFiles(entries)}
        />

        {stagedFiles.length > 0 ? (
          <div className="cf-surface rounded-[20px] p-4 text-left space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--cf-text)]">
                {stagedFiles.length} {stagedFiles.length === 1 ? 'file' : 'files'} ready
              </span>
              <button
                type="button"
                onClick={clearStagedFiles}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[var(--cf-text-muted)] hover:text-[#EF4444]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {dict.clearWorkspace}
              </button>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              {stagedFiles.map(({ inspected }) => (
                <div
                  key={inspected.id}
                  className="flex items-center justify-between gap-2.5 rounded-[12px] border border-[var(--cf-border)] bg-[var(--cf-surface-solid)] px-3 py-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileTypeIcon format={inspected.detectedFormat} size={30} />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-[var(--cf-text)]" title={inspected.name}>
                        {inspected.name}
                      </p>
                      <p className="font-mono text-[11px] text-[var(--cf-text-muted)] cf-tabular">
                        {inspected.detectedFormat.toUpperCase()} · {formatBytes(inspected.size)}
                      </p>
                      {inspected.warnings[0] ? (
                        <p className="mt-0.5 flex items-center gap-1 text-[10px] text-[#D97706] dark:text-[#FBBF24]">
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          <span className="truncate">{inspected.warnings[0]}</span>
                        </p>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setXrayFileId((prev) => (prev === inspected.id ? null : inspected.id))}
                      aria-label={`Binary X-Ray for ${inspected.name}`}
                      title="Inspect SHA-256, hex header, and privacy markers locally"
                      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                        xrayFileId === inspected.id
                          ? 'bg-[#7C3AED] text-white'
                          : 'text-[var(--cf-text-secondary)] hover:bg-[var(--cf-subtle)] hover:text-[#7C3AED]'
                      }`}
                    >
                      <Binary className="h-3.5 w-3.5" />
                      <span>X-Ray</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (xrayFileId === inspected.id) setXrayFileId(null);
                        removeStagedFile(inspected.id);
                      }}
                      aria-label={`Remove ${inspected.name}`}
                      className="rounded-lg p-1 text-[var(--cf-text-muted)] hover:text-[#EF4444]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {xrayFileId ? (
              (() => {
                const target = stagedFiles.find((f) => f.inspected.id === xrayFileId);
                return target ? (
                  <FileXRayPanel file={target.file} onClose={() => setXrayFileId(null)} />
                ) : null;
              })()
            ) : null}

            {recommendedTools.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 border-t border-[var(--cf-border)] pt-3">
                {recommendedTools.map((tool) => {
                  const blocked = localOnlyMode && !tool.browserCapable;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      disabled={blocked}
                      onClick={() => router.push(`/${tool.slug}`)}
                      className="cf-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs hover:border-[#7C3AED] hover:text-[#7C3AED] disabled:opacity-45"
                    >
                      <ToolIcon toolId={tool.id} category={tool.category} variant="inline" size="sm" />
                      <span>{tool.shortTitle[locale]}</span>
                      <ArrowRight className="h-3 w-3 opacity-60" />
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        ) : null}

        {quickPins.length > 0 ? (
          <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
            <span className="inline-flex items-center gap-1 pr-1 text-[11px] text-[var(--cf-text-muted)]">
              <Clock className="h-3 w-3" />
              Quick access
            </span>
            {quickPins.map((tool) => (
              <Link
                key={tool.id}
                href={`/${tool.slug}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1 text-xs font-medium text-[var(--cf-text-secondary)] backdrop-blur-md transition hover:border-[#7C3AED]/50 hover:text-[var(--cf-text)]"
              >
                <ToolIcon toolId={tool.id} category={tool.category} variant="inline" size="sm" />
                {tool.shortTitle[locale]}
              </Link>
            ))}
          </div>
        ) : null}
      </section>

      <section id="directory" className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Tool categories">
            <button
              type="button"
              role="tab"
              aria-selected={selectedCategory === 'all'}
              onClick={() => setSelectedCategory('all')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                selectedCategory === 'all'
                  ? 'bg-[#7C3AED] text-white shadow-sm'
                  : 'border border-[var(--cf-border)] bg-[var(--cf-surface)] text-[var(--cf-text-secondary)] backdrop-blur-md hover:text-[var(--cf-text)]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {dict.navAllTools}
            </button>
            {TOOL_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={selectedCategory === cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  selectedCategory === cat.id
                    ? 'bg-[#7C3AED] text-white shadow-sm'
                    : 'border border-[var(--cf-border)] bg-[var(--cf-surface)] text-[var(--cf-text-secondary)] backdrop-blur-md hover:text-[var(--cf-text)]'
                }`}
              >
                <CategoryIcon category={cat.id} size={13} active={selectedCategory === cat.id} />
                {cat.label[locale]}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--cf-text-muted)]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={dict.searchPlaceholder}
              className="cf-input w-full rounded-full py-1.5 pr-3 pl-8 text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredTools.map((tool) => {
            const isFav = favoriteToolIds.includes(tool.id);
            return (
              <div
                key={tool.id}
                className="cf-card group relative min-w-0 rounded-[16px] p-4 hover:-translate-y-0.5 hover:border-[#7C3AED]/45"
              >
                <button
                  type="button"
                  onClick={() => toggleFavoriteTool(tool.id)}
                  aria-label={isFav ? `Remove ${tool.title.en} from favorites` : `Add ${tool.title.en} to favorites`}
                  className={`absolute top-3 right-3 rounded-lg p-1 text-[var(--cf-text-muted)] transition hover:bg-[var(--cf-subtle)] ${
                    isFav ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
                  }`}
                >
                  <Star className={`h-3.5 w-3.5 ${isFav ? 'fill-[#F59E0B] text-[#F59E0B]' : ''}`} />
                </button>

                <Link href={`/${tool.slug}`} className="flex items-start gap-3 pr-5">
                  <ToolIcon toolId={tool.id} category={tool.category} variant="badge" size="md" />
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <h2 className="truncate text-[13.5px] font-semibold text-[var(--cf-text)] group-hover:text-[#7C3AED] dark:group-hover:text-[#C4B5FD]">
                        {tool.title[locale]}
                      </h2>
                      {tool.browserCapable ? (
                        <HardDrive
                          className="h-3 w-3 shrink-0 text-[#10B981] opacity-0 transition group-hover:opacity-90"
                          aria-label="Runs on device"
                        />
                      ) : null}
                    </div>
                    <p className="line-clamp-2 text-xs leading-relaxed text-[var(--cf-text-secondary)]">
                      {tool.description[locale]}
                    </p>
                  </div>
                </Link>
              </div>
            );
          })}
        </div>

        {filteredTools.length === 0 ? (
          <p className="py-10 text-center text-xs text-[var(--cf-text-muted)]">
            No tools match &ldquo;{query}&rdquo; ({TOOL_REGISTRY.length} tools total).
          </p>
        ) : null}
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Link
          href="/application-kit"
          className="cf-card group flex min-w-0 items-center justify-between gap-4 rounded-[18px] p-5 hover:border-[#0D9488]/50"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] border border-[#0D9488]/25 bg-[#0D9488]/12 text-[#0D9488]">
              <FileCheck2 className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[var(--cf-text)]">Application Kit</h2>
              <p className="mt-0.5 text-xs text-[var(--cf-text-secondary)]">
                Prepare exam &amp; form photos, signatures, and compressed PDFs with independent binary verification.
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-[var(--cf-text-muted)] transition group-hover:translate-x-0.5 group-hover:text-[#0D9488]" />
        </Link>

        <Link
          href="/workflows"
          className="cf-card group flex min-w-0 items-center justify-between gap-4 rounded-[18px] p-5 hover:border-[#7C3AED]/50"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] border border-[#7C3AED]/25 bg-[#7C3AED]/12 text-[#7C3AED]">
              <Workflow className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[var(--cf-text)]">Crown Flow Automation</h2>
              <p className="mt-0.5 text-xs text-[var(--cf-text-secondary)]">
                Chain multiple tools into repeatable zero-reupload pipelines with validated JSON export.
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-[var(--cf-text-muted)] transition group-hover:translate-x-0.5 group-hover:text-[#7C3AED]" />
        </Link>
      </section>
    </div>
  );
}
