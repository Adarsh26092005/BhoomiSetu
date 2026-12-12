import * as React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { TableSkeleton } from '@/components/ui/data-state';
import { CitizenProtectedRoute, ProtectedRoute } from './ProtectedRoute';
import { AppShell } from '@/layouts/AppShell';
import { ROUTES } from '@/constants/routes';
import { LandingPage } from '@/pages/landing/LandingPage';
import { LoginPage } from '@/pages/auth/LoginPage';
import { OfficerLoginPage } from '@/pages/auth/OfficerLoginPage';
import { AgencyLoginPage } from '@/pages/auth/AgencyLoginPage';
import { AdminLoginPage } from '@/pages/auth/AdminLoginPage';
import { CitizenLoginPage } from '@/pages/auth/CitizenLoginPage';
import { NotFoundPage } from '@/pages/not-found/NotFoundPage';

/** Route-level code splitting: each module's page loads on first visit. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function lazyPage<M extends Record<string, any>>(loader: () => Promise<M>, name: keyof M) {
  return React.lazy(() => loader().then((m) => ({ default: m[name] })));
}

const PublicFallback = () => (
  <div className="mx-auto max-w-lg p-8"><TableSkeleton rows={4} cols={2} /></div>
);

const DashboardPage = lazyPage(() => import('@/pages/dashboard/DashboardPage'), 'DashboardPage');

// Public Pages
const OfficerRegisterPage = lazyPage(() => import('@/pages/auth/OfficerRegisterPage'), 'OfficerRegisterPage');
const PiaRegisterPage = lazyPage(() => import('@/pages/auth/PiaRegisterPage'), 'PiaRegisterPage');
const CitizenRegisterPage = lazyPage(() => import('@/pages/auth/CitizenRegisterPage'), 'CitizenRegisterPage');

// Citizen / landowner area
const CitizenShell = lazyPage(() => import('@/layouts/CitizenShell'), 'CitizenShell');
const CitizenHomePage = lazyPage(() => import('@/pages/citizen/CitizenHomePage'), 'CitizenHomePage');
const CitizenNotificationsPage = lazyPage(() => import('@/pages/citizen/CitizenNotificationsPage'), 'CitizenNotificationsPage');
const MyLandsPage = lazyPage(() => import('@/pages/citizen/MyLandsPage'), 'MyLandsPage');
const MyLandDetailPage = lazyPage(() => import('@/pages/citizen/MyLandDetailPage'), 'MyLandDetailPage');
const CitizenClaimsPage = lazyPage(() => import('@/pages/citizen/CitizenClaimsPage'), 'CitizenClaimsPage');

// Citizen services (officers)
const CitizenRegistrationsPage = lazyPage(() => import('@/pages/citizen-services/CitizenRegistrationsPage'), 'CitizenRegistrationsPage');
const CitizenRegistrationDetailPage = lazyPage(() => import('@/pages/citizen-services/CitizenRegistrationDetailPage'), 'CitizenRegistrationDetailPage');
const OwnershipClaimsPage = lazyPage(() => import('@/pages/citizen-services/OwnershipClaimsPage'), 'OwnershipClaimsPage');
const OwnershipClaimDetailPage = lazyPage(() => import('@/pages/citizen-services/OwnershipClaimDetailPage'), 'OwnershipClaimDetailPage');
const LandRegisterPage = lazyPage(() => import('@/pages/citizen-services/LandRegisterPage'), 'LandRegisterPage');
const LandRegisterCreatePage = lazyPage(() => import('@/pages/citizen-services/LandRegisterCreatePage'), 'LandRegisterCreatePage');
const LandRegisterDetailPage = lazyPage(() => import('@/pages/citizen-services/LandRegisterDetailPage'), 'LandRegisterDetailPage');

// Administration & Onboarding Modules
const StateGeographyPage = lazyPage(() => import('@/pages/geography/StateGeographyPage'), 'StateGeographyPage');
const GeographyCoveragePage = lazyPage(() => import('@/pages/geography/GeographyCoveragePage'), 'GeographyCoveragePage');
const OrganizationsPage = lazyPage(() => import('@/pages/organizations/OrganizationsPage'), 'OrganizationsPage');
const OrganizationDetailPage = lazyPage(() => import('@/pages/organizations/OrganizationDetailPage'), 'OrganizationDetailPage');
const PiaApprovalQueuePage = lazyPage(() => import('@/pages/organizations/PiaApprovalQueuePage'), 'PiaApprovalQueuePage');
const UsersPage = lazyPage(() => import('@/pages/users/UsersPage'), 'UsersPage');
const UserDetailPage = lazyPage(() => import('@/pages/users/UserDetailPage'), 'UserDetailPage');

// Domain Modules
const ProjectsPage = lazyPage(() => import('@/pages/projects/ProjectsPage'), 'ProjectsPage');
const ProjectDetailPage = lazyPage(() => import('@/pages/projects/ProjectDetailPage'), 'ProjectDetailPage');
const ParcelsPage = lazyPage(() => import('@/pages/parcels/ParcelsPage'), 'ParcelsPage');
const ParcelDetailPage = lazyPage(() => import('@/pages/parcels/ParcelDetailPage'), 'ParcelDetailPage');
const DocumentsPage = lazyPage(() => import('@/pages/documents/DocumentsPage'), 'DocumentsPage');
const DocumentDetailPage = lazyPage(() => import('@/pages/documents/DocumentDetailPage'), 'DocumentDetailPage');
const GisPage = lazyPage(() => import('@/pages/gis/GisPage'), 'GisPage');
const WorkflowPage = lazyPage(() => import('@/pages/workflow/WorkflowPage'), 'WorkflowPage');
const WorkflowDetailPage = lazyPage(() => import('@/pages/workflow/WorkflowDetailPage'), 'WorkflowDetailPage');
const CompensationPage = lazyPage(() => import('@/pages/compensation/CompensationPage'), 'CompensationPage');
const CompensationDetailPage = lazyPage(() => import('@/pages/compensation/CompensationDetailPage'), 'CompensationDetailPage');
const PossessionPage = lazyPage(() => import('@/pages/possession/PossessionPage'), 'PossessionPage');
const PossessionDetailPage = lazyPage(() => import('@/pages/possession/PossessionDetailPage'), 'PossessionDetailPage');
const RehabilitationPage = lazyPage(() => import('@/pages/rehabilitation/RehabilitationPage'), 'RehabilitationPage');
const RehabilitationDetailPage = lazyPage(() => import('@/pages/rehabilitation/RehabilitationDetailPage'), 'RehabilitationDetailPage');
const NotificationsPage = lazyPage(() => import('@/pages/notifications/NotificationsPage'), 'NotificationsPage');
const AnalyticsPage = lazyPage(() => import('@/pages/analytics/AnalyticsPage'), 'AnalyticsPage');
const AuditPage = lazyPage(() => import('@/pages/audit/AuditPage'), 'AuditPage');
const AiAssistantPage = lazyPage(() => import('@/pages/ai-assistant/AiAssistantPage'), 'AiAssistantPage');
const SettingsPage = lazyPage(() => import('@/pages/settings/SettingsPage'), 'SettingsPage');

export function AppRoutes() {
  return (
    <React.Suspense fallback={<PublicFallback />}>
    <Routes>
      {/* Public Access & Portal Routes */}
      <Route path={ROUTES.home} element={<LandingPage />} />
      <Route path={ROUTES.login} element={<LoginPage />} />
      <Route path={ROUTES.loginOfficer} element={<OfficerLoginPage />} />
      <Route path={ROUTES.loginAgency} element={<AgencyLoginPage />} />
      <Route path={ROUTES.loginAdmin} element={<AdminLoginPage />} />
      <Route path={ROUTES.loginCitizen} element={<CitizenLoginPage />} />
      <Route path={ROUTES.registerCitizen} element={<CitizenRegisterPage />} />
      <Route path={ROUTES.registerOfficer} element={<OfficerRegisterPage />} />
      <Route path={ROUTES.registerAgency} element={<PiaRegisterPage />} />
      <Route path="/register" element={<Navigate to={ROUTES.registerOfficer} replace />} />
      <Route path="/register-agency" element={<Navigate to={ROUTES.registerAgency} replace />} />

      {/* Top-level aliases redirecting to dashboard namespace */}
      <Route path="/organizations" element={<Navigate to={ROUTES.organizations} replace />} />
      <Route path="/users" element={<Navigate to={ROUTES.users} replace />} />
      <Route path="/projects" element={<Navigate to={ROUTES.projects} replace />} />
      <Route path="/parcels" element={<Navigate to={ROUTES.parcels} replace />} />
      <Route path="/gis" element={<Navigate to={ROUTES.gis} replace />} />
      <Route path="/documents" element={<Navigate to={ROUTES.documents} replace />} />
      <Route path="/workflow" element={<Navigate to={ROUTES.workflow} replace />} />
      <Route path="/compensation" element={<Navigate to={ROUTES.compensation} replace />} />
      <Route path="/possession" element={<Navigate to={ROUTES.possession} replace />} />
      <Route path="/rehabilitation" element={<Navigate to={ROUTES.rehabilitation} replace />} />
      <Route path="/notifications" element={<Navigate to={ROUTES.notifications} replace />} />
      <Route path="/analytics" element={<Navigate to={ROUTES.analytics} replace />} />
      <Route path="/audit" element={<Navigate to={ROUTES.audit} replace />} />
      <Route path="/ai-assistant" element={<Navigate to={ROUTES.aiAssistant} replace />} />

      {/* Protected Routes inside AppShell */}
      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path={ROUTES.dashboard} element={<DashboardPage />} />

          {/* Administration Routes */}
          <Route path={ROUTES.organizations} element={<OrganizationsPage />} />
          <Route path={ROUTES.geography} element={<GeographyCoveragePage />} />
          <Route path="/dashboard/geography/states/:lgdCode" element={<StateGeographyPage />} />
          <Route path="/dashboard/organizations/:id" element={<OrganizationDetailPage />} />
          <Route path={ROUTES.piaApprovals} element={<PiaApprovalQueuePage />} />
          <Route path={ROUTES.users} element={<UsersPage />} />
          <Route path="/dashboard/users/:id" element={<UserDetailPage />} />

          {/* Core Domain Routes */}
          <Route path={ROUTES.projects} element={<ProjectsPage />} />
          <Route path="/dashboard/projects/:id" element={<ProjectDetailPage />} />
          <Route path={ROUTES.parcels} element={<ParcelsPage />} />
          <Route path="/dashboard/parcels/:id" element={<ParcelDetailPage />} />
          <Route path={ROUTES.documents} element={<DocumentsPage />} />
          <Route path="/dashboard/documents/:id" element={<DocumentDetailPage />} />
          <Route path={ROUTES.workflow} element={<WorkflowPage />} />
          <Route path="/dashboard/workflow/:id" element={<WorkflowDetailPage />} />
          <Route path={ROUTES.compensation} element={<CompensationPage />} />
          <Route path="/dashboard/compensation/:id" element={<CompensationDetailPage />} />
          <Route path={ROUTES.possession} element={<PossessionPage />} />
          <Route path="/dashboard/possession/:id" element={<PossessionDetailPage />} />
          <Route path={ROUTES.gis} element={<GisPage />} />
          <Route path={ROUTES.rehabilitation} element={<RehabilitationPage />} />
          <Route path="/dashboard/rehabilitation/:id" element={<RehabilitationDetailPage />} />
          <Route path={ROUTES.notifications} element={<NotificationsPage />} />
          <Route path={ROUTES.analytics} element={<AnalyticsPage />} />
          <Route path={ROUTES.audit} element={<AuditPage />} />
          <Route path={ROUTES.aiAssistant} element={<AiAssistantPage />} />
          <Route path={ROUTES.settings} element={<SettingsPage />} />
          <Route path={ROUTES.citizenRegistrations} element={<CitizenRegistrationsPage />} />
          <Route path="/dashboard/citizen-services/registrations/:id" element={<CitizenRegistrationDetailPage />} />
          <Route path={ROUTES.ownershipClaims} element={<OwnershipClaimsPage />} />
          <Route path="/dashboard/citizen-services/claims/:id" element={<OwnershipClaimDetailPage />} />
          <Route path={ROUTES.landRegister} element={<LandRegisterPage />} />
          <Route path={ROUTES.landRegisterNew} element={<LandRegisterCreatePage />} />
          <Route path="/dashboard/citizen-services/land-register/:id" element={<LandRegisterDetailPage />} />
        </Route>
      </Route>

      {/* Citizen / landowner area: citizen accounts only */}
      <Route element={<CitizenProtectedRoute />}>
        <Route element={<CitizenShell />}>
          <Route path={ROUTES.citizen} element={<CitizenHomePage />} />
          <Route path={ROUTES.citizenNotifications} element={<CitizenNotificationsPage />} />
          <Route path={ROUTES.citizenLands} element={<MyLandsPage />} />
          <Route path="/citizen/lands/:parcelId" element={<MyLandDetailPage />} />
          <Route path={ROUTES.citizenClaims} element={<CitizenClaimsPage />} />
        </Route>
      </Route>

      {/* 404 Catch-All */}
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
    </React.Suspense>
  );
}
