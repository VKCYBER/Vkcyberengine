import { useCallback, useEffect, useRef, useState } from 'react';
import { Menu, Moon, Plus, Sun, X } from 'lucide-react';
import type {
  AuthStatus,
  GitHubEvent,
  GitHubRepo,
  GitHubUser,
  NavSection,
  RateLimitInfo,
  RepoBlueprint,
  RepoCustomMeta,
  ToastMessage,
  VKcyberSettings,
} from './types/github';
import {
  DEFAULT_SETTINGS,
  clearAllWorkspaceData,
  loadBlueprints,
  loadRepoMeta,
  loadSettings,
  saveBlueprints,
  saveRepoMeta,
  saveSettings,
} from './lib/storage';
import { Sidebar } from './components/Sidebar';
import { DashboardView } from './components/DashboardView';
import { RepositoriesView } from './components/RepositoriesView';
import { RepoInspectorDrawer } from './components/RepoInspectorDrawer';
import { NewRepoModal } from './components/NewRepoModal';
import { ToolsView } from './components/ToolsView';
import { SettingsView } from './components/SettingsView';

const SECTION_LABELS: Record<NavSection, string> = {
  dashboard: 'Dashboard',
  repositories: 'Repositories',
  tools: 'Tools',
  settings: 'Settings',
};

function getSystemDark(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );
}

