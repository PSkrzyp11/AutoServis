import { APP_TIME_ZONE } from "@/i18n/routing";
import type { ChatMessage, ChatPage } from "@/lib/api/types";

export type ChatDay = {
  dayKey: string;
  messages: ChatMessage[];
};

const dayKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: APP_TIME_ZONE,
});

export function messageDayKey(createdAt: string): string {
  return dayKeyFormatter.format(new Date(createdAt));
}

export function chronologicalMessages(pages: readonly ChatPage[]): ChatMessage[] {
  const seen = new Set<string>();
  const messages: ChatMessage[] = [];
  for (const page of [...pages].reverse()) {
    for (const message of page.items) {
      if (!seen.has(message.id)) {
        seen.add(message.id);
        messages.push(message);
      }
    }
  }
  return messages;
}

export function groupByDay(messages: readonly ChatMessage[]): ChatDay[] {
  const days: ChatDay[] = [];
  for (const message of messages) {
    const dayKey = messageDayKey(message.created_at);
    const current = days.at(-1);
    if (current?.dayKey === dayKey) {
      current.messages.push(message);
    } else {
      days.push({ dayKey, messages: [message] });
    }
  }
  return days;
}

export function oldestMessageId(pages: readonly ChatPage[]): string | undefined {
  const lastPage = pages.at(-1);
  return lastPage?.has_more ? lastPage.items[0]?.id : undefined;
}

export function hasPendingPhotos(messages: readonly ChatMessage[]): boolean {
  return messages.some((message) =>
    message.attachments.some((attachment) => attachment.status === "PROCESSING"),
  );
}
