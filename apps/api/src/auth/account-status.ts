import { ApprovalRequestStatus, OrganizationStatus } from '@prisma/client';

/**
 * Single source of truth for "may this account use NLAMS right now?".
 *
 * Login, token refresh and every authenticated request (JwtStrategy) call
 * this so they can never disagree. Account status (User.isActive) and
 * organisation status (Organization.status) are independent: suspending an
 * organisation blocks its users here, without touching each user's own flag,
 * so re-activating the organisation restores exactly the users who were
 * active before.
 */
export type AccountBlockReason =
  | 'APPROVAL_PENDING'
  | 'APPROVAL_REJECTED'
  | 'USER_INACTIVE'
  | 'ORG_PENDING'
  | 'ORG_SUSPENDED'
  | 'ORG_REJECTED';

export const ACCOUNT_BLOCK_MESSAGES: Record<AccountBlockReason, string> = {
  APPROVAL_PENDING:
    'Your access request is pending administrative approval. You can sign in once it is approved.',
  APPROVAL_REJECTED:
    'Your access request was rejected. Please contact your jurisdiction administrator.',
  USER_INACTIVE: 'Account is deactivated. Please contact your system administrator.',
  ORG_PENDING:
    'Your organization registration is currently pending administrative approval.',
  ORG_SUSPENDED: 'Your organization account has been suspended.',
  ORG_REJECTED: 'Your organization registration was rejected.',
};

export function getAccountBlockReason(
  user: { isActive: boolean },
  organization: { status: OrganizationStatus } | null | undefined,
  latestApprovalStatus?: ApprovalRequestStatus | null,
): AccountBlockReason | null {
  if (!user.isActive) {
    if (
      latestApprovalStatus === ApprovalRequestStatus.PENDING ||
      latestApprovalStatus === ApprovalRequestStatus.ON_HOLD
    ) {
      return 'APPROVAL_PENDING';
    }
    if (latestApprovalStatus === ApprovalRequestStatus.REJECTED) {
      return 'APPROVAL_REJECTED';
    }
    return 'USER_INACTIVE';
  }

  switch (organization?.status) {
    case OrganizationStatus.PENDING_APPROVAL:
      return 'ORG_PENDING';
    case OrganizationStatus.SUSPENDED:
      return 'ORG_SUSPENDED';
    case OrganizationStatus.REJECTED:
      return 'ORG_REJECTED';
    default:
      return null;
  }
}
