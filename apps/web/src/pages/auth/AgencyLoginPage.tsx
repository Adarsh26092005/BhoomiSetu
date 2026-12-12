import { Link } from 'react-router-dom';
import { Building2 } from 'lucide-react';
import { ROUTES } from '@/constants/routes';
import { PortalSignIn, PortalLogoTile } from '@/components/auth/PortalSignIn';

export function AgencyLoginPage() {
  return (
    <PortalSignIn
      loginType="AGENCY"
      logo={
        <PortalLogoTile className="from-blue-600 to-[#0b2545] shadow-blue-900/25">
          <Building2 className="h-7 w-7 text-blue-100" />
        </PortalLogoTile>
      }
      title="Agency / PIA Sign In"
      subtitle="NHAI, DFCCIL, Metro Rail, Port Trusts, Concessionaires & EPC Contractors"
      bandContext="National Land Acquisition & Management System"
      bandAccess="PIA / Corporate Access"
      emailLabel="Official Agency Email"
      emailPlaceholder="liaison.officer@agency.org.in"
      passwordHint="Enterprise Encrypted"
      missingFieldsMessage="Please enter both official agency email and password."
      fallbackErrorMessage="Authentication failed. Please check credentials or ensure your agency registration has been approved."
      pendingLabel="Verifying Agency Credentials..."
      submitLabel="Sign In as Implementing Agency"
      footerAction={
        <>
          <p className="text-xs text-ink-600">Need to onboard a new project implementing agency?</p>
          <Link
            to={ROUTES.registerAgency}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:text-[#0b3d2c] hover:underline"
          >
            <Building2 className="h-3.5 w-3.5" />
            <span>Register Implementing Agency</span>
          </Link>
        </>
      }
    />
  );
}
