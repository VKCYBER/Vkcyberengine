import { useEffect, useRef, useState } from 'react';
import { Copy, Download, Upload } from 'lucide-react';
import type {
  FetchMode,
  NavSection,
  RepoBlueprint,
  RepoCustomMeta,
  TableDensity,
  ThemeMode,
  VKcyberSettings,
} from '../types/github';

interface SettingsViewProps {
  settings: VKcyberSettings;
  isOAuthConnected: boolean;
  oauthConfigured: boolean;
  oauthUserLogin: string | null;
  oauthConnecting: boolean;
  repoMeta: Record<string, RepoCustomMeta>;
  blueprints: RepoBlueprint[];
  onUpdateSettings: (patch: Partial<VKcyberSettings>) => void;
  onSubmitTarget: (rawInput: string) => void;
  onConnectOAuth: () => void;
  onDisconnectOAuth: () => void;
  onClearCache: () => void;
  onImportWorkspace: (data: {
    settings?: Partial<VKcyberSettings>;
    repoMeta?: Record<string, RepoCustomMeta>;
    blueprints?: RepoBlueprint[];
  }) => void;
  onResetWorkspace: () => void;
  onCopyText: (text: string, label: string) => void;
  onNotify: (text: string, tone?: 'neutral' | 'success' | 'error') => void;
}

