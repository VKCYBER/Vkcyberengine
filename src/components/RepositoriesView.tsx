import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  GitFork,
  LayoutGrid,
  List,
  Pin,
  Plus,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import type {
  GitHubRepo,
  RepoBlueprint,
  RepoCustomMeta,
  TableDensity,
} from '../types/github';
import {
  formatCompactNumber,
  formatRelativeTime,
  formatRepoSize,
  safeExternalUrl,
} from '../lib/format';

interface RepositoriesViewProps {
  repos: GitHubRepo[];
  repoMeta: Record<string, RepoCustomMeta>;
  blueprints: RepoBlueprint[];
  density: TableDensity;
  showForksDefault: boolean;
  loading: boolean;
  onSelectRepo: (repo: GitHubRepo) => void;
  onTogglePin: (fullName: string) => void;
  onOpenNewRepo: () => void;
  onDeleteBlueprint: (id: string) => void;
  onCopyText: (text: string, label: string) => void;
}

type SortKey = 'updated' | 'stars' | 'forks' | 'name';
type VisibilityFilter = 'all' | 'public' | 'private' | 'pinned' | 'source';

export function RepositoriesView({
  repos,
  repoMeta,
  blueprints,
  density,
  showForksDefault,
  loading,
  onSelectRepo,
  onTogglePin,
  onOpenNewRepo,
  onDeleteBlueprint,
  onCopyText,
}: RepositoriesViewProps) {
  const [search, setSearch] = useState('');
  const [languageFilter, setLanguageFilter] = useState('all');
  const [visibilityFilter, setVisibilityFilter] = useState<VisibilityFilter>(
    showForksDefault ? 'all' : 'source',
  );
  const [sortBy, setSortBy] = useState<SortKey>('updated');
  const [layout, setLayout] = useState<'table' | 'grid'>('table');

  const languages = useMemo(() => {
    const set = new Set<string>();
    for (const r of repos) {
      if (r.language) set.add(r.language);
    }
    return Array.from(set).sort();
  }, [repos]);

  const filteredRepos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return repos
      .filter((repo) => {
        if (visibilityFilter === 'public' && repo.private) return false;
        if (visibilityFilter === 'private' && !repo.private) return false;
        if (visibilityFilter === 'source' && repo.fork) return false;
        if (visibilityFilter === 'pinned' && !repoMeta[repo.full_name]?.pinned) return false;
        if (languageFilter !== 'all' && repo.language !== languageFilter) return false;
        if (!q) return true;
        const meta = repoMeta[repo.full_name];
        return (
          repo.name.toLowerCase().includes(q) ||
          (repo.description || '').toLowerCase().includes(q) ||
          (repo.language || '').toLowerCase().includes(q) ||
          (meta?.category || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aPin = repoMeta[a.full_name]?.pinned ? 1 : 0;
        const bPin = repoMeta[b.full_name]?.pinned ? 1 : 0;
        if (aPin !== bPin) return bPin - aPin;
        if (sortBy === 'stars') return b.stargazers_count - a.stargazers_count;
        if (sortBy === 'forks') return b.forks_count - a.forks_count;
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        return b.pushed_at.localeCompare(a.pushed_at);
      });
  }, [repos, repoMeta, search, languageFilter, visibilityFilter, sortBy]);

  const rowPad = density === 'compact' ? 'py-2.5' : 'py-3.5';

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Repositories
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Search, pin, annotate, and inspect every repository in your connected GitHub account.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenNewRepo}
          className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg bg-slate-900 text-white dark:bg-blue-600 text-sm font-medium hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          New Repository
        </button>
      </div>

      {/* Filter toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter repositories..."
              className="h-10 w-full sm:w-64 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>

          <div
            role="group"
            aria-label="Visibility filter"
            className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'source', label: 'Sources' },
                { id: 'pinned', label: 'Pinned' },
                { id: 'public', label: 'Public' },
                { id: 'private', label: 'Private' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setVisibilityFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  visibilityFilter === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by language"
            value={languageFilter}
            onChange={(e) => setLanguageFilter(e.target.value)}
            className="h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-700 dark:text-slate-200 focus:border-blue-500 focus:outline-none"
          >
            <option value="all">All languages</option>
            {languages.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort repositories"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-700 dark:text-slate-200 focus:border-blue-500 focus:outline-none"
          >
            <option value="updated">Sort: Recently pushed</option>
            <option value="stars">Sort: Most stars</option>
            <option value="forks">Sort: Most forks</option>
            <option value="name">Sort: Name (A–Z)</option>
          </select>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => setLayout('table')}
              aria-label="Table view"
              className={`p-1.5 rounded-md transition-colors ${
                layout === 'table'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <List className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setLayout('grid')}
              aria-label="Grid view"
              className={`p-1.5 rounded-md transition-colors ${
                layout === 'grid'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Repo count summary */}
      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
        Showing {filteredRepos.length} of {repos.length} repositories
        {blueprints.length > 0 && (
          <>
            <span className="mx-2" aria-hidden="true">·</span>
            {blueprints.length} saved local blueprint{blueprints.length === 1 ? '' : 's'}
          </>
        )}
      </p>

      {/* Main repo list */}
      {loading ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-10 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
          ))}
        </div>
      ) : filteredRepos.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-6 py-12 text-center">
          <p className="text-sm font-medium text-slate-900 dark:text-white">
            No matching repositories
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Adjust your search filter or create a new repository blueprint.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setLanguageFilter('all');
              setVisibilityFilter('all');
            }}
            className="mt-4 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            Reset filters
          </button>
        </div>
      ) : layout === 'table' ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="w-10 px-4 py-3 font-medium">
                    <span className="sr-only">Pin</span>
                  </th>
                  <th className="px-4 py-3 font-medium">Name</th>
                  <th className="px-4 py-3 font-medium">Language</th>
                  <th className="px-4 py-3 font-medium text-right">Stars</th>
                  <th className="px-4 py-3 font-medium text-right">Forks</th>
                  <th className="px-4 py-3 font-medium text-right">Size</th>
                  <th className="px-6 py-3 font-medium text-right">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {filteredRepos.map((repo) => {
                  const meta = repoMeta[repo.full_name];
                  const isPinned = Boolean(meta?.pinned);
                  return (
                    <tr
                      key={repo.id}
                      onClick={() => onSelectRepo(repo)}
                      className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className={`px-4 ${rowPad}`}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onTogglePin(repo.full_name);
                          }}
                          aria-label={isPinned ? `Unpin ${repo.name}` : `Pin ${repo.name}`}
                          className={`p-1 rounded transition-colors ${
                            isPinned
                              ? 'text-blue-600 dark:text-blue-400'
                              : 'text-slate-300 dark:text-slate-600 hover:text-slate-600 dark:hover:text-slate-300'
                          }`}
                        >
                          <Pin className="h-4 w-4" />
                        </button>
                      </td>
                      <td className={`px-4 ${rowPad}`}>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-medium text-slate-900 dark:text-white">
                            {repo.name}
                          </span>
                          <span className="text-xs text-slate-400 dark:text-slate-500">
                            {repo.private ? 'Private' : 'Public'}
                            {repo.fork ? ' · Fork' : ''}
                            {repo.archived ? ' · Archived' : ''}
                            {meta?.category ? ` · ${meta.category}` : ''}
                          </span>
                        </div>
                        {repo.description && (
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-1 max-w-lg">
                            {repo.description}
                          </p>
                        )}
                      </td>
                      <td className={`px-4 ${rowPad} text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap`}>
                        {repo.language || '—'}
                      </td>
                      <td className={`px-4 ${rowPad} text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap`}>
                        {formatCompactNumber(repo.stargazers_count)}
                      </td>
                      <td className={`px-4 ${rowPad} text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap`}>
                        {formatCompactNumber(repo.forks_count)}
                      </td>
                      <td className={`px-4 ${rowPad} text-right font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap`}>
                        {formatRepoSize(repo.size)}
                      </td>
                      <td className={`px-6 ${rowPad} text-right text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap`}>
                        {formatRelativeTime(repo.pushed_at)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredRepos.map((repo) => {
            const meta = repoMeta[repo.full_name];
            const isPinned = Boolean(meta?.pinned);
            const deployHref = safeExternalUrl(meta?.deployUrl || repo.homepage);
            return (
              <div
                key={repo.id}
                onClick={() => onSelectRepo(repo)}
                className="flex flex-col justify-between cursor-pointer rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                      {repo.name}
                    </h3>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onTogglePin(repo.full_name);
                      }}
                      aria-label={isPinned ? `Unpin ${repo.name}` : `Pin ${repo.name}`}
                      className={`p-1 rounded transition-colors shrink-0 ${
                        isPinned
                          ? 'text-blue-600 dark:text-blue-400'
                          : 'text-slate-300 dark:text-slate-600 hover:text-slate-600 dark:hover:text-slate-300'
                      }`}
                    >
                      <Pin className="h-4 w-4" />
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {repo.private ? 'Private' : 'Public'}
                    {repo.language ? ` · ${repo.language}` : ''}
                    {meta?.category ? ` · ${meta.category}` : ''}
                  </p>
                  <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 line-clamp-2 min-h-[2.5rem]">
                    {repo.description || 'No description provided.'}
                  </p>
                </div>

                <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <Star className="h-3.5 w-3.5" />
                      {formatCompactNumber(repo.stargazers_count)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <GitFork className="h-3.5 w-3.5" />
                      {formatCompactNumber(repo.forks_count)}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    {deployHref && (
                      <a
                        href={deployHref}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-0.5 text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        Live
                        <ArrowUpRight className="h-3 w-3" />
                      </a>
                    )}
                    <span>{formatRelativeTime(repo.pushed_at)}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Local blueprints created while in public username mode */}
      {blueprints.length > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Saved Repository Blueprints
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Local repository specs ready to push with GitHub CLI
            </p>
          </div>
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {blueprints.map((bp) => {
              const cliCmd = `gh repo create ${bp.name} --${bp.visibility} --clone${bp.description ? ` --description "${bp.description.replace(/"/g, '\\"')}"` : ''}`;
              return (
                <li
                  key={bp.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-white">
                      {bp.name}{' '}
                      <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                        · {bp.visibility} · {bp.defaultBranch}
                        {bp.license ? ` · ${bp.license}` : ''}
                      </span>
                    </p>
                    {bp.description && (
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {bp.description}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onCopyText(cliCmd, 'CLI command')}
                      className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                    >
                      Copy gh CLI
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteBlueprint(bp.id)}
                      aria-label={`Delete blueprint ${bp.name}`}
                      className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
