import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";

import { buildUploadForm, type PhotoCandidate } from "@/features/chat/chat-upload";
import { hasPendingPhotos, oldestMessageId } from "@/features/chat/chat-thread";
import { chatKeys, type ChatTarget } from "@/features/chat/query-keys";
import { notificationKeys } from "@/features/notifications/query-keys";
import { callApi, callApiWithoutContent } from "@/lib/api/call";
import { apiClient } from "@/lib/api/client";
import { ApiError, toNetworkError } from "@/lib/api/errors";
import type { AttachmentUpload, ChatMessage, ChatPage, MessageCreate } from "@/lib/api/types";

export const CHAT_PAGE_SIZE = 30;
const SIGNED_LINK_REFRESH_MS = 10 * 60 * 1000;
const PROCESSING_REFRESH_MS = 5 * 1000;

function fetchChatPage(target: ChatTarget, before: string | undefined): Promise<ChatPage> {
  const query = { before, limit: CHAT_PAGE_SIZE };
  if (target.kind === "client") {
    return callApi(() =>
      apiClient.GET("/api/v1/orders/{order_id}/chat", {
        params: { path: { order_id: target.orderId }, query },
      }),
    );
  }
  return callApi(() =>
    apiClient.GET("/api/v1/workshops/{workshop_id}/orders/{order_id}/chat", {
      params: { path: { workshop_id: target.workshopId, order_id: target.orderId }, query },
    }),
  );
}

function postMessage(target: ChatTarget, body: MessageCreate): Promise<ChatMessage> {
  if (target.kind === "client") {
    return callApi(() =>
      apiClient.POST("/api/v1/orders/{order_id}/chat/messages", {
        params: { path: { order_id: target.orderId } },
        body,
      }),
    );
  }
  return callApi(() =>
    apiClient.POST("/api/v1/workshops/{workshop_id}/orders/{order_id}/chat/messages", {
      params: { path: { workshop_id: target.workshopId, order_id: target.orderId } },
      body,
    }),
  );
}

function requestUpload(target: ChatTarget, photo: PhotoCandidate): Promise<AttachmentUpload> {
  const body = {
    content_type: photo.contentType,
    size_bytes: photo.file.size,
    file_name: photo.file.name,
  };
  if (target.kind === "client") {
    return callApi(() =>
      apiClient.POST("/api/v1/orders/{order_id}/chat/attachments", {
        params: { path: { order_id: target.orderId } },
        body,
      }),
    );
  }
  return callApi(() =>
    apiClient.POST("/api/v1/workshops/{workshop_id}/orders/{order_id}/chat/attachments", {
      params: { path: { workshop_id: target.workshopId, order_id: target.orderId } },
      body,
    }),
  );
}

function markRead(target: ChatTarget): Promise<void> {
  if (target.kind === "client") {
    return callApiWithoutContent(() =>
      apiClient.POST("/api/v1/orders/{order_id}/chat/read", {
        params: { path: { order_id: target.orderId } },
      }),
    );
  }
  return callApiWithoutContent(() =>
    apiClient.POST("/api/v1/workshops/{workshop_id}/orders/{order_id}/chat/read", {
      params: { path: { workshop_id: target.workshopId, order_id: target.orderId } },
    }),
  );
}

async function sendToStorage(upload: AttachmentUpload, photo: PhotoCandidate): Promise<void> {
  let response: Response;
  try {
    response = await fetch(upload.upload.url, {
      method: "POST",
      body: buildUploadForm(upload.upload.fields, photo.file),
    });
  } catch (cause) {
    throw toNetworkError(cause);
  }
  if (!response.ok) {
    throw new ApiError(response.status, "UPLOAD_FAILED", "The photo could not be uploaded");
  }
}

export function useChat(target: ChatTarget) {
  return useInfiniteQuery({
    queryKey: chatKeys.thread(target),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => fetchChatPage(target, pageParam),
    getNextPageParam: (_lastPage, pages) => oldestMessageId(pages),
    refetchInterval: (query) => {
      const pages = query.state.data?.pages ?? [];
      const processing = pages.some((page) => hasPendingPhotos(page.items));
      return processing ? PROCESSING_REFRESH_MS : SIGNED_LINK_REFRESH_MS;
    },
  });
}

export type SendChatMessage = {
  body: string;
  photos: readonly PhotoCandidate[];
  onPhotoUploaded?: (key: string) => void;
};

export function useSendChatMessage(target: ChatTarget) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ body, photos, onPhotoUploaded }: SendChatMessage) => {
      const attachmentIds: string[] = [];
      for (const photo of photos) {
        const upload = await requestUpload(target, photo);
        await sendToStorage(upload, photo);
        attachmentIds.push(upload.attachment_id);
        onPhotoUploaded?.(photo.key);
      }
      const text = body.trim();
      return postMessage(target, {
        body: text.length > 0 ? text : null,
        attachment_ids: attachmentIds,
      });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: chatKeys.thread(target) }),
  });
}

export function useMarkChatRead(target: ChatTarget) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => markRead(target),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: notificationKeys.all });
      await queryClient.invalidateQueries({ queryKey: chatKeys.thread(target) });
    },
  });
}
