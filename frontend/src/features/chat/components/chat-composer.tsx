"use client";

import { CheckIcon, ImagePlusIcon, SendIcon, XIcon } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import {
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from "react";

import { StatusMessage } from "@/components/status-message";
import { TextArea } from "@/components/text-area";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useSendChatMessage } from "@/features/chat/api";
import {
  canSendMessage,
  MAX_PHOTOS_PER_MESSAGE,
  MESSAGE_MAX_LENGTH,
  PHOTO_INPUT_ACCEPT,
  type PhotoCandidate,
  selectPhotos,
} from "@/features/chat/chat-upload";
import type { ChatTarget } from "@/features/chat/query-keys";
import { useApiErrorMessage } from "@/hooks/use-api-error-message";

const PREVIEW_SIDE = 96;
const SEND_SHORTCUT_KEY = "Enter";

type SelectedPhoto = PhotoCandidate & { previewUrl: string };

function revokePreviews(photos: readonly SelectedPhoto[]) {
  for (const photo of photos) {
    URL.revokeObjectURL(photo.previewUrl);
  }
}

function PhotoPreview({
  photo,
  isUploaded,
  disabled,
  onRemove,
}: {
  photo: SelectedPhoto;
  isUploaded: boolean;
  disabled: boolean;
  onRemove: () => void;
}) {
  const t = useTranslations("chat.composer");
  return (
    <li className="relative size-24 overflow-hidden rounded-md border">
      <Image
        unoptimized
        src={photo.previewUrl}
        alt={t("previewAlt", { name: photo.file.name })}
        width={PREVIEW_SIDE}
        height={PREVIEW_SIDE}
        className="size-full object-cover"
      />
      {isUploaded ? (
        <span className="absolute bottom-1 left-1 inline-flex items-center gap-1 rounded bg-background/90 px-1 text-xs">
          <CheckIcon aria-hidden="true" className="size-3" />
          {t("uploaded")}
        </span>
      ) : null}
      <Button
        type="button"
        size="icon-xs"
        variant="secondary"
        className="absolute top-1 right-1"
        disabled={disabled}
        aria-label={t("removePhoto", { name: photo.file.name })}
        onClick={onRemove}
      >
        <XIcon aria-hidden="true" />
      </Button>
    </li>
  );
}

export function ChatComposer({ target }: { target: ChatTarget }) {
  const t = useTranslations("chat.composer");
  const errorMessage = useApiErrorMessage();
  const sendMessage = useSendChatMessage(target);
  const [body, setBody] = useState("");
  const [photos, setPhotos] = useState<SelectedPhoto[]>([]);
  const [uploadedKeys, setUploadedKeys] = useState<ReadonlySet<string>>(new Set());
  const [problems, setProblems] = useState<string[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const keyCounter = useRef(0);
  const photosRef = useRef<SelectedPhoto[]>([]);
  const isSending = sendMessage.isPending;
  const bodyId = `chat-body-${target.orderId}`;

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  useEffect(() => () => revokePreviews(photosRef.current), []);

  const createKey = () => {
    keyCounter.current += 1;
    return `photo-${keyCounter.current}`;
  };

  const addFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    const selection = selectPhotos(files, photos.length, createKey);
    setPhotos((previous) => [
      ...previous,
      ...selection.accepted.map((photo) => ({
        ...photo,
        previewUrl: URL.createObjectURL(photo.file),
      })),
    ]);
    setProblems([
      ...selection.rejected.map((item) => t(`problems.${item.problem}`, { name: item.name })),
      ...(selection.overLimit > 0
        ? [t("problems.overLimit", { max: MAX_PHOTOS_PER_MESSAGE, count: selection.overLimit })]
        : []),
    ]);
  };

  const removePhoto = (key: string) => {
    const removed = photos.filter((photo) => photo.key === key);
    revokePreviews(removed);
    setPhotos((previous) => previous.filter((photo) => photo.key !== key));
  };

  const submit = () => {
    if (!canSendMessage(body, photos.length) || isSending) {
      return;
    }
    setUploadedKeys(new Set());
    setProblems([]);
    sendMessage.mutate(
      {
        body,
        photos,
        onPhotoUploaded: (key) => setUploadedKeys((previous) => new Set([...previous, key])),
      },
      {
        onSuccess: () => {
          revokePreviews(photos);
          setPhotos([]);
          setBody("");
          setUploadedKeys(new Set());
        },
      },
    );
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submit();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === SEND_SHORTCUT_KEY && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <form method="post" noValidate className="grid gap-2" onSubmit={onSubmit}>
      <Label htmlFor={bodyId}>{t("label")}</Label>
      <TextArea
        id={bodyId}
        rows={3}
        maxLength={MESSAGE_MAX_LENGTH}
        value={body}
        disabled={isSending}
        placeholder={t("placeholder")}
        aria-describedby={`${bodyId}-hint`}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <p id={`${bodyId}-hint`} className="text-xs text-muted-foreground">
        {t("hint", { max: MAX_PHOTOS_PER_MESSAGE })}
      </p>
      {photos.length > 0 ? (
        <ul aria-label={t("selectedPhotos")} className="flex flex-wrap gap-2">
          {photos.map((photo) => (
            <PhotoPreview
              key={photo.key}
              photo={photo}
              isUploaded={uploadedKeys.has(photo.key)}
              disabled={isSending}
              onRemove={() => removePhoto(photo.key)}
            />
          ))}
        </ul>
      ) : null}
      {problems.map((problem) => (
        <StatusMessage key={problem} tone="error" message={problem} />
      ))}
      {sendMessage.isError ? (
        <StatusMessage tone="error" message={errorMessage(sendMessage.error)} />
      ) : null}
      {isSending && photos.length > 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t("uploading", { done: uploadedKeys.size, total: photos.length })}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileInput}
          type="file"
          accept={PHOTO_INPUT_ACCEPT}
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={addFiles}
        />
        <Button
          type="button"
          variant="outline"
          disabled={isSending || photos.length >= MAX_PHOTOS_PER_MESSAGE}
          onClick={() => fileInput.current?.click()}
        >
          <ImagePlusIcon aria-hidden="true" />
          {t("addPhotos")}
        </Button>
        <Button type="submit" disabled={isSending || !canSendMessage(body, photos.length)}>
          <SendIcon aria-hidden="true" />
          {isSending ? t("sending") : t("send")}
        </Button>
      </div>
    </form>
  );
}
