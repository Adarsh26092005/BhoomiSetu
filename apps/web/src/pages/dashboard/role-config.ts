import type { UserRole } from '@/types'
import type { Source } from './dashboard-data'
import { ROUTES } from '@/constants/routes'

export type TileKey =
    | 'pendingApprovals'
    | 'projectsTotal'
    | 'projectsInProcess'
    | 'projectsHandedOver'
    | 'myOpenTasks'
    | 'myOverdueTasks'
    | 'scopeOpenTasks'
    | 'parcelsTotal'
    | 'parcelsVerified'
    | 'parcelsDisputed'
    | 'areaHectares'
    | 'docsAwaitingReview'
    | 'docsVerified'
    | 'docsRejected'
    | 'compPayable'
    | 'compDisbursed'
    | 'compPending'
    | 'possessionTaken'
    | 'possessionOpen'
    | 'randrCases'

export type PanelKey = 'approvals' | 'workQueue' | 'projectStatus' | 'projectRegister' | 'activity'

export interface RoleDashboard {
    headline: string
    tiles: TileKey[]
    panels: PanelKey[]
    /** Which task list the work queue shows. */
    queue: 'mine' | 'scope'
    shortcuts: { label: string; to: string }[]
}

const OFFICER_SHORTCUTS = [
    { label: 'Open my workflow queue', to: ROUTES.workflow },
    { label: 'View parcels on the map', to: ROUTES.gis },
    { label: 'Review documents', to: ROUTES.documents },
]

