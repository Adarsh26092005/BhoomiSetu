/**
 * Honest handling of actions the backend does not (yet) support.
 *
 * Several modules (documents, compensation, possession, R&R) have read-only
 * APIs. Their write actions used to change an in-memory mock array, which made
 * it look as if a document was verified or a payment recorded when nothing
 * reached the server. Every such action now fails with this error instead.
 */
export class ServerActionUnavailableError extends Error {
    readonly isServerActionUnavailable = true
    constructor(action: string, module: string) {
        super(
            `${action} is not available yet: the ${module} API is read-only. Nothing was changed or recorded.`,
        )
        this.name = 'ServerActionUnavailableError'
    }
}

export function unavailable(action: string, module: string): never {
    throw new ServerActionUnavailableError(action, module)
}

/** Paginated response shape returned by every NLAMS list endpoint. */
export interface PageResponse<T> {
    items: T[]
    total: number
    page: number
    limit: number
    totalPages: number
}

export function qs(params: Record<string, string | number | undefined | null>): string {
    const q = new URLSearchParams()
    for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== null && v !== '' && v !== 'ALL') q.set(k, String(v))
    }
    const s = q.toString()
    return s ? `?${s}` : ''
}

/** ISO timestamp → YYYY-MM-DD (the format the existing tables display). */
export function day(v?: string | null): string | undefined {
    return v ? v.slice(0, 10) : undefined
}

export function personName(p?: { fullName?: string; designation?: string } | null): string {
    if (!p?.fullName) return '—'
    return p.designation ? `${p.fullName} (${p.designation})` : p.fullName
}

/**
 * Write endpoints for documents, compensation, possession and R&R do not exist yet.
 * While false, those screens render read-only and show ActionUnavailable instead of buttons.
 */
export const SERVER_WRITES_ENABLED = false as boolean
