import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import cookieParser from 'cookie-parser';
import { createServer as createViteServer } from 'vite';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteSessionToken,
  getRedirectUri,
  getSession,
  getSessionToken,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveSessionToken,
} from './server/oauthHelpers.ts';

dotenv.config();

const GITHUB_AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
const GITHUB_TOKEN_URL = 'https://github.com/login/oauth/access_token';
const GITHUB_API_BASE = 'https://api.github.com';
const GITHUB_SCOPE = 'read:user repo';

const USERNAME_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;
const REPO_NAME_RE = /^[a-zA-Z0-9._-]{1,100}$/;
const INSPECT_PATH_RE = /^\/(?:users\/[a-zA-Z0-9-]+(?:\/repos|\/events\/public|\/orgs|\/followers)?|repos\/[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+(?:\/languages|\/commits|\/contributors|\/branches|\/releases|\/topics)?|rate_limit|user|user\/repos)(?:\?[a-zA-Z0-9_=&-]+)?$/;

const CACHE_TTL_MS = 60 * 1000;
const MAX_CACHE_ENTRIES = 250;

interface CacheEntry {
  status: number;
  data: unknown;
  expiresAt: number;
  rateLimit: {
    limit: number | null;
    remaining: number | null;
    reset: number | null;
  };
}

const responseCache = new Map<string, CacheEntry>();

function pruneCache() {
  const now = Date.now();
  for (const [k, v] of responseCache.entries()) {
    if (v.expiresAt <= now) responseCache.delete(k);
  }
  while (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = responseCache.keys().next().value;
    if (!oldest) break;
    responseCache.delete(oldest);
  }
}

function isSafeRepoSegment(val: string): boolean {
  return val !== '.' && val !== '..' && REPO_NAME_RE.test(val);
}

function parseRateLimitHeaders(headers: Headers) {
  const limit = Number(headers.get('x-ratelimit-limit'));
  const remaining = Number(headers.get('x-ratelimit-remaining'));
  const reset = Number(headers.get('x-ratelimit-reset'));
  return {
    limit: Number.isFinite(limit) ? limit : null,
    remaining: Number.isFinite(remaining) ? remaining : null,
    reset: Number.isFinite(reset) ? reset : null,
  };
}

async function githubFetchJson(
  apiPath: string,
  options: {
    token?: string | null;
    method?: 'GET' | 'POST' | 'PATCH';
    body?: Record<string, unknown>;
    bypassCache?: boolean;
    accept?: string;
    cacheKeyPrefix?: string;
  } = {},
) {
  const method = options.method || 'GET';
  const cacheKey = `${options.cacheKeyPrefix || (options.token ? 'auth' : 'pub')}:${apiPath}`;

  if (method === 'GET' && !options.bypassCache) {
    const cached = responseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        status: cached.status,
        data: cached.data,
        rateLimit: cached.rateLimit,
        cached: true,
      };
    }
  }

  const headers: Record<string, string> = {
    Accept: options.accept || 'application/vnd.github+json',
    'User-Agent': 'VKcyber-Engine',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }
  if (options.body) {
    headers['Content-Type'] = 'application/json';
  }

  const resp = await fetch(`${GITHUB_API_BASE}${apiPath}`, {
    method,
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(12000),
  });

  const rateLimit = parseRateLimitHeaders(resp.headers);
  const contentType = resp.headers.get('content-type') || '';
  const data: unknown = contentType.includes('application/json')
    ? await resp.json()
    : await resp.text();

  if (method === 'GET' && resp.ok) {
    pruneCache();
    responseCache.set(cacheKey, {
      status: resp.status,
      data,
      rateLimit,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
  }

  return { status: resp.status, data, rateLimit, cached: false };
}

function getOAuthConfigured(): boolean {
  return Boolean(
    process.env['GITHUB_CLIENT_ID'] && process.env['GITHUB_CLIENT_SECRET'],
  );
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '64kb' }));
app.use(cookieParser());

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

// --- GitHub OAuth 2.0 routes ---

app.get('/api/auth/url', (_req, res) => {
  const clientId = process.env['GITHUB_CLIENT_ID'];
  if (!clientId || !process.env['GITHUB_CLIENT_SECRET']) {
    res.status(501).json({
      error:
        'GitHub OAuth is not yet configured. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Settings > Secrets, or connect with a public GitHub username.',
    });
    return;
  }

  const { state, nonce } = createOAuthState();
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri('/auth/callback'),
    response_type: 'code',
    scope: GITHUB_SCOPE,
    state,
  });
  res.json({ url: `${GITHUB_AUTHORIZE_URL}?${params.toString()}` });
});

