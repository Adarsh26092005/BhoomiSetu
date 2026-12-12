import { Link } from 'react-router-dom';
import { Sprout, UserPlus } from 'lucide-react';
import { ROUTES } from '@/constants/routes';
import { PortalSignIn, PortalLogoTile } from '@/components/auth/PortalSignIn';

export function CitizenLoginPage() {
  return (
    <PortalSignIn
      loginType="CITIZEN"
      homePath={ROUTES.citizen}
      returnPrefix={ROUTES.citizen}
      logo={
        <PortalLogoTile className="from-amber-600 to-[#5a3510] shadow-amber-900/25">
          <Sprout className="h-7 w-7 text-amber-100" />
        </PortalLogoTile>
      }
      title="Citizen / Landowner Sign In"
      subtitle="Your land records, sale listings and transactions, supervised by your district revenue office"
      bandContext="National Land Acquisition & Management System"
      bandAccess="Citizen Access"
      emailLabel="Registered Email"
      emailPlaceholder="name@example.in"
      missingFieldsMessage="Please enter your registered email and password."
      fallbackErrorMessage="Sign-in failed. If you registered recently, your registration may still be awaiting verification."
      pendingLabel="Signing in..."
      submitLabel="Sign In as Citizen"
      footerAction={
        <>
          <p className="text-xs text-ink-600">New here? Register once; your district revenue office verifies your identity.</p>
          <Link
            to={ROUTES.registerCitizen}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:text-[#0b3d2c] hover:underline"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Register as a Citizen / Landowner</span>
          </Link>
        </>
      }
    />
  );
}
