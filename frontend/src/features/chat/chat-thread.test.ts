import { describe, expect, it } from "vitest";

import { buildAttachment, buildMessage, buildPage } from "@/features/chat/chat-test-data";
import {
  chronologicalMessages,
  groupByDay,
  hasPendingPhotos,
  oldestMessageId,
} from "@/features/chat/chat-thread";

describe("chat thread", () => {
  it("joins pages loaded backwards into one chronological list", () => {
    const newest = buildPage([buildMessage({ id: "m3" }), buildMessage({ id: "m4" })], {
      has_more: true,
    });
    const older = buildPage([buildMessage({ id: "m1" }), buildMessage({ id: "m2" })]);

    expect(chronologicalMessages([newest, older]).map((message) => message.id)).toEqual([
      "m1",
      "m2",
      "m3",
      "m4",
    ]);
    expect(oldestMessageId([newest])).toBe("m3");
    expect(oldestMessageId([newest, older])).toBeUndefined();
  });

  it("groups messages by day in the Warsaw time zone", () => {
    const days = groupByDay([
      buildMessage({ id: "evening", created_at: "2026-11-29T22:30:00Z" }),
      buildMessage({ id: "morning", created_at: "2026-11-30T07:00:00Z" }),
      buildMessage({ id: "late", created_at: "2026-11-30T22:59:00Z" }),
    ]);

    expect(days.map((day) => [day.dayKey, day.messages.map((message) => message.id)])).toEqual([
      ["2026-11-29", ["evening"]],
      ["2026-11-30", ["morning", "late"]],
    ]);
  });

  it("detects photos that are still being processed", () => {
    const ready = buildMessage({ attachments: [buildAttachment()] });
    const processing = buildMessage({
      attachments: [
        buildAttachment({ status: "PROCESSING", image_url: null, thumbnail_url: null }),
      ],
    });

    expect(hasPendingPhotos([ready])).toBe(false);
    expect(hasPendingPhotos([ready, processing])).toBe(true);
  });
});
