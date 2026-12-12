import * as React from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Building, Building2, Layers, Map as MapIcon, MapPinned, Search, Trees } from 'lucide-react'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { RequestErrorState, TableSkeleton } from '@/components/ui/data-state'
import { GeoHero, HeroStats } from '@/components/geography/GeoHero'
import { StateOutlineMap } from '@/components/geography/StateOutlineMap'
import { DistrictTreemap } from '@/components/geography/DistrictTreemap'
import { atlasColor, isoForLgd } from '@/components/geography/atlas'
import { ROUTES } from '@/constants/routes'
import { INDIA_STATE_SHAPES } from '@/data/indiaStatesGeo'
import { shapeViewBox } from '@/lib/india-geo'
import { useGeographySummary, useLgdUnits, useStateSummary } from '@/services/geography.service'
import { StateVerification } from './GeographyCoveragePage'

const fmt = (n: number) => n.toLocaleString('en-IN')

/** One State/UT: where it is, how it is organised (LGD), and whether NLAMS matches LGD. */
export function StateGeographyPage() {
    const { lgdCode } = useParams()
    const code = Number(lgdCode)
    const valid = Number.isInteger(code) && code > 0
    const detail = useStateSummary(valid ? code : null)
    const summary = useGeographySummary()
    const row = summary.data?.find((r) => r.lgdCode === code)
    const iso = valid ? isoForLgd(code) : undefined
    const [district, setDistrict] = React.useState<number | null>(null)

    if (!valid) return <RequestErrorState error={{ statusCode: 404 }} notFoundTitle="No such State/UT" back={<BackLink />} />
    if (detail.isError) return <RequestErrorState error={detail.error} notFoundTitle="No such State/UT" onRetry={() => detail.refetch()} back={<BackLink />} />

    const d = detail.data
    const selected = d?.districts.find((x) => x.lgdCode === district) ?? null
    const nameLocal = d?.state.nameLocal && d.state.nameLocal.toLowerCase() !== d.state.name.toLowerCase() ? d.state.nameLocal : null

    return (
        <div className="space-y-5">
            <BackLink />
            <GeoHero
                eyebrow={<>{d?.state.category === 'UNION_TERRITORY' ? 'Union Territory' : 'State'} · LGD code {code}{d?.state.census2011Code ? ` · Census 2011 code ${d.state.census2011Code}` : ''}</>}
                title={<>{d?.state.name ?? row?.name ?? '…'}{nameLocal && <span className="ml-3 text-lg font-medium text-emerald-200/90">{nameLocal}</span>}</>}
                subtitle="Administrative units as published in the Local Government Directory. Select a district to see its sub-districts and villages."
                aside={iso ? <StateSilhouette iso={iso} /> : undefined}
            >
                {row && (
                    <HeroStats
                        items={[
                            { label: 'Districts', value: row.districts },
                            { label: 'Sub-districts', value: row.subdistricts },
                            { label: 'Blocks', value: row.blocks },
                            { label: 'Villages', value: row.villages },
                            { label: 'Panchayats', value: row.panchayats },
                            { label: 'Urban bodies', value: row.urbanLocalBodies },
                            { label: 'Wards', value: row.wards },
                        ]}
                    />
                )}
            </GeoHero>

            <div className="grid gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
                <Card className="overflow-hidden">
                    <CardHeader icon={<MapIcon className="h-4 w-4" />} title="On the map" description="State/UT outline (small-scale, DataMeet) over OpenStreetMap. District and village boundaries are not openly published, so none are drawn." />
                    <CardBody>{iso ? <StateOutlineMap isoCode={iso} /> : <p className="text-sm text-ink-600">No outline for this State/UT.</p>}</CardBody>
                </Card>
                <Card className="overflow-hidden">
                    <CardHeader icon={<Layers className="h-4 w-4" />} title="Districts by number of villages" description="Each tile is a district, sized and shaded by its LGD villages. Click one to open it." />
                    <CardBody>
                        {!d ? <TableSkeleton /> : (
                            <DistrictTreemap
                                items={d.districts.map((x) => ({ key: x.lgdCode, label: x.name, value: x.villages, sub: `${x.subdistricts} sub-dist.` }))}
                                selected={district}
                                onSelect={(k) => setDistrict(Number(k))}
                            />
                        )}
                    </CardBody>
                </Card>
            </div>

            {d && (
                <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
                    <Card>
                        <CardHeader icon={<MapPinned className="h-4 w-4" />} title={`Districts (${d.districts.length})`} />
                        <div className="max-h-[520px] overflow-y-auto">
                            <table className="w-full text-sm">
                                <thead className="sticky top-0 bg-paper text-left text-[11px] uppercase tracking-wide text-ink-500">
                                    <tr>
                                        <th className="px-4 py-2 font-semibold">District</th>
                                        <th className="px-3 py-2 text-right font-semibold">Sub-dist.</th>
                                        <th className="px-3 py-2 text-right font-semibold">Blocks</th>
                                        <th className="px-4 py-2 text-right font-semibold">Villages</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-ink-100">
                                    {d.districts.map((x) => (
                                        <tr key={x.lgdCode} className={`cursor-pointer hover:bg-emerald-50 ${district === x.lgdCode ? 'bg-emerald-50' : ''}`} onClick={() => setDistrict(x.lgdCode)}>
                                            <td className="px-4 py-1.5">
                                                <span className="font-medium text-ink-900">{x.name}</span>
                                                <span className="ml-1.5 text-[11px] text-ink-400">LGD {x.lgdCode}</span>
                                            </td>
                                            <td className="px-3 py-1.5 text-right tabular-nums">{fmt(x.subdistricts)}</td>
                                            <td className="px-3 py-1.5 text-right tabular-nums">{fmt(x.blocks)}</td>
                                            <td className="px-4 py-1.5 text-right tabular-nums">{fmt(x.villages)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                    {selected ? <DistrictPanel district={selected} /> : (
                        <Card>
                            <CardBody className="flex h-full min-h-48 flex-col items-center justify-center gap-2 text-center text-sm text-ink-600">
                                <Trees className="h-8 w-8 text-emerald-600" />
                                Select a district on the treemap or in the list to see its sub-districts and villages.
                            </CardBody>
                        </Card>
                    )}
                </div>
            )}

            {d && (
                <div className="grid gap-5 lg:grid-cols-2">
                    <Card>
                        <CardHeader icon={<Building2 className="h-4 w-4" />} title={`Urban local bodies (${d.urbanLocalBodies.length})`} description="Municipal corporations, councils and town panchayats, with their wards." />
                        <ul className="max-h-80 divide-y divide-ink-100 overflow-y-auto">
                            {d.urbanLocalBodies.map((u) => (
                                <li key={u.lgdCode} className="flex items-center justify-between gap-3 px-4 py-1.5 text-sm">
                                    <span className="min-w-0 truncate text-ink-900">{u.name}</span>
                                    <span className="shrink-0 text-xs tabular-nums text-ink-600">{fmt(u.wards)} wards</span>
                                </li>
                            ))}
                            {d.urbanLocalBodies.length === 0 && <li className="px-4 py-3 text-sm text-ink-600">LGD lists no urban local body here.</li>}
                        </ul>
                    </Card>
                    <Card>
                        <CardHeader icon={<Building className="h-4 w-4" />} title="Panchayati Raj institutions" description="Panchayats of every tier, as the State/UT is organised." />
                        <CardBody className="space-y-3">
                            {d.panchayatsByType.length === 0 && <p className="text-sm text-ink-600">LGD lists no panchayats here (many urban UTs have none).</p>}
                            {d.panchayatsByType.map((p) => {
                                const max = d.panchayatsByType[0]?.count || 1
                                return (
                                    <div key={p.type}>
                                        <div className="flex justify-between text-sm"><span className="text-ink-800">{p.type}</span><span className="tabular-nums text-ink-700">{fmt(p.count)}</span></div>
                                        <div className="mt-1 h-2 overflow-hidden rounded-full bg-emerald-50">
                                            <div className="h-full rounded-full bg-gradient-to-r from-[#4ade80] to-[#0b3d2c]" style={{ width: `${(p.count / max) * 100}%` }} />
                                        </div>
                                    </div>
                                )
                            })}
                        </CardBody>
                    </Card>
                </div>
            )}

            <StateVerification fixedStateCode={code} />
        </div>
    )
}

function BackLink() {
    return (
        <Link to={ROUTES.geography} className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-800 hover:underline">
            <ArrowLeft className="h-4 w-4" /> Atlas of India
        </Link>
    )
}

/** The State/UT's own outline, glowing, beside the title. */
function StateSilhouette({ iso }: { iso: string }) {
    const shape = INDIA_STATE_SHAPES.find((s) => s.code === iso)
    const vb = shapeViewBox(iso)
    if (!shape || !vb) return null
    return (
        <div className="map-float hidden h-40 w-40 sm:block lg:h-48 lg:w-48">
            <svg viewBox={vb} className="h-full w-full drop-shadow-[0_12px_24px_rgba(74,222,128,0.35)]" aria-hidden>
                <defs>
                    <linearGradient id="state-sil" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stopColor="#86efac" />
                        <stop offset="100%" stopColor="#16a34a" />
                    </linearGradient>
                </defs>
                <path d={shape.d} fill="url(#state-sil)" stroke="#dcfce7" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
            </svg>
        </div>
    )
}

/** A district: its sub-districts by villages, and a searchable village list. */
function DistrictPanel({ district }: { district: NonNullable<ReturnType<typeof useStateSummary>['data']>['districts'][number] }) {
    const [sub, setSub] = React.useState<number | null>(null)
    const [q, setQ] = React.useState('')
    const max = Math.max(1, ...district.subdistrictList.map((s) => s.villages))
    const villages = useLgdUnits(sub !== null ? { level: 'VILLAGE', subdistrict: sub, q: q.trim() || undefined, limit: 200 } : null)
    const current = district.subdistrictList.find((s) => s.lgdCode === sub)
    return (
        <Card>
            <CardHeader icon={<MapPinned className="h-4 w-4" />} title={district.name} description={`LGD ${district.lgdCode} · ${fmt(district.subdistricts)} sub-districts · ${fmt(district.blocks)} blocks · ${fmt(district.villages)} villages`} />
            <CardBody className="grid gap-4 md:grid-cols-2">
                <ul className="max-h-[440px] space-y-1 overflow-y-auto pr-1">
                    {district.subdistrictList.map((s) => (
                        <li key={s.lgdCode}>
                            <button type="button" onClick={() => { setSub(s.lgdCode); setQ('') }} className={`w-full rounded-lg px-2 py-1.5 text-left hover:bg-emerald-50 ${sub === s.lgdCode ? 'bg-emerald-50 ring-1 ring-emerald-200' : ''}`}>
                                <span className="flex justify-between gap-2 text-sm"><span className="truncate font-medium text-ink-900">{s.name}</span><span className="tabular-nums text-ink-600">{fmt(s.villages)}</span></span>
                                <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-emerald-50">
                                    <span className="block h-full rounded-full" style={{ width: `${(s.villages / max) * 100}%`, background: atlasColor(s.villages / max) }} />
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
                <div className="min-w-0">
                    {current ? (
                        <>
                            <p className="text-sm font-semibold text-ink-900">Villages of {current.name}</p>
                            <label className="relative mt-2 block">
                                <span className="sr-only">Filter villages</span>
                                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by name" className="h-9 w-full rounded-lg border border-ink-300 bg-paper pl-8 pr-3 text-sm" />
                            </label>
                            <ul className="mt-2 max-h-[380px] divide-y divide-ink-100 overflow-y-auto rounded-lg border border-ink-100">
                                {villages.data?.items.map((v) => (
                                    <li key={v.id} className="flex items-center justify-between gap-2 px-3 py-1.5 text-sm">
                                        <span className="min-w-0 truncate text-ink-900">{v.name}{v.nameLocal && <span className="ml-1.5 text-ink-500">{v.nameLocal}</span>}</span>
                                        <span className="shrink-0 text-[11px] tabular-nums text-ink-500">LGD {v.lgdCode}</span>
                                    </li>
                                ))}
                                {villages.isLoading && <li className="px-3 py-2 text-sm text-ink-500">Loading…</li>}
                                {villages.data && villages.data.items.length === 0 && <li className="px-3 py-2 text-sm text-ink-600">No village matches.</li>}
                            </ul>
                            {villages.data?.truncated && <p className="mt-1 text-xs text-ink-500">First 200 shown; filter by name to narrow.</p>}
                        </>
                    ) : (
                        <p className="text-sm text-ink-600">Choose a sub-district to list its villages.</p>
                    )}
                </div>
            </CardBody>
        </Card>
    )
}
