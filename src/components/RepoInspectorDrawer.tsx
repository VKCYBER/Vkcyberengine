import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  Pin,
  X,
} from 'lucide-react';
import type {
  FetchMode,
  GitHubCommit,
  GitHubRepo,
  RepoCustomMeta,
} from '../types/github';
import {
  buildDeployUrl,
  formatCompactNumber,
  formatRelativeTime,
  formatRepoSize,
  safeExternalUrl,
} from '../lib/format';
import { fetchGitHubJson } from '../lib/githubClient';

interface RepoInspectorDrawerProps {
  repo: GitHubRepo | null;
  meta: RepoCustomMeta;
  deployDomainTemplate: string;
  fetchMode: FetchMode;
  activeRepoSlug: string;
  isOAuthConnected: boolean;
  onClose: () => void;
  onSetActiveRepo: (slug: string) => void;
  onSaveMeta: (fullName: string, next: RepoCustomMeta) => void;
  onCopyText: (text: string, label: string) => void;
  onRepoUpdated: (repo: GitHubRepo) => void;
  onNotify: (text: string, tone?: 'neutral' | 'success' | 'error') => void;
}

export function RepoInspectorDrawer({
  repo,
  meta,
  deployDomainTemplate,
  fetchMode,
  activeRepoSlug,
  isOAuthConnected,
  onClose,
  onSetActiveRepo,
  onSaveMeta,
  onCopyText,
  onRepoUpdated,
  onNotify,
}: RepoInspectorDrawerProps) {
  const [tab, setTab] = useState<'overview' | 'readme' | 'commits' | 'settings'>('overview');
  const [commits, setCommits] = useState<GitHubCommit[]>([]);
  const [readme, setReadme] = useState<string | null>(null);
  const [loadingTab, setLoadingTab] = useState(false);

  const [category, setCategory] = useState(meta.category || '');
  const [deployUrl, setDeployUrl] = useState(meta.deployUrl || '');
  const [notes, setNotes] = useState(meta.notes || '');

  const [ghDesc, setGhDesc] = useState('');
  const [ghHomepage, setGhHomepage] = useState('');
  const [savingGh, setSavingGh] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!repo) return;
    setTab('overview');
    setCommits([]);
    setReadme(null);
    setCategory(meta.category || '');
    setDeployUrl(meta.deployUrl || '');
    setNotes(meta.notes || '');
    setGhDesc(repo.description || '');
    setGhHomepage(repo.homepage || '');
  }, [repo, meta]);

  useEffect(() => {
    if (!repo) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [repo, onClose]);

  useEffect(() => {
    if (!repo) return;
    if (tab === 'commits' && commits.length === 0) {
      setLoadingTab(true);
      fetchGitHubJson<GitHubCommit[]>({
        directPath: `/repos/${encodeURIComponent(repo.owner.login)}/${encodeURIComponent(repo.name)}/commits?per_page=15`,
        proxyPath: `/api/github/repo/${encodeURIComponent(repo.owner.login)}/${encodeURIComponent(repo.name)}/commits?per_page=15`,
        mode: fetchMode,
        isOAuthConnected,
      })
        .then((res) => {
          if (res.ok && Array.isArray(res.data)) setCommits(res.data);
        })
        .catch(() => {
          onNotify('Unable to load commits right now.', 'error');
        })
        .finally(() => setLoadingTab(false));
    }
    if (tab === 'readme' && readme === null) {
      setLoadingTab(true);
      fetchGitHubJson<string>({
        directPath: `/repos/${encodeURIComponent(repo.owner.login)}/${encodeURIComponent(repo.name)}/readme`,
        proxyPath: `/api/github/repo/${encodeURIComponent(repo.owner.login)}/${encodeURIComponent(repo.name)}/readme`,
        mode: fetchMode,
        isOAuthConnected,
        accept: 'application/vnd.github.raw+json',
      })
        .then((res) => {
          setReadme(res.ok && typeof res.data === 'string' ? res.data : '');
        })
        .catch(() => {
          setReadme('');
        })
        .finally(() => setLoadingTab(false));
    }
  }, [tab, repo, commits.length, readme, fetchMode, isOAuthConnected, onNotify]);

  if (!repo) return null;

  const copyWithState = (value: string, label: string, key: string) => {
    onCopyText(value, label);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1500);
  };

  const suggestedDeploy = buildDeployUrl(deployDomainTemplate, repo.owner.login, repo.name);
  const githubHref = safeExternalUrl(repo.html_url);
  const liveHref = safeExternalUrl(meta.deployUrl || repo.homepage);

  const handleSaveLocalMeta = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveMeta(repo.full_name, {
      ...meta,
      category: category.trim(),
      deployUrl: deployUrl.trim(),
      notes: notes.trim(),
    });
    onNotify('Custom repository notes saved locally.', 'success');
  };

  const handleUpdateGitHub = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGh(true);
    try {
      const resp = await fetch(
        `/api/github/repo/${encodeURIComponent(repo.owner.login)}/${encodeURIComponent(repo.name)}`,
        {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            description: ghDesc.trim(),
            homepage: ghHomepage.trim(),
          }),
        },
      );
      const json = (await resp.json()) as { data?: GitHubRepo; error?: string };
      if (!resp.ok || !json.data) {
        throw new Error(json.error || 'Could not update repository');
      }
      onRepoUpdated(json.data);
      onNotify('Repository updated on GitHub.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'GitHub update failed', 'error');
    } finally {
      setSavingGh(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label="Close inspector backdrop"
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/45 backdrop-blur-[1px]"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`${repo.name} details`}
        className="relative z-10 flex h-full w-full max-w-xl flex-col bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 px-6 py-5">
          <div className="min-w-0">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {repo.owner.login} · {repo.private ? 'Private' : 'Public'}
              {repo.language ? ` · ${repo.language}` : ''}
            </p>
            <h2 className="mt-0.5 text-xl font-semibold text-slate-900 dark:text-white truncate">
              {repo.name}
            </h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                onSaveMeta(repo.full_name, { ...meta, pinned: !meta.pinned })
              }
              aria-label={meta.pinned ? 'Unpin repository' : 'Pin repository'}
              className={`p-2 rounded-lg border transition-colors ${
                meta.pinned
                  ? 'border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400'
                  : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Pin className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close inspector"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Tab bar */}
        <div className="flex items-center gap-1 px-6 border-b border-slate-200 dark:border-slate-800">
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'readme', label: 'README' },
              { id: 'commits', label: 'Commits' },
              { id: 'settings', label: 'Engine Settings' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 py-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                tab === item.id
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400 dark:border-blue-400'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {tab === 'overview' && (
            <>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {repo.description || 'No description added on GitHub.'}
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    onSetActiveRepo(repo.full_name);
                    onClose();
                  }}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium transition-colors ${
                    activeRepoSlug === repo.full_name
                      ? 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
                      : 'bg-blue-600 text-white hover:bg-blue-500'
                  }`}
                >
                  {activeRepoSlug === repo.full_name ? 'Active workspace' : 'Set as active repo'}
                </button>
                {githubHref && (
                  <a
                    href={githubHref}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white dark:bg-slate-800 text-xs font-medium hover:bg-slate-800 dark:hover:bg-slate-700 transition-colors"
                  >
                    Open on GitHub
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                )}
                {liveHref && (
                  <a
                    href={liveHref}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    Live site
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>

              <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4 border-y border-slate-200 dark:border-slate-800 py-4 text-sm tabular-nums">
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Stars</dt>
                  <dd className="mt-0.5 font-mono font-medium text-slate-900 dark:text-white">
                    {formatCompactNumber(repo.stargazers_count)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Forks</dt>
                  <dd className="mt-0.5 font-mono font-medium text-slate-900 dark:text-white">
                    {formatCompactNumber(repo.forks_count)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Open issues</dt>
                  <dd className="mt-0.5 font-mono font-medium text-slate-900 dark:text-white">
                    {formatCompactNumber(repo.open_issues_count)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Branch</dt>
                  <dd className="mt-0.5 font-mono text-xs text-slate-900 dark:text-white">
                    {repo.default_branch}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Size</dt>
                  <dd className="mt-0.5 font-mono text-xs text-slate-900 dark:text-white">
                    {formatRepoSize(repo.size)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Last push</dt>
                  <dd className="mt-0.5 text-xs text-slate-900 dark:text-white">
                    {formatRelativeTime(repo.pushed_at)}
                  </dd>
                </div>
              </dl>

              {/* Clone URLs */}
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Clone Commands
                </h3>
                {[
                  { key: 'https', label: 'HTTPS', value: repo.clone_url },
                  { key: 'ssh', label: 'SSH', value: repo.ssh_url },
                  { key: 'cli', label: 'GitHub CLI', value: `gh repo clone ${repo.full_name}` },
                ].map((item) => (
                  <div key={item.key} className="space-y-1">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {item.label}
                    </span>
                    <div className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2">
                      <code className="flex-1 truncate font-mono text-xs text-slate-800 dark:text-slate-200">
                        {item.value}
                      </code>
                      <button
                        type="button"
                        onClick={() => copyWithState(item.value, item.label, item.key)}
                        aria-label={`Copy ${item.label}`}
                        className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white shrink-0"
                      >
                        {copiedKey === item.key ? (
                          <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {repo.topics && repo.topics.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Topics
                  </h3>
                  <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                    {repo.topics.join(' · ')}
                  </p>
                </div>
              )}

              {repo.license?.name && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  License: {repo.license.name}
                </p>
              )}
            </>
          )}

          {tab === 'readme' && (
            loadingTab ? (
              <div className="space-y-2.5">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="h-4 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                ))}
              </div>
            ) : readme ? (
              <pre className="whitespace-pre-wrap break-words rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                {readme}
              </pre>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No README file found for this repository. Use the Tools tab to generate one.
              </p>
            )
          )}

          {tab === 'commits' && (
            loadingTab ? (
              <div className="space-y-3">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="h-12 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                ))}
              </div>
            ) : commits.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No commits available for this repository.
              </p>
            ) : (
              <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                {commits.map((c) => {
                  const firstLine = c.commit.message.split('\n')[0];
                  const href = safeExternalUrl(c.html_url);
                  return (
                    <li key={c.sha} className="py-3">
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {firstLine}
                        </p>
                        {href && (
                          <a
                            href={href}
                            target="_blank"
                            rel="noreferrer"
                            className="font-mono text-xs text-blue-600 dark:text-blue-400 hover:underline shrink-0"
                          >
                            {c.sha.slice(0, 7)}
                          </a>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {c.author?.login || c.commit.author.name} ·{' '}
                        {formatRelativeTime(c.commit.author.date)}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )
          )}

          {tab === 'settings' && (
            <div className="space-y-8">
              <form onSubmit={handleSaveLocalMeta} className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Local Workspace Metadata
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Stored in this browser to organize your deployment workflow.
                  </p>
                </div>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Category
                  </span>
                  <input
                    type="text"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="e.g. Production, Client Site, Library"
                    className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Deployment URL
                  </span>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={deployUrl}
                      onChange={(e) => setDeployUrl(e.target.value)}
                      placeholder={suggestedDeploy}
                      className="h-10 flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setDeployUrl(suggestedDeploy)}
                      className="px-3 h-10 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      Use template
                    </button>
                  </div>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Workflow notes
                  </span>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Deployment checklist, env vars to remember, or release notes..."
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                </label>

                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white dark:bg-blue-600 text-xs font-medium hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors"
                >
                  Save metadata
                </button>
              </form>

              <div className="border-t border-slate-200 dark:border-slate-800 pt-6">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  GitHub Remote Settings
                </h3>
                {isOAuthConnected ? (
                  <form onSubmit={handleUpdateGitHub} className="mt-4 space-y-4">
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        GitHub Description
                      </span>
                      <input
                        type="text"
                        value={ghDesc}
                        onChange={(e) => setGhDesc(e.target.value)}
                        maxLength={350}
                        className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Homepage URL
                      </span>
                      <input
                        type="url"
                        value={ghHomepage}
                        onChange={(e) => setGhHomepage(e.target.value)}
                        placeholder="https://example.com"
                        className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={savingGh}
                      className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-500 disabled:opacity-50 transition-colors"
                    >
                      {savingGh ? 'Updating...' : 'Update on GitHub'}
                    </button>
                  </form>
                ) : (
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    Connect GitHub OAuth in Settings to edit repository descriptions and homepage URLs directly on GitHub.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
