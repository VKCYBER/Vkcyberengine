import { useEffect, useMemo, useState } from 'react';
import { Copy, Download, Play, RefreshCw } from 'lucide-react';
import type { GitHubRepo, RateLimitInfo } from '../types/github';
import { formatClockTime } from '../lib/format';

interface ToolsViewProps {
  repos: GitHubRepo[];
  activeUsername: string;
  activeRepo: GitHubRepo | null;
  rateLimit: RateLimitInfo | null;
  onCopyText: (text: string, label: string) => void;
  onNotify: (text: string, tone?: 'neutral' | 'success' | 'error') => void;
}

type ToolTab = 'readme' | 'deploy' | 'cli' | 'api';
type DeployTarget = 'vercel' | 'netlify' | 'gh-pages';

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function ToolsView({
  repos,
  activeUsername,
  activeRepo,
  rateLimit,
  onCopyText,
  onNotify,
}: ToolsViewProps) {
  const [tab, setTab] = useState<ToolTab>('readme');
  const [selectedRepoId, setSelectedRepoId] = useState<string>(
    activeRepo ? String(activeRepo.id) : '',
  );

  // README generator state
  const [readmeTitle, setReadmeTitle] = useState('');
  const [readmeDesc, setReadmeDesc] = useState('');
  const [installCmd, setInstallCmd] = useState('npm install');
  const [devCmd, setDevCmd] = useState('npm run dev');
  const [includeContributing, setIncludeContributing] = useState(true);

  // Deploy config state
  const [deployTarget, setDeployTarget] = useState<DeployTarget>('vercel');
  const [buildCmd, setBuildCmd] = useState('npm run build');
  const [outputDir, setOutputDir] = useState('dist');
  const [spaFallback, setSpaFallback] = useState(true);

  // CLI builder state
  const [cliMode, setCliMode] = useState<'clone-all' | 'init-push' | 'release'>('clone-all');
  const [cliBranch, setCliBranch] = useState('main');
  const [releaseTag, setReleaseTag] = useState('v1.0.0');

  // API inspector state
  const [inspectPath, setInspectPath] = useState(
    activeRepo ? `/repos/${activeRepo.full_name}` : `/users/${activeUsername}`,
  );
  const [inspectResult, setInspectResult] = useState<string>('');
  const [inspectStatus, setInspectStatus] = useState<number | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [liveRate, setLiveRate] = useState<RateLimitInfo | null>(rateLimit);
  const [rateLoading, setRateLoading] = useState(false);

  const selectedRepo = useMemo(
    () =>
      repos.find((r) => String(r.id) === selectedRepoId) ||
      activeRepo ||
      repos[0] ||
      null,
    [repos, selectedRepoId, activeRepo],
  );

  useEffect(() => {
    if (selectedRepo) {
      setReadmeTitle(selectedRepo.name);
      setReadmeDesc(selectedRepo.description || 'Repository managed via VKcyber.');
    } else {
      setReadmeTitle('my-project');
      setReadmeDesc('A clean web project.');
    }
  }, [selectedRepo]);

  useEffect(() => {
    setInspectPath(activeRepo ? `/repos/${activeRepo.full_name}` : `/users/${activeUsername}`);
  }, [activeRepo, activeUsername]);

  useEffect(() => {
    setLiveRate(rateLimit);
  }, [rateLimit]);

  const readmeOutput = useMemo(() => {
    const owner = selectedRepo?.owner.login || activeUsername;
    const repoName = readmeTitle.trim() || selectedRepo?.name || 'project';
    const cloneUrl =
      selectedRepo?.clone_url || `https://github.com/${owner}/${repoName}.git`;
    const licenseName = selectedRepo?.license?.name || 'MIT';

    const sections = [
      `# ${repoName}`,
      '',
      readmeDesc.trim() || 'Project description.',
      '',
      '## Getting Started',
      '',
      '```bash',
      `git clone ${cloneUrl}`,
      `cd ${repoName}`,
      installCmd.trim(),
      devCmd.trim(),
      '```',
    ];

    if (includeContributing) {
      sections.push(
        '',
        '## Contributing',
        '',
        '1. Fork this repository',
        '2. Create a feature branch (`git checkout -b feat/my-change`)',
        '3. Commit your changes and open a pull request',
      );
    }

    sections.push('', '## License', '', `Distributed under the ${licenseName} License.`);
    return sections.join('\n');
  }, [selectedRepo, activeUsername, readmeTitle, readmeDesc, installCmd, devCmd, includeContributing]);

  const deployOutput = useMemo(() => {
    const dir = outputDir.trim() || 'dist';
    const cmd = buildCmd.trim() || 'npm run build';
    if (deployTarget === 'vercel') {
      const obj: Record<string, unknown> = {
        buildCommand: cmd,
        outputDirectory: dir,
      };
      if (spaFallback) {
        obj['rewrites'] = [{ source: '/(.*)', destination: '/index.html' }];
      }
      return { filename: 'vercel.json', content: JSON.stringify(obj, null, 2) };
    }
    if (deployTarget === 'netlify') {
      const lines = [
        '[build]',
        `  command = "${cmd}"`,
        `  publish = "${dir}"`,
      ];
      if (spaFallback) {
        lines.push('', '[[redirects]]', '  from = "/*"', '  to = "/index.html"', '  status = 200');
      }
      return { filename: 'netlify.toml', content: lines.join('\n') };
    }
    return {
      filename: 'pages.yml',
      content: [
        'name: Deploy to GitHub Pages',
        '',
        'on:',
        '  push:',
        '    branches: [main]',
        '',
        'permissions:',
        '  contents: read',
        '  pages: write',
        '  id-token: write',
        '',
        'jobs:',
        '  build:',
        '    runs-on: ubuntu-latest',
        '    steps:',
        '      - uses: actions/checkout@v4',
        '      - uses: actions/setup-node@v4',
        '        with:',
        '          node-version: 22',
        '      - run: npm ci',
        `      - run: ${cmd}`,
        '      - uses: actions/upload-pages-artifact@v3',
        '        with:',
        `          path: ${dir}`,
        '  deploy:',
        '    needs: build',
        '    runs-on: ubuntu-latest',
        '    environment:',
        '      name: github-pages',
        '      url: ${{ steps.deployment.outputs.page_url }}',
        '    steps:',
        '      - id: deployment',
        '        uses: actions/deploy-pages@v4',
      ].join('\n'),
    };
  }, [deployTarget, buildCmd, outputDir, spaFallback]);

  const cliOutput = useMemo(() => {
    const repoName = selectedRepo?.name || 'my-project';
    const owner = selectedRepo?.owner.login || activeUsername;
    if (cliMode === 'clone-all') {
      const list = repos.slice(0, 20);
      if (list.length === 0) {
        return `gh repo list ${activeUsername} --limit 100 --json nameWithOwner -q '.[].nameWithOwner' | xargs -I {} git clone https://github.com/{}.git`;
      }
      return list.map((r) => `git clone ${r.clone_url}`).join('\n');
    }
    if (cliMode === 'init-push') {
      return [
        `git init -b ${cliBranch || 'main'}`,
        'git add .',
        'git commit -m "Initial commit"',
        `git remote add origin https://github.com/${owner}/${repoName}.git`,
        `git push -u origin ${cliBranch || 'main'}`,
      ].join('\n');
    }
    return [
      `git tag -a ${releaseTag || 'v1.0.0'} -m "Release ${releaseTag || 'v1.0.0'}"`,
      `git push origin ${releaseTag || 'v1.0.0'}`,
      `gh release create ${releaseTag || 'v1.0.0'} --generate-notes`,
    ].join('\n');
  }, [cliMode, repos, selectedRepo, activeUsername, cliBranch, releaseTag]);

  const runInspect = async (e: React.FormEvent) => {
    e.preventDefault();
    setInspectLoading(true);
    setInspectStatus(null);
    try {
      const resp = await fetch('/api/github/inspect', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: inspectPath.trim() }),
      });
      const json = (await resp.json()) as {
        status?: number;
        rateLimit?: RateLimitInfo;
        data?: unknown;
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(json.error || 'Endpoint inspection failed');
      }
      setInspectStatus(json.status ?? resp.status);
      if (json.rateLimit) setLiveRate(json.rateLimit);
      setInspectResult(JSON.stringify(json.data, null, 2));
    } catch (err) {
      setInspectResult('');
      onNotify(err instanceof Error ? err.message : 'Request failed', 'error');
    } finally {
      setInspectLoading(false);
    }
  };

  const refreshRateLimit = async () => {
    setRateLoading(true);
    try {
      const resp = await fetch('/api/github/rate-limit?refresh=1', { credentials: 'include' });
      const json = (await resp.json()) as { rateLimit?: RateLimitInfo };
      if (json.rateLimit) setLiveRate(json.rateLimit);
      onNotify('Refreshed GitHub API rate quota.', 'success');
    } catch {
      onNotify('Unable to check rate limit right now.', 'error');
    } finally {
      setRateLoading(false);
    }
  };

  const resetDate =
    liveRate?.reset && Number.isFinite(liveRate.reset)
      ? new Date(liveRate.reset * 1000)
      : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Tools
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Generate repository documentation, hosting configs, CLI workflows, and inspect live GitHub endpoints.
        </p>
      </div>

      {/* Tool selector tabs */}
      <div
        role="tablist"
        aria-label="Developer tools"
        className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 w-fit"
      >
        {(
          [
            { id: 'readme', label: 'README Generator' },
            { id: 'deploy', label: 'Deploy Config' },
            { id: 'cli', label: 'CLI Builder' },
            { id: 'api', label: 'API Inspector' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            role="tab"
            type="button"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === item.id
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'readme' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Configuration
            </h2>

            {repos.length > 0 && (
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Source repository
                </span>
                <select
                  value={selectedRepo ? String(selectedRepo.id) : ''}
                  onChange={(e) => setSelectedRepoId(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  {repos.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.full_name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Project title
              </span>
              <input
                type="text"
                value={readmeTitle}
                onChange={(e) => setReadmeTitle(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Description
              </span>
              <textarea
                rows={2}
                value={readmeDesc}
                onChange={(e) => setReadmeDesc(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Install command
                </span>
                <input
                  type="text"
                  value={installCmd}
                  onChange={(e) => setInstallCmd(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Run command
                </span>
                <input
                  type="text"
                  value={devCmd}
                  onChange={(e) => setDevCmd(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </label>
            </div>

            <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={includeContributing}
                onChange={(e) => setIncludeContributing(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              Include contributing guidelines
            </label>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                README.md
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onCopyText(readmeOutput, 'README.md')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy
                </button>
                <button
                  type="button"
                  onClick={() => downloadTextFile('README.md', readmeOutput)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white dark:bg-blue-600 text-xs font-medium hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </button>
              </div>
            </div>
            <pre className="flex-1 whitespace-pre-wrap break-words rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 overflow-x-auto">
              {readmeOutput}
            </pre>
          </div>
        </div>
      )}

      {tab === 'deploy' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Deployment Preset
            </h2>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 w-fit">
              {(
                [
                  { id: 'vercel', label: 'Vercel' },
                  { id: 'netlify', label: 'Netlify' },
                  { id: 'gh-pages', label: 'GitHub Pages' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDeployTarget(t.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    deployTarget === t.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Build command
              </span>
              <input
                type="text"
                value={buildCmd}
                onChange={(e) => setBuildCmd(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Output directory
              </span>
              <input
                type="text"
                value={outputDir}
                onChange={(e) => setOutputDir(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </label>

            {deployTarget !== 'gh-pages' && (
              <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={spaFallback}
                  onChange={(e) => setSpaFallback(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                Rewrite unknown paths to index.html (SPA routing)
              </label>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold font-mono text-slate-900 dark:text-white">
                {deployOutput.filename}
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onCopyText(deployOutput.content, deployOutput.filename)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy
                </button>
                <button
                  type="button"
                  onClick={() => downloadTextFile(deployOutput.filename, deployOutput.content)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white dark:bg-blue-600 text-xs font-medium hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </button>
              </div>
            </div>
            <pre className="flex-1 whitespace-pre-wrap rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 overflow-x-auto">
              {deployOutput.content}
            </pre>
          </div>
        </div>
      )}

      {tab === 'cli' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 w-fit">
              {(
                [
                  { id: 'clone-all', label: 'Clone All Repos' },
                  { id: 'init-push', label: 'Init & Push' },
                  { id: 'release', label: 'Create Release' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setCliMode(m.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    cliMode === m.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => onCopyText(cliOutput, 'Shell commands')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white dark:bg-blue-600 text-xs font-medium hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors self-start sm:self-auto"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy script
            </button>
          </div>

          {cliMode !== 'clone-all' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {repos.length > 0 && (
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Target repository
                  </span>
                  <select
                    value={selectedRepo ? String(selectedRepo.id) : ''}
                    onChange={(e) => setSelectedRepoId(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                  >
                    {repos.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {cliMode === 'init-push' ? (
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Branch name
                  </span>
                  <input
                    type="text"
                    value={cliBranch}
                    onChange={(e) => setCliBranch(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                </label>
              ) : (
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Release tag
                  </span>
                  <input
                    type="text"
                    value={releaseTag}
                    onChange={(e) => setReleaseTag(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                </label>
              )}
            </div>
          )}

          <pre className="whitespace-pre-wrap break-all rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 max-h-80 overflow-y-auto">
            {cliOutput}
          </pre>
        </div>
      )}

      {tab === 'api' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  GitHub API Rate Quota
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Live remaining requests returned by api.github.com
                </p>
              </div>
              <button
                type="button"
                onClick={refreshRateLimit}
                disabled={rateLoading}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors self-start sm:self-auto"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${rateLoading ? 'animate-spin' : ''}`} />
                Refresh quota
              </button>
            </div>

            <dl className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-200 dark:border-slate-800 pt-4 tabular-nums">
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Remaining</dt>
                <dd className="mt-1 font-display text-2xl font-semibold text-slate-900 dark:text-white">
                  {liveRate?.remaining ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Hourly limit</dt>
                <dd className="mt-1 font-display text-2xl font-semibold text-slate-900 dark:text-white">
                  {liveRate?.limit ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Window resets</dt>
                <dd className="mt-1 font-mono text-sm text-slate-900 dark:text-white pt-1.5">
                  {resetDate ? formatClockTime(resetDate) : '—'}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Read-Only Endpoint Inspector
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Query allowlisted GitHub REST paths through the VKcyber server proxy.
              </p>
            </div>

            <form onSubmit={runInspect} className="flex flex-col sm:flex-row gap-2">
              <label htmlFor="inspect-path" className="sr-only">
                GitHub API path
              </label>
              <input
                id="inspect-path"
                type="text"
                value={inspectPath}
                onChange={(e) => setInspectPath(e.target.value)}
                placeholder="/users/octocat/repos"
                className="h-10 flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={inspectLoading}
                className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-lg bg-slate-900 text-white dark:bg-blue-600 text-xs font-medium hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="h-3.5 w-3.5" />
                {inspectLoading ? 'Running...' : 'Run request'}
              </button>
            </form>

            <div className="flex flex-wrap gap-2 text-xs">
              {(activeRepo
                ? [
                    `/repos/${activeRepo.full_name}`,
                    `/repos/${activeRepo.full_name}/languages`,
                    `/repos/${activeRepo.full_name}/commits`,
                    `/repos/${activeRepo.full_name}/branches`,
                    `/repos/${activeRepo.full_name}/releases`,
                    '/rate_limit',
                  ]
                : [
                    `/users/${activeUsername}`,
                    `/users/${activeUsername}/repos`,
                    `/users/${activeUsername}/events/public`,
                    '/rate_limit',
                  ]
              ).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setInspectPath(preset)}
                  className="font-mono text-blue-600 dark:text-blue-400 hover:underline"
                >
                  {preset}
                </button>
              ))}
            </div>

            {inspectResult && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>Response status {inspectStatus}</span>
                  <button
                    type="button"
                    onClick={() => onCopyText(inspectResult, 'JSON response')}
                    className="hover:text-slate-900 dark:hover:text-white"
                  >
                    Copy JSON
                  </button>
                </div>
                <pre className="max-h-96 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                  {inspectResult}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
