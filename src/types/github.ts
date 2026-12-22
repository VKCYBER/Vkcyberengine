export type NavSection = 'dashboard' | 'repositories' | 'tools' | 'settings';
export type ThemeMode = 'light' | 'dark' | 'system';
export type TableDensity = 'comfortable' | 'compact';

export interface GitHubUser {
  login: string;
  id: number;
  avatar_url: string;
  html_url: string;
  name: string | null;
  company: string | null;
  blog: string | null;
  location: string | null;
  bio: string | null;
  public_repos: number;
  public_gists: number;
  followers: number;
  following: number;
  created_at: string;
  updated_at: string;
}

export interface GitHubRepo {
  id: number;
  name: string;
  full_name: string;
  private: boolean;
  archived: boolean;
  fork: boolean;
  html_url: string;
  description: string | null;
  homepage: string | null;
  language: string | null;
  stargazers_count: number;
  watchers_count: number;
  forks_count: number;
  open_issues_count: number;
  size: number;
  default_branch: string;
  topics: string[];
  license: { key: string; name: string; spdx_id: string | null } | null;
  created_at: string;
  updated_at: string;
  pushed_at: string;
  clone_url: string;
  ssh_url: string;
  owner: {
    login: string;
    avatar_url: string;
  };
}

export interface GitHubEvent {
  id: string;
  type: string;
  actor: { login: string; avatar_url: string };
  repo: { id: number; name: string; url: string };
  payload: {
    ref?: string;
    ref_type?: string;
    action?: string;
    size?: number;
    commits?: Array<{ sha: string; message: string }>;
    pull_request?: { number: number; title: string };
    issue?: { number: number; title: string };
  };
  created_at: string;
}

export interface GitHubCommit {
  sha: string;
  html_url: string;
  commit: {
    message: string;
    author: {
      name: string;
      email: string;
      date: string;
    };
  };
  author: {
    login: string;
    avatar_url: string;
  } | null;
}

export interface RateLimitInfo {
  limit: number | null;
  remaining: number | null;
  reset: number | null;
}

export interface RepoCustomMeta {
  pinned?: boolean;
  category?: string;
  deployUrl?: string;
  notes?: string;
}

export interface RepoBlueprint {
  id: string;
  name: string;
  description: string;
  visibility: 'public' | 'private';
  license: string;
  gitignore: string;
  defaultBranch: string;
  createdAt: string;
}

export interface GitHubBranch {
  name: string;
  protected: boolean;
  commit: { sha: string; url: string };
}

export interface GitHubRelease {
  id: number;
  tag_name: string;
  name: string | null;
  draft: boolean;
  prerelease: boolean;
  published_at: string | null;
  html_url: string;
  body: string | null;
}

export interface GitHubContributor {
  id: number;
  login: string;
  avatar_url: string;
  html_url: string;
  contributions: number;
}

export interface GitHubContentItem {
  name: string;
  path: string;
  sha: string;
  size: number;
  type: 'file' | 'dir' | 'symlink' | 'submodule';
  html_url: string | null;
  download_url: string | null;
  content?: string;
  encoding?: string;
}

export type FetchMode = 'direct' | 'proxy';

export interface VKcyberSettings {
  theme: ThemeMode;
  density: TableDensity;
  defaultView: NavSection;
  githubUsername: string;
  activeRepoSlug: string;
  savedRepos: string[];
  fetchMode: FetchMode;
  autoRefreshSec: number; // 0 = off, 30, 60, 300
  defaultBranch: string;
  defaultVisibility: 'public' | 'private';
  deployDomainTemplate: string;
  showForks: boolean;
}

export interface AuthStatus {
  connected: boolean;
  oauthConfigured: boolean;
  user: GitHubUser | null;
  warning?: string;
}

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'neutral' | 'success' | 'error';
}
