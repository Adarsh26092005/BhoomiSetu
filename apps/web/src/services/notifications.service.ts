import { apiClient } from './api-client'
import { qs, type PageResponse } from './server-actions'

export interface AppNotification {
    id: string
    type: string
    title: string
    message: string
    isRead: boolean
    readAt?: string | null
    entityType?: string | null
    entityId?: string | null
    linkUrl?: string | null
    createdAt: string
}

export type NotificationPage = PageResponse<AppNotification> & { unreadCount: number }

/** The signed-in user's own notifications (server-enforced). */
export const notificationsService = {
    list(params: { page?: number; limit?: number; unread?: boolean } = {}) {
        return apiClient.get<NotificationPage>(
            `/notifications${qs({ page: params.page, limit: params.limit ?? 25, unread: params.unread ? 'true' : undefined })}`,
        )
    },
    unreadCount() {
        return apiClient.get<{ unreadCount: number }>('/notifications/unread-count')
    },
    markRead(id: string) {
        return apiClient.post<{ unreadCount: number }>(`/notifications/${id}/read`, {})
    },
    markAllRead() {
        return apiClient.post<{ unreadCount: number }>('/notifications/read-all', {})
    },
}
