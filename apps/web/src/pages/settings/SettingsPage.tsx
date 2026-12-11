import { useQuery } from '@tanstack/react-query'
import { Building2, KeyRound, MapPin, ShieldCheck, UserCircle2 } from 'lucide-react'
import { PageHeader } from '@/components/ui/page-header'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { QueryState, Skeleton } from '@/components/ui/data-state'
import { authService } from '@/services/auth.service'
import { useSessionUser } from '@/hooks/use-session-user'
import { ROLE_LABELS } from '@/constants/navigation'
import type { EffectiveJurisdictionScope, UserRole } from '@/types'

function Row({ label, value }: { label: string; value?: React.ReactNode }) {
    return (
        <div className="grid grid-cols-3 gap-3 py-2 text-sm">
            <dt className="text-ink-500">{label}</dt>
            <dd className="col-span-2 break-words text-ink-900">{value || <span className="text-ink-400">—</span>}</dd>
        </div>
    )
}

function scopeText(s: EffectiveJurisdictionScope) {
    if (s.isCentral || s.isNational) return 'National — all states and districts'
    if (s.isProjectRestricted) return 'Only projects of your organisation, plus projects you are assigned to'
    const area = s.administrativeAreaName ? `${s.administrativeAreaName} · ` : ''
    const districts = s.districts?.length ? s.districts.join(', ') : 'all districts'
    return `${area}${s.state ?? '—'} · ${districts}`
}

/** The signed-in user's account, organisation and data scope, as the server reports them. */
export function SettingsPage() {
    const { user, role, isPia } = useSessionUser()
    const scope = useQuery({ queryKey: ['jurisdiction', 'my-scope'], queryFn: () => authService.getMyScope() })

    return (
        <div className="space-y-5">
            <PageHeader
                title="My account"
                description="Your profile, organisation and the data your account can see."
                breadcrumbs={[{ label: 'Dashboard', to: '/dashboard' }, { label: 'My account' }]}
            />
            <div className="grid gap-5 lg:grid-cols-2">
                <Card>
                    <CardHeader title="Profile" icon={<UserCircle2 className="h-4 w-4" />} />
                    <CardBody>
                        <dl className="divide-y divide-ink-100">
                            <Row label="Name" value={user?.fullName} />
                            <Row label="Email" value={user?.email} />
                            <Row label="Designation" value={user?.designation} />
                            <Row label="Role" value={role ? ROLE_LABELS[role as UserRole] : undefined} />
                            <Row label="Account type" value={isPia ? 'Implementing agency (PIA)' : 'Government officer'} />
                        </dl>
                    </CardBody>
                </Card>
                <Card>
                    <CardHeader title="Organisation" icon={<Building2 className="h-4 w-4" />} />
                    <CardBody>
                        <dl className="divide-y divide-ink-100">
                            <Row label="Name" value={user?.organization?.name} />
                            <Row label="Type" value={user?.organization?.type?.replace(/_/g, ' ').toLowerCase()} />
                            <Row label="State" value={user?.organization?.state} />
                            <Row label="District" value={user?.organization?.district} />
                        </dl>
                    </CardBody>
                </Card>
                <Card>
                    <CardHeader title="Data scope" description="Enforced by the server on every request." icon={<MapPin className="h-4 w-4" />} />
                    <CardBody>
                        <QueryState query={scope} loading={<Skeleton className="h-5 w-2/3" />}>
                            {(s) => (
                                <dl className="divide-y divide-ink-100">
                                    <Row label="Level" value={s.level?.replace(/_/g, ' ').toLowerCase()} />
                                    <Row label="Coverage" value={scopeText(s)} />
                                </dl>
                            )}
                        </QueryState>
                    </CardBody>
                </Card>
                <Card>
                    <CardHeader title="Security" icon={<KeyRound className="h-4 w-4" />} />
                    <CardBody className="space-y-2 text-sm text-ink-600">
                        <p className="flex items-start gap-2">
                            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-signal-700" />
                            Sessions refresh automatically and are revoked on sign-out. Sign-ins and failed attempts are recorded in the audit trail.
                        </p>
                        <p>Password changes and profile edits are handled by your administrator in this release.</p>
                    </CardBody>
                </Card>
            </div>
        </div>
    )
}