export default function App() {
  const [settings, setSettings] = useState<VKcyberSettings>(() => loadSettings());
  const [activeSection, setActiveSection] = useState<NavSection>(() => loadSettings().defaultView);
  const [repoMeta, setRepoMeta] = useState<Record<string, RepoCustomMeta>>(() => loadRepoMeta());
  const [blueprints, setBlueprints] = useState<RepoBlueprint[]>(() => loadBlueprints());
  const [systemDark, setSystemDark] = useState<boolean>(getSystemDark);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [authStatus, setAuthStatus] = useState<AuthStatus>({
    connected: false,
    oauthConfigured: false,
    user: null,
  });
  const [oauthConnecting, setOauthConnecting] = useState(false);

  const [profile, setProfile] = useState<GitHubUser | null>(null);
  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [events, setEvents] = useState<GitHubEvent[]>([]);
  const [rateLimit, setRateLimit] = useState<RateLimitInfo | null>(null);
  const [loadingData, setLoadingData] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [lastSynced, setLastSynced] = useState<Date | null>(null);

  const [selectedRepo, setSelectedRepo] = useState<GitHubRepo | null>(null);
  const [newRepoOpen, setNewRepoOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const isDark = settings.theme === 'dark' || (settings.theme === 'system' && systemDark);
  const activeUsername = authStatus.connected && authStatus.user
    ? authStatus.user.login
    : settings.githubUsername;

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'neutral') => {
    setToast({ id: crypto.randomUUID(), text, tone });
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4000);
  }, []);

  const copyText = useCallback(
    async (text: string, label: string) => {
      try {
        await navigator.clipboard.writeText(text);
        notify(`Copied ${label} to clipboard.`, 'success');
      } catch {
        notify(`Could not copy ${label}.`, 'error');
      }
    },
    [notify],
  );

  // Sync Tailwind dark mode class
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  // Listen to OS color scheme changes
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Persist workspace settings/meta/blueprints
  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveRepoMeta(repoMeta);
  }, [repoMeta]);

  useEffect(() => {
    saveBlueprints(blueprints);
  }, [blueprints]);

  const stopOAuthPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const fetchAuthStatus = useCallback(async () => {
    try {
      const resp = await fetch('/api/auth/status', { credentials: 'include' });
      if (!resp.ok) return null;
      const status = (await resp.json()) as AuthStatus;
      setAuthStatus(status);
      return status;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    fetchAuthStatus();
  }, [fetchAuthStatus]);

  // Strict same-origin OAuth popup listener
  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopOAuthPolling();
        popupRef.current = null;
        setOauthConnecting(false);
        const status = await fetchAuthStatus();
        if (status?.connected) {
          notify(`Connected GitHub as @${status.user?.login || 'user'}.`, 'success');
        }
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopOAuthPolling();
        popupRef.current = null;
        setOauthConnecting(false);
        notify(event.data.error || 'GitHub authentication failed.', 'error');
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      stopOAuthPolling();
    };
  }, [fetchAuthStatus, notify]);

  const loadGitHubData = useCallback(
    async (username: string, opts: { bypassCache?: boolean; silent?: boolean } = {}) => {
      const qs = opts.bypassCache ? '?refresh=1' : '';
      if (opts.silent) {
        setRefreshing(true);
      } else {
        setLoadingData(true);
      }
      setDataError(null);

      try {
        const useAuthRepos = authStatus.connected && authStatus.user?.login === username;
        const [profileResp, reposResp, eventsResp] = await Promise.all([
          fetch(`/api/github/profile/${encodeURIComponent(username)}${qs}`, { credentials: 'include' }),
          fetch(
            useAuthRepos
              ? `/api/github/me/repos${qs}`
              : `/api/github/repos/${encodeURIComponent(username)}${qs}`,
            { credentials: 'include' },
          ),
          fetch(`/api/github/events/${encodeURIComponent(username)}${qs}`, { credentials: 'include' }),
        ]);

        const [profileJson, reposJson, eventsJson] = await Promise.all([
          profileResp.json(),
          reposResp.json(),
          eventsResp.json(),
        ]);

        if (profileResp.status === 404) {
          throw new Error(`GitHub user "@${username}" was not found.`);
        }
        if (profileResp.status === 403 || reposResp.status === 403) {
          throw new Error(
            'GitHub API rate limit reached. Connect GitHub OAuth for a 5,000 req/hr quota or wait for the reset window.',
          );
        }
        if (!profileResp.ok) {
          throw new Error(profileJson.error || 'Failed to load GitHub profile.');
        }

        setProfile(profileJson.data as GitHubUser);
        setRepos(Array.isArray(reposJson.data) ? (reposJson.data as GitHubRepo[]) : []);
        setEvents(Array.isArray(eventsJson.data) ? (eventsJson.data as GitHubEvent[]) : []);
        const rl = (reposJson.rateLimit || profileJson.rateLimit) as RateLimitInfo | undefined;
        if (rl) setRateLimit(rl);
        setLastSynced(new Date());
      } catch (err) {
        setDataError(err instanceof Error ? err.message : 'Unable to sync with GitHub.');
      } finally {
        setLoadingData(false);
        setRefreshing(false);
      }
    },
    [authStatus.connected, authStatus.user?.login],
  );

  // Initial & username-change fetch
  useEffect(() => {
    loadGitHubData(activeUsername);
  }, [activeUsername, loadGitHubData]);

  // Real-time auto-refresh polling
  useEffect(() => {
    if (!settings.autoRefreshSec || settings.autoRefreshSec <= 0) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadGitHubData(activeUsername, { bypassCache: true, silent: true });
      }
    }, settings.autoRefreshSec * 1000);
    return () => window.clearInterval(id);
  }, [settings.autoRefreshSec, activeUsername, loadGitHubData]);

  const handleConnectOAuth = async () => {
    setOauthConnecting(true);
    try {
      const resp = await fetch('/api/auth/url', { credentials: 'include' });
      const json = (await resp.json()) as { url?: string; error?: string };
      if (!resp.ok || !json.url) {
        setOauthConnecting(false);
        notify(
          json.error ||
            'Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Settings > Secrets to enable OAuth.',
          'error',
        );
        setActiveSection('settings');
        return;
      }

      const popup = window.open(json.url, 'oauth_popup', 'width=600,height=720');
      if (!popup) {
        setOauthConnecting(false);
        notify('Please allow popups for this site to connect GitHub OAuth.', 'error');
        return;
      }
      popupRef.current = popup;
      stopOAuthPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopOAuthPolling();
        popupRef.current = null;
        setOauthConnecting(false);
        const status = await fetchAuthStatus();
        if (status?.connected) {
          notify(`Connected GitHub as @${status.user?.login || 'user'}.`, 'success');
        }
      }, 500);
    } catch {
      setOauthConnecting(false);
      notify('Unable to start GitHub OAuth flow.', 'error');
    }
  };

  const handleDisconnectOAuth = async () => {
    try {
      const resp = await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
      if (!resp.ok) throw new Error('Logout failed');
      setAuthStatus((prev) => ({ ...prev, connected: false, user: null }));
      notify('Disconnected GitHub OAuth session.', 'success');
    } catch {
      notify('Could not disconnect OAuth session.', 'error');
    }
  };

  const handleTogglePin = (fullName: string) => {
    setRepoMeta((prev) => ({
      ...prev,
      [fullName]: {
        ...prev[fullName],
        pinned: !prev[fullName]?.pinned,
      },
    }));
  };

  const handleSaveMeta = (fullName: string, next: RepoCustomMeta) => {
    setRepoMeta((prev) => ({ ...prev, [fullName]: next }));
  };

  const handleToggleThemeQuick = () => {
    setSettings((prev) => ({
      ...prev,
      theme: isDark ? 'light' : 'dark',
    }));
  };

  const handleUpdateSettings = (patch: Partial<VKcyberSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleClearCache = async () => {
    try {
      await fetch('/api/github/cache/clear', { method: 'POST', credentials: 'include' });
      await loadGitHubData(activeUsername, { bypassCache: true, silent: true });
      notify('Server cache cleared and data refreshed.', 'success');
    } catch {
      notify('Could not clear server cache.', 'error');
    }
  };

  const handleImportWorkspace = (data: {
    settings?: Partial<VKcyberSettings>;
    repoMeta?: Record<string, RepoCustomMeta>;
    blueprints?: RepoBlueprint[];
  }) => {
    if (data.settings) setSettings((prev) => ({ ...prev, ...data.settings }));
    if (data.repoMeta) setRepoMeta(data.repoMeta);
    if (data.blueprints) setBlueprints(data.blueprints);
  };

  const handleResetWorkspace = () => {
    clearAllWorkspaceData();
    setSettings(DEFAULT_SETTINGS);
    setRepoMeta({});
    setBlueprints([]);
    setActiveSection('dashboard');
    notify('Workspace reset to defaults.', 'success');
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        user={profile}
        activeUsername={activeUsername}
        isOAuthConnected={authStatus.connected}
        repoCount={repos.length}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean single-row top header */}
        <header className="sticky top-0 z-30 h-16 flex items-center justify-between gap-4 px-4 sm:px-8 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-950/90 backdrop-blur-sm">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="font-display font-semibold text-slate-900 dark:text-white whitespace-nowrap shrink-0">
                VKcyber
              </span>
              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                /
              </span>
              <span className="text-slate-600 dark:text-slate-300 truncate">
                {SECTION_LABELS[activeSection]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleThemeQuick}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDark ? 'Light mode' : 'Dark mode'}
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setNewRepoOpen(true)}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-slate-900 text-white dark:bg-blue-600 text-xs font-medium hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <Plus className="h-3.5 w-3.5" />
              New Repo
            </button>
          </div>
        </header>

        {/* Main workspace viewport */}
        <main className="flex-1 px-4 py-6 sm:px-8 sm:py-8 max-w-[1440px] w-full mx-auto">
          {activeSection === 'dashboard' && (
            <DashboardView
              user={profile}
              repos={repos}
              events={events}
              activeUsername={activeUsername}
              isOAuthConnected={authStatus.connected}
              oauthConfigured={authStatus.oauthConfigured}
              loading={loadingData}
              refreshing={refreshing}
              error={dataError}
              lastSynced={lastSynced}
              rateLimit={rateLimit}
              autoRefreshSec={settings.autoRefreshSec}
              isDark={isDark}
              onChangeUsername={(u) => handleUpdateSettings({ githubUsername: u })}
              onConnectOAuth={handleConnectOAuth}
              onRefresh={() => loadGitHubData(activeUsername, { bypassCache: true, silent: true })}
              onSelectRepo={setSelectedRepo}
              onViewAllRepos={() => setActiveSection('repositories')}
            />
          )}

          {activeSection === 'repositories' && (
            <RepositoriesView
              repos={repos}
              repoMeta={repoMeta}
              blueprints={blueprints}
              density={settings.density}
              showForksDefault={settings.showForks}
              loading={loadingData}
              onSelectRepo={setSelectedRepo}
              onTogglePin={handleTogglePin}
              onOpenNewRepo={() => setNewRepoOpen(true)}
              onDeleteBlueprint={(id) =>
                setBlueprints((prev) => prev.filter((b) => b.id !== id))
              }
              onCopyText={copyText}
            />
          )}

          {activeSection === 'tools' && (
            <ToolsView
              repos={repos}
              activeUsername={activeUsername}
              rateLimit={rateLimit}
              onCopyText={copyText}
              onNotify={notify}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsView
              settings={settings}
              isOAuthConnected={authStatus.connected}
              oauthConfigured={authStatus.oauthConfigured}
              oauthUserLogin={authStatus.user?.login ?? null}
              oauthConnecting={oauthConnecting}
              repoMeta={repoMeta}
              blueprints={blueprints}
              onUpdateSettings={handleUpdateSettings}
              onConnectOAuth={handleConnectOAuth}
              onDisconnectOAuth={handleDisconnectOAuth}
              onClearCache={handleClearCache}
              onImportWorkspace={handleImportWorkspace}
              onResetWorkspace={handleResetWorkspace}
              onCopyText={copyText}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Repo Inspector Drawer */}
      <RepoInspectorDrawer
        repo={selectedRepo}
        meta={selectedRepo ? repoMeta[selectedRepo.full_name] || {} : {}}
        deployDomainTemplate={settings.deployDomainTemplate}
        isOAuthConnected={authStatus.connected}
        onClose={() => setSelectedRepo(null)}
        onSaveMeta={handleSaveMeta}
        onCopyText={copyText}
        onRepoUpdated={(updated) => {
          setRepos((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
          setSelectedRepo(updated);
        }}
        onNotify={notify}
      />

      {/* New Repo Modal */}
      <NewRepoModal
        open={newRepoOpen}
        isOAuthConnected={authStatus.connected}
        defaultBranch={settings.defaultBranch}
        defaultVisibility={settings.defaultVisibility}
        onClose={() => setNewRepoOpen(false)}
        onCreatedRemote={(created) => {
          setRepos((prev) => [created, ...prev]);
          setSelectedRepo(created);
        }}
        onSavedBlueprint={(bp) => setBlueprints((prev) => [bp, ...prev])}
        onNotify={notify}
      />

      {/* Toast notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-[60] flex items-center gap-3 rounded-lg border px-4 py-3 text-sm shadow-lg ${
            toast.tone === 'error'
              ? 'border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950 text-red-800 dark:text-red-200'
              : toast.tone === 'success'
              ? 'border-emerald-200 dark:border-emerald-900/70 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100'
              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100'
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss message"
            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
