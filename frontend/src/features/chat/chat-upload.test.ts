import { describe, expect, it } from "vitest";

import {
  buildUploadForm,
  canSendMessage,
  MAX_PHOTO_BYTES,
  MAX_PHOTOS_PER_MESSAGE,
  MESSAGE_MAX_LENGTH,
  selectPhotos,
} from "@/features/chat/chat-upload";

function photo(name: string, type: string, size = 1024): File {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

function keys() {
  let counter = 0;
  return () => {
    counter += 1;
    return `key-${counter}`;
  };
}

describe("selectPhotos", () => {
  it("accepts JPEG, PNG and WebP photos and explains rejected files", () => {
    const selection = selectPhotos(
      [
        photo("tarcza.jpg", "image/jpeg"),
        photo("faktura.pdf", "application/pdf"),
        photo("ogromne.png", "image/png", MAX_PHOTO_BYTES + 1),
        photo("pusty.webp", "image/webp", 0),
        photo("klocki.webp", "image/webp"),
      ],
      0,
      keys(),
    );

    expect(selection.accepted.map((item) => [item.key, item.file.name, item.contentType])).toEqual([
      ["key-1", "tarcza.jpg", "image/jpeg"],
      ["key-2", "klocki.webp", "image/webp"],
    ]);
    expect(selection.rejected).toEqual([
      { name: "faktura.pdf", problem: "unsupportedType" },
      { name: "ogromne.png", problem: "tooLarge" },
      { name: "pusty.webp", problem: "tooLarge" },
    ]);
    expect(selection.overLimit).toBe(0);
  });

  it("counts photos above the per message limit", () => {
    const files = Array.from({ length: 4 }, (_, index) => photo(`${index}.jpg`, "image/jpeg"));

    const selection = selectPhotos(files, MAX_PHOTOS_PER_MESSAGE - 2, keys());

    expect(selection.accepted).toHaveLength(2);
    expect(selection.overLimit).toBe(2);
  });
});

describe("message rules", () => {
  it("needs text or a photo and respects the length limit", () => {
    expect(canSendMessage("  ", 0)).toBe(false);
    expect(canSendMessage("", 1)).toBe(true);
    expect(canSendMessage("Dzień dobry", 0)).toBe(true);
    expect(canSendMessage("x".repeat(MESSAGE_MAX_LENGTH + 1), 0)).toBe(false);
  });

  it("puts the signed fields before the file", () => {
    const file = photo("tarcza.jpg", "image/jpeg");

    const form = buildUploadForm({ key: "orders/1/original", "Content-Type": "image/jpeg" }, file);

    expect([...form.keys()]).toEqual(["key", "Content-Type", "file"]);
    expect(form.get("file")).toBeInstanceOf(File);
  });
});
