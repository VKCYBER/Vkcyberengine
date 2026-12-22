import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowUpRight,
  GitFork,
  RefreshCw,
  Search,
  Star,
} from 'lucide-react';
import type {
  FetchMode,
  GitHubBranch,
  GitHubCommit,
  GitHubContributor,
  GitHubEvent,
  GitHubRelease,
  GitHubRepo,
  GitHubUser,
  RateLimitInfo,
} from '../types/github';
import {
  describeGitHubEvent,
  formatClockTime,
  formatCompactNumber,
  formatRelativeTime,
  formatRepoSize,
  getLanguageColor,
  safeExternalUrl,
} from '../lib/format';
import { RepoFileBrowser } from './RepoFileBrowser';

interface DashboardViewProps {
  user: GitHubUser | null;
  repos: GitHubRepo[];
  events: GitHubEvent[];
  activeUsername: string;
  activeRepo: GitHubRepo | null;
  activeRepoSlug: string;
  savedRepos: string[];
  repoLanguages: Record<string, number>;
  repoCommits: GitHubCommit[];
  repoBranches: GitHubBranch[];
  repoReleases: GitHubRelease[];
  repoContributors: GitHubContributor[];
  fetchMode: FetchMode;
  fetchSource: 'direct' | 'proxy' | null;
  isOAuthConnected: boolean;
  oauthConfigured: boolean;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  lastSynced: Date | null;
  rateLimit: RateLimitInfo | null;
  autoRefreshSec: number;
  isDark: boolean;
  onSubmitTarget: (rawInput: string) => void;
  onClearActiveRepo: () => void;
  onSelectRepoSlug: (slug: string) => void;
  onConnectOAuth: () => void;
  onRefresh: () => void;
  onSelectRepo: (repo: GitHubRepo) => void;
  onViewAllRepos: () => void;
  onCopyText: (text: string, label: string) => void;
}

const BANNER_IMG = '/src/assets/images/vkcyber_workspace_banner_1797937031391.jpg';

