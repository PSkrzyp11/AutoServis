import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { notificationKeys } from "@/features/notifications/query-keys";
import { callApi, callApiWithoutContent } from "@/lib/api/call";
import { apiClient } from "@/lib/api/client";
import type { AppNotification, NotificationPage, UnreadNotificationCount } from "@/lib/api/types";

const LATEST_NOTIFICATIONS_LIMIT = 10;

export function useLatestNotifications(enabled: boolean) {
  return useQuery({
    queryKey: notificationKeys.latest,
    enabled,
    queryFn: (): Promise<NotificationPage> =>
      callApi(() =>
        apiClient.GET("/api/v1/notifications", {
          params: { query: { limit: LATEST_NOTIFICATIONS_LIMIT } },
        }),
      ),
  });
}

export function useUnreadNotificationCount() {
  return useQuery({
    queryKey: notificationKeys.unreadCount,
    queryFn: (): Promise<UnreadNotificationCount> =>
      callApi(() => apiClient.GET("/api/v1/notifications/unread-count")),
  });
}

export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (notificationId: string): Promise<AppNotification> =>
      callApi(() =>
        apiClient.POST("/api/v1/notifications/{notification_id}/read", {
          params: { path: { notification_id: notificationId } },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => callApiWithoutContent(() => apiClient.POST("/api/v1/notifications/read-all")),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}
