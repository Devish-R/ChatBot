import { Moon, ShieldCheck, Sparkles, Sun, KeyRound, Database } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTheme } from '../../contexts/ThemeContext';

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}

const SECURITY_PILLARS = [
  {
    icon: ShieldCheck,
    title: 'Argon2id Password Security',
    description: 'Memory-hard cryptographic hashing protects every credential at rest.',
  },
  {
    icon: KeyRound,
    title: 'Stateless 30-Minute JWTs',
    description: 'Short-lived signed bearer tokens enforce strict session boundaries.',
  },
  {
    icon: Database,
    title: 'AWS RDS PostgreSQL + TLS',
    description: 'Encrypted database transport and isolated UUID-indexed user records.',
  },
];

export function AuthLayout({ title, subtitle, children, footer }: AuthLayoutProps) {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen w-full bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 lg:grid lg:grid-cols-12">
      {/* Left Brand Panel (Desktop) */}
      <aside className="relative hidden overflow-hidden bg-slate-950 px-10 py-12 text-white lg:col-span-5 lg:flex lg:flex-col lg:justify-between xl:px-14">
        {/* Subtle ambient radial glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 -top-24 h-96 w-96 rounded-full bg-brand-600/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-32 right-0 h-96 w-96 rounded-full bg-indigo-500/10 blur-3xl"
        />

        {/* Brand Mark */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-indigo-600 shadow-glow">
            <Sparkles className="h-5 w-5 text-white" />
          </div>
          <div>
            <span className="text-base font-semibold tracking-tight text-white">
              DocuMind AI
            </span>
            <span className="ml-2 rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[11px] font-medium text-slate-300">
              Enterprise
            </span>
          </div>
        </div>

        {/* Hero Copy & Pillars */}
        <div className="relative z-10 my-auto max-w-md space-y-8 py-12">
          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-brand-400">
              AI Document Intelligence
            </p>
            <h2 className="text-3xl font-semibold leading-tight tracking-tight text-white">
              Secure access to your document workspace.
            </h2>
            <p className="text-sm leading-relaxed text-slate-400">
              Built on a zero-trust authentication foundation designed for enterprise
              document analysis and retrieval workflows.
            </p>
          </div>

          <div className="space-y-4">
            {SECURITY_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div
                  key={pillar.title}
                  className="flex items-start gap-3.5 rounded-2xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-sm"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-brand-400/20 bg-brand-500/10 text-brand-300">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-medium text-white">{pillar.title}</h3>
                    <p className="text-xs leading-relaxed text-slate-400">
                      {pillar.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Legal/Status */}
        <div className="relative z-10 flex items-center justify-between border-t border-white/10 pt-6 text-xs text-slate-500">
          <span>Phase 1 &middot; Identity &amp; Access</span>
          <span>TLS 1.3 &middot; HS256 JWT</span>
        </div>
      </aside>

      {/* Right Auth Form Panel */}
      <main className="relative flex min-h-screen flex-col justify-between bg-auth-grid bg-white px-5 py-6 dark:bg-slate-950 sm:px-8 lg:col-span-7 lg:px-12 lg:py-8">
        {/* Top Bar: Mobile Brand + Theme Toggle */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 lg:invisible">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-indigo-600 shadow-glow">
              <Sparkles className="h-4 w-4 text-white" />
            </div>
            <span className="text-sm font-semibold tracking-tight text-slate-900 dark:text-white">
              DocuMind AI
            </span>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-sm transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/20 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>

        {/* Centered Form Card Container */}
        <div className="mx-auto my-auto w-full max-w-[420px] py-8">
          <div className="animate-fade-in-up rounded-2xl border border-slate-200/90 bg-white/95 p-6 shadow-elevated backdrop-blur-sm dark:border-slate-800/90 dark:bg-slate-900/90 sm:p-8">
            <div className="mb-6 space-y-1.5">
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                {title}
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>
            </div>

            {children}

            {footer && (
              <div className="mt-6 border-t border-slate-100 pt-5 text-center text-sm text-slate-600 dark:border-slate-800 dark:text-slate-400">
                {footer}
              </div>
            )}
          </div>
        </div>

        {/* Subtle Bottom Caption */}
        <p className="text-center text-xs text-slate-400 dark:text-slate-500">
          Protected by Argon2id hashing &amp; 30-minute signed JWT sessions.
        </p>
      </main>
    </div>
  );
}

