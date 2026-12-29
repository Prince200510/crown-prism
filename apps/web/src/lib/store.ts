import type { InspectedFile, Locale, ServerCapabilities, ThemeMode } from '@crownprism/shared-types';
import { create } from 'zustand';

export interface WorkspaceFileEntry {
  inspected: InspectedFile;
  file: File;
}

interface CrownPrismState {
  theme: ThemeMode;
  locale: Locale;
  localOnlyMode: boolean;
  commandPaletteOpen: boolean;
  recentToolIds: string[];
  favoriteToolIds: string[];
  toolSettingsCache: Record<string, Record<string, string | number | boolean>>;
  stagedFiles: WorkspaceFileEntry[];
  serverCapabilities: ServerCapabilities | null;
  hydrated: boolean;

  hydrateFromStorage: () => void;
  setTheme: (theme: ThemeMode) => void;
  setLocale: (locale: Locale) => void;
  setLocalOnlyMode: (enabled: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  recordRecentTool: (toolId: string) => void;
  toggleFavoriteTool: (toolId: string) => void;
  saveToolSettings: (toolId: string, settings: Record<string, string | number | boolean>) => void;
  setStagedFiles: (files: WorkspaceFileEntry[]) => void;
  addStagedFiles: (files: WorkspaceFileEntry[]) => void;
  removeStagedFile: (id: string) => void;
  clearStagedFiles: () => void;
  setServerCapabilities: (caps: ServerCapabilities | null) => void;
}

const PREFS_KEY = 'crownprism_prefs_v1';

interface PersistedPrefs {
  theme: ThemeMode;
  locale: Locale;
  localOnlyMode: boolean;
  recentToolIds: string[];
  favoriteToolIds: string[];
  toolSettingsCache: Record<string, Record<string, string | number | boolean>>;
}

function persistPrefs(state: Partial<PersistedPrefs>) {
  if (typeof window === 'undefined') return;
  try {
    const existingRaw = window.localStorage.getItem(PREFS_KEY);
    const existing = existingRaw ? (JSON.parse(existingRaw) as Partial<PersistedPrefs>) : {};
    const merged = { ...existing, ...state };
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(merged));
  } catch {
    void 0;
  }
}

export const useCrownStore = create<CrownPrismState>((set, get) => ({
  theme: 'system',
  locale: 'en',
  localOnlyMode: false,
  commandPaletteOpen: false,
  recentToolIds: [],
  favoriteToolIds: ['merge-pdf', 'compress-image', 'application-kit', 'create-document'],
  toolSettingsCache: {},
  stagedFiles: [],
  serverCapabilities: null,
  hydrated: false,

  hydrateFromStorage: () => {
    if (typeof window === 'undefined' || get().hydrated) return;
    try {
      const raw = window.localStorage.getItem(PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedPrefs>;
        set({
          theme: parsed.theme ?? 'system',
          locale: parsed.locale ?? 'en',
          localOnlyMode: Boolean(parsed.localOnlyMode),
          recentToolIds: Array.isArray(parsed.recentToolIds) ? parsed.recentToolIds.slice(0, 12) : [],
          favoriteToolIds: Array.isArray(parsed.favoriteToolIds)
            ? parsed.favoriteToolIds
            : ['merge-pdf', 'compress-image', 'application-kit', 'create-document'],
          toolSettingsCache: parsed.toolSettingsCache ?? {},
          hydrated: true
        });
        return;
      }
    } catch {
      void 0;
    }
    set({ hydrated: true });
  },

  setTheme: (theme) => {
    set({ theme });
    persistPrefs({ theme });
  },

  setLocale: (locale) => {
    set({ locale });
    persistPrefs({ locale });
  },

  setLocalOnlyMode: (localOnlyMode) => {
    set({ localOnlyMode });
    persistPrefs({ localOnlyMode });
  },

  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),

  recordRecentTool: (toolId) => {
    const next = [toolId, ...get().recentToolIds.filter((id) => id !== toolId)].slice(0, 8);
    set({ recentToolIds: next });
    persistPrefs({ recentToolIds: next });
  },

  toggleFavoriteTool: (toolId) => {
    const current = get().favoriteToolIds;
    const next = current.includes(toolId)
      ? current.filter((id) => id !== toolId)
      : [toolId, ...current];
    set({ favoriteToolIds: next });
    persistPrefs({ favoriteToolIds: next });
  },

  saveToolSettings: (toolId, settings) => {
    const safe: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(settings)) {
      if (k.toLowerCase().includes('password') || k.toLowerCase().includes('secret')) continue;
      safe[k] = v;
    }
    const cache = { ...get().toolSettingsCache, [toolId]: safe };
    set({ toolSettingsCache: cache });
    persistPrefs({ toolSettingsCache: cache });
  },

  setStagedFiles: (stagedFiles) => set({ stagedFiles }),
  addStagedFiles: (files) => set({ stagedFiles: [...get().stagedFiles, ...files] }),
  removeStagedFile: (id) => set({ stagedFiles: get().stagedFiles.filter((f) => f.inspected.id !== id) }),
  clearStagedFiles: () => set({ stagedFiles: [] }),
  setServerCapabilities: (serverCapabilities) => set({ serverCapabilities })
}));
