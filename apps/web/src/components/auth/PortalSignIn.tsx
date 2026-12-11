import * as React from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { ArrowRight, KeyRound, Mail, AlertCircle, Loader2, ArrowLeft } from 'lucide-react';
import { useLogin } from '@/hooks/use-auth';
import { consumeAuthNotice } from '@/services/api-client';
import { ROUTES } from '@/constants/routes';
import { Button } from '@/components/ui/button';

/**
 * Shared sign-in layout for the Government Officer, PIA and Super Admin
 * portals. The markup is the original Government Officer sign-in design;
 * each portal supplies only its own logo tile, wording and loginType so the
 * three pages stay identical in layout, spacing and hierarchy.
 */
export interface PortalSignInProps {
  loginType: 'OFFICER' | 'AGENCY' | 'ADMIN';
  /** Centred portal logo tile shown above the heading. */
  logo: React.ReactNode;
  title: string;
  subtitle: string;
  bandContext: string;
  bandAccess: string;
  emailLabel: string;
  emailPlaceholder: string;
  passwordHint?: string;
  missingFieldsMessage: string;
  fallbackErrorMessage: string;
  pendingLabel: string;
  submitLabel: string;
  /** Box below the form (request access, register, or a provisioning note). */
  footerAction: React.ReactNode;
}

const INPUT_CLASS =
  'h-10 w-full rounded-md border border-ink-300 bg-paper pl-9 pr-3 text-xs text-ink-900 placeholder:text-ink-400 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500';

export function PortalLogoTile({ children, className = 'bg-ink-900' }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={`inline-flex h-12 w-12 items-center justify-center rounded-xl text-paper font-black text-base shadow-sm ${className}`}
    >
      {children}
    </div>
  );
}

export function PortalSignIn(props: PortalSignInProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const loginMutation = useLogin();

  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [errorMsg, setErrorMsg] = React.useState<string | null>(() => consumeAuthNotice());

  const from = (location.state as { from?: { pathname?: string } })?.from?.pathname || ROUTES.dashboard;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!email || !password) {
      setErrorMsg(props.missingFieldsMessage);
      return;
    }

    try {
      await loginMutation.mutateAsync({ email, password, loginType: props.loginType });
      navigate(from, { replace: true });
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : props.fallbackErrorMessage);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between bg-ink-50 text-ink-900">
      {/* Sovereign Top Band */}
      <div className="bg-ink-900 text-paper px-4 py-2 text-xs flex items-center justify-between border-b border-ink-800">
        <div className="flex items-center gap-2">
          <span className="font-bold tracking-wider text-[11px] text-brand-400">
            भारत सरकार | GOVERNMENT OF INDIA
          </span>
          <span className="hidden sm:inline text-ink-400">•</span>
          <span className="hidden sm:inline text-ink-300">{props.bandContext}</span>
        </div>
        <span className="text-[11px] text-ink-400">{props.bandAccess}</span>
      </div>

      <div className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-paper border border-ink-200 rounded-xl shadow-lg p-6 sm:p-8 space-y-6">
          {/* Header */}
          <div className="text-center space-y-2">
            {props.logo}
            <h1 className="text-xl font-bold tracking-tight text-ink-900">{props.title}</h1>
            <p className="text-xs text-ink-500">{props.subtitle}</p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-rust-200 bg-rust-50 p-3 text-xs text-rust-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-rust-600 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="portal-email" className="text-xs font-semibold text-ink-700 block">
                {props.emailLabel}
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-400" />
                <input
                  id="portal-email"
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={props.emailPlaceholder}
                  className={INPUT_CLASS}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="portal-password" className="text-xs font-semibold text-ink-700">
                  Password
                </label>
                {props.passwordHint && <span className="text-[10px] text-ink-400">{props.passwordHint}</span>}
              </div>
              <div className="relative">
                <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-400" />
                <input
                  id="portal-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className={INPUT_CLASS}
                  required
                />
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              size="md"
              disabled={loginMutation.isPending}
              className="w-full flex items-center justify-center gap-2 mt-2"
            >
              {loginMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{props.pendingLabel}</span>
                </>
              ) : (
                <>
                  <span>{props.submitLabel}</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>
          </form>

          <div className="rounded-lg border border-ink-200 bg-ink-50/70 p-3.5 text-center space-y-2">
            {props.footerAction}
          </div>

          <div className="text-center pt-1">
            <Link
              to={ROUTES.home}
              className="inline-flex items-center gap-1 text-[11px] text-ink-500 hover:text-ink-800"
            >
              <ArrowLeft className="h-3 w-3" />
              <span>Back to Access Portals</span>
            </Link>
          </div>
        </div>
      </div>

      <footer className="border-t border-ink-200 bg-ink-50 py-3 text-center text-xs text-ink-500">
        <p>© 2026 National Land Acquisition & Management System (NLAMS)</p>
      </footer>
    </div>
  );
}
