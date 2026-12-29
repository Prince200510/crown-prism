'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Globe,
  HardDrive,
  Menu,
  Monitor,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  X
} from 'lucide-react';
import { getDictionary } from '@crownprism/design-system';
import { CrownPrismLogo } from '@crownprism/ui';
import { fetchServerCapabilities } from '@/lib/apiClient';
import { useCrownStore } from '@/lib/store';
import { AllToolsMegaMenu, MobileAllToolsAccordion } from './AllToolsMegaMenu';
import { CommandPalette } from './CommandPalette';

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const hydrateFromStorage = useCrownStore((s) => s.hydrateFromStorage);
  const theme = useCrownStore((s) => s.theme);
  const setTheme = useCrownStore((s) => s.setTheme);
  const locale = useCrownStore((s) => s.locale);
  const setLocale = useCrownStore((s) => s.setLocale);
  const localOnlyMode = useCrownStore((s) => s.localOnlyMode);
  const setLocalOnlyMode = useCrownStore((s) => s.setLocalOnlyMode);
  const setCommandPaletteOpen = useCrownStore((s) => s.setCommandPaletteOpen);
  const setServerCapabilities = useCrownStore((s) => s.setServerCapabilities);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const dict = getDictionary(locale);

  useEffect(() => {
    hydrateFromStorage();
  }, [hydrateFromStorage]);

  useEffect(() => {
    if (localOnlyMode) return;
    let active = true;
    fetchServerCapabilities().then((caps) => {
      if (active) setServerCapabilities(caps);
    });
    return () => {
      active = false;
    };
  }, [localOnlyMode, setServerCapabilities]);

  useEffect(() => {
    const root = document.documentElement;
    const apply = (mode: 'light' | 'dark') => {
      root.classList.toggle('dark', mode === 'dark');
    };
    if (theme === 'system') {
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      apply(media.matches ? 'dark' : 'light');
      const handler = (e: MediaQueryListEvent) => apply(e.matches ? 'dark' : 'light');
      media.addEventListener('change', handler);
      return () => media.removeEventListener('change', handler);
    }
    apply(theme);
    return undefined;
  }, [theme]);

  const isCompress = pathname.includes('compress');
  const isWorkflows = pathname === '/workflows';
  const isAppKit = pathname === '/application-kit';
  const isDocs =
    pathname.includes('document') ||
    pathname === '/sheets' ||
    pathname === '/slides' ||
    pathname === '/word-to-pdf' ||
    pathname === '/office-to-pdf';
  const isImages =
    !isCompress &&
    (pathname.includes('image') ||
      pathname.includes('jpg') ||
      pathname.includes('png') ||
      pathname.includes('webp') ||
      pathname.includes('background') ||
      pathname.includes('gif') ||
      pathname.includes('face-blur') ||
      pathname.includes('scan'));
  const isPdf = !isCompress && !isDocs && !isImages && !isWorkflows && !isAppKit && pathname !== '/';

  const navItems = [
    { href: '/merge-pdf', label: dict.navPdf, match: isPdf },
    { href: '/create-document', label: dict.navDocuments, match: isDocs },
    { href: '/resize-image', label: dict.navImages, match: isImages },
    { href: '/compress-image', label: dict.navCompress, match: isCompress },
    { href: '/workflows', label: dict.navWorkflows, match: isWorkflows },
    { href: '/application-kit', label: dict.navApplicationKit, match: isAppKit }
  ];

  const cycleTheme = () => {
    if (theme === 'light') setTheme('dark');
    else if (theme === 'dark') setTheme('system');
    else setTheme('light');
  };

  return (
    <div className="min-h-screen flex flex-col text-[var(--cf-text)]">
      <header className="sticky top-0 z-40 border-b border-[var(--cf-border)] bg-[var(--cf-glass)] backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-[1360px] items-center justify-between gap-3 px-4 lg:px-6">
          <div className="flex items-center gap-5">
            <Link href="/" className="cf-focus-ring rounded-lg" aria-label="CrownPrism Home">
              <CrownPrismLogo size={28} />
            </Link>
            <div className="hidden md:block">
              <AllToolsMegaMenu locale={locale} localOnlyMode={localOnlyMode} />
            </div>
            <nav className="hidden lg:flex items-center gap-1" aria-label="Main navigation">
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`cf-focus-ring rounded-[10px] px-2.5 py-1.5 text-[13px] font-medium transition ${
                    item.match
                      ? 'bg-[#7C3AED]/12 text-[#7C3AED] dark:text-[#C4B5FD]'
                      : 'text-[var(--cf-text-secondary)] hover:bg-[var(--cf-subtle)] hover:text-[var(--cf-text)]'
                  }`}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              className="cf-focus-ring hidden sm:inline-flex items-center gap-2 rounded-[12px] border border-[var(--cf-border-strong)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-text-secondary)] hover:border-[#7C3AED]/50"
              aria-label="Open search and command palette"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden md:inline">{dict.commandPaletteHint}</span>
              <kbd className="rounded bg-[var(--cf-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--cf-text-muted)]">
                Ctrl+K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setLocalOnlyMode(!localOnlyMode)}
              title={localOnlyMode ? dict.localOnlyEnabled : dict.localOnlyDisabled}
              aria-pressed={localOnlyMode}
              className={`cf-focus-ring inline-flex items-center gap-1.5 rounded-[12px] border px-2.5 py-1.5 text-xs font-medium transition ${
                localOnlyMode
                  ? 'border-[#10B981]/50 bg-[#10B981]/12 text-[#059669] dark:text-[#34D399]'
                  : 'border-[var(--cf-border-strong)] bg-[var(--cf-surface)] text-[var(--cf-text-secondary)] hover:text-[var(--cf-text)]'
              }`}
            >
              {localOnlyMode ? <HardDrive className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5 text-[#7C3AED]" />}
              <span className="hidden md:inline">{localOnlyMode ? 'Local-Only' : 'Device-First'}</span>
            </button>

            <button
              type="button"
              onClick={() => setLocale(locale === 'en' ? 'hi' : 'en')}
              aria-label="Switch language"
              className="cf-focus-ring inline-flex items-center gap-1 rounded-[12px] border border-[var(--cf-border-strong)] bg-[var(--cf-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--cf-text-secondary)] hover:text-[var(--cf-text)]"
            >
              <Globe className="h-3.5 w-3.5" />
              <span>{locale === 'en' ? 'EN' : 'हिन्दी'}</span>
            </button>

            <button
              type="button"
              onClick={cycleTheme}
              aria-label={`Theme: ${theme}`}
              title={`Theme: ${theme}`}
              className="cf-focus-ring inline-flex h-8 w-8 items-center justify-center rounded-[12px] border border-[var(--cf-border-strong)] bg-[var(--cf-surface)] text-[var(--cf-text-secondary)] hover:text-[var(--cf-text)]"
            >
              {theme === 'light' ? (
                <Sun className="h-4 w-4" />
              ) : theme === 'dark' ? (
                <Moon className="h-4 w-4" />
              ) : (
                <Monitor className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label="Toggle navigation menu"
              className="cf-focus-ring inline-flex h-8 w-8 items-center justify-center rounded-[12px] border border-[var(--cf-border-strong)] bg-[var(--cf-surface)] lg:hidden"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen ? (
          <div className="border-t border-[var(--cf-border)] bg-[var(--cf-surface)] px-4 py-3 space-y-3 backdrop-blur-xl lg:hidden">
            <div className="flex flex-wrap gap-2">
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-[10px] border border-[var(--cf-border)] px-3 py-1.5 text-xs font-medium text-[var(--cf-text)]"
                >
                  {item.label}
                </Link>
              ))}
            </div>
            <MobileAllToolsAccordion
              locale={locale}
              localOnlyMode={localOnlyMode}
              onSelect={() => setMobileMenuOpen(false)}
            />
          </div>
        ) : null}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-[var(--cf-border)] bg-[var(--cf-glass)] py-5 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1360px] flex-col items-start justify-between gap-3 px-4 text-xs text-[var(--cf-text-secondary)] sm:flex-row sm:items-center lg:px-6">
          <div className="flex items-center gap-3">
            <CrownPrismLogo size={20} />
            <span>{dict.brandTagline}</span>
          </div>
          <p>{dict.privacyGuarantee}</p>
        </div>
      </footer>

      <CommandPalette />
    </div>
  );
}