export function DashboardView({
  user,
  repos,
  events,
  activeUsername,
  activeRepo,
  activeRepoSlug,
  savedRepos,
  repoLanguages,
  repoCommits,
  repoBranches,
  repoReleases,
  repoContributors,
  fetchMode,
  fetchSource,
  isOAuthConnected,
  oauthConfigured,
  loading,
  refreshing,
  error,
  lastSynced,
  rateLimit,
  autoRefreshSec,
  isDark,
  onSubmitTarget,
  onClearActiveRepo,
  onSelectRepoSlug,
  onConnectOAuth,
  onRefresh,
  onSelectRepo,
  onViewAllRepos,
  onCopyText,
}: DashboardViewProps) {
  const [targetDraft, setTargetDraft] = useState(activeRepoSlug || activeUsername);
  const [repoSubTab, setRepoSubTab] = useState<'files' | 'commits' | 'releases'>('files');

  useEffect(() => {
    setTargetDraft(activeRepoSlug || activeUsername);
  }, [activeRepoSlug, activeUsername]);

  const isRepoMode = Boolean(activeRepoSlug);

  // Account-mode metrics
  const accountStats = useMemo(() => {
    const totalStars = repos.reduce((sum, r) => sum + r.stargazers_count, 0);
    const totalForks = repos.reduce((sum, r) => sum + r.forks_count, 0);
    const openIssues = repos.reduce((sum, r) => sum + r.open_issues_count, 0);
    const recentCommits = events.reduce((sum, ev) => {
      if (ev.type === 'PushEvent') {
        return sum + (ev.payload.commits?.length || ev.payload.size || 1);
      }
      return sum;
    }, 0);
    return {
      repoCount: repos.length,
      totalStars,
      totalForks,
      openIssues,
      recentCommits,
    };
  }, [repos, events]);

  // Activity chart: commits per day (Repo mode) OR events & pushes per day (Account mode)
  const activitySeries = useMemo(() => {
    const buckets = new Map<string, { day: string; primary: number; secondary: number }>();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (let i = 13; i >= 0; i -= 1) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      buckets.set(key, {
        day: d.toLocaleDateString([], { month: 'short', day: 'numeric' }),
        primary: 0,
        secondary: 0,
      });
    }

    if (isRepoMode) {
      for (const c of repoCommits) {
        const key = c.commit.author.date.slice(0, 10);
        const bucket = buckets.get(key);
        if (bucket) bucket.primary += 1;
      }
    } else {
      for (const ev of events) {
        const key = ev.created_at.slice(0, 10);
        const bucket = buckets.get(key);
        if (bucket) {
          bucket.primary += 1;
          if (ev.type === 'PushEvent') {
            bucket.secondary += ev.payload.commits?.length || ev.payload.size || 1;
          }
        }
      }
    }
    return Array.from(buckets.values());
  }, [isRepoMode, repoCommits, events]);

  const hasRecentActivity = activitySeries.some((d) => d.primary > 0 || d.secondary > 0);

  // Language chart: exact byte shares (Repo mode) OR repo count per language (Account mode)
  const languageData = useMemo(() => {
    if (isRepoMode) {
      const entries = Object.entries(repoLanguages);
      const totalBytes = entries.reduce((sum, [, bytes]) => sum + bytes, 0);
      if (totalBytes <= 0) return [];
      return entries
        .map(([name, bytes]) => ({
          name,
          value: Number(((bytes / totalBytes) * 100).toFixed(1)),
          color: getLanguageColor(name),
        }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 6);
    }

    const counts = new Map<string, number>();
    for (const repo of repos) {
      const lang = repo.language || 'Other';
      counts.set(lang, (counts.get(lang) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, value]) => ({
        name,
        value,
        color: getLanguageColor(name === 'Other' ? null : name),
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
  }, [isRepoMode, repoLanguages, repos]);

  const topRepos = useMemo(() => {
    return [...repos]
      .sort((a, b) => b.stargazers_count - a.stargazers_count || b.pushed_at.localeCompare(a.pushed_at))
      .slice(0, 6);
  }, [repos]);

  const recentEvents = useMemo(() => events.slice(0, 8), [events]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (targetDraft.trim()) onSubmitTarget(targetDraft.trim());
  };

  const gridStroke = isDark ? '#1e293b' : '#e2e8f0';
  const tickColor = isDark ? '#94a3b8' : '#64748b';
  const tooltipBg = isDark ? '#0f172a' : '#ffffff';
  const tooltipBorder = isDark ? '#334155' : '#e2e8f0';
  const tooltipText = isDark ? '#f8fafc' : '#0f172a';
  const externalLink = safeExternalUrl(isRepoMode ? activeRepo?.html_url : user?.html_url);

  const heroTitle = isRepoMode
    ? activeRepo?.full_name || activeRepoSlug
    : user?.name || activeUsername;

  const heroDescription = isRepoMode
    ? activeRepo?.description || `Live repository telemetry, files, commits, and tools for ${activeRepoSlug}.`
    : user?.bio || `Managing repositories, developer tools, and real-time activity analytics for @${activeUsername}.`;

  return (
    <div className="space-y-6">
      {/* Unified Repo / Account Hero Banner */}
      <section className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-900">
        <img
          src={BANNER_IMG}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/92 via-slate-950/80 to-slate-900/60" />

        <div className="relative z-10 flex flex-col gap-6 p-6 lg:flex-row lg:items-center lg:justify-between lg:p-8">
          <div className="min-w-0 max-w-2xl space-y-2">
            <p className="text-xs font-medium text-slate-300 tabular-nums">
              {isRepoMode ? 'Repository mode' : 'Account mode'}
              <span className="mx-2 text-slate-500" aria-hidden="true">·</span>
              {fetchSource === 'direct'
                ? 'Direct GitHub API'
                : isOAuthConnected
                ? 'OAuth proxy'
                : 'Server proxy'}
              <span className="mx-2 text-slate-500" aria-hidden="true">·</span>
              Synced {formatClockTime(lastSynced)}
              {autoRefreshSec > 0 && (
                <>
                  <span className="mx-2 text-slate-500" aria-hidden="true">·</span>
                  Auto-refresh {autoRefreshSec}s
                </>
              )}
            </p>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white break-words">
              {heroTitle}
            </h1>
            <p className="text-sm leading-relaxed text-slate-300">
              {heroDescription}
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-slate-300 tabular-nums">
              {isRepoMode && activeRepo ? (
                <>
                  <span>{activeRepo.private ? 'Private' : 'Public'}</span>
                  <span className="text-slate-500" aria-hidden="true">·</span>
                  <span>Branch {activeRepo.default_branch}</span>
                  <span className="text-slate-500" aria-hidden="true">·</span>
                  <span>{formatRepoSize(activeRepo.size)}</span>
                  {activeRepo.license?.spdx_id && (
                    <>
                      <span className="text-slate-500" aria-hidden="true">·</span>
                      <span>{activeRepo.license.spdx_id}</span>
                    </>
                  )}
                </>
              ) : (
                <>
                  <span>@{user?.login || activeUsername}</span>
                  {user && (
                    <>
                      <span className="text-slate-500" aria-hidden="true">·</span>
                      <span>{formatCompactNumber(user.followers)} followers</span>
                      <span className="text-slate-500" aria-hidden="true">·</span>
                      <span>{formatCompactNumber(user.following)} following</span>
                    </>
                  )}
                </>
              )}
              {rateLimit && rateLimit.remaining !== null && rateLimit.limit !== null && (
                <>
                  <span className="text-slate-500" aria-hidden="true">·</span>
                  <span>
                    Quota {rateLimit.remaining}/{rateLimit.limit}
                  </span>
                </>
              )}
              {externalLink && (
                <>
                  <span className="text-slate-500" aria-hidden="true">·</span>
                  <a
                    href={externalLink}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-blue-300 hover:text-blue-200 transition-colors"
                  >
                    Open on GitHub
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                </>
              )}
              {isRepoMode && (
                <>
                  <span className="text-slate-500" aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={onClearActiveRepo}
                    className="text-slate-300 hover:text-white underline underline-offset-2"
                  >
                    Switch to account view
                  </button>
                </>
              )}
            </div>

            {/* Quick-switch saved repos */}
            {savedRepos.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 text-xs text-slate-400">
                <span>Recent:</span>
                {savedRepos.slice(0, 4).map((slug) => (
                  <button
                    key={slug}
                    type="button"
                    onClick={() => onSelectRepoSlug(slug)}
                    className={`font-mono transition-colors ${
                      slug === activeRepoSlug
                        ? 'text-white underline underline-offset-2'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {slug}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center shrink-0">
            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <label htmlFor="dashboard-target" className="sr-only">
                GitHub repository URL, owner/repo, or username
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  id="dashboard-target"
                  type="text"
                  value={targetDraft}
                  onChange={(e) => setTargetDraft(e.target.value)}
                  placeholder="owner/repo or GitHub URL"
                  className="h-10 w-56 sm:w-64 rounded-lg border border-slate-700 bg-slate-900/90 pl-9 pr-3 text-sm text-white placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>
              <button
                type="submit"
                className="h-10 px-4 rounded-lg bg-white text-slate-900 text-sm font-medium hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                Load
              </button>
            </form>

            {!isOAuthConnected && (
              <button
                type="button"
                onClick={onConnectOAuth}
                className="h-10 px-4 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                title={
                  oauthConfigured
                    ? 'Sign in with GitHub OAuth for private repos and repo creation'
                    : 'View GitHub OAuth setup instructions'
                }
              >
                OAuth
              </button>
            )}

            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing || loading}
              aria-label="Refresh analytics"
              className="h-10 w-10 inline-flex items-center justify-center rounded-lg border border-slate-700 bg-slate-900/80 text-slate-200 hover:bg-slate-800 hover:text-white disabled:opacity-50 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </section>

      {/* Error banner */}
      {error && (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-800 dark:text-red-200"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={onRefresh}
            className="self-start sm:self-auto px-3 py-1.5 rounded-md bg-red-700 text-white text-xs font-medium hover:bg-red-600 transition-colors whitespace-nowrap shrink-0"
          >
            Retry sync
          </button>
        </div>
      )}

      {/* 4-Column KPI strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {(isRepoMode
          ? [
              {
                label: 'Stars',
                value: activeRepo?.stargazers_count ?? 0,
                sub: activeRepo ? `${formatCompactNumber(activeRepo.watchers_count)} watchers` : 'Repository stars',
              },
              {
                label: 'Forks',
                value: activeRepo?.forks_count ?? 0,
                sub: `${repoBranches.length} branch${repoBranches.length === 1 ? '' : 'es'} loaded`,
              },
              {
                label: 'Open Issues',
                value: activeRepo?.open_issues_count ?? 0,
                sub: `${repoReleases.length} release${repoReleases.length === 1 ? '' : 's'} published`,
              },
              {
                label: 'Recent Commits',
                value: repoCommits.length,
                sub: activeRepo ? `Last push ${formatRelativeTime(activeRepo.pushed_at)}` : 'Commit sample',
              },
            ]
          : [
              {
                label: 'Repositories',
                value: accountStats.repoCount,
                sub: user ? `${user.public_repos} public on GitHub` : 'Loaded repositories',
              },
              {
                label: 'Total Stars',
                value: accountStats.totalStars,
                sub: 'Across loaded repositories',
              },
              {
                label: 'Total Forks',
                value: accountStats.totalForks,
                sub: 'Community forks recorded',
              },
              {
                label: 'Open Issues',
                value: accountStats.openIssues,
                sub: `${accountStats.recentCommits} commits in recent events`,
              },
            ]
        ).map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
          >
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {item.label}
            </p>
            {loading ? (
              <div className="mt-2 h-8 w-20 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
            ) : (
              <p className="mt-2 font-display text-3xl font-semibold tracking-tight text-slate-900 dark:text-white tabular-nums">
                {formatCompactNumber(item.value)}
              </p>
            )}
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {item.sub}
            </p>
          </div>
        ))}
      </section>

      {/* Real-time analytics charts */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {isRepoMode ? 'Commit Velocity' : 'Activity Timeline'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isRepoMode
                  ? 'Commits recorded across the past 14 days'
                  : 'Public GitHub events and push commits over the last 14 days'}
              </p>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {isRepoMode ? `${repoCommits.length} commits loaded` : `${events.length} events loaded`}
            </p>
          </div>

          {loading ? (
            <div className="h-64 rounded-lg bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
          ) : !hasRecentActivity ? (
            <div className="flex h-64 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800 px-6 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No activity in the past 14 days
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                {isRepoMode
                  ? 'Check the Commits tab below to view historical commits for this repository.'
                  : 'Load an active repository (owner/repo) or GitHub account to view recent spikes.'}
              </p>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={activitySeries} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="vkEventsFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#2563eb" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="#2563eb" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="vkPushesFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0ea5e9" stopOpacity={0.22} />
                      <stop offset="100%" stopColor="#0ea5e9" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="day"
                    tick={{ fill: tickColor, fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    minTickGap={20}
                  />
                  <YAxis
                    tick={{ fill: tickColor, fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: tooltipBg,
                      borderColor: tooltipBorder,
                      borderRadius: '0.5rem',
                      color: tooltipText,
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="primary"
                    name={isRepoMode ? 'Commits' : 'Events'}
                    stroke="#2563eb"
                    strokeWidth={2}
                    fill="url(#vkEventsFill)"
                  />
                  {!isRepoMode && (
                    <Area
                      type="monotone"
                      dataKey="secondary"
                      name="Commits pushed"
                      stroke="#0ea5e9"
                      strokeWidth={2}
                      fill="url(#vkPushesFill)"
                    />
                  )}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="mb-5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {isRepoMode ? 'Code Languages' : 'Language Breakdown'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isRepoMode ? 'Share by repository byte size (%)' : 'Primary repository languages'}
            </p>
          </div>

          {loading ? (
            <div className="h-64 rounded-lg bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
          ) : languageData.length === 0 ? (
            <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              No language data available yet
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={languageData}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 4, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fill: tickColor, fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={isRepoMode}
                    unit={isRepoMode ? '%' : undefined}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={86}
                    tick={{ fill: tickColor, fontSize: 12 }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: tooltipBg,
                      borderColor: tooltipBorder,
                      borderRadius: '0.5rem',
                      color: tooltipText,
                      fontSize: '12px',
                    }}
                    formatter={(value) => [
                      isRepoMode ? `${value}%` : `${value} repos`,
                      isRepoMode ? 'Share' : 'Count',
                    ]}
                  />
                  <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={22}>
                    {languageData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* Repository Mode: Live File Explorer / Commits / Releases + Contributors */}
      {isRepoMode && activeRepo ? (
        <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Repository details"
                className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80"
              >
                {(
                  [
                    { id: 'files', label: 'Files' },
                    { id: 'commits', label: 'Commits' },
                    { id: 'releases', label: 'Releases' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={repoSubTab === item.id}
                    onClick={() => setRepoSubTab(item.id)}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      repoSubTab === item.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => onSelectRepo(activeRepo)}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 whitespace-nowrap"
              >
                Inspect & annotate
              </button>
            </div>

            {repoSubTab === 'files' && (
              <RepoFileBrowser
                owner={activeRepo.owner.login}
                repo={activeRepo.name}
                defaultBranch={activeRepo.default_branch}
                branches={repoBranches}
                fetchMode={fetchMode}
                isOAuthConnected={isOAuthConnected}
                onCopyText={onCopyText}
              />
            )}

            {repoSubTab === 'commits' && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                {repoCommits.length === 0 ? (
                  <p className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    No commits returned for this repository.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                    {repoCommits.slice(0, 15).map((c) => {
                      const title = c.commit.message.split('\n')[0];
                      const href = safeExternalUrl(c.html_url);
                      return (
                        <li key={c.sha} className="px-5 py-3.5">
                          <div className="flex items-start justify-between gap-3">
                            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                              {title}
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
                )}
              </div>
            )}

            {repoSubTab === 'releases' && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                {repoReleases.length === 0 ? (
                  <p className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    No published releases yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                    {repoReleases.map((rel) => {
                      const href = safeExternalUrl(rel.html_url);
                      return (
                        <li key={rel.id} className="px-5 py-4 flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 dark:text-white">
                              {rel.name || rel.tag_name}{' '}
                              <span className="font-mono text-xs font-normal text-slate-500 dark:text-slate-400">
                                · {rel.tag_name}
                                {rel.prerelease ? ' · Pre-release' : ''}
                              </span>
                            </p>
                            {rel.published_at && (
                              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                Published {formatRelativeTime(rel.published_at)}
                              </p>
                            )}
                          </div>
                          {href && (
                            <a
                              href={href}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline shrink-0"
                            >
                              View
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Contributors panel */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden self-start">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Contributors
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Top commit contributors
              </p>
            </div>
            {repoContributors.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No contributor data available.
              </p>
            ) : (
              <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                {repoContributors.slice(0, 8).map((person) => {
                  const href = safeExternalUrl(person.html_url);
                  const avatar = safeExternalUrl(person.avatar_url);
                  return (
                    <li key={person.id} className="px-5 py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {avatar && (
                          <img
                            src={avatar}
                            alt={person.login}
                            referrerPolicy="no-referrer"
                            className="h-7 w-7 rounded-full object-cover bg-slate-200 dark:bg-slate-800 shrink-0"
                          />
                        )}
                        {href ? (
                          <a
                            href={href}
                            target="_blank"
                            rel="noreferrer"
                            className="text-sm font-medium text-slate-900 dark:text-slate-100 hover:underline truncate"
                          >
                            {person.login}
                          </a>
                        ) : (
                          <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {person.login}
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {formatCompactNumber(person.contributions)} commits
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      ) : (
        /* Account Mode: Top Repositories + Recent Events */
        <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Top Repositories
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Click any repository to open its live analytics and file browser
                </p>
              </div>
              <button
                type="button"
                onClick={onViewAllRepos}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 transition-colors whitespace-nowrap shrink-0"
              >
                View all repositories
              </button>
            </div>

            {loading ? (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="px-6 py-4 flex justify-between items-center">
                    <div className="space-y-2">
                      <div className="h-4 w-40 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
                      <div className="h-3 w-64 bg-slate-100 dark:bg-slate-800/60 rounded animate-pulse" />
                    </div>
                    <div className="h-4 w-16 bg-slate-100 dark:bg-slate-800/60 rounded animate-pulse" />
                  </div>
                ))}
              </div>
            ) : topRepos.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No repositories found for @{activeUsername}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="px-6 py-3 font-medium">Repository</th>
                      <th className="px-4 py-3 font-medium">Language</th>
                      <th className="px-4 py-3 font-medium text-right">Stars</th>
                      <th className="px-4 py-3 font-medium text-right">Forks</th>
                      <th className="px-6 py-3 font-medium text-right">Updated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                    {topRepos.map((repo) => (
                      <tr
                        key={repo.id}
                        onClick={() => onSelectRepoSlug(repo.full_name)}
                        className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                      >
                        <td className="px-6 py-3.5">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {repo.name}
                          </p>
                          {repo.description && (
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-1 max-w-md">
                              {repo.description}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {repo.language || '—'}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 justify-end">
                            <Star className="h-3.5 w-3.5 text-slate-400" />
                            {formatCompactNumber(repo.stargazers_count)}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 justify-end">
                            <GitFork className="h-3.5 w-3.5 text-slate-400" />
                            {formatCompactNumber(repo.forks_count)}
                          </span>
                        </td>
                        <td className="px-6 py-3.5 text-right text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {formatRelativeTime(repo.pushed_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Recent Events
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Latest activity stream from GitHub
              </p>
            </div>
            {loading ? (
              <div className="p-6 space-y-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="space-y-1.5">
                    <div className="h-3.5 w-3/4 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
                    <div className="h-3 w-1/2 bg-slate-100 dark:bg-slate-800/60 rounded animate-pulse" />
                  </div>
                ))}
              </div>
            ) : recentEvents.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No recent public events returned by GitHub.
              </div>
            ) : (
              <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                {recentEvents.map((ev) => {
                  const { label, detail } = describeGitHubEvent(ev);
                  return (
                    <li key={ev.id} className="px-6 py-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {label}
                        </p>
                        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                          {formatRelativeTime(ev.created_at)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate font-mono">
                        {detail}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
