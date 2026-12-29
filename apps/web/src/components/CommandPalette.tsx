'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Globe, HardDrive, Moon, Search, Shield, Sun, X } from 'lucide-react';
import { searchTools } from '@crownprism/tool-registry';
import { ToolIcon } from '@crownprism/ui';
import { useCrownStore } from '@/lib/store';

export function CommandPalette() {
  const router = useRouter();
  const open = useCrownStore((s) => s.commandPaletteOpen);
  const setOpen = useCrownStore((s) => s.setCommandPaletteOpen);
  const locale = useCrownStore((s) => s.locale);
  const setLocale = useCrownStore((s) => s.setLocale);
  const theme = useCrownStore((s) => s.theme);
  const setTheme = useCrownStore((s) => s.setTheme);
  const localOnlyMode = useCrownStore((s) => s.localOnlyMode);
  const setLocalOnlyMode = useCrownStore((s) => s.setLocalOnlyMode);

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const results = useMemo(() => searchTools(query, locale).slice(0, 12), [query, locale]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!open);
      } else if (e.key === 'Escape' && open) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setOpen]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 p-4 pt-20 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={() => setOpen(false)}
    >
      <div
        className="cf-surface w-full max-w-2xl overflow-hidden rounded-[20px] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[var(--cf-border)] px-4 py-3">
          <Search className="h-4 w-4 text-[var(--cf-text-muted)]" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((prev) => Math.min(results.length - 1, prev + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((prev) => Math.max(0, prev - 1));
              } else if (e.key === 'Enter' && results[activeIndex]) {
                e.preventDefault();
                router.push(`/${results[activeIndex].slug}`);
                setOpen(false);
              }
            }}
            placeholder={locale === 'hi' ? 'टूल, प्रारूप या कमांड खोजें…' : 'Jump to any tool, format, or setting…'}
            className="w-full bg-transparent text-sm text-[var(--cf-text)] placeholder:text-[var(--cf-text-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close command palette"
            className="rounded-lg p-1 text-[var(--cf-text-muted)] hover:bg-[var(--cf-subtle)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2">
          {results.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-[var(--cf-text-secondary)]">
              No matching tools found.
            </p>
          ) : (
            results.map((tool, idx) => (
              <button
                key={tool.id}
                type="button"
                onClick={() => {
                  router.push(`/${tool.slug}`);
                  setOpen(false);
                }}
                onMouseEnter={() => setActiveIndex(idx)}
                className={`flex w-full items-center justify-between gap-3 rounded-[12px] px-3 py-2.5 text-left transition ${
                  idx === activeIndex ? 'bg-[#7C3AED]/12 text-[var(--cf-text)]' : 'hover:bg-[var(--cf-subtle)]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <ToolIcon toolId={tool.id} category={tool.category} variant="badge" size="sm" />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-[var(--cf-text)]">{tool.title[locale]}</div>
                    <div className="truncate text-xs text-[var(--cf-text-secondary)]">{tool.description[locale]}</div>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-[11px] uppercase text-[var(--cf-text-muted)]">
                  /{tool.slug}
                </span>
              </button>
            ))
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--cf-border)] bg-[var(--cf-subtle)] px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLocalOnlyMode(!localOnlyMode)}
              className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--cf-border-strong)] bg-[var(--cf-surface)] px-2.5 py-1 font-medium text-[var(--cf-text)]"
            >
              {localOnlyMode ? <HardDrive className="h-3.5 w-3.5 text-[#10B981]" /> : <Shield className="h-3.5 w-3.5 text-[#7C3AED]" />}
              {localOnlyMode ? 'Disable Local-Only' : 'Enable Local-Only'}
            </button>
            <button
              type="button"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--cf-border-strong)] bg-[var(--cf-surface)] px-2.5 py-1 font-medium text-[var(--cf-text)]"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              Toggle Theme
            </button>
            <button
              type="button"
              onClick={() => setLocale(locale === 'en' ? 'hi' : 'en')}
              className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--cf-border-strong)] bg-[var(--cf-surface)] px-2.5 py-1 font-medium text-[var(--cf-text)]"
            >
              <Globe className="h-3.5 w-3.5" />
              {locale === 'en' ? 'हिन्दी' : 'English'}
            </button>
          </div>
          <span className="font-mono text-[11px] text-[var(--cf-text-muted)]">↑↓ navigate · ↵ open · esc close</span>
        </div>
      </div>
    </div>
  );
}
