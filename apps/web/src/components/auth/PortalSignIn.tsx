import * as React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { ArrowRight, KeyRound, Mail, AlertCircle, Loader2, Lock } from 'lucide-react';
import { useLogin } from '@/hooks/use-auth';
import { consumeAuthNotice } from '@/services/api-client';
import { ROUTES } from '@/constants/routes';
import { AuthCard, AuthField, AuthLogo, AuthShell } from '@/components/auth/AuthShell';

/**
 * Shared sign-in layout for the Government Officer, PIA and Super Admin
 * portals, in the landing page's style (AuthShell). Each portal supplies only
 * its own logo tile, wording and loginType so the three pages stay identical
 * in layout, spacing and hierarchy.
 */
export interface PortalSignInProps {
  loginType: 'OFFICER' | 'AGENCY' | 'ADMIN' | 'CITIZEN';
  /** Where to go after sign-in when no protected page sent the user here. Default: the dashboard. */
  homePath?: string;
  /** Only a return path under this prefix is honoured (e.g. citizens never return into /dashboard). */
  returnPrefix?: string;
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

/** Portal logo tile; `className` sets its gradient (e.g. `from-blue-700 to-[#0b2545]`). */
export function PortalLogoTile({ children, className }: { children: React.ReactNode; className?: string }) {
  return <AuthLogo className={className}>{children}</AuthLogo>;
}

export function PortalSignIn(props: PortalSignInProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const loginMutation = useLogin();

  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [errorMsg, setErrorMsg] = React.useState<string | null>(() => consumeAuthNotice());

  const home = props.homePath ?? ROUTES.dashboard;
  const requested = (location.state as { from?: { pathname?: string } })?.from?.pathname;
  const from = requested && (!props.returnPrefix || requested.startsWith(props.returnPrefix)) ? requested : home;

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
    <AuthShell portal={props.loginType} bandContext={props.bandContext} bandAccess={props.bandAccess}>
      <AuthCard>
        {/* Header */}
        <div className="space-y-3">
          {props.logo}
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#0b3d2c]">{props.title}</h1>
            <p className="mt-1 text-xs text-ink-500">{props.subtitle}</p>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="tooltip-pop flex items-start gap-2.5 rounded-xl border border-rust-200 bg-rust-50 p-3 text-xs text-rust-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rust-600" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <AuthField
            id="portal-email"
            label={props.emailLabel}
            icon={Mail}
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={props.emailPlaceholder}
            required
          />
          <AuthField
            id="portal-password"
            label="Password"
            hint={props.passwordHint}
            icon={KeyRound}
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••••••"
            required
          />

          <button
            type="submit"
            disabled={loginMutation.isPending}
            className="group mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#1f8a5b] to-[#0b3d2c] text-sm font-semibold text-white shadow-lg shadow-emerald-900/25 transition hover:-translate-y-0.5 hover:shadow-xl disabled:translate-y-0 disabled:opacity-70"
          >
            {loginMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{props.pendingLabel}</span>
              </>
            ) : (
              <>
                <span>{props.submitLabel}</span>
                <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
              </>
            )}
          </button>
        </form>

        <div className="space-y-2 rounded-2xl border border-emerald-900/10 bg-[#f2faf5] p-4 text-center">{props.footerAction}</div>

        <p className="flex items-center justify-center gap-1.5 text-[10px] text-ink-400">
          <Lock className="h-3 w-3" /> Encrypted session · access is logged in the national audit trail
        </p>
      </AuthCard>
    </AuthShell>
  );
}
