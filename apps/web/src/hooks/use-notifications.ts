import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { notificationsService } from '@/services/notifications.service'
import { useAuthStore } from '@/store/auth.store'

export const notificationKeys = {
    all: ['notifications'] as const,
    list: (page: number, unread: boolean) => ['notifications', 'list', page, unread] as const,
    unread: ['notifications', 'unread-count'] as const,
}

export function useUnreadNotificationCount() {
    const signedIn = useAuthStore((s) => s.isAuthenticated)
    return useQuery({
        queryKey: notificationKeys.unread,
        queryFn: () => notificationsService.unreadCount(),
        enabled: signedIn,
        refetchInterval: 60_000,
        staleTime: 30_000,
    })
}

export function useNotifications(page: number, unread: boolean) {
    return useQuery({
        queryKey: notificationKeys.list(page, unread),
        queryFn: () => notificationsService.list({ page, unread }),
    })
}

export function useMarkNotificationRead() {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: (id: string) => notificationsService.markRead(id),
        onSuccess: () => qc.invalidateQueries({ queryKey: notificationKeys.all }),
    })
}

export function useMarkAllNotificationsRead() {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: () => notificationsService.markAllRead(),
        onSuccess: () => qc.invalidateQueries({ queryKey: notificationKeys.all }),
    })
}
