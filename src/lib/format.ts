import type { GitHubEvent } from '../types/github';

export function safeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 10_000) return `${(value / 1_000).toFixed(1)}k`;
  return value.toLocaleString();
}

export function formatRepoSize(kb: number): string {
  if (!Number.isFinite(kb) || kb <= 0) return '0 KB';
  if (kb >= 1024 * 1024) return `${(kb / (1024 * 1024)).toFixed(1)} GB`;
  if (kb >= 1024) return `${(kb / 1024).toFixed(1)} MB`;
  return `${Math.round(kb)} KB`;
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  const diffMonth = Math.floor(diffDay / 30);
  if (diffMonth < 12) return `${diffMonth}mo ago`;
  return `${Math.floor(diffMonth / 12)}y ago`;
}

export function formatClockTime(date: Date | null): string {
  if (!date) return '—';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function describeGitHubEvent(event: GitHubEvent): { label: string; detail: string } {
  const shortRepo = event.repo.name;
  switch (event.type) {
    case 'PushEvent': {
      const count = event.payload.commits?.length || event.payload.size || 0;
      const branch = event.payload.ref ? event.payload.ref.replace('refs/heads/', '') : 'branch';
      return {
        label: `Pushed ${count > 0 ? `${count} commit${count === 1 ? '' : 's'}` : 'changes'}`,
        detail: `${shortRepo} (${branch})`,
      };
    }
    case 'CreateEvent':
      return {
        label: `Created ${event.payload.ref_type || 'resource'}`,
        detail: event.payload.ref ? `${shortRepo} · ${event.payload.ref}` : shortRepo,
      };
    case 'DeleteEvent':
      return {
        label: `Deleted ${event.payload.ref_type || 'ref'}`,
        detail: event.payload.ref ? `${shortRepo} · ${event.payload.ref}` : shortRepo,
      };
    case 'PullRequestEvent':
      return {
        label: `Pull request ${event.payload.action || 'updated'}`,
        detail: event.payload.pull_request
          ? `${shortRepo} #${event.payload.pull_request.number}`
          : shortRepo,
      };
    case 'IssuesEvent':
      return {
        label: `Issue ${event.payload.action || 'updated'}`,
        detail: event.payload.issue
          ? `${shortRepo} #${event.payload.issue.number}`
          : shortRepo,
      };
    case 'WatchEvent':
      return { label: 'Starred repository', detail: shortRepo };
    case 'ForkEvent':
      return { label: 'Forked repository', detail: shortRepo };
    case 'ReleaseEvent':
      return { label: 'Published release', detail: shortRepo };
    default:
      return {
        label: event.type.replace(/Event$/, '').replace(/([A-Z])/g, ' $1').trim(),
        detail: shortRepo,
      };
  }
}

export const LANGUAGE_COLORS: Record<string, string> = {
  TypeScript: '#2563eb',
  JavaScript: '#ca8a04',
  Python: '#0284c7',
  Go: '#0d9488',
  Rust: '#c2410c',
  Java: '#b45309',
  'C++': '#e11d48',
  C: '#64748b',
  Ruby: '#dc2626',
  HTML: '#ea580c',
  CSS: '#4f46e5',
  Shell: '#16a34a',
  Vue: '#059669',
  Swift: '#f97316',
  Kotlin: '#7c3aed',
  PHP: '#6366f1',
};

export function getLanguageColor(language: string | null): string {
  if (!language) return '#94a3b8';
  return LANGUAGE_COLORS[language] || '#64748b';
}

export function buildDeployUrl(template: string, owner: string, repo: string): string {
  const raw = template
    .replace(/\{owner\}/g, owner)
    .replace(/\{repo\}/g, repo);
  return safeExternalUrl(raw) || `https://${owner}.github.io/${repo}`;
}
