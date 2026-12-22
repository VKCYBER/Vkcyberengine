import { useCallback, useEffect, useRef, useState } from 'react';
import { Menu, Moon, Plus, Sun, X } from 'lucide-react';
import type {
  AuthStatus,
  GitHubBranch,
  GitHubCommit,
  GitHubContributor,
  GitHubEvent,
  GitHubRelease,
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
import { fetchGitHubJson, parseGitHubTarget } from './lib/githubClient';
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

  // Account-level state
  const [profile, setProfile] = useState<GitHubUser | null>(null);
  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [events, setEvents] = useState<GitHubEvent[]>([]);

  // Active Repository Mode state
  const [activeRepo, setActiveRepo] = useState<GitHubRepo | null>(null);
  const [repoLanguages, setRepoLanguages] = useState<Record<string, number>>({});
  const [repoCommits, setRepoCommits] = useState<GitHubCommit[]>([]);
  const [repoBranches, setRepoBranches] = useState<GitHubBranch[]>([]);
  const [repoReleases, setRepoReleases] = useState<GitHubRelease[]>([]);
  const [repoContributors, setRepoContributors] = useState<GitHubContributor[]>([]);

  const [rateLimit, setRateLimit] = useState<RateLimitInfo | null>(null);
  const [fetchSource, setFetchSource] = useState<'direct' | 'proxy' | null>(null);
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
  const activeUsername =
    authStatus.connected && authStatus.user && !settings.activeRepoSlug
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

  const loadWorkspaceData = useCallback(
    async (
      targetUsername: string,
      targetRepoSlug: string,
      opts: { bypassCache?: boolean; silent?: boolean } = {},
    ) => {
      if (opts.silent) {
        setRefreshing(true);
      } else {
        setLoadingData(true);
      }
      setDataError(null);

      const mode = settings.fetchMode;
      const isOAuth = authStatus.connected;

      try {
        if (targetRepoSlug && targetRepoSlug.includes('/')) {
          const [owner, repoName] = targetRepoSlug.split('/');
          const encOwner = encodeURIComponent(owner);
          const encRepo = encodeURIComponent(repoName);

          const [repoRes, langRes, commitsRes, branchRes, relRes, contribRes, profileRes, reposRes] =
            await Promise.all([
              fetchGitHubJson<GitHubRepo>({
                directPath: `/repos/${encOwner}/${encRepo}`,
                proxyPath: `/api/github/repo/${encOwner}/${encRepo}`,
                mode,
                isOAuthConnected: isOAuth,
                bypassCache: opts.bypassCache,
              }),
              fetchGitHubJson<Record<string, number>>({
                directPath: `/repos/${encOwner}/${encRepo}/languages`,
                proxyPath: `/api/github/repo/${encOwner}/${encRepo}/languages`,
                mode,
                isOAuthConnected: isOAuth,
                bypassCache: opts.bypassCache,
              }),
              fetchGitHubJson<GitHubCommit[]>({
                directPath: `/repos/${encOwner}/${encRepo}/commits?per_page=30`,
                proxyPath: `/api/github/repo/${encOwner}/${encRepo}/commits?per_page=30`,
                mode,
                isOAuthConnected: isOAuth,
                bypassCache: opts.bypassCache,
              }),
              fetchGitHubJson<GitHubBranch[]>({
                directPath: `/repos/${encOwner}/${encRepo}/branches?per_page=30`,
                proxyPath: `/api/github/repo/${encOwner}/${encRepo}/branches`,
                mode,
                isOAuthConnected: isOAuth,
                bypassCache: opts.bypassCache,
              }),
              fetchGitHubJson<GitHubRelease[]>({
                directPath: `/repos/${encOwner}/${encRepo}/releases?per_page=10`,
                proxyPath: `/api/github/repo/${encOwner}/${encRepo}/releases`,
                mode,
                isOAuthConnected: isOAuth,
                bypassCache: opts.bypassCache,
              }),
              fetchGitHubJson<GitHubContributor[]>({
                directPath: `/repos/${encOwner}/${encRepo}/contributors?per_page=12`,
                proxyPath: `/api/github/repo/${encOwner}/${encRepo}/contributors`,
                mode,
                isOAuthConnected: isOAuth,
                bypassCache: opts.bypassCache,
              }),
              fetchGitHubJson<GitHubUser>({
                directPath: `/users/${encOwner}`,
                proxyPath: `/api/github/profile/${encOwner}`,
                mode,
                isOAuthConnected: isOAuth,
                bypassCache: opts.bypassCache,
              }),
              fetchGitHubJson<GitHubRepo[]>({
                directPath: `/users/${encOwner}/repos?per_page=100&sort=updated`,
                proxyPath: `/api/github/repos/${encOwner}`,
                mode,
                isOAuthConnected: isOAuth,
                bypassCache: opts.bypassCache,
              }),
            ]);

          if (repoRes.status === 404) {
            throw new Error(`Repository "${targetRepoSlug}" was not found or is private.`);
          }
          if (repoRes.status === 403) {
            throw new Error(
              'GitHub API rate limit reached. Switch fetch mode in Settings or connect GitHub OAuth for a 5,000 req/hr quota.',
            );
          }
          if (!repoRes.ok || !repoRes.data) {
            throw new Error(`Unable to load repository "${targetRepoSlug}".`);
          }

          setActiveRepo(repoRes.data);
          setRepoLanguages(langRes.ok && langRes.data ? langRes.data : {});
          setRepoCommits(commitsRes.ok && Array.isArray(commitsRes.data) ? commitsRes.data : []);
          setRepoBranches(branchRes.ok && Array.isArray(branchRes.data) ? branchRes.data : []);
          setRepoReleases(relRes.ok && Array.isArray(relRes.data) ? relRes.data : []);
          setRepoContributors(contribRes.ok && Array.isArray(contribRes.data) ? contribRes.data : []);
          if (profileRes.ok && profileRes.data) setProfile(profileRes.data);
          if (reposRes.ok && Array.isArray(reposRes.data)) setRepos(reposRes.data);
          setFetchSource(repoRes.source);
          if (repoRes.rateLimit) setRateLimit(repoRes.rateLimit);
          setLastSynced(new Date());
          return;
        }

        // Account mode
        setActiveRepo(null);
        setRepoLanguages({});
        setRepoCommits([]);
        setRepoBranches([]);
        setRepoReleases([]);
        setRepoContributors([]);

        const encUser = encodeURIComponent(targetUsername);
        const useAuthRepos = isOAuth && authStatus.user?.login === targetUsername;

        const [profileRes, reposRes, eventsRes] = await Promise.all([
          fetchGitHubJson<GitHubUser>({
            directPath: `/users/${encUser}`,
            proxyPath: `/api/github/profile/${encUser}`,
            mode,
            isOAuthConnected: isOAuth,
            bypassCache: opts.bypassCache,
          }),
          fetchGitHubJson<GitHubRepo[]>({
            directPath: `/users/${encUser}/repos?per_page=100&sort=updated&type=owner`,
            proxyPath: useAuthRepos ? `/api/github/me/repos` : `/api/github/repos/${encUser}`,
            mode,
            isOAuthConnected: isOAuth,
            bypassCache: opts.bypassCache,
          }),
          fetchGitHubJson<GitHubEvent[]>({
            directPath: `/users/${encUser}/events/public?per_page=100`,
            proxyPath: `/api/github/events/${encUser}`,
            mode,
            isOAuthConnected: isOAuth,
            bypassCache: opts.bypassCache,
          }),
        ]);

        if (profileRes.status === 404) {
          throw new Error(`GitHub user "@${targetUsername}" was not found.`);
        }
        if (profileRes.status === 403 || reposRes.status === 403) {
          throw new Error(
            'GitHub API rate limit reached. Switch fetch mode in Settings or connect GitHub OAuth for a 5,000 req/hr quota.',
          );
        }
        if (!profileRes.ok || !profileRes.data) {
          throw new Error('Failed to load GitHub profile.');
        }

        setProfile(profileRes.data);
        setRepos(reposRes.ok && Array.isArray(reposRes.data) ? reposRes.data : []);
        setEvents(eventsRes.ok && Array.isArray(eventsRes.data) ? eventsRes.data : []);
        setFetchSource(profileRes.source);
        const rl = reposRes.rateLimit || profileRes.rateLimit;
        if (rl) setRateLimit(rl);
        setLastSynced(new Date());
      } catch (err) {
        setDataError(err instanceof Error ? err.message : 'Unable to sync with GitHub.');
      } finally {
        setLoadingData(false);
        setRefreshing(false);
      }
    },
    [authStatus.connected, authStatus.user?.login, settings.fetchMode],
  );

  // Initial & target change fetch
  useEffect(() => {
    loadWorkspaceData(activeUsername, settings.activeRepoSlug);
  }, [activeUsername, settings.activeRepoSlug, loadWorkspaceData]);

  // Real-time auto-refresh polling
  useEffect(() => {
    if (!settings.autoRefreshSec || settings.autoRefreshSec <= 0) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadWorkspaceData(activeUsername, settings.activeRepoSlug, {
          bypassCache: true,
          silent: true,
        });
      }
    }, settings.autoRefreshSec * 1000);
    return () => window.clearInterval(id);
  }, [settings.autoRefreshSec, activeUsername, settings.activeRepoSlug, loadWorkspaceData]);

  const handleSubmitTarget = useCallback(
    (rawInput: string) => {
      const parsed = parseGitHubTarget(rawInput);
      if (parsed.kind === 'invalid') {
        notify('Enter a valid GitHub repo URL, owner/repo slug, or username.', 'error');
        return;
      }
      if (parsed.kind === 'repo') {
        setSettings((prev) => ({
          ...prev,
          githubUsername: parsed.owner,
          activeRepoSlug: parsed.slug,
          savedRepos: [
            parsed.slug,
            ...prev.savedRepos.filter((s) => s.toLowerCase() !== parsed.slug.toLowerCase()),
          ].slice(0, 8),
        }));
        setActiveSection('dashboard');
        notify(`Loading repository ${parsed.slug}...`, 'success');
      } else {
        setSettings((prev) => ({
          ...prev,
          githubUsername: parsed.username,
          activeRepoSlug: '',
        }));
        setActiveSection('dashboard');
        notify(`Switched to GitHub account @${parsed.username}.`, 'success');
      }
    },
    [notify],
  );

  const handleSelectRepoSlug = useCallback(
    (slug: string) => {
      handleSubmitTarget(slug);
    },
    [handleSubmitTarget],
  );

  const handleClearActiveRepo = useCallback(() => {
    setSettings((prev) => ({ ...prev, activeRepoSlug: '' }));
  }, []);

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
      await loadWorkspaceData(activeUsername, settings.activeRepoSlug, {
        bypassCache: true,
        silent: true,
      });
      notify('Cache cleared and data refreshed.', 'success');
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
        activeRepoSlug={settings.activeRepoSlug}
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
              {settings.activeRepoSlug && (
                <>
                  <span className="hidden sm:inline text-slate-300 dark:text-slate-600" aria-hidden="true">
                    /
                  </span>
                  <span className="hidden sm:inline font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
                    {settings.activeRepoSlug}
                  </span>
                </>
              )}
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
              activeRepo={activeRepo}
              activeRepoSlug={settings.activeRepoSlug}
              savedRepos={settings.savedRepos}
              repoLanguages={repoLanguages}
              repoCommits={repoCommits}
              repoBranches={repoBranches}
              repoReleases={repoReleases}
              repoContributors={repoContributors}
              fetchMode={settings.fetchMode}
              fetchSource={fetchSource}
              isOAuthConnected={authStatus.connected}
              oauthConfigured={authStatus.oauthConfigured}
              loading={loadingData}
              refreshing={refreshing}
              error={dataError}
              lastSynced={lastSynced}
              rateLimit={rateLimit}
              autoRefreshSec={settings.autoRefreshSec}
              isDark={isDark}
              onSubmitTarget={handleSubmitTarget}
              onClearActiveRepo={handleClearActiveRepo}
              onSelectRepoSlug={handleSelectRepoSlug}
              onConnectOAuth={handleConnectOAuth}
              onRefresh={() =>
                loadWorkspaceData(activeUsername, settings.activeRepoSlug, {
                  bypassCache: true,
                  silent: true,
                })
              }
              onSelectRepo={setSelectedRepo}
              onViewAllRepos={() => setActiveSection('repositories')}
              onCopyText={copyText}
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
              activeRepo={activeRepo}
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
              onSubmitTarget={handleSubmitTarget}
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
        fetchMode={settings.fetchMode}
        activeRepoSlug={settings.activeRepoSlug}
        isOAuthConnected={authStatus.connected}
        onClose={() => setSelectedRepo(null)}
        onSetActiveRepo={handleSelectRepoSlug}
        onSaveMeta={handleSaveMeta}
        onCopyText={copyText}
        onRepoUpdated={(updated) => {
          setRepos((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
          if (activeRepo?.id === updated.id) setActiveRepo(updated);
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
          handleSelectRepoSlug(created.full_name);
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
