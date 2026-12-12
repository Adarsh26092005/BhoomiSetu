import * as React from 'react';
import { useNavigate, useLocation, Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  KeyRound,
  Mail,
  Shield,
  Building2,
  ShieldAlert,
  AlertCircle,
  Loader2,
  UserCheck,
} from 'lucide-react';
import { useLogin } from '@/hooks/use-auth';
import { consumeAuthNotice } from '@/services/api-client';
import { ROUTES } from '@/constants/routes';
import { AuthCard, AuthField, AuthLogo, AuthShell } from '@/components/auth/AuthShell';

type PortalTab = 'OFFICER' | 'AGENCY' | 'ADMIN';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const loginMutation = useLogin();

  const initialPortal: PortalTab =
    (searchParams.get('portal')?.toUpperCase() as PortalTab) || 'OFFICER';

  const [activePortal, setActivePortal] = React.useState<PortalTab>(initialPortal);
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [errorMsg, setErrorMsg] = React.useState<string | null>(() => consumeAuthNotice());

  const from = (location.state as { from?: { pathname?: string } })?.from?.pathname || ROUTES.dashboard;

  // Switching portals never pre-fills credentials; it only clears the password.
  const handlePortalSwitch = (portal: PortalTab) => {
    setActivePortal(portal);
    setErrorMsg(null);
    setPassword('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!email || !password) {
      setErrorMsg('Please enter both official email and access password.');
      return;
    }

    try {
      await loginMutation.mutateAsync({ email, password, loginType: activePortal });
      navigate(from, { replace: true });
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'Authentication failed. Please verify your credentials and selected access portal.';
      setErrorMsg(message);
    }
  };

  const tabs: { key: PortalTab; label: string; icon: typeof Shield; tint: string }[] = [
    { key: 'OFFICER', label: 'Officer', icon: Shield, tint: 'text-emerald-700' },
    { key: 'AGENCY', label: 'Agency (PIA)', icon: Building2, tint: 'text-blue-600' },
    { key: 'ADMIN', label: 'Super Admin', icon: ShieldAlert, tint: 'text-amber-600' },
  ];

  return (
    <AuthShell portal={activePortal} bandContext="Department of Land Resources" bandAccess="National Access Portal">
      <AuthCard>
        <div className="space-y-3">
          <AuthLogo>GOI</AuthLogo>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#0b3d2c]">NLAMS Access Authentication</h1>
            <p className="mt-1 text-xs text-ink-500">Choose your portal and sign in with your official credentials.</p>
          </div>
        </div>

        {/* Portal selector */}
        <div className="grid grid-cols-3 gap-1 rounded-2xl bg-emerald-950/5 p-1 text-xs" role="tablist" aria-label="Access portal">
          {tabs.map(({ key, label, icon: Icon, tint }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={activePortal === key}
              onClick={() => handlePortalSwitch(key)}
              className={`flex flex-col items-center justify-center rounded-xl px-1 py-2.5 font-medium transition-all ${
                activePortal === key ? 'bg-white font-bold text-[#0b3d2c] shadow-md shadow-emerald-900/10' : 'text-ink-600 hover:text-ink-900'
              }`}
            >
              <Icon className={`mb-0.5 h-4 w-4 ${tint}`} />
              <span className="text-[11px]">{label}</span>
            </button>
          ))}
        </div>

        {errorMsg && (
          <div role="alert" className="tooltip-pop flex items-start gap-2.5 rounded-xl border border-rust-200 bg-rust-50 p-3 text-xs text-rust-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rust-600" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <AuthField
            id="login-email"
            label={activePortal === 'OFFICER' ? 'Official Government Email' : activePortal === 'AGENCY' ? 'Official Agency Email' : 'Super Admin Email'}
            icon={Mail}
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@domain.gov.in"
            required
          />
          <AuthField
            id="login-password"
            label="Password"
            hint={activePortal === 'ADMIN' ? 'MFA Guarded' : 'NIC / Security Compliant'}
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
                <span>Verifying Credentials...</span>
              </>
            ) : (
              <>
                <span>
                  Sign In as {activePortal === 'OFFICER' ? 'Officer' : activePortal === 'AGENCY' ? 'Implementing Agency' : 'Super Admin'}
                </span>
                <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
              </>
            )}
          </button>
        </form>

        <div className="space-y-1.5 rounded-2xl border border-emerald-900/10 bg-[#f2faf5] p-4 text-center">
          {activePortal === 'OFFICER' && (
            <>
              <p className="text-xs text-ink-600">New government official?</p>
              <Link to={ROUTES.registerOfficer} className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:underline">
                <UserCheck className="h-3.5 w-3.5" />
                <span>Request Officer Access</span>
              </Link>
            </>
          )}
          {activePortal === 'AGENCY' && (
            <>
              <p className="text-xs text-ink-600">Need to onboard an implementing agency?</p>
              <Link to={ROUTES.registerAgency} className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline">
                <Building2 className="h-3.5 w-3.5" />
                <span>Register Implementing Agency</span>
              </Link>
            </>
          )}
          {activePortal === 'ADMIN' && (
            <p className="text-[11px] text-ink-500">Super Admin accounts are internally provisioned. Self-registration is disabled.</p>
          )}
        </div>
      </AuthCard>
    </AuthShell>
  );
}
