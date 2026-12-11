import { useMutation, useQueryClient } from '@tanstack/react-query'
import { authService } from '@/services/auth.service'
import { useAuthStore } from '@/store/auth.store'
import type { LoginPayload } from '@/types'

export function useLogin() {
    const setSession = useAuthStore((state) => state.setSession)
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: (payload: LoginPayload) => authService.login(payload),
        meta: { inlineError: true },
        onSuccess: (session) => {
            // Never show data cached for a previous account.
            queryClient.clear()
            setSession(session)
        },
    })
}

export function useLogout() {
    const clearSession = useAuthStore((state) => state.clearSession)
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: authService.logout,
        // Clear local state even if the server call fails (e.g. already expired).
        onSettled: () => {
            clearSession()
            queryClient.clear()
        },
    })
}