export const ROLE_DASHBOARDS: Record<UserRole, RoleDashboard> = {
    SUPER_ADMIN: {
        headline: 'Platform oversight: access requests, organisations and acquisition progress across your jurisdiction.',
        tiles: ['pendingApprovals', 'projectsTotal', 'projectsInProcess', 'scopeOpenTasks', 'parcelsTotal', 'docsAwaitingReview'],
        panels: ['approvals', 'projectStatus', 'workQueue', 'activity', 'projectRegister'],
        queue: 'scope',
        shortcuts: [
            { label: 'Review access requests', to: ROUTES.piaApprovals },
            { label: 'Manage organisations', to: ROUTES.organizations },
            { label: 'Inspect the audit trail', to: ROUTES.audit },
        ],
    },
    CENTRAL_OFFICER: {
        headline: 'National acquisition overview and central-level review steps.',
        tiles: ['projectsTotal', 'projectsInProcess', 'projectsHandedOver', 'areaHectares', 'compDisbursed', 'scopeOpenTasks'],
        panels: ['projectStatus', 'workQueue', 'projectRegister', 'activity'],
        queue: 'scope',
        shortcuts: [{ label: 'All projects', to: ROUTES.projects }, { label: 'Analytics', to: ROUTES.analytics }, { label: 'Audit trail', to: ROUTES.audit }],
    },
    STATE_OFFICER: {
        headline: 'State-level progress across districts and state review steps.',
        tiles: ['projectsTotal', 'projectsInProcess', 'scopeOpenTasks', 'parcelsTotal', 'parcelsDisputed', 'compDisbursed'],
        panels: ['projectStatus', 'workQueue', 'projectRegister', 'activity'],
        queue: 'scope',
        shortcuts: [{ label: 'State projects', to: ROUTES.projects }, { label: 'District map', to: ROUTES.gis }, { label: 'Users in my state', to: ROUTES.users }],
    },
    DISTRICT_OFFICER: {
        headline: 'District acquisition: your review steps, parcel verification and local progress.',
        tiles: ['myOpenTasks', 'myOverdueTasks', 'parcelsTotal', 'parcelsDisputed', 'docsAwaitingReview', 'possessionOpen'],
        panels: ['workQueue', 'projectStatus', 'projectRegister', 'activity'],
        queue: 'mine',
        shortcuts: OFFICER_SHORTCUTS,
    },
    LAND_ACQUISITION_OFFICER: {
        headline: 'Your scrutiny queue, parcels under acquisition and possession readiness.',
        tiles: ['myOpenTasks', 'myOverdueTasks', 'parcelsTotal', 'parcelsDisputed', 'docsAwaitingReview', 'possessionOpen'],
        panels: ['workQueue', 'projectStatus', 'projectRegister', 'activity'],
        queue: 'mine',
        shortcuts: OFFICER_SHORTCUTS,
    },
    SURVEY_OFFICER: {
        headline: 'Survey work: parcels to verify and their spatial records.',
        tiles: ['myOpenTasks', 'parcelsTotal', 'parcelsVerified', 'parcelsDisputed', 'areaHectares'],
        panels: ['workQueue', 'projectRegister', 'activity'],
        queue: 'mine',
        shortcuts: [{ label: 'GIS cadastre', to: ROUTES.gis }, { label: 'Parcel register', to: ROUTES.parcels }, { label: 'My tasks', to: ROUTES.workflow }],
    },
    REVENUE_OFFICER: {
        headline: 'Ownership and revenue-record verification.',
        tiles: ['myOpenTasks', 'parcelsTotal', 'parcelsVerified', 'parcelsDisputed', 'docsAwaitingReview'],
        panels: ['workQueue', 'projectRegister', 'activity'],
        queue: 'mine',
        shortcuts: [{ label: 'Parcel register', to: ROUTES.parcels }, { label: 'Title documents', to: ROUTES.documents }, { label: 'My tasks', to: ROUTES.workflow }],
    },
    VERIFICATION_OFFICER: {
        headline: 'Document and record scrutiny.',
        tiles: ['myOpenTasks', 'docsAwaitingReview', 'docsVerified', 'docsRejected'],
        panels: ['workQueue', 'projectRegister', 'activity'],
        queue: 'mine',
        shortcuts: [{ label: 'Documents awaiting review', to: ROUTES.documents }, { label: 'My tasks', to: ROUTES.workflow }],
    },
    FINANCE_OFFICER: {
        headline: 'Compensation assessment and payment position.',
        tiles: ['myOpenTasks', 'compPayable', 'compDisbursed', 'compPending'],
        panels: ['workQueue', 'projectRegister', 'activity'],
        queue: 'mine',
        shortcuts: [{ label: 'Compensation register', to: ROUTES.compensation }, { label: 'My tasks', to: ROUTES.workflow }],
    },
    R_AND_R_OFFICER: {
        headline: 'Rehabilitation and resettlement cases and their progress.',
        tiles: ['myOpenTasks', 'randrCases', 'possessionTaken', 'parcelsTotal'],
        panels: ['workQueue', 'projectRegister', 'activity'],
        queue: 'mine',
        shortcuts: [{ label: 'R&R cases', to: ROUTES.rehabilitation }, { label: 'Possession records', to: ROUTES.possession }],
    },
    PROJECT_IMPLEMENTING_AGENCY: {
        headline: 'Your proposals, their review status and the queries returned to you.',
        tiles: ['projectsTotal', 'projectsInProcess', 'scopeOpenTasks', 'docsAwaitingReview', 'compDisbursed'],
        panels: ['projectRegister', 'workQueue', 'projectStatus', 'activity'],
        queue: 'scope',
        shortcuts: [{ label: 'My projects', to: ROUTES.projects }, { label: 'Project documents', to: ROUTES.documents }, { label: 'Approval status', to: ROUTES.workflow }],
    },
    VIEWER: {
        headline: 'Read-only overview of acquisition progress in your scope.',
        tiles: ['projectsTotal', 'projectsInProcess', 'parcelsTotal', 'possessionTaken'],
        panels: ['projectStatus', 'projectRegister'],
        queue: 'scope',
        shortcuts: [{ label: 'Projects', to: ROUTES.projects }, { label: 'GIS cadastre', to: ROUTES.gis }],
    },
    // Citizens use their own area (/citizen) and never see the government dashboard.
    CITIZEN: {
        headline: 'Citizen accounts use the citizen area.',
        tiles: [],
        panels: [],
        queue: 'mine',
        shortcuts: [{ label: 'Go to my citizen area', to: ROUTES.citizen }],
    },
}

const TILE_SOURCES: Record<TileKey, Source> = {
    pendingApprovals: 'approvals',
    projectsTotal: 'projectSummary',
    projectsInProcess: 'projectSummary',
    projectsHandedOver: 'projectSummary',
    myOpenTasks: 'myTasks',
    myOverdueTasks: 'myTasks',
    scopeOpenTasks: 'scopeTasks',
    parcelsTotal: 'parcelSummary',
    parcelsVerified: 'parcelSummary',
    parcelsDisputed: 'parcelSummary',
    areaHectares: 'parcelSummary',
    docsAwaitingReview: 'documents',
    docsVerified: 'documents',
    docsRejected: 'documents',
    compPayable: 'compensation',
    compDisbursed: 'compensation',
    compPending: 'compensation',
    possessionTaken: 'possession',
    possessionOpen: 'possession',
    randrCases: 'rehabilitation',
}

export function sourcesFor(cfg: RoleDashboard): Set<Source> {
    const s = new Set<Source>(cfg.tiles.map((t) => TILE_SOURCES[t]))
    if (cfg.panels.includes('approvals')) s.add('approvals')
    if (cfg.panels.includes('workQueue')) s.add(cfg.queue === 'mine' ? 'myTasks' : 'scopeTasks')
    if (cfg.panels.includes('projectStatus') || cfg.panels.includes('projectRegister')) s.add('projects')
    if (cfg.panels.includes('activity')) s.add('audit')
    return s
}
