/**
 * Thin fetch wrapper around the NestJS API. Every service goes through
 * `apiClient`, never `fetch` directly.
 *
 * Session handling (docs/audit/AUTH_LOGIN_ROOT_CAUSE.md, RC1 and RC6):
 * - The access token comes ONLY from the persisted auth store.
 * - On a 401 from a protected endpoint the client refreshes the tokens once
 *   (one shared refresh for concurrent requests) and retries the request.
 * - If refresh fails, the session is cleared and the login page shows why,
 *   instead of the app staying "logged in" while every call fails.
 */
import { useAuthStore } from '@/store/auth.store'

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3001/api/v1'

const AUTH_NOTICE_KEY = 'nlams_auth_notice'
const LEGACY_TOKEN_KEY = 'nlams_access_token'

// Remove the old duplicate token key left by earlier builds; it used to
// override the store's token and could leak a previous user's token.
try {
    localStorage.removeItem(LEGACY_TOKEN_KEY)
} catch {
    /* storage unavailable */
}

export class ApiClientError extends Error {
    constructor(
        message: string,
        public statusCode: number,
    ) {
        super(message)
        this.name = 'ApiClientError'
    }
}

interface RequestOptions extends RequestInit {
    authToken?: string
    /** 'blob' for file downloads; JSON otherwise. */
    responseType?: 'json' | 'blob'
    /** Internal: set on the retry after a refresh so we never loop. */
    _isRetry?: boolean
}

/** Shows a one-time message on the next login screen (e.g. session expired). */
export function setAuthNotice(message: string) {
    try {
        sessionStorage.setItem(AUTH_NOTICE_KEY, message)
    } catch {
        /* storage unavailable */
    }
}

export function consumeAuthNotice(): string | null {
    try {
        const message = sessionStorage.getItem(AUTH_NOTICE_KEY)
        sessionStorage.removeItem(AUTH_NOTICE_KEY)
        return message
    } catch {
        return null
    }
}

// Endpoints where a 401 means "bad credentials", not "expired session".
const NO_REFRESH_PATHS = ['/auth/login', '/auth/refresh', '/auth/logout']

let refreshInFlight: Promise<string | null> | null = null

async function refreshAccessToken(): Promise<string | null> {
    const refreshToken = useAuthStore.getState().session?.tokens?.refreshToken
    if (!refreshToken) {
        endSession('Your session has expired. Please sign in again.')
        return null
    }

    const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
    }).catch(() => null)

    if (!response || !response.ok) {
        const body = response ? await response.json().catch(() => null) : null
        endSession(
            body?.message && !/refresh|session/i.test(body.message)
                ? body.message
                : 'Your session has expired. Please sign in again.',
        )
        return null
    }

    const tokens = await response.json()
    useAuthStore.getState().updateTokens(tokens.accessToken, tokens.refreshToken)
    return tokens.accessToken as string
}

function sharedRefresh(): Promise<string | null> {
    if (!refreshInFlight) {
        refreshInFlight = refreshAccessToken().finally(() => {
            refreshInFlight = null
        })
    }
    return refreshInFlight
}

function endSession(message: string) {
    if (!useAuthStore.getState().isAuthenticated) return
    setAuthNotice(message)
    // Clearing the store makes ProtectedRoute redirect to the login page.
    useAuthStore.getState().clearSession()
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const { authToken, headers, _isRetry, responseType, ...rest } = options
    const token = authToken || useAuthStore.getState().session?.tokens?.accessToken || null
    // A FormData body sets its own multipart Content-Type (with the boundary).
    const isForm = typeof FormData !== 'undefined' && rest.body instanceof FormData

    const response = await fetch(`${API_BASE_URL}${path}`, {
        ...rest,
        headers: {
            ...(isForm ? {} : { 'Content-Type': 'application/json' }),
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...headers,
        },
    })

    if (
        response.status === 401 &&
        !_isRetry &&
        !authToken &&
        token &&
        !NO_REFRESH_PATHS.some((p) => path.startsWith(p))
    ) {
        const newToken = await sharedRefresh()
        if (newToken) {
            return request<T>(path, { ...options, _isRetry: true })
        }
    }

    if (!response.ok) {
        const body = await response.json().catch(() => ({ message: response.statusText }))
        const message = Array.isArray(body.message) ? body.message.join(', ') : body.message
        if (response.status === 401 && _isRetry) {
            // Still unauthorised with fresh tokens: account was deactivated or
            // its organisation suspended. Show the server's reason.
            endSession(message || 'Your access has been revoked. Please contact your administrator.')
        }
        throw new ApiClientError(message ?? 'Request failed', response.status)
    }

    if (response.status === 204) {
        return undefined as T
    }

    if (responseType === 'blob') {
        return (await response.blob()) as T
    }

    return (await response.json()) as T
}

export const apiClient = {
    get: <T>(path: string, options?: RequestOptions) => request<T>(path, { ...options, method: 'GET' }),
    post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
        request<T>(path, { ...options, method: 'POST', body: body ? JSON.stringify(body) : undefined }),
    patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
        request<T>(path, { ...options, method: 'PATCH', body: body ? JSON.stringify(body) : undefined }),
    delete: <T>(path: string, options?: RequestOptions) => request<T>(path, { ...options, method: 'DELETE' }),
    /** multipart/form-data POST (file uploads). */
    postForm: <T>(path: string, form: FormData, options?: RequestOptions) =>
        request<T>(path, { ...options, method: 'POST', body: form }),
    /** Authenticated binary download (private documents). */
    getBlob: (path: string, options?: RequestOptions) =>
        request<Blob>(path, { ...options, method: 'GET', responseType: 'blob' }),
}