export function SettingsView({
  settings,
  isOAuthConnected,
  oauthConfigured,
  oauthUserLogin,
  oauthConnecting,
  repoMeta,
  blueprints,
  onUpdateSettings,
  onSubmitTarget,
  onConnectOAuth,
  onDisconnectOAuth,
  onClearCache,
  onImportWorkspace,
  onResetWorkspace,
  onCopyText,
  onNotify,
}: SettingsViewProps) {
  const [targetDraft, setTargetDraft] = useState(
    settings.activeRepoSlug || settings.githubUsername,
  );
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setTargetDraft(settings.activeRepoSlug || settings.githubUsername);
  }, [settings.activeRepoSlug, settings.githubUsername]);

  const callbackUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '';

  const handleSaveTarget = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetDraft.trim()) {
      onNotify('Enter a GitHub repository URL, owner/repo, or username.', 'error');
      return;
    }
    onSubmitTarget(targetDraft.trim());
  };

  const handleExportJson = () => {
    const payload = JSON.stringify({ settings, repoMeta, blueprints }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vkcyber-workspace.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify('Exported workspace settings and notes.', 'success');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        settings?: Partial<VKcyberSettings>;
        repoMeta?: Record<string, RepoCustomMeta>;
        blueprints?: RepoBlueprint[];
      };
      onImportWorkspace(parsed);
      if (parsed.settings?.activeRepoSlug || parsed.settings?.githubUsername) {
        setTargetDraft(parsed.settings.activeRepoSlug || parsed.settings.githubUsername || '');
      }
      onNotify('Workspace configuration imported.', 'success');
    } catch {
      onNotify('Invalid JSON configuration file.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Settings
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Configure your GitHub repository or account source, fetch mode, appearance, and workspace data.
        </p>
      </div>

      {/* GitHub Connection */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            GitHub Connection
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Load a repository via URL (https://github.com/owner/repo), slug (owner/repo), or username, or connect OAuth for private access.
          </p>
        </div>

        <form onSubmit={handleSaveTarget} className="space-y-2">
          <label htmlFor="settings-target" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Active repository or GitHub username
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="settings-target"
              type="text"
              value={targetDraft}
              onChange={(e) => setTargetDraft(e.target.value)}
              placeholder="e.g. vercel/next.js or https://github.com/owner/repo"
              className="h-10 flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
            />
            <button
              type="submit"
              className="h-10 px-4 rounded-lg bg-slate-900 text-white dark:bg-blue-600 text-sm font-medium hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
            >
              Load target
            </button>
          </div>
        </form>

        <div className="space-y-2">
          <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Public GitHub fetch mode
          </span>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 w-fit">
            {(
              [
                { id: 'direct', label: 'Direct browser' },
                { id: 'proxy', label: 'Server proxy' },
              ] as Array<{ id: FetchMode; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdateSettings({ fetchMode: opt.id })}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  settings.fetchMode === opt.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Direct mode fetches api.github.com straight from your browser using your own rate quota; falls back to the server proxy automatically if blocked. OAuth sessions always route through the server.
          </p>
        </div>

        <div className="border-t border-slate-200 dark:border-slate-800 pt-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-white">
                GitHub OAuth 2.0
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isOAuthConnected
                  ? `Connected as @${oauthUserLogin || 'GitHub user'}`
                  : oauthConfigured
                  ? 'Ready to connect your GitHub account.'
                  : 'Configure GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Settings > Secrets to enable OAuth.'}
              </p>
            </div>
            {isOAuthConnected ? (
              <button
                type="button"
                onClick={onDisconnectOAuth}
                className="px-4 py-2 rounded-lg border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors self-start sm:self-auto whitespace-nowrap"
              >
                Disconnect
              </button>
            ) : (
              <button
                type="button"
                onClick={onConnectOAuth}
                disabled={oauthConnecting}
                className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-500 disabled:opacity-50 transition-colors self-start sm:self-auto whitespace-nowrap"
              >
                {oauthConnecting ? 'Connecting...' : 'Connect GitHub OAuth'}
              </button>
            )}
          </div>

          {callbackUrl && (
            <div className="space-y-1">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                OAuth callback URL
              </span>
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2">
                <code className="flex-1 truncate font-mono text-xs text-slate-700 dark:text-slate-300">
                  {callbackUrl}
                </code>
                <button
                  type="button"
                  onClick={() => onCopyText(callbackUrl, 'Callback URL')}
                  aria-label="Copy OAuth callback URL"
                  className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white shrink-0"
                >
                  <Copy className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Appearance */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Appearance
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Customize theme polarity, table density, and default landing view.
          </p>
        </div>

        <div className="space-y-2">
          <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Theme
          </span>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 w-fit">
            {(
              [
                { id: 'light', label: 'Light' },
                { id: 'dark', label: 'Dark' },
                { id: 'system', label: 'System' },
              ] as Array<{ id: ThemeMode; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdateSettings({ theme: opt.id })}
                className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  settings.theme === opt.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Table density
            </span>
            <select
              value={settings.density}
              onChange={(e) => onUpdateSettings({ density: e.target.value as TableDensity })}
              className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              <option value="comfortable">Comfortable</option>
              <option value="compact">Compact</option>
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Default landing section
            </span>
            <select
              value={settings.defaultView}
              onChange={(e) => onUpdateSettings({ defaultView: e.target.value as NavSection })}
              className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              <option value="dashboard">Dashboard</option>
              <option value="repositories">Repositories</option>
              <option value="tools">Tools</option>
              <option value="settings">Settings</option>
            </select>
          </label>
        </div>
      </section>

      {/* Analytics & Workflow Defaults */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Analytics & Defaults
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Control real-time polling cadence and repository scaffolding defaults.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Auto-refresh interval
            </span>
            <select
              value={String(settings.autoRefreshSec)}
              onChange={(e) => onUpdateSettings({ autoRefreshSec: Number(e.target.value) })}
              className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              <option value="0">Manual refresh only</option>
              <option value="30">Every 30 seconds</option>
              <option value="60">Every 60 seconds</option>
              <option value="300">Every 5 minutes</option>
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Default repository visibility
            </span>
            <select
              value={settings.defaultVisibility}
              onChange={(e) =>
                onUpdateSettings({ defaultVisibility: e.target.value as 'public' | 'private' })
              }
              className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              <option value="public">Public</option>
              <option value="private">Private</option>
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Default branch name
            </span>
            <input
              type="text"
              value={settings.defaultBranch}
              onChange={(e) => onUpdateSettings({ defaultBranch: e.target.value })}
              className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Deploy URL template
            </span>
            <input
              type="text"
              value={settings.deployDomainTemplate}
              onChange={(e) => onUpdateSettings({ deployDomainTemplate: e.target.value })}
              className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
            />
          </label>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2">
          <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={settings.showForks}
              onChange={(e) => onUpdateSettings({ showForks: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            Show forked repositories by default
          </label>
          <button
            type="button"
            onClick={onClearCache}
            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline self-start sm:self-auto"
          >
            Clear server response cache
          </button>
        </div>
      </section>

      {/* Data Management */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Workspace Data
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Export, import, or reset custom settings, pinned repositories, and blueprints stored locally.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <Upload className="h-3.5 w-3.5" />
            Import JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleImportFile}
            className="sr-only"
          />

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="px-4 py-2 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
            >
              Reset workspace
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onResetWorkspace();
                  setConfirmReset(false);
                }}
                className="px-3 py-2 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-500 transition-colors"
              >
                Confirm reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-3 py-2 rounded-lg text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
