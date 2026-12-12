import * as React from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Plus, Trash2 } from 'lucide-react'
import { StateDistrictSelector } from '@/components/common/StateDistrictSelector'
import { getDistrictsByStateName } from '@/data/indiaAdministrativeData'
import { useLgdPlaceSuggestions } from '@/services/geography.service'
import { PageHeader } from '@/components/ui/page-header'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { PermissionDenied } from '@/components/ui/data-state'
import { toast } from '@/components/ui/toast'
import { ROUTES } from '@/constants/routes'
import { useSessionUser } from '@/hooks/use-session-user'
import { LAND_TYPES, RECORD_SOURCES, humanize, useCreateRegisterParcel, type GeoGeometry } from '@/services/citizen-lands.service'

const input = 'h-10 w-full rounded-lg border border-ink-300 bg-paper px-3 text-sm font-normal'
type OwnerRow = { fullName: string; fatherOrSpouseName: string; aadhaarLast4: string; sharePercent: string }
const emptyOwner = (): OwnerRow => ({ fullName: '', fatherOrSpouseName: '', aadhaarLast4: '', sharePercent: '' })

/** Revenue Officer: records a parcel exactly as it stands in a government land record. */
export function LandRegisterCreatePage() {
    const { role } = useSessionUser()
    const navigate = useNavigate()
    const create = useCreateRegisterParcel()
    const [f, setF] = React.useState({
        state: '', district: '', tehsil: '', village: '', surveyNumber: '', khasraNumber: '', ulpin: '',
        landType: 'AGRICULTURAL', areaHectares: '', recordSource: 'RECORD_OF_RIGHTS', recordRefNumber: '', boundary: '', remarks: '',
    })
    const [owners, setOwners] = React.useState<OwnerRow[]>([emptyOwner()])
    const [error, setError] = React.useState<string | null>(null)
    const districtLgdCode = f.state && f.district ? getDistrictsByStateName(f.state).find((d) => d.name === f.district)?.lgdCode : undefined
    const places = useLgdPlaceSuggestions(districtLgdCode, f.tehsil, f.village)
    const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((s) => ({ ...s, [k]: e.target.value }))
    const setOwner = (i: number, k: keyof OwnerRow) => (e: React.ChangeEvent<HTMLInputElement>) =>
        setOwners((rows) => rows.map((r, j) => (j === i ? { ...r, [k]: e.target.value } : r)))

    if (role !== 'REVENUE_OFFICER') {
        return <PermissionDenied title="Only a Revenue Officer records land in the register" description="The land register is kept by the Revenue Officer of each jurisdiction." />
    }

    const shareTotal = owners.reduce((s, o) => s + (Number(o.sharePercent) || 0), 0)

    const submit = (e: React.FormEvent) => {
        e.preventDefault()
        setError(null)
        if (!f.state || !f.district || !f.village.trim() || !f.surveyNumber.trim()) return setError('State, district, village and survey number are required.')
        const area = Number(f.areaHectares)
        if (!(area > 0)) return setError('Enter the area in hectares.')
        if (!f.recordRefNumber.trim()) return setError('Enter the reference of the government record.')
        if (owners.some((o) => o.fullName.trim().length < 3 || !(Number(o.sharePercent) > 0))) return setError('Every owner needs a name and a share.')
        if (Math.abs(shareTotal - 100) > 0.01) return setError(`Owner shares must add up to 100% (now ${shareTotal}%).`)
        let spatialGeometry: GeoGeometry | undefined
        if (f.boundary.trim()) {
            try {
                const parsed = JSON.parse(f.boundary)
                spatialGeometry = parsed.type === 'Feature' ? parsed.geometry : parsed
            } catch {
                return setError('The boundary is not valid GeoJSON.')
            }
        }
        create.mutate(
            {
                state: f.state,
                district: f.district,
                tehsil: f.tehsil.trim() || undefined,
                village: f.village.trim(),
                surveyNumber: f.surveyNumber.trim(),
                khasraNumber: f.khasraNumber.trim() || undefined,
                ulpin: f.ulpin.trim() || undefined,
                landType: f.landType,
                areaHectares: area,
                recordSource: f.recordSource,
                recordRefNumber: f.recordRefNumber.trim(),
                spatialGeometry,
                remarks: f.remarks.trim() || undefined,
                owners: owners.map((o) => ({
                    fullName: o.fullName.trim(),
                    fatherOrSpouseName: o.fatherOrSpouseName.trim() || undefined,
                    aadhaarLast4: o.aadhaarLast4.trim() || undefined,
                    sharePercent: Number(o.sharePercent),
                })),
            },
            {
                onSuccess: (p) => {
                    toast.success('Parcel recorded in the land register')
                    navigate(ROUTES.landRegisterDetail(p.id))
                },
                onError: (err) => setError(err instanceof Error ? err.message : 'The parcel could not be recorded.'),
            },
        )
    }

    return (
        <form onSubmit={submit} noValidate className="space-y-5">
            <Link to={ROUTES.landRegister} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-800 hover:underline">
                <ArrowLeft className="h-3.5 w-3.5" /> Back to the land register
            </Link>
            <PageHeader
                eyebrow="Land register"
                title="Record a parcel"
                description="Enter the parcel exactly as it appears in the government record. Owners are recorded as verified; every entry is written to the ownership ledger."
            />

            <Card>
                <CardHeader title="Location and record" />
                <CardBody className="space-y-4">
                    <StateDistrictSelector
                        stateValue={f.state}
                        onStateChange={(v) => setF((s) => ({ ...s, state: v, district: '' }))}
                        districtValue={f.district}
                        onDistrictChange={(v) => setF((s) => ({ ...s, district: v }))}
                        stateId="reg-state"
                        districtId="reg-district"
                    />
                    <div className="grid gap-4 sm:grid-cols-3">
                        <Field label="Tehsil / taluk">
                            <input value={f.tehsil} onChange={set('tehsil')} className={input} list="lgd-tehsils" autoComplete="off" />
                            <datalist id="lgd-tehsils">{places.tehsils.map((n) => <option key={n} value={n} />)}</datalist>
                        </Field>
                        <Field label="Village">
                            <input value={f.village} onChange={set('village')} className={input} list="lgd-villages" autoComplete="off" />
                            <datalist id="lgd-villages">{places.villages.map((n) => <option key={n} value={n} />)}</datalist>
                            {places.villageIsLgd && <span className="mt-1 block text-[11px] font-normal text-emerald-700">Matches the LGD village name</span>}
                        </Field>
                        <Field label="Survey number"><input value={f.surveyNumber} onChange={set('surveyNumber')} className={input} placeholder="e.g. 45/2" /></Field>
                        <Field label="Khasra number (optional)"><input value={f.khasraNumber} onChange={set('khasraNumber')} className={input} /></Field>
                        <Field label="ULPIN (optional)"><input value={f.ulpin} onChange={set('ulpin')} maxLength={14} className={`${input} font-mono uppercase`} /></Field>
                        <Field label="Land type">
                            <select value={f.landType} onChange={set('landType')} className={input}>
                                {LAND_TYPES.map((t) => <option key={t} value={t}>{humanize(t)}</option>)}
                            </select>
                        </Field>
                        <Field label="Area (hectares)"><input type="number" min="0.0001" step="0.0001" value={f.areaHectares} onChange={set('areaHectares')} className={input} /></Field>
                        <Field label="Government record">
                            <select value={f.recordSource} onChange={set('recordSource')} className={input}>
                                {RECORD_SOURCES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                            </select>
                        </Field>
                        <Field label="Record reference / entry no."><input value={f.recordRefNumber} onChange={set('recordRefNumber')} className={input} /></Field>
                    </div>
                </CardBody>
            </Card>

            <Card>
                <CardHeader
                    title="Recorded owners"
                    description={`Shares must add up to 100% (now ${shareTotal}%).`}
                    actions={
                        <Button type="button" size="sm" variant="outline" disabled={owners.length >= 30} onClick={() => setOwners((r) => [...r, emptyOwner()])}>
                            <Plus className="h-4 w-4" /> Add owner
                        </Button>
                    }
                />
                <CardBody className="space-y-3">
                    {owners.map((o, i) => (
                        <div key={i} className="grid items-end gap-3 sm:grid-cols-[2fr_2fr_1fr_1fr_auto]">
                            <Field label="Full name"><input value={o.fullName} onChange={setOwner(i, 'fullName')} className={input} /></Field>
                            <Field label="Father’s / spouse’s name"><input value={o.fatherOrSpouseName} onChange={setOwner(i, 'fatherOrSpouseName')} className={input} /></Field>
                            <Field label="Aadhaar last 4"><input value={o.aadhaarLast4} onChange={setOwner(i, 'aadhaarLast4')} maxLength={4} inputMode="numeric" className={input} /></Field>
                            <Field label="Share %"><input type="number" min="0.01" max="100" step="0.01" value={o.sharePercent} onChange={setOwner(i, 'sharePercent')} className={input} /></Field>
                            <Button type="button" variant="ghost" size="icon" aria-label="Remove owner" disabled={owners.length === 1} onClick={() => setOwners((r) => r.filter((_, j) => j !== i))}>
                                <Trash2 className="h-4 w-4" />
                            </Button>
                        </div>
                    ))}
                </CardBody>
            </Card>

            <Card>
                <CardHeader title="Surveyed boundary (optional)" description="Paste the surveyed boundary as a GeoJSON Polygon or MultiPolygon in WGS84 [longitude, latitude]. Leave empty if no survey boundary is available — nothing is drawn then." />
                <CardBody className="space-y-4">
                    <textarea value={f.boundary} onChange={set('boundary')} rows={5} className="w-full rounded-lg border border-ink-300 p-2 font-mono text-xs" placeholder='{"type":"Polygon","coordinates":[[[77.60,12.90],[77.601,12.90],[77.601,12.901],[77.60,12.901],[77.60,12.90]]]}' />
                    <Field label="Remarks (optional)"><input value={f.remarks} onChange={set('remarks')} maxLength={500} className={input} /></Field>
                </CardBody>
            </Card>

            {error && <p role="alert" className="rounded-lg bg-rust-50 p-3 text-sm text-rust-800">{error}</p>}
            <Button type="submit" disabled={create.isPending}>{create.isPending ? 'Recording…' : 'Record parcel'}</Button>
        </form>
    )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <label className="block space-y-1 text-xs font-semibold text-ink-700">
            {label}
            {children}
        </label>
    )
}
