import type { FetchMode, RateLimitInfo } from '../types/github';

const GITHUB_API = 'https://api.github.com';
const USERNAME_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;
const REPO_RE = /^[a-zA-Z0-9._-]{1,100}$/;

export type ParsedGitHubTarget =
  | { kind: 'repo'; owner: string; repo: string; slug: string }
  | { kind: 'user'; username: string }
  | { kind: 'invalid' };

/**
 * Accepts:
 * - https://github.com/owner/repo (or with .git / trailing segments)
 * - github.com/owner/repo
 * - owner/repo
 * - https://github.com/owner
 * - @username or username
 */
export function parseGitHubTarget(rawInput: string): ParsedGitHubTarget {
  const input = rawInput.trim();
  if (!input) return { kind: 'invalid' };

  const cleaned = input.replace(/^@/, '');

  // URL form: github.com/...
  const urlMatch = cleaned.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/\s?#]+)(?:\/([^/\s?#]+))?/i);
  if (urlMatch) {
    const owner = urlMatch[1];
    const rawRepo = urlMatch[2]?.replace(/\.git$/i, '');
    if (owner && rawRepo && USERNAME_RE.test(owner) && REPO_RE.test(rawRepo) && rawRepo !== '.' && rawRepo !== '..') {
      return { kind: 'repo', owner, repo: rawRepo, slug: `${owner}/${rawRepo}` };
    }
    if (owner && USERNAME_RE.test(owner)) {
      return { kind: 'user', username: owner };
    }
    return { kind: 'invalid' };
  }

  // Slug form: owner/repo
  if (cleaned.includes('/')) {
    const parts = cleaned.split('/').filter(Boolean);
    if (parts.length === 2) {
      const owner = parts[0];
      const repo = parts[1].replace(/\.git$/i, '');
      if (USERNAME_RE.test(owner) && REPO_RE.test(repo) && repo !== '.' && repo !== '..') {
        return { kind: 'repo', owner, repo, slug: `${owner}/${repo}` };
      }
    }
    return { kind: 'invalid' };
  }

  // Plain username
  if (USERNAME_RE.test(cleaned)) {
    return { kind: 'user', username: cleaned };
  }

  return { kind: 'invalid' };
}

function readRateLimit(headers: Headers): RateLimitInfo {
  const limit = Number(headers.get('x-ratelimit-limit'));
  const remaining = Number(headers.get('x-ratelimit-remaining'));
  const reset = Number(headers.get('x-ratelimit-reset'));
  return {
    limit: Number.isFinite(limit) ? limit : null,
    remaining: Number.isFinite(remaining) ? remaining : null,
    reset: Number.isFinite(reset) ? reset : null,
  };
}

export interface GitHubFetchResponse<T> {
  ok: boolean;
  status: number;
  data: T | null;
  rateLimit: RateLimitInfo | null;
  source: 'direct' | 'proxy';
}

/**
 * Fetches GitHub REST API data using direct browser requests (api.github.com)
 * or the VKcyber Express proxy, automatically falling back across the other
 * transport on network error for maximum reliability. Always uses the server
 * proxy when OAuth-authenticated so session tokens stay server-side.
 */
export async function fetchGitHubJson<T>(options: {
  directPath: string;
  proxyPath: string;
  mode: FetchMode;
  isOAuthConnected: boolean;
  bypassCache?: boolean;
  accept?: string;
}): Promise<GitHubFetchResponse<T>> {
  const { directPath, proxyPath, mode, isOAuthConnected, bypassCache, accept } = options;

  const callProxy = async (): Promise<GitHubFetchResponse<T>> => {
    const sep = proxyPath.includes('?') ? '&' : '?';
    const url = bypassCache ? `${proxyPath}${sep}refresh=1` : proxyPath;
    const resp = await fetch(url, { credentials: 'include' });
    const body = (await resp.json().catch(() => null)) as
      | { data?: T; content?: T; rateLimit?: RateLimitInfo }
      | null;
    const payload =
      body && 'content' in body && accept?.includes('raw')
        ? (body.content as T)
        : body && 'data' in body
        ? (body.data as T)
        : null;
    return {
      ok: resp.ok,
      status: resp.status,
      data: payload,
      rateLimit: body?.rateLimit || null,
      source: 'proxy',
    };
  };

  const callDirect = async (): Promise<GitHubFetchResponse<T>> => {
    const resp = await fetch(`${GITHUB_API}${directPath}`, {
      headers: {
        Accept: accept || 'application/vnd.github+json',
      },
    });
    const rateLimit = readRateLimit(resp.headers);
    const isRaw = accept?.includes('raw');
    const data = resp.ok
      ? ((isRaw ? await resp.text() : await resp.json()) as T)
      : null;
    return {
      ok: resp.ok,
      status: resp.status,
      data,
      rateLimit,
      source: 'direct',
    };
  };

  if (isOAuthConnected || mode === 'proxy') {
    const res = await callProxy();
    if (!isOAuthConnected && (res.status === 502 || res.status === 403)) {
      try {
        const directFallback = await callDirect();
        if (directFallback.ok) return directFallback;
      } catch {
        // Return original proxy response
      }
    }
    return res;
  }

  try {
    const directRes = await callDirect();
    if (directRes.status === 403) {
      // Browser IP rate-limited -> attempt server cached proxy
      try {
        const proxyFallback = await callProxy();
        if (proxyFallback.ok) return proxyFallback;
      } catch {
        // Return original direct response
      }
    }
    return directRes;
  } catch {
    return callProxy();
  }
}

export function decodeBase64Utf8(b64: string): string {
  try {
    const clean = b64.replace(/\s+/g, '');
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}
