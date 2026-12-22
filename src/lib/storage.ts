import type { RepoBlueprint, RepoCustomMeta, VKcyberSettings } from '../types/github';

const SETTINGS_KEY = 'vkcyber_settings_v1';
const REPO_META_KEY = 'vkcyber_repo_meta_v1';
const BLUEPRINTS_KEY = 'vkcyber_blueprints_v1';

export const DEFAULT_SETTINGS: VKcyberSettings = {
  theme: 'system',
  density: 'comfortable',
  defaultView: 'dashboard',
  githubUsername: 'octocat',
  activeRepoSlug: '',
  savedRepos: [],
  fetchMode: 'direct',
  autoRefreshSec: 60,
  defaultBranch: 'main',
  defaultVisibility: 'public',
  deployDomainTemplate: 'https://{owner}.github.io/{repo}',
  showForks: true,
};

export function loadSettings(): VKcyberSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<VKcyberSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      activeRepoSlug: typeof parsed.activeRepoSlug === 'string' ? parsed.activeRepoSlug : '',
      savedRepos: Array.isArray(parsed.savedRepos)
        ? parsed.savedRepos.filter((s): s is string => typeof s === 'string').slice(0, 12)
        : [],
      fetchMode: parsed.fetchMode === 'proxy' ? 'proxy' : 'direct',
      theme:
        parsed.theme === 'light' || parsed.theme === 'dark' || parsed.theme === 'system'
          ? parsed.theme
          : DEFAULT_SETTINGS.theme,
      density:
        parsed.density === 'comfortable' || parsed.density === 'compact'
          ? parsed.density
          : DEFAULT_SETTINGS.density,
      defaultView:
        parsed.defaultView === 'dashboard' ||
        parsed.defaultView === 'repositories' ||
        parsed.defaultView === 'tools' ||
        parsed.defaultView === 'settings'
          ? parsed.defaultView
          : DEFAULT_SETTINGS.defaultView,
      autoRefreshSec:
        typeof parsed.autoRefreshSec === 'number' &&
        [0, 30, 60, 300].includes(parsed.autoRefreshSec)
          ? parsed.autoRefreshSec
          : DEFAULT_SETTINGS.autoRefreshSec,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: VKcyberSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadRepoMeta(): Record<string, RepoCustomMeta> {
  try {
    const raw = localStorage.getItem(REPO_META_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, RepoCustomMeta>) : {};
  } catch {
    return {};
  }
}

export function saveRepoMeta(meta: Record<string, RepoCustomMeta>): void {
  try {
    localStorage.setItem(REPO_META_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadBlueprints(): RepoBlueprint[] {
  try {
    const raw = localStorage.getItem(BLUEPRINTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RepoBlueprint[]) : [];
  } catch {
    return [];
  }
}

export function saveBlueprints(list: RepoBlueprint[]): void {
  try {
    localStorage.setItem(BLUEPRINTS_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearAllWorkspaceData(): void {
  try {
    localStorage.removeItem(SETTINGS_KEY);
    localStorage.removeItem(REPO_META_KEY);
    localStorage.removeItem(BLUEPRINTS_KEY);
  } catch {
    // Ignore
  }
}
