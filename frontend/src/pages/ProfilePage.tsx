import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Fingerprint,
  LogOut,
  Mail,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { useTheme } from '../contexts/ThemeContext';
import { useAuth } from '../contexts/AuthContext';

export function ProfilePage() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setIsLoggingOut(false);
    }
  }

  const formattedDate = user?.created_at
    ? new Date(user.created_at).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : '—';

  return (
    <div className="min-h-screen bg-auth-grid bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Top Navigation */}
      <header className="border-b border-slate-200/80 bg-white/80 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-900/80">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-indigo-600 shadow-glow">
              <Sparkles className="h-4 w-4 text-white" />
            </div>
            <div>
              <span className="text-sm font-semibold tracking-tight text-slate-900 dark:text-white">
                DocuMind AI
              </span>
              <span className="ml-2 rounded-full border border-brand-200 bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-300">
                Phase 1
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              to="/workspace"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Workspace</span>
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-sm transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <Button
              variant="secondary"
              onClick={handleLogout}
              isLoading={isLoggingOut}
              loadingText="Signing out..."
              className="h-9 px-3.5 text-xs sm:text-sm"
            >
              <span className="inline-flex items-center gap-1.5">
                <LogOut className="h-4 w-4" />
                <span>Sign out</span>
              </span>
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
        <div className="animate-fade-in-up space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                Account Profile
              </h1>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Verified identity loaded from your 30-minute JWT session.
              </p>
            </div>

            <div className="inline-flex w-fit items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Authenticated Session (30m TTL)</span>
            </div>
          </div>

          <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-elevated dark:border-slate-800/90 dark:bg-slate-900">
            <div className="border-b border-slate-100 bg-slate-50/70 px-6 py-5 dark:border-slate-800 dark:bg-slate-900/60">
              <div className="flex items-center gap-4">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-indigo-600 text-lg font-semibold text-white shadow-glow">
                  {user?.full_name?.charAt(0).toUpperCase() ?? 'U'}
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                    {user?.full_name}
                  </h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400">{user?.email}</p>
                </div>
              </div>
            </div>

            <dl className="divide-y divide-slate-100 dark:divide-slate-800">
              <div className="flex flex-col gap-1 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                <dt className="flex items-center gap-2 text-sm font-medium text-slate-500 dark:text-slate-400">
                  <UserIcon className="h-4 w-4" />
                  <span>Full name</span>
                </dt>
                <dd className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {user?.full_name}
                </dd>
              </div>

              <div className="flex flex-col gap-1 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                <dt className="flex items-center gap-2 text-sm font-medium text-slate-500 dark:text-slate-400">
                  <Mail className="h-4 w-4" />
                  <span>Email address</span>
                </dt>
                <dd className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {user?.email}
                </dd>
              </div>

              <div className="flex flex-col gap-1 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                <dt className="flex items-center gap-2 text-sm font-medium text-slate-500 dark:text-slate-400">
                  <Fingerprint className="h-4 w-4" />
                  <span>User ID (UUID)</span>
                </dt>
                <dd className="font-mono text-xs text-slate-700 dark:text-slate-300">
                  {user?.id}
                </dd>
              </div>

              <div className="flex flex-col gap-1 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                <dt className="flex items-center gap-2 text-sm font-medium text-slate-500 dark:text-slate-400">
                  <Calendar className="h-4 w-4" />
                  <span>Member since</span>
                </dt>
                <dd className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {formattedDate}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </main>
    </div>
  );
}

