import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { GitHubRepo, RepoBlueprint } from '../types/github';

interface NewRepoModalProps {
  open: boolean;
  isOAuthConnected: boolean;
  defaultBranch: string;
  defaultVisibility: 'public' | 'private';
  onClose: () => void;
  onCreatedRemote: (repo: GitHubRepo) => void;
  onSavedBlueprint: (blueprint: RepoBlueprint) => void;
  onNotify: (text: string, tone?: 'neutral' | 'success' | 'error') => void;
}

export function NewRepoModal({
  open,
  isOAuthConnected,
  defaultBranch,
  defaultVisibility,
  onClose,
  onCreatedRemote,
  onSavedBlueprint,
  onNotify,
}: NewRepoModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'private'>(defaultVisibility);
  const [license, setLicense] = useState('mit');
  const [gitignore, setGitignore] = useState('Node');
  const [autoInit, setAutoInit] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName('');
    setDescription('');
    setVisibility(defaultVisibility);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, defaultVisibility, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = name.trim();
    if (!cleaned || !/^[a-zA-Z0-9._-]{1,100}$/.test(cleaned)) {
      onNotify('Enter a valid repository name (letters, numbers, hyphens, underscores, dots).', 'error');
      return;
    }

    if (!isOAuthConnected) {
      const bp: RepoBlueprint = {
        id: crypto.randomUUID(),
        name: cleaned,
        description: description.trim(),
        visibility,
        license,
        gitignore,
        defaultBranch,
        createdAt: new Date().toISOString(),
      };
      onSavedBlueprint(bp);
      onNotify(`Saved blueprint "${cleaned}". Connect OAuth to create directly on GitHub.`, 'success');
      onClose();
      return;
    }

    setSubmitting(true);
    try {
      const resp = await fetch('/api/github/repos', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleaned,
          description: description.trim(),
          private: visibility === 'private',
          auto_init: autoInit,
          license_template: license || undefined,
          gitignore_template: gitignore || undefined,
        }),
      });
      const json = (await resp.json()) as { data?: GitHubRepo; error?: string };
      if (!resp.ok || !json.data) {
        throw new Error(json.error || 'Could not create repository');
      }
      onCreatedRemote(json.data);
      onNotify(`Created repository "${json.data.full_name}" on GitHub.`, 'success');
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Repository creation failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close dialog overlay"
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-repo-title"
        className="relative z-10 w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <div>
            <h2 id="new-repo-title" className="text-lg font-semibold text-slate-900 dark:text-white">
              {isOAuthConnected ? 'Create GitHub Repository' : 'New Repository Blueprint'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isOAuthConnected
                ? 'Publishes directly to your authenticated GitHub account.'
                : 'Saves locally with a ready-to-run GitHub CLI command.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Repository name
            </span>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="my-web-engine"
              className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Description
            </span>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={350}
              placeholder="Short summary of the project"
              className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Visibility
              </span>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as 'public' | 'private')}
                className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                <option value="public">Public</option>
                <option value="private">Private</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                License
              </span>
              <select
                value={license}
                onChange={(e) => setLicense(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                <option value="">None</option>
                <option value="mit">MIT</option>
                <option value="apache-2.0">Apache 2.0</option>
                <option value="gpl-3.0">GPLv3</option>
                <option value="isc">ISC</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                .gitignore
              </span>
              <select
                value={gitignore}
                onChange={(e) => setGitignore(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                <option value="">None</option>
                <option value="Node">Node</option>
                <option value="Python">Python</option>
                <option value="Go">Go</option>
                <option value="Rust">Rust</option>
              </select>
            </label>
          </div>

          {isOAuthConnected && (
            <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={autoInit}
                onChange={(e) => setAutoInit(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              Initialize repository with a README file
            </label>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white dark:bg-blue-600 text-sm font-medium hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50 transition-colors"
            >
              {submitting
                ? 'Creating...'
                : isOAuthConnected
                ? 'Create on GitHub'
                : 'Save blueprint'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