app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  if (error || !code || !consumeOAuthState(state, stateNonce)) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, error || 'Invalid OAuth state'));
    return;
  }

  try {
    const tokenResp = await fetch(GITHUB_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: process.env['GITHUB_CLIENT_ID'] || '',
        client_secret: process.env['GITHUB_CLIENT_SECRET'] || '',
        code,
        redirect_uri: getRedirectUri('/auth/callback'),
      }),
      signal: AbortSignal.timeout(12000),
    });

    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
    }

    let login: string | undefined;
    try {
      const me = await githubFetchJson('/user', {
        token: tokenData.access_token,
        bypassCache: true,
      });
      if (me.status === 200 && me.data && typeof me.data === 'object' && 'login' in me.data) {
        login = String((me.data as { login: unknown }).login);
      }
    } catch {
      // Non-fatal: profile can be fetched on status check
    }

    const sessionId = crypto.randomBytes(32).toString('hex');
    saveSessionToken(sessionId, tokenData.access_token, login);
    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('OAuth callback error:', err);
    res
      .status(500)
      .type('html')
      .send(renderOAuthCallbackHtml(false, 'GitHub token exchange failed'));
  }
});

app.get('/api/auth/status', async (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  const oauthConfigured = getOAuthConfigured();
  if (!session) {
    res.json({ connected: false, oauthConfigured, user: null });
    return;
  }
  try {
    const me = await githubFetchJson('/user', {
      token: session.accessToken,
      cacheKeyPrefix: `sid:${sid?.slice(0, 12)}`,
    });
    if (me.status === 200) {
      res.json({ connected: true, oauthConfigured, user: me.data });
      return;
    }
    if (me.status === 401) {
      deleteSessionToken(sid);
      res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
      res.json({ connected: false, oauthConfigured, user: null });
      return;
    }
    res.json({ connected: true, oauthConfigured, user: null, warning: 'Could not refresh profile' });
  } catch {
    res.json({ connected: true, oauthConfigured, user: null, warning: 'Profile request timed out' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  deleteSessionToken(sid);
  res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.json({ ok: true });
});

// --- GitHub API Proxy routes ---

app.get('/api/github/me/repos', async (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = getSessionToken(sid);
  if (!token) {
    res.status(401).json({ error: 'Not authenticated with GitHub OAuth' });
    return;
  }
  const bypassCache = req.query['refresh'] === '1';
  try {
    const result = await githubFetchJson(
      '/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator',
      { token, bypassCache, cacheKeyPrefix: `sid:${sid?.slice(0, 12)}` },
    );
    res.status(result.status).json({
      data: result.data,
      rateLimit: result.rateLimit,
      cached: result.cached,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('GitHub me/repos error:', err);
    res.status(502).json({ error: 'Unable to reach GitHub API right now.' });
  }
});

app.get('/api/github/profile/:username', async (req, res) => {
  const username = String(req.params['username'] || '').trim();
  if (!USERNAME_RE.test(username)) {
    res.status(400).json({ error: 'Invalid GitHub username format.' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = getSessionToken(sid);
  const bypassCache = req.query['refresh'] === '1';
  try {
    const result = await githubFetchJson(`/users/${encodeURIComponent(username)}`, {
      token,
      bypassCache,
    });
    res.status(result.status).json({
      data: result.data,
      rateLimit: result.rateLimit,
      cached: result.cached,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('GitHub profile error:', err);
    res.status(502).json({ error: 'Unable to reach GitHub API right now.' });
  }
});

app.get('/api/github/repos/:username', async (req, res) => {
  const username = String(req.params['username'] || '').trim();
  if (!USERNAME_RE.test(username)) {
    res.status(400).json({ error: 'Invalid GitHub username format.' });
    return;
  }
  const allowedSorts = new Set(['updated', 'created', 'pushed', 'full_name']);
  const sortParam = typeof req.query['sort'] === 'string' && allowedSorts.has(req.query['sort'])
    ? req.query['sort']
    : 'updated';
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = getSessionToken(sid);
  const bypassCache = req.query['refresh'] === '1';
  try {
    const result = await githubFetchJson(
      `/users/${encodeURIComponent(username)}/repos?per_page=100&sort=${sortParam}&type=owner`,
      { token, bypassCache },
    );
    res.status(result.status).json({
      data: result.data,
      rateLimit: result.rateLimit,
      cached: result.cached,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('GitHub repos error:', err);
    res.status(502).json({ error: 'Unable to reach GitHub API right now.' });
  }
});

app.get('/api/github/events/:username', async (req, res) => {
  const username = String(req.params['username'] || '').trim();
  if (!USERNAME_RE.test(username)) {
    res.status(400).json({ error: 'Invalid GitHub username format.' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = getSessionToken(sid);
  const bypassCache = req.query['refresh'] === '1';
  try {
    const result = await githubFetchJson(
      `/users/${encodeURIComponent(username)}/events/public?per_page=100`,
      { token, bypassCache },
    );
    res.status(result.status).json({
      data: result.data,
      rateLimit: result.rateLimit,
      cached: result.cached,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('GitHub events error:', err);
    res.status(502).json({ error: 'Unable to reach GitHub API right now.' });
  }
});

app.get('/api/github/repo/:owner/:repo', async (req, res) => {
  const owner = String(req.params['owner'] || '').trim();
  const repo = String(req.params['repo'] || '').trim();
  if (!USERNAME_RE.test(owner) || !isSafeRepoSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository identifier.' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = getSessionToken(sid);
  const bypassCache = req.query['refresh'] === '1';
  try {
    const result = await githubFetchJson(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
      { token, bypassCache },
    );
    res.status(result.status).json({
      data: result.data,
      rateLimit: result.rateLimit,
      cached: result.cached,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('GitHub repo detail error:', err);
    res.status(502).json({ error: 'Unable to reach GitHub API right now.' });
  }
});

app.get('/api/github/repo/:owner/:repo/languages', async (req, res) => {
  const owner = String(req.params['owner'] || '').trim();
  const repo = String(req.params['repo'] || '').trim();
  if (!USERNAME_RE.test(owner) || !isSafeRepoSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository identifier.' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = getSessionToken(sid);
  const bypassCache = req.query['refresh'] === '1';
  try {
    const result = await githubFetchJson(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/languages`,
      { token, bypassCache },
    );
    res.status(result.status).json({ data: result.data, rateLimit: result.rateLimit, cached: result.cached });
  } catch (err) {
    console.error('GitHub languages error:', err);
    res.status(502).json({ error: 'Unable to load repository languages.' });
  }
});

app.get('/api/github/repo/:owner/:repo/branches', async (req, res) => {
  const owner = String(req.params['owner'] || '').trim();
  const repo = String(req.params['repo'] || '').trim();
  if (!USERNAME_RE.test(owner) || !isSafeRepoSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository identifier.' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = getSessionToken(sid);
  const bypassCache = req.query['refresh'] === '1';
  try {
    const result = await githubFetchJson(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches?per_page=30`,
      { token, bypassCache },
    );
    res.status(result.status).json({ data: result.data, rateLimit: result.rateLimit, cached: result.cached });
  } catch (err) {
    console.error('GitHub branches error:', err);
    res.status(502).json({ error: 'Unable to load branches.' });
  }
});

app.get('/api/github/repo/:owner/:repo/releases', async (req, res) => {
  const owner = String(req.params['owner'] || '').trim();
  const repo = String(req.params['repo'] || '').trim();
  if (!USERNAME_RE.test(owner) || !isSafeRepoSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository identifier.' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = getSessionToken(sid);
  const bypassCache = req.query['refresh'] === '1';
  try {
    const result = await githubFetchJson(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases?per_page=10`,
      { token, bypassCache },
    );
    res.status(result.status).json({ data: result.data, rateLimit: result.rateLimit, cached: result.cached });
  } catch (err) {
    console.error('GitHub releases error:', err);
    res.status(502).json({ error: 'Unable to load releases.' });
  }
});

app.get('/api/github/repo/:owner/:repo/contributors', async (req, res) => {
  const owner = String(req.params['owner'] || '').trim();
  const repo = String(req.params['repo'] || '').trim();
  if (!USERNAME_RE.test(owner) || !isSafeRepoSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository identifier.' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = getSessionToken(sid);
  const bypassCache = req.query['refresh'] === '1';
  try {
    const result = await githubFetchJson(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contributors?per_page=12`,
      { token, bypassCache },
    );
    res.status(result.status).json({ data: result.data, rateLimit: result.rateLimit, cached: result.cached });
  } catch (err) {
    console.error('GitHub contributors error:', err);
    res.status(502).json({ error: 'Unable to load contributors.' });
  }
});

app.get('/api/github/repo/:owner/:repo/contents', async (req, res) => {
  const owner = String(req.params['owner'] || '').trim();
  const repo = String(req.params['repo'] || '').trim();
  if (!USERNAME_RE.test(owner) || !isSafeRepoSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository identifier.' });
    return;
  }
  const rawPath = typeof req.query['path'] === 'string' ? req.query['path'].trim() : '';
  const cleanedPath = rawPath.replace(/^\/+|\/+$/g, '');
  if (
    cleanedPath.includes('..') ||
    cleanedPath.includes('\\') ||
    (cleanedPath && !/^[a-zA-Z0-9._/@+ -]+$/.test(cleanedPath))
  ) {
    res.status(400).json({ error: 'Invalid repository file path.' });
    return;
  }
  const ref = typeof req.query['ref'] === 'string' ? req.query['ref'].trim() : '';
  if (ref && !/^[a-zA-Z0-9._/-]{1,120}$/.test(ref)) {
    res.status(400).json({ error: 'Invalid branch or ref name.' });
    return;
  }
  const encodedPath = cleanedPath
    ? '/' + cleanedPath.split('/').map(encodeURIComponent).join('/')
    : '';
  const refQuery = ref ? `?ref=${encodeURIComponent(ref)}` : '';
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = getSessionToken(sid);
  const bypassCache = req.query['refresh'] === '1';
  try {
    const result = await githubFetchJson(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents${encodedPath}${refQuery}`,
      { token, bypassCache },
    );
    res.status(result.status).json({ data: result.data, rateLimit: result.rateLimit, cached: result.cached });
  } catch (err) {
    console.error('GitHub contents error:', err);
    res.status(502).json({ error: 'Unable to load repository contents.' });
  }
});

app.get('/api/github/repo/:owner/:repo/commits', async (req, res) => {
  const owner = String(req.params['owner'] || '').trim();
  const repo = String(req.params['repo'] || '').trim();
  if (!USERNAME_RE.test(owner) || !isSafeRepoSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository identifier.' });
    return;
  }
  const requestedPerPage = Number(req.query['per_page'] || 30);
  const perPage = Number.isFinite(requestedPerPage)
    ? Math.max(1, Math.min(100, Math.round(requestedPerPage)))
    : 30;
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = getSessionToken(sid);
  const bypassCache = req.query['refresh'] === '1';
  try {
    const result = await githubFetchJson(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?per_page=${perPage}`,
      { token, bypassCache },
    );
    res.status(result.status).json({
      data: result.data,
      rateLimit: result.rateLimit,
      cached: result.cached,
    });
  } catch (err) {
    console.error('GitHub commits error:', err);
    res.status(502).json({ error: 'Unable to load commits.' });
  }
});

app.get('/api/github/repo/:owner/:repo/readme', async (req, res) => {
  const owner = String(req.params['owner'] || '').trim();
  const repo = String(req.params['repo'] || '').trim();
  if (!USERNAME_RE.test(owner) || !isSafeRepoSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository identifier.' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = getSessionToken(sid);
  const bypassCache = req.query['refresh'] === '1';
  try {
    const result = await githubFetchJson(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/readme`,
      { token, bypassCache, accept: 'application/vnd.github.raw+json' },
    );
    res.status(result.status).json({
      content: typeof result.data === 'string' ? result.data : null,
      rateLimit: result.rateLimit,
    });
  } catch (err) {
    console.error('GitHub readme error:', err);
    res.status(502).json({ error: 'Unable to load README.' });
  }
});

app.post('/api/github/repos', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = getSessionToken(sid);
  if (!token) {
    res.status(401).json({ error: 'Connect GitHub OAuth to create repositories directly.' });
    return;
  }
  const raw = req.body as Record<string, unknown>;
  const name = typeof raw['name'] === 'string' ? raw['name'].trim() : '';
  if (!isSafeRepoSegment(name)) {
    res.status(400).json({ error: 'Repository name may only contain letters, numbers, hyphens, underscores, and dots.' });
    return;
  }
  const description = typeof raw['description'] === 'string' ? raw['description'].slice(0, 350) : '';
  const homepage = typeof raw['homepage'] === 'string' ? raw['homepage'].trim().slice(0, 250) : '';
  if (homepage && !/^https?:\/\//i.test(homepage)) {
    res.status(400).json({ error: 'Homepage URL must start with http:// or https://.' });
    return;
  }
  const isPrivate = Boolean(raw['private']);
  const autoInit = raw['auto_init'] !== false;
  const gitignoreTemplate =
    typeof raw['gitignore_template'] === 'string' && /^[a-zA-Z0-9._+-]{1,40}$/.test(raw['gitignore_template'])
      ? raw['gitignore_template']
      : undefined;
  const licenseTemplate =
    typeof raw['license_template'] === 'string' && /^[a-zA-Z0-9._-]{1,40}$/.test(raw['license_template'])
      ? raw['license_template']
      : undefined;

  const payload: Record<string, unknown> = {
    name,
    description,
    homepage,
    private: isPrivate,
    auto_init: autoInit,
  };
  if (gitignoreTemplate) payload['gitignore_template'] = gitignoreTemplate;
  if (licenseTemplate) payload['license_template'] = licenseTemplate;

  try {
    const result = await githubFetchJson('/user/repos', {
      token,
      method: 'POST',
      body: payload,
    });
    if (result.status >= 200 && result.status < 300) {
      responseCache.clear();
    }
    res.status(result.status).json({ data: result.data, rateLimit: result.rateLimit });
  } catch (err) {
    console.error('GitHub create repo error:', err);
    res.status(502).json({ error: 'Failed to create repository on GitHub.' });
  }
});

app.patch('/api/github/repo/:owner/:repo', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = getSessionToken(sid);
  if (!token) {
    res.status(401).json({ error: 'Connect GitHub OAuth to update repositories directly.' });
    return;
  }
  const owner = String(req.params['owner'] || '').trim();
  const repo = String(req.params['repo'] || '').trim();
  if (!USERNAME_RE.test(owner) || !isSafeRepoSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository identifier.' });
    return;
  }
  const raw = req.body as Record<string, unknown>;
  const patchBody: Record<string, unknown> = {};
  if (typeof raw['description'] === 'string') patchBody['description'] = raw['description'].slice(0, 350);
  if (typeof raw['homepage'] === 'string') {
    const hp = raw['homepage'].trim().slice(0, 250);
    if (hp && !/^https?:\/\//i.test(hp)) {
      res.status(400).json({ error: 'Homepage URL must start with http:// or https://.' });
      return;
    }
    patchBody['homepage'] = hp;
  }
  if (typeof raw['private'] === 'boolean') patchBody['private'] = raw['private'];
  if (typeof raw['archived'] === 'boolean') patchBody['archived'] = raw['archived'];

  try {
    const result = await githubFetchJson(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
      { token, method: 'PATCH', body: patchBody },
    );
    if (result.status >= 200 && result.status < 300) {
      responseCache.clear();
    }
    res.status(result.status).json({ data: result.data, rateLimit: result.rateLimit });
  } catch (err) {
    console.error('GitHub update repo error:', err);
    res.status(502).json({ error: 'Failed to update repository on GitHub.' });
  }
});

app.get('/api/github/rate-limit', async (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = getSessionToken(sid);
  try {
    const result = await githubFetchJson('/rate_limit', {
      token,
      bypassCache: req.query['refresh'] === '1',
    });
    res.status(result.status).json({
      data: result.data,
      rateLimit: result.rateLimit,
      authenticated: Boolean(token),
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('GitHub rate limit error:', err);
    res.status(502).json({ error: 'Unable to fetch GitHub rate limits.' });
  }
});

app.post('/api/github/inspect', async (req, res) => {
  const rawPath = typeof req.body?.path === 'string' ? req.body.path.trim() : '';
  if (!rawPath || !INSPECT_PATH_RE.test(rawPath) || rawPath.includes('..')) {
    res.status(400).json({
      error:
        'Only allowlisted GitHub REST read endpoints are supported (e.g., /users/{username}, /users/{username}/repos, /repos/{owner}/{repo}/languages, /rate_limit).',
    });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = getSessionToken(sid);
  if ((rawPath === '/user' || rawPath.startsWith('/user/')) && !token) {
    res.status(401).json({ error: 'Connect GitHub OAuth to inspect /user endpoints.' });
    return;
  }
  try {
    const result = await githubFetchJson(rawPath, { token, bypassCache: true });
    res.json({
      status: result.status,
      rateLimit: result.rateLimit,
      data: result.data,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('GitHub inspect error:', err);
    res.status(502).json({ error: 'GitHub endpoint request failed.' });
  }
});

app.post('/api/github/cache/clear', (_req, res) => {
  responseCache.clear();
  res.json({ ok: true });
});

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }
  app.listen(port, '0.0.0.0', () => {
    console.log(`VKcyber server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
