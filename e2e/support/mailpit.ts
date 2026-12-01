import type { APIRequestContext } from "@playwright/test";

import { MAILPIT_URL } from "./environment";

export type MailpitMessage = {
  Subject: string;
  Attachments: number;
};

type MailpitSearchResult = {
  messages: MailpitMessage[];
};

export async function messagesTo(
  request: APIRequestContext,
  address: string,
): Promise<MailpitMessage[]> {
  const response = await request.get(`${MAILPIT_URL}/api/v1/search`, {
    params: { query: `to:"${address}"` },
  });
  if (!response.ok()) {
    throw new Error(`Mailpit search failed with status ${response.status()}`);
  }
  const result: MailpitSearchResult = await response.json();
  return result.messages;
}
