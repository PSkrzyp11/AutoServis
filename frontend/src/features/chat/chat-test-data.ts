import type { ChatAttachment, ChatMessage, ChatPage } from "@/lib/api/types";

export function buildMessage(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: "message-1",
    body: "Dzień dobry",
    sent_by_client: true,
    is_own: false,
    author: { id: "user-1", full_name: "Ewa Grabowska" },
    created_at: "2026-11-30T09:00:00Z",
    attachments: [],
    ...overrides,
  };
}

export function buildAttachment(overrides: Partial<ChatAttachment> = {}): ChatAttachment {
  return {
    id: "attachment-1",
    status: "READY",
    content_type: "image/jpeg",
    file_name: "uszczelka.jpg",
    width: 1600,
    height: 1200,
    image_url: "http://localhost:8333/bucket/image.webp?signature=a",
    thumbnail_url: "http://localhost:8333/bucket/thumbnail.webp?signature=b",
    ...overrides,
  };
}

export function buildPage(items: ChatMessage[], overrides: Partial<ChatPage> = {}): ChatPage {
  return {
    items,
    has_more: false,
    unread_count: 0,
    last_read_at: null,
    can_write: true,
    ...overrides,
  };
}
