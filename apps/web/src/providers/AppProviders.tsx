import * as React from 'react'
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster, toast } from '@/components/ui/toast'
import { authService } from '@/services/auth.service'
import { useAuthStore } from '@/store/auth.store'

/**
 * On page load, a session restored from localStorage may be hours old.
 * Ask the server once: api-client refreshes the tokens if possible, or
 * signs the user out with an explanation if the session is no longer valid.
 */
function SessionVerifier() {
    const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
    const checked = React.useRef(false)

    React.useEffect(() => {
        if (!isAuthenticated || checked.current) return
        checked.current = true
        authService.verifySession().catch(() => {
            /* api-client already handled refresh / sign-out */
        })
    }, [isAuthenticated])

    return null
}

interface AppProvidersProps {
    children: React.ReactNode
}

function makeQueryClient() {
    return new QueryClient({
        // No silent failures: any mutation that fails shows the server's reason.
        mutationCache: new MutationCache({
            onError: (error, _variables, _context, mutation) => {
                // Screens that render their own inline error (e.g. sign-in) opt out of the toast.
                if (mutation.meta?.inlineError) return
                toast.error('Action failed', error instanceof Error ? error.message : 'The server rejected the request.')
            },
        }),
        defaultOptions: {
            queries: {
                staleTime: 1000 * 60 * 2, // 2 minutes
                gcTime: 1000 * 60 * 10,   // 10 minutes
                refetchOnWindowFocus: false,
                // Retrying cannot fix "not signed in", "forbidden" or "not found".
                retry: (count, error) => {
                    const status = (error as { statusCode?: number })?.statusCode
                    if (status === 401 || status === 403 || status === 404) return false
                    return count < 1
                },
            },
            mutations: {
                retry: 0,
            },
        },
    })
}

let browserQueryClient: QueryClient | undefined = undefined

function getQueryClient() {
    if (typeof window === 'undefined') {
        return makeQueryClient()
    }
    if (!browserQueryClient) {
        browserQueryClient = makeQueryClient()
    }
    return browserQueryClient
}

export function AppProviders({ children }: AppProvidersProps) {
    const queryClient = getQueryClient()

    return (
        <QueryClientProvider client={queryClient}>
            <SessionVerifier />
            {children}
            <Toaster />
        </QueryClientProvider>
    )
}
