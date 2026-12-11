import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell } from 'recharts'
import { PROJECT_STATUS_META } from '@/constants/status'
import type { AcquisitionProject, ProjectStatus } from '@/types'

const TONE_FILL: Record<string, string> = {
    signal: '#15803d',
    amber: '#d97706',
    rust: '#b91c1c',
    ink: '#0f766e',
    slate: '#94a3b8',
}

/** Projects per lifecycle status, computed from the scoped project list. */
export function ProjectStatusChart({ projects }: { projects: AcquisitionProject[] }) {
    const counts = new Map<ProjectStatus, number>()
    for (const p of projects) counts.set(p.status, (counts.get(p.status) ?? 0) + 1)
    const data = [...counts.entries()]
        .map(([status, count]) => ({
            status,
            label: PROJECT_STATUS_META[status]?.label ?? status,
            count,
            fill: TONE_FILL[PROJECT_STATUS_META[status]?.tone ?? 'slate'],
        }))
        .sort((a, b) => b.count - a.count)

    return (
        <figure>
            <div className="h-[260px] w-full" role="img" aria-label={`Projects by status: ${data.map((d) => `${d.label} ${d.count}`).join(', ')}`}>
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data} layout="vertical" margin={{ top: 4, right: 24, bottom: 4, left: 8 }}>
                        <CartesianGrid horizontal={false} stroke="#e2e8f0" />
                        <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                        <YAxis type="category" dataKey="label" width={150} tick={{ fontSize: 11, fill: '#334155' }} axisLine={false} tickLine={false} />
                        <Tooltip
                            cursor={{ fill: '#f1f5f9' }}
                            contentStyle={{ fontSize: 12, borderRadius: 6, border: '1px solid #e2e8f0' }}
                            formatter={(v) => [`${v} project${v === 1 ? '' : 's'}`, 'Count']}
                        />
                        <Bar dataKey="count" radius={[0, 4, 4, 0]} barSize={16} label={{ position: 'right', fontSize: 11, fill: '#334155' }}>
                            {data.map((d) => (
                                <Cell key={d.status} fill={d.fill} />
                            ))}
                        </Bar>
                    </BarChart>
                </ResponsiveContainer>
            </div>
            <figcaption className="sr-only">Bar chart of projects grouped by lifecycle status.</figcaption>
        </figure>
    )
}
