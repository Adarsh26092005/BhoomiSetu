import type { LucideIcon } from 'lucide-react';
import {
  LayoutGrid,
  MapPinned,
  Landmark,
  Map,
  FileStack,
  GitBranch,
  Wallet,
  ClipboardCheck,
  Home,
  BarChart3,
  Bell,
  ShieldCheck,
  UserCircle2,
  Building2,
  UserCheck2,
  Users,
  IdCard,
  FileSearch,
  BookOpenCheck,
  Globe2,
} from 'lucide-react';
import { ROUTES } from './routes';
import type { UserRole } from '@/types';

export interface NavItem {
  label: string;
  /** Label used for implementing-agency (PIA) users, where the wording differs. */
  piaLabel?: string;
  path: string;
  icon: LucideIcon;
  /** Roles that see this entry. Omitted = every signed-in role. */
  roles?: UserRole[];
  /** Hide from implementing-agency users. */
  hideForPia?: boolean;
  /** Which live counter to show next to the entry, if any. */
  counter?: 'pendingApprovals' | 'unreadNotifications' | 'myOpenTasks';
}

export interface NavGroup {
  label: string;
  piaLabel?: string;
  items: NavItem[];
}

const GOVT_OPERATIONS: UserRole[] = [
  'SUPER_ADMIN',
  'CENTRAL_OFFICER',
  'STATE_OFFICER',
  'DISTRICT_OFFICER',
  'LAND_ACQUISITION_OFFICER',
  'SURVEY_OFFICER',
  'REVENUE_OFFICER',
  'VERIFICATION_OFFICER',
  'FINANCE_OFFICER',
  'R_AND_R_OFFICER',
  'VIEWER',
];

/**
 * Menu visibility is a convenience only: every page's data comes from
 * jurisdiction-scoped APIs, and the server rejects anything the role may not do.
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    items: [{ label: 'Dashboard', path: ROUTES.dashboard, icon: LayoutGrid }],
  },
  {
    label: 'Land acquisition',
    piaLabel: 'My acquisitions',
    items: [
      { label: 'Projects', piaLabel: 'My projects', path: ROUTES.projects, icon: Landmark },
      { label: 'Land parcels', path: ROUTES.parcels, icon: MapPinned },
      { label: 'GIS cadastre', path: ROUTES.gis, icon: Map },
      { label: 'Documents', piaLabel: 'Project documents', path: ROUTES.documents, icon: FileStack },
      {
        label: 'Workflow & approvals',
        piaLabel: 'Approval status',
        path: ROUTES.workflow,
        icon: GitBranch,
        counter: 'myOpenTasks',
      },
    ],
  },
  {
    label: 'Award & resettlement',
    piaLabel: 'Award status',
    items: [
      { label: 'Compensation', piaLabel: 'Compensation status', path: ROUTES.compensation, icon: Wallet },
      { label: 'Possession', piaLabel: 'Possession status', path: ROUTES.possession, icon: ClipboardCheck },
      { label: 'Rehabilitation (R&R)', path: ROUTES.rehabilitation, icon: Home, hideForPia: true },
    ],
  },
  {
    label: 'Insight & compliance',
    piaLabel: 'Account',
    items: [
      { label: 'Analytics (prototype)', path: ROUTES.analytics, icon: BarChart3, roles: GOVT_OPERATIONS },
      { label: 'Notifications', path: ROUTES.notifications, icon: Bell, counter: 'unreadNotifications' },
      { label: 'Audit trail', piaLabel: 'Activity history', path: ROUTES.audit, icon: ShieldCheck },
      { label: 'My account', path: ROUTES.settings, icon: UserCircle2 },
    ],
  },
  {
    // Officer side of the citizen land-transaction module.
    label: 'Citizen services',
    items: [
      {
        label: 'Citizen registrations',
        path: ROUTES.citizenRegistrations,
        icon: IdCard,
        roles: ['SUPER_ADMIN', 'CENTRAL_OFFICER', 'STATE_OFFICER', 'DISTRICT_OFFICER', 'REVENUE_OFFICER'],
      },
      {
        label: 'Ownership claims',
        path: ROUTES.ownershipClaims,
        icon: FileSearch,
        roles: ['SUPER_ADMIN', 'CENTRAL_OFFICER', 'STATE_OFFICER', 'DISTRICT_OFFICER', 'REVENUE_OFFICER'],
      },
      {
        label: 'Land register',
        path: ROUTES.landRegister,
        icon: BookOpenCheck,
        roles: ['SUPER_ADMIN', 'CENTRAL_OFFICER', 'STATE_OFFICER', 'DISTRICT_OFFICER', 'REVENUE_OFFICER'],
      },
    ],
  },
  {
    label: 'Administration',
    items: [
      { label: 'Organisations', path: ROUTES.organizations, icon: Building2, roles: ['SUPER_ADMIN'] },
      {
        label: 'Geography & data',
        path: ROUTES.geography,
        icon: Globe2,
        roles: ['SUPER_ADMIN', 'CENTRAL_OFFICER', 'STATE_OFFICER', 'DISTRICT_OFFICER'],
      },
      {
        label: 'Access requests',
        path: ROUTES.piaApprovals,
        icon: UserCheck2,
        roles: ['SUPER_ADMIN'],
        counter: 'pendingApprovals',
      },
      { label: 'Users', path: ROUTES.users, icon: Users, roles: ['SUPER_ADMIN', 'CENTRAL_OFFICER', 'STATE_OFFICER'] },
    ],
  },
];

export function visibleNav(role: UserRole | undefined, isPia: boolean): NavGroup[] {
  return NAV_GROUPS.map((g) => ({
    ...g,
    label: isPia && g.piaLabel ? g.piaLabel : g.label,
    items: g.items
      .filter((i) => !(isPia && i.hideForPia))
      .filter((i) => !i.roles || (role && i.roles.includes(role)))
      .map((i) => ({ ...i, label: isPia && i.piaLabel ? i.piaLabel : i.label })),
  })).filter((g) => g.items.length > 0);
}

/** Human-readable role names for headers, badges and dashboards. */
export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Super Administrator',
  CENTRAL_OFFICER: 'Central Officer',
  STATE_OFFICER: 'State Officer',
  DISTRICT_OFFICER: 'District Officer',
  PROJECT_IMPLEMENTING_AGENCY: 'Implementing Agency',
  LAND_ACQUISITION_OFFICER: 'Land Acquisition Officer',
  SURVEY_OFFICER: 'Survey Officer',
  REVENUE_OFFICER: 'Revenue Officer',
  VERIFICATION_OFFICER: 'Verification Officer',
  FINANCE_OFFICER: 'Finance Officer',
  R_AND_R_OFFICER: 'R&R Officer',
  VIEWER: 'Viewer (read-only)',
  CITIZEN: 'Citizen / Landowner',
};
