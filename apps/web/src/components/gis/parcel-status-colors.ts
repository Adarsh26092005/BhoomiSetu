import type { ParcelStatus } from '@/types'

/** Map fill colour per acquisition status (also used by the legend; the details panel repeats the status in text). */
export const PARCEL_STATUS_COLORS: Record<ParcelStatus, string> = {
    IDENTIFIED: '#94a3b8',
    VERIFICATION_PENDING: '#f59e0b',
    VERIFIED: '#0d9488',
    DISPUTED: '#dc2626',
    UNDER_ACQUISITION: '#6366f1',
    AWARD_DECLARED: '#1e3a8a',
    COMPENSATION_PENDING: '#ea580c',
    COMPENSATION_PAID: '#16a34a',
    POSSESSION_PENDING: '#a855f7',
    POSSESSION_TAKEN: '#166534',
}
