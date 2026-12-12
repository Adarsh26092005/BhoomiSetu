import { ShieldAlert } from 'lucide-react';
import { PortalSignIn, PortalLogoTile } from '@/components/auth/PortalSignIn';

export function AdminLoginPage() {
  return (
    <PortalSignIn
      loginType="ADMIN"
      logo={
        <PortalLogoTile className="from-ink-800 to-ink-950 shadow-ink-900/30">
          <ShieldAlert className="h-7 w-7 text-amber-300" />
        </PortalLogoTile>
      }
      title="Super Admin Sign In"
      subtitle="National, State & District Administrative Platform Governance"
      bandContext="NLAMS National Operations Center"
      bandAccess="Restricted Admin Portal"
      emailLabel="Super Admin Email"
      emailPlaceholder="superadmin@nlams.gov.in"
      missingFieldsMessage="Please enter both administrative email and access password."
      fallbackErrorMessage="Authentication failed. Please verify credentials or contact national security operations."
      pendingLabel="Authenticating Super Admin..."
      submitLabel="Sign In as Super Admin"
      footerAction={
        <p className="text-[11px] text-ink-600">
          Super Admin access is pre-provisioned by the platform operators. Self-registration is not available for this portal.
        </p>
      }
    />
  );
}
