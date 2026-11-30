"use client";

import { Dialog } from "@base-ui/react/dialog";
import { ImageOffIcon, LoaderCircleIcon, XIcon } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";

import { buttonVariants } from "@/components/ui/button";
import type { ChatAttachment } from "@/lib/api/types";
import { cn } from "@/lib/utils";

const FALLBACK_SIDE = 480;
const TILE_CLASS = "flex size-28 items-center justify-center rounded-md border bg-muted sm:size-32";

export function ChatPhoto({ attachment }: { attachment: ChatAttachment }) {
  const t = useTranslations("chat.photo");
  const width = attachment.width ?? FALLBACK_SIDE;
  const height = attachment.height ?? FALLBACK_SIDE;

  if (attachment.status === "FAILED") {
    return (
      <div
        className={cn(TILE_CLASS, "flex-col gap-1 p-2 text-center text-xs text-muted-foreground")}
      >
        <ImageOffIcon aria-hidden="true" className="size-5" />
        {t("failed", { name: attachment.file_name })}
      </div>
    );
  }

  if (attachment.status !== "READY" || !attachment.thumbnail_url || !attachment.image_url) {
    return (
      <div
        role="status"
        className={cn(TILE_CLASS, "flex-col gap-1 p-2 text-center text-xs text-muted-foreground")}
      >
        <LoaderCircleIcon aria-hidden="true" className="size-5 animate-spin" />
        {t("processing")}
      </div>
    );
  }

  return (
    <Dialog.Root>
      <Dialog.Trigger
        className={cn(
          TILE_CLASS,
          "overflow-hidden p-0 outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        )}
        aria-label={t("open", { name: attachment.file_name })}
      >
        <Image
          unoptimized
          src={attachment.thumbnail_url}
          alt=""
          width={width}
          height={height}
          className="size-full object-cover"
        />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/80" />
        <Dialog.Popup className="fixed inset-0 z-50 grid grid-rows-[auto_minmax(0,1fr)] gap-2 p-4 outline-none">
          <div className="flex items-center justify-between gap-2 text-white">
            <Dialog.Title className="truncate text-sm font-medium">
              {attachment.file_name}
            </Dialog.Title>
            <Dialog.Close
              className={buttonVariants({ variant: "secondary", size: "sm" })}
              aria-label={t("close")}
            >
              <XIcon aria-hidden="true" />
              {t("close")}
            </Dialog.Close>
          </div>
          <div className="flex min-h-0 items-center justify-center">
            <Image
              unoptimized
              src={attachment.image_url}
              alt={t("alt", { name: attachment.file_name })}
              width={width}
              height={height}
              className="max-h-full w-auto max-w-full object-contain"
            />
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
