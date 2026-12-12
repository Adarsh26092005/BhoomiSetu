import { Link } from 'react-router-dom';
import { UserCheck } from 'lucide-react';
import { ROUTES } from '@/constants/routes';
import { PortalSignIn, PortalLogoTile } from '@/components/auth/PortalSignIn';

export function OfficerLoginPage() {
  return (
    <PortalSignIn
      loginType="OFFICER"
      logo={<PortalLogoTile>GOI</PortalLogoTile>}
      title="Government Officer Sign In"
      subtitle="Central Ministries, State Authorities & District Collectorates"
      bandContext="Department of Land Resources"
      bandAccess="Authorized Personnel Only"
      emailLabel="Official Government Email"
      emailPlaceholder="officer.name@revenue.state.gov.in"
      passwordHint="NIC / JanSamarth Integrated"
      missingFieldsMessage="Please enter both official government email and access password."
      fallbackErrorMessage="Authentication failed. Please check your credentials and ensure you are using the Government Officer portal."
      pendingLabel="Verifying Government Credentials..."
      submitLabel="Sign In as Government Officer"
      footerAction={
        <>
          <p className="text-xs text-ink-600">New government official without provisioned credentials?</p>
          <Link
            to={ROUTES.registerOfficer}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:text-[#0b3d2c] hover:underline"
          >
            <UserCheck className="h-3.5 w-3.5" />
            <span>Request Officer Access</span>
          </Link>
        </>
      }
    />
  );
}
