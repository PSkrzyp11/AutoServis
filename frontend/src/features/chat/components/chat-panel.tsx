"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";

import { SectionCard } from "@/components/section-card";
import { StatusMessage } from "@/components/status-message";
import { Button } from "@/components/ui/button";
import { useChat, useMarkChatRead } from "@/features/chat/api";
import { chronologicalMessages, groupByDay } from "@/features/chat/chat-thread";
import { ChatComposer } from "@/features/chat/components/chat-composer";
import { ChatPhoto } from "@/features/chat/components/chat-photo";
import type { ChatTarget } from "@/features/chat/query-keys";
import { useApiErrorMessage } from "@/hooks/use-api-error-message";
import type { ChatMessage } from "@/lib/api/types";
import { formatLongDay, formatTimeOfDay } from "@/lib/format";
import { cn } from "@/lib/utils";

function dayLabelDate(dayKey: string): Date {
  return new Date(`${dayKey}T00:00:00Z`);
}

function MessageBubble({ message }: { message: ChatMessage }) {
  const t = useTranslations("chat");
  const author = message.author?.full_name ?? t("unknownAuthor");
  const side = message.sent_by_client ? t("clientSide") : t("workshopSide");
  return (
    <li
      className={cn(
        "grid max-w-[min(36rem,90%)] gap-1",
        message.is_own ? "justify-self-end" : "justify-self-start",
      )}
    >
      <div
        className={cn(
          "flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground",
          message.is_own ? "justify-end" : "justify-start",
        )}
      >
        <span className="font-medium text-foreground">{message.is_own ? t("you") : author}</span>
        {message.is_own ? null : <span>{side}</span>}
        <time dateTime={message.created_at}>{formatTimeOfDay(message.created_at)}</time>
      </div>
      {message.body ? (
        <p
          className={cn(
            "rounded-lg px-3 py-2 text-sm break-words whitespace-pre-line",
            message.is_own ? "bg-primary text-primary-foreground" : "bg-muted",
          )}
        >
          {message.body}
        </p>
      ) : null}
      {message.attachments.length > 0 ? (
        <ul
          aria-label={t("photosLabel", { count: message.attachments.length })}
          className={cn("flex flex-wrap gap-2", message.is_own ? "justify-end" : "justify-start")}
        >
          {message.attachments.map((attachment) => (
            <li key={attachment.id}>
              <ChatPhoto attachment={attachment} />
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function ChatPanel({ target, description }: { target: ChatTarget; description: string }) {
  const t = useTranslations("chat");
  const errorMessage = useApiErrorMessage();
  const chat = useChat(target);
  const markRead = useMarkChatRead(target);
  const listRef = useRef<HTMLDivElement>(null);
  const markedFor = useRef<string | null>(null);
  const pages = chat.data?.pages ?? [];
  const newest = pages[0];
  const messages = chronologicalMessages(pages);
  const newestId = messages.at(-1)?.id ?? null;
  const unreadCount = newest?.unread_count ?? 0;
  const { mutate: markAsRead } = markRead;

  useEffect(() => {
    const list = listRef.current;
    if (list && newestId) {
      list.scrollTop = list.scrollHeight;
    }
  }, [newestId]);

  useEffect(() => {
    if (unreadCount > 0 && newestId && markedFor.current !== newestId) {
      markedFor.current = newestId;
      markAsRead();
    }
  }, [unreadCount, newestId, markAsRead]);

  return (
    <SectionCard title={t("title")} description={description}>
      {chat.isError ? <StatusMessage tone="error" message={errorMessage(chat.error)} /> : null}
      {chat.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t("loading")}
        </p>
      ) : null}
      {chat.isSuccess ? (
        <>
          {chat.hasNextPage ? (
            <Button
              variant="outline"
              size="sm"
              className="justify-self-center"
              disabled={chat.isFetchingNextPage}
              onClick={() => void chat.fetchNextPage()}
            >
              {chat.isFetchingNextPage ? t("loadingOlder") : t("loadOlder")}
            </Button>
          ) : null}
          <div
            ref={listRef}
            role="log"
            aria-live="polite"
            aria-label={t("logLabel")}
            tabIndex={0}
            className="relative grid max-h-[32rem] min-h-32 grid-cols-[minmax(0,1fr)] content-start gap-4 overflow-y-auto rounded-lg border p-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {messages.length === 0 ? (
              <p className="self-center text-center text-sm text-muted-foreground">{t("empty")}</p>
            ) : null}
            {groupByDay(messages).map((day) => (
              <section key={day.dayKey} aria-label={formatLongDay(dayLabelDate(day.dayKey))}>
                <h3 className="mb-3 text-center text-xs font-medium text-muted-foreground">
                  {formatLongDay(dayLabelDate(day.dayKey))}
                </h3>
                <ol className="grid grid-cols-[minmax(0,1fr)] gap-3">
                  {day.messages.map((message) => (
                    <MessageBubble key={message.id} message={message} />
                  ))}
                </ol>
              </section>
            ))}
          </div>
          {newest?.can_write ? (
            <ChatComposer target={target} />
          ) : (
            <StatusMessage tone="info" message={t("readOnly")} />
          )}
        </>
      ) : null}
    </SectionCard>
  );
}
