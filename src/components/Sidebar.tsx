import {
  FolderGit2,
  LayoutDashboard,
  Settings,
  Wrench,
  X,
} from 'lucide-react';
import type { GitHubUser, NavSection } from '../types/github';
import { safeExternalUrl } from '../lib/format';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  user: GitHubUser | null;
  activeUsername: string;
  activeRepoSlug: string;
  isOAuthConnected: boolean;
  repoCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const DEFAULT_AVATAR = '/src/assets/images/vkcyber_avatar_default_1797937035587.jpg';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'repositories', label: 'Repositories', icon: FolderGit2 },
  { id: 'tools', label: 'Tools', icon: Wrench },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  user,
  activeUsername,
  activeRepoSlug,
  isOAuthConnected,
  repoCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const avatarSrc = safeExternalUrl(user?.avatar_url) || DEFAULT_AVATAR;

  const content = (
    <div className="flex h-full flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      {/* Brand mark */}
      <div className="flex h-16 items-center justify-between px-5 border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => {
            onSelectSection('dashboard');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-md"
        >
          <img
            src={DEFAULT_AVATAR}
            alt="VKcyber mark"
            referrerPolicy="no-referrer"
            className="h-7 w-7 rounded-md object-cover border border-slate-200 dark:border-slate-700"
          />
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            VKcyber
          </span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Primary navigation */}
      <nav aria-label="Workspace navigation" className="flex-1 px-3 py-5 space-y-1">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeSection === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                onSelectSection(id);
                onCloseMobile();
              }}
              aria-current={active ? 'page' : undefined}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                active
                  ? 'bg-slate-900 text-white dark:bg-blue-600 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800/80'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </span>
              {id === 'repositories' && repoCount > 0 && (
                <span
                  className={`font-mono text-xs tabular-nums ${
                    active ? 'text-slate-300 dark:text-blue-100' : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {repoCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Account summary footer */}
      <div className="p-4 border-t border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => {
            onSelectSection('settings');
            onCloseMobile();
          }}
          className="w-full flex items-center gap-3 p-2 -m-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <img
            src={avatarSrc}
            alt={user?.login || activeUsername}
            referrerPolicy="no-referrer"
            className="h-9 w-9 rounded-full object-cover bg-slate-200 dark:bg-slate-800 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
              {activeRepoSlug ? activeRepoSlug.split('/')[1] : user?.name || activeUsername}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {activeRepoSlug ? activeRepoSlug : `@${user?.login || activeUsername} · ${isOAuthConnected ? 'OAuth' : 'Public'}`}
            </p>
          </div>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {content}
      </aside>

      {/* Mobile slide-over sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <button
            type="button"
            aria-label="Close sidebar overlay"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
          />
          <aside className="relative z-10 w-64 max-w-[80vw] h-full shadow-xl">
            {content}
          </aside>
        </div>
      )}
    </>
  );
}
