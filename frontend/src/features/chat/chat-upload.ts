import { ATTACHMENT_CONTENT_TYPES, type AttachmentContentType } from "@/lib/api/types";

export const MAX_PHOTOS_PER_MESSAGE = 5;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const MESSAGE_MAX_LENGTH = 2000;
export const PHOTO_INPUT_ACCEPT = ATTACHMENT_CONTENT_TYPES.join(",");
export const STORAGE_FILE_FIELD = "file";

export type PhotoProblem = "unsupportedType" | "tooLarge";

export type PhotoCandidate = {
  key: string;
  file: File;
  contentType: AttachmentContentType;
};

export type PhotoSelection = {
  accepted: PhotoCandidate[];
  rejected: { name: string; problem: PhotoProblem }[];
  overLimit: number;
};

export function toAttachmentContentType(type: string): AttachmentContentType | null {
  return ATTACHMENT_CONTENT_TYPES.find((allowed) => allowed === type) ?? null;
}

export function selectPhotos(
  files: readonly File[],
  alreadySelected: number,
  createKey: () => string,
): PhotoSelection {
  const selection: PhotoSelection = { accepted: [], rejected: [], overLimit: 0 };
  for (const file of files) {
    const contentType = toAttachmentContentType(file.type);
    if (contentType === null) {
      selection.rejected.push({ name: file.name, problem: "unsupportedType" });
    } else if (file.size > MAX_PHOTO_BYTES || file.size === 0) {
      selection.rejected.push({ name: file.name, problem: "tooLarge" });
    } else if (alreadySelected + selection.accepted.length >= MAX_PHOTOS_PER_MESSAGE) {
      selection.overLimit += 1;
    } else {
      selection.accepted.push({ key: createKey(), file, contentType });
    }
  }
  return selection;
}

export function buildUploadForm(fields: Record<string, string>, file: File): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    form.append(name, value);
  }
  form.append(STORAGE_FILE_FIELD, file, file.name);
  return form;
}

export function canSendMessage(body: string, photoCount: number): boolean {
  const length = body.trim().length;
  return (length > 0 || photoCount > 0) && length <= MESSAGE_MAX_LENGTH;
}
