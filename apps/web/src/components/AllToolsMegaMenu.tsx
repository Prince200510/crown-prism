'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowRight, ChevronDown, HardDrive, LayoutGrid, Search, X } from 'lucide-react';
import { getDictionary } from '@crownprism/design-system';
import type { Locale, ToolCategory, ToolDefinition } from '@crownprism/shared-types';
import { TOOL_CATEGORIES, TOOL_REGISTRY } from '@crownprism/tool-registry';
import { CategoryIcon, ToolIcon } from '@crownprism/ui';

const MEGA_COLUMNS: ToolCategory[][] = [
  ['pdf'],
  ['images'],
  ['privacy', 'compression'],
  ['word', 'excel', 'powerpoint']
];

export interface AllToolsMegaMenuProps {
  locale: Locale;
  localOnlyMode: boolean;
}

export function AllToolsMegaMenu({ locale, localOnlyMode }: AllToolsMegaMenuProps) {
  const pathname = usePathname();
  const dict = getDictionary(locale);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const openRef = useRef(false);
  const hoverOpenedAtRef = useRef<number>(0);

  openRef.current = open;

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const handleOpen = () => {
    clearCloseTimer();
    if (!openRef.current) {
      hoverOpenedAtRef.current = Date.now();
      openRef.current = true;
      setOpen(true);
    }
  };

  const handleToggleClick = () => {
    clearCloseTimer();
    if (openRef.current) {
      if (Date.now() - hoverOpenedAtRef.current < 450) {
        hoverOpenedAtRef.current = 0;
        return;
      }
      openRef.current = false;
      setOpen(false);
    } else {
      hoverOpenedAtRef.current = 0;
      openRef.current = true;
      setOpen(true);
    }
  };

  const handleDelayedClose = () => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      openRef.current = false;
      setOpen(false);
    }, 150);
  };

  useEffect(() => {
    setOpen(false);
    setFilter('');
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  useEffect(() => {
    return () => clearCloseTimer();
  }, []);

  const categoryMap = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const map = new Map<ToolCategory, ToolDefinition[]>();
    for (const cat of TOOL_CATEGORIES) {
      map.set(cat.id, []);
    }
    for (const tool of TOOL_REGISTRY) {
      if (q) {
        const hay = [
          tool.title.en,
          tool.title.hi,
          tool.shortTitle.en,
          tool.slug,
          ...tool.keywords
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) continue;
      }
      map.get(tool.category)?.push(tool);
    }
    return map;
  }, [filter]);

  const totalMatches = useMemo(() => {
    let count = 0;
    for (const list of categoryMap.values()) count += list.length;
    return count;
  }, [categoryMap]);

  const getCategoryMeta = (catId: ToolCategory) =>
    TOOL_CATEGORIES.find((c) => c.id === catId);

  return (
    <div
      ref={containerRef}
      className="relative"
      onMouseEnter={handleOpen}
      onMouseLeave={handleDelayedClose}
    >
      <button
        type="button"
        onClick={handleToggleClick}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`All Tools (${TOOL_REGISTRY.length} services)`}
        className={`cf-focus-ring inline-flex items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 text-[13px] font-medium transition ${
          open || pathname === '/'
            ? 'bg-[#7C3AED]/12 text-[#7C3AED] dark:text-[#C4B5FD]'
            : 'text-[var(--cf-text-secondary)] hover:bg-[var(--cf-subtle)] hover:text-[var(--cf-text)]'
        }`}
      >
        <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{dict.navAllTools}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 opacity-75 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          role="menu"
          aria-label="All CrownPrism tools by category"
          onMouseEnter={handleOpen}
          onMouseLeave={handleDelayedClose}
          className="fixed top-[58px] left-1/2 z-50 w-[min(1260px,calc(100vw-2rem))] -translate-x-1/2"
        >
          <div className="overflow-hidden rounded-[20px] border border-[var(--cf-border-strong)] bg-[#FFFFFF]/96 shadow-[0_24px_60px_rgba(12,10,20,0.16)] backdrop-blur-2xl dark:bg-[#141022]/96 dark:shadow-[0_24px_64px_rgba(0,0,0,0.68)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cf-border)] px-5 py-3">
              <div className="flex items-center gap-2.5">
                <span className="text-xs font-semibold text-[var(--cf-text)]">
                  All {TOOL_REGISTRY.length} Tools by Category
                </span>
                {filter ? (
                  <span className="rounded-full bg-[#7C3AED]/12 px-2 py-0.5 font-mono text-[10px] font-medium text-[#7C3AED] dark:text-[#C4B5FD]">
                    {totalMatches} shown
                  </span>
                ) : null}
              </div>

              <div className="flex items-center gap-3">
                <div className="relative w-60">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--cf-text-muted)]" />
                  <input
                    type="search"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    placeholder={`Filter ${TOOL_REGISTRY.length} tools…`}
                    aria-label="Filter tools in navigation dropdown"
                    className="cf-input w-full rounded-full py-1 pr-7 pl-8 text-xs"
                  />
                  {filter ? (
                    <button
                      type="button"
                      onClick={() => setFilter('')}
                      aria-label="Clear filter"
                      className="absolute top-1/2 right-2 -translate-y-1/2 text-[var(--cf-text-muted)] hover:text-[var(--cf-text)]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  ) : null}
                </div>

                <Link
                  href="/#directory"
                  onClick={() => setOpen(false)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#7C3AED] transition hover:underline dark:text-[#C4B5FD]"
                >
                  <span>Directory</span>
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </div>

            <div className="max-h-[76vh] overflow-y-auto p-5">
              {totalMatches === 0 ? (
                <p className="py-8 text-center text-xs text-[var(--cf-text-muted)]">
                  No services match &ldquo;{filter}&rdquo;.
                </p>
              ) : (
                <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
                  {MEGA_COLUMNS.map((colCategories, colIdx) => (
                    <div key={colIdx} className="space-y-5">
                      {colCategories.map((catId) => {
                        const meta = getCategoryMeta(catId);
                        const items = categoryMap.get(catId) ?? [];
                        if (!meta || items.length === 0) return null;
                        return (
                          <div key={catId} className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 border-b border-[var(--cf-border)] pb-1.5">
                              <div className="flex items-center gap-1.5">
                                <CategoryIcon category={catId} size={14} />
                                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--cf-text)]">
                                  {meta.label[locale]}
                                </span>
                              </div>
                              <span className="font-mono text-[10px] text-[var(--cf-text-muted)] cf-tabular">
                                {items.length}
                              </span>
                            </div>

                            <ul className="space-y-0.5">
                              {items.map((tool) => {
                                const isActive = pathname === `/${tool.slug}`;
                                const blocked = localOnlyMode && !tool.browserCapable;
                                return (
                                  <li key={tool.id}>
                                    <Link
                                      href={`/${tool.slug}`}
                                      role="menuitem"
                                      onClick={() => setOpen(false)}
                                      title={tool.description[locale]}
                                      className={`group flex items-center justify-between gap-2 rounded-[9px] px-2 py-1.5 text-xs transition ${
                                        isActive
                                          ? 'bg-[#7C3AED]/14 font-semibold text-[#7C3AED] dark:text-[#C4B5FD]'
                                          : blocked
                                            ? 'text-[var(--cf-text-muted)] opacity-60 hover:bg-[var(--cf-subtle)]'
                                            : 'text-[var(--cf-text-secondary)] hover:bg-[var(--cf-subtle)] hover:text-[var(--cf-text)]'
                                      }`}
                                    >
                                      <span className="flex min-w-0 items-center gap-2">
                                        <ToolIcon toolId={tool.id} category={tool.category} variant="inline" size="sm" />
                                        <span className="truncate">{tool.title[locale]}</span>
                                      </span>
                                      {localOnlyMode && tool.browserCapable ? (
                                        <HardDrive className="h-3 w-3 shrink-0 text-[#10B981]" aria-hidden="true" />
                                      ) : null}
                                    </Link>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function MobileAllToolsAccordion({
  locale,
  localOnlyMode,
  onSelect
}: {
  locale: Locale;
  localOnlyMode: boolean;
  onSelect: () => void;
}) {
  const pathname = usePathname();
  const [expandedCat, setExpandedCat] = useState<ToolCategory | null>('pdf');

  return (
    <div className="space-y-1.5 border-t border-[var(--cf-border)] pt-3">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cf-text-muted)]">
        All {TOOL_REGISTRY.length} Services by Category
      </div>
      <div className="max-h-[55vh] space-y-1 overflow-y-auto pr-1">
        {TOOL_CATEGORIES.map((cat) => {
          const items = TOOL_REGISTRY.filter((t) => t.category === cat.id);
          const isOpen = expandedCat === cat.id;
          return (
            <div key={cat.id} className="rounded-[12px] border border-[var(--cf-border)] bg-[var(--cf-surface)]">
              <button
                type="button"
                onClick={() => setExpandedCat(isOpen ? null : cat.id)}
                aria-expanded={isOpen}
                className="flex w-full items-center justify-between px-3 py-2 text-xs font-semibold text-[var(--cf-text)]"
              >
                <span className="inline-flex items-center gap-2">
                  <CategoryIcon category={cat.id} size={14} />
                  <span>{cat.label[locale]}</span>
                  <span className="font-mono text-[10px] font-normal text-[var(--cf-text-muted)]">
                    ({items.length})
                  </span>
                </span>
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </button>
              {isOpen ? (
                <div className="grid grid-cols-1 gap-0.5 border-t border-[var(--cf-border)] p-1.5 sm:grid-cols-2">
                  {items.map((tool) => {
                    const isActive = pathname === `/${tool.slug}`;
                    const blocked = localOnlyMode && !tool.browserCapable;
                    return (
                      <Link
                        key={tool.id}
                        href={`/${tool.slug}`}
                        onClick={onSelect}
                        className={`flex items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-xs ${
                          isActive
                            ? 'bg-[#7C3AED]/14 font-semibold text-[#7C3AED] dark:text-[#C4B5FD]'
                            : blocked
                              ? 'text-[var(--cf-text-muted)] opacity-60'
                              : 'text-[var(--cf-text-secondary)] hover:bg-[var(--cf-subtle)] hover:text-[var(--cf-text)]'
                        }`}
                      >
                        <ToolIcon toolId={tool.id} category={tool.category} variant="inline" size="sm" />
                        <span className="truncate">{tool.title[locale]}</span>
                      </Link>
                    );
                  })}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
