import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Copy,
  FileCode2,
  Folder,
} from 'lucide-react';
import type {
  FetchMode,
  GitHubBranch,
  GitHubContentItem,
} from '../types/github';
import { decodeBase64Utf8, fetchGitHubJson } from '../lib/githubClient';
import { formatRepoSize, safeExternalUrl } from '../lib/format';

interface RepoFileBrowserProps {
  owner: string;
  repo: string;
  defaultBranch: string;
  branches: GitHubBranch[];
  fetchMode: FetchMode;
  isOAuthConnected: boolean;
  onCopyText: (text: string, label: string) => void;
}

export function RepoFileBrowser({
  owner,
  repo,
  defaultBranch,
  branches,
  fetchMode,
  isOAuthConnected,
  onCopyText,
}: RepoFileBrowserProps) {
  const [branch, setBranch] = useState(defaultBranch || 'main');
  const [currentPath, setCurrentPath] = useState('');
  const [items, setItems] = useState<GitHubContentItem[]>([]);
  const [selectedFile, setSelectedFile] = useState<GitHubContentItem | null>(null);
  const [fileText, setFileText] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setBranch(defaultBranch || 'main');
    setCurrentPath('');
    setSelectedFile(null);
    setFileText('');
  }, [owner, repo, defaultBranch]);

  const loadPath = useCallback(
    async (targetPath: string, targetBranch: string) => {
      setLoading(true);
      setError(null);
      const cleaned = targetPath.replace(/^\/+|\/+$/g, '');
      const encodedPath = cleaned
        ? '/' + cleaned.split('/').map(encodeURIComponent).join('/')
        : '';
      const directPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents${encodedPath}?ref=${encodeURIComponent(targetBranch)}`;
      const proxyPath = `/api/github/repo/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents?path=${encodeURIComponent(cleaned)}&ref=${encodeURIComponent(targetBranch)}`;

      try {
        const res = await fetchGitHubJson<GitHubContentItem[] | GitHubContentItem>({
          directPath,
          proxyPath,
          mode: fetchMode,
          isOAuthConnected,
        });
        if (!res.ok || !res.data) {
          throw new Error(
            res.status === 404
              ? 'Path not found on this branch.'
              : res.status === 403
              ? 'GitHub API rate limit reached for file browsing.'
              : 'Unable to load repository contents.',
          );
        }

        if (Array.isArray(res.data)) {
          const sorted = [...res.data].sort((a, b) => {
            if (a.type === b.type) return a.name.localeCompare(b.name);
            return a.type === 'dir' ? -1 : 1;
          });
          setItems(sorted);
          setSelectedFile(null);
          setFileText('');
        } else {
          setSelectedFile(res.data);
          if (res.data.content && res.data.encoding === 'base64') {
            setFileText(decodeBase64Utf8(res.data.content));
          } else {
            setFileText('');
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load contents.');
      } finally {
        setLoading(false);
      }
    },
    [owner, repo, fetchMode, isOAuthConnected],
  );

  useEffect(() => {
    loadPath(currentPath, branch);
  }, [currentPath, branch, loadPath]);

  const segments = useMemo(
    () => currentPath.split('/').filter(Boolean),
    [currentPath],
  );

  const navigateUp = () => {
    if (selectedFile) {
      const parent = selectedFile.path.split('/').slice(0, -1).join('/');
      setSelectedFile(null);
      setFileText('');
      if (parent !== currentPath) {
        setCurrentPath(parent);
      } else {
        loadPath(parent, branch);
      }
      return;
    }
    if (segments.length === 0) return;
    setCurrentPath(segments.slice(0, -1).join('/'));
  };

  const githubUrl = selectedFile ? safeExternalUrl(selectedFile.html_url) : null;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2 min-w-0 text-sm">
          {(currentPath || selectedFile) && (
            <button
              type="button"
              onClick={navigateUp}
              aria-label="Go up one directory"
              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setSelectedFile(null);
              setCurrentPath('');
            }}
            className="font-mono text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline shrink-0"
          >
            {repo}
          </button>
          {segments.map((seg, idx) => {
            const pathTo = segments.slice(0, idx + 1).join('/');
            return (
              <span key={pathTo} className="flex items-center gap-2 min-w-0">
                <span className="text-slate-400" aria-hidden="true">/</span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFile(null);
                    setCurrentPath(pathTo);
                  }}
                  className="font-mono text-xs text-slate-700 dark:text-slate-200 hover:underline truncate"
                >
                  {seg}
                </button>
              </span>
            );
          })}
          {selectedFile && !currentPath.endsWith(selectedFile.name) && (
            <span className="flex items-center gap-2 min-w-0">
              <span className="text-slate-400" aria-hidden="true">/</span>
              <span className="font-mono text-xs text-slate-900 dark:text-white truncate">
                {selectedFile.name}
              </span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {branches.length > 0 && (
            <select
              aria-label="Select branch"
              value={branch}
              onChange={(e) => {
                setSelectedFile(null);
                setCurrentPath('');
                setBranch(e.target.value);
              }}
              className="h-8 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 font-mono text-xs text-slate-700 dark:text-slate-200 focus:border-blue-500 focus:outline-none"
            >
              {branches.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
          {selectedFile && fileText && (
            <button
              type="button"
              onClick={() => onCopyText(fileText, selectedFile.name)}
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy
            </button>
          )}
          {githubUrl && (
            <a
              href={githubUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              GitHub
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </div>

      {/* Body */}
      {loading ? (
        <div className="p-5 space-y-2.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-7 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
          ))}
        </div>
      ) : error ? (
        <div className="px-5 py-10 text-center text-sm text-slate-600 dark:text-slate-400">
          <p>{error}</p>
        </div>
      ) : selectedFile ? (
        <div className="p-0">
          {fileText ? (
            <pre className="max-h-[28rem] overflow-auto bg-slate-50 dark:bg-slate-950 p-5 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200">
              {fileText}
            </pre>
          ) : (
            <div className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Binary or oversized file ({formatRepoSize(Math.ceil(selectedFile.size / 1024))}). Open on GitHub to view.
            </div>
          )}
        </div>
      ) : items.length === 0 ? (
        <div className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
          This directory is empty.
        </div>
      ) : (
        <ul className="divide-y divide-slate-200 dark:divide-slate-800">
          {items.map((item) => (
            <li key={item.sha + item.path}>
              <button
                type="button"
                onClick={() => {
                  if (item.type === 'dir') {
                    setCurrentPath(item.path);
                  } else {
                    loadPath(item.path, branch);
                  }
                }}
                className="w-full flex items-center justify-between gap-4 px-5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
              >
                <span className="flex items-center gap-2.5 min-w-0 text-sm">
                  {item.type === 'dir' ? (
                    <Folder className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  ) : (
                    <FileCode2 className="h-4 w-4 text-slate-400 shrink-0" />
                  )}
                  <span className="truncate font-mono text-xs text-slate-800 dark:text-slate-200">
                    {item.name}
                  </span>
                </span>
                <span className="font-mono text-xs text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                  {item.type === 'dir' ? 'Folder' : formatRepoSize(Math.max(1, item.size / 1024))}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
