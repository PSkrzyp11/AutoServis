import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildAttachment, buildMessage, buildPage } from "@/features/chat/chat-test-data";
import { ChatPanel } from "@/features/chat/components/chat-panel";
import type { ChatPage } from "@/lib/api/types";
import { jsonResponse, renderWithProviders } from "@/test/render-with-providers";

const ORDER_ID = "order-9";
const CHAT_PATH = `/api/v1/orders/${ORDER_ID}/chat`;
const STORAGE_URL = "http://localhost:8333/autoservis-attachments";

type Recorded = { method: string; url: string; body: unknown };

const fetchMock = vi.fn<typeof fetch>();
let recorded: Recorded[] = [];

function serve(page: ChatPage) {
  fetchMock.mockImplementation(async (input, init) => {
    const request = input instanceof Request ? input : new Request(String(input), init);
    const url = new URL(request.url);
    const body = init?.body instanceof FormData ? init.body : await request.text();
    recorded.push({ method: request.method, url: url.href, body });
    if (url.href.startsWith(STORAGE_URL)) {
      return new Response(null, { status: 204 });
    }
    if (url.pathname === `${CHAT_PATH}/read`) {
      return new Response(null, { status: 204 });
    }
    if (url.pathname === `${CHAT_PATH}/attachments`) {
      return jsonResponse(
        {
          attachment_id: "attachment-new",
          upload: { url: STORAGE_URL, fields: { key: "orders/9/original", policy: "signed" } },
          expires_in_seconds: 300,
          max_bytes: 10485760,
        },
        201,
      );
    }
    if (url.pathname === `${CHAT_PATH}/messages`) {
      return jsonResponse(buildMessage({ id: "sent", is_own: true }), 201);
    }
    return jsonResponse(page, 200);
  });
}

function renderPanel() {
  renderWithProviders(
    <ChatPanel target={{ kind: "client", orderId: ORDER_ID }} description="Opis" />,
  );
}

function requests(method: string, path: string): Recorded[] {
  return recorded.filter((item) => item.method === method && new URL(item.url).pathname === path);
}

describe("ChatPanel", () => {
  beforeEach(() => {
    recorded = [];
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal(
      "URL",
      Object.assign(URL, {
        createObjectURL: vi.fn(() => "blob:preview"),
        revokeObjectURL: vi.fn(),
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("shows the conversation and marks unread messages as read", async () => {
    serve(
      buildPage(
        [
          buildMessage({ id: "m1", body: "Kiedy odbiór?", is_own: true }),
          buildMessage({
            id: "m2",
            body: "Jutro po 14:00.",
            sent_by_client: false,
            author: { id: "staff-1", full_name: "Katarzyna Lewandowska" },
            attachments: [buildAttachment(), buildAttachment({ id: "a2", status: "PROCESSING" })],
          }),
        ],
        { unread_count: 1 },
      ),
    );
    renderPanel();

    const log = await screen.findByRole("log", { name: "Wiadomości w zleceniu" });
    expect(within(log).getByText("Kiedy odbiór?")).toBeInTheDocument();
    expect(within(log).getByText("Ty")).toBeInTheDocument();
    expect(within(log).getByText("Katarzyna Lewandowska")).toBeInTheDocument();
    expect(
      within(log).getByRole("button", { name: "Powiększ zdjęcie uszczelka.jpg" }),
    ).toBeInTheDocument();
    expect(within(log).getByText("Przygotowujemy zdjęcie…")).toBeInTheDocument();
    await vi.waitFor(() => expect(requests("POST", `${CHAT_PATH}/read`)).toHaveLength(1));
  });

  it("sends a text message", async () => {
    serve(buildPage([]));
    const user = userEvent.setup();
    renderPanel();

    await user.type(
      await screen.findByLabelText("Wiadomość"),
      "  Czy mogę przyjechać wcześniej?  ",
    );
    await user.click(screen.getByRole("button", { name: "Wyślij" }));

    await vi.waitFor(() => expect(requests("POST", `${CHAT_PATH}/messages`)).toHaveLength(1));
    expect(JSON.parse(String(requests("POST", `${CHAT_PATH}/messages`)[0]?.body))).toEqual({
      body: "Czy mogę przyjechać wcześniej?",
      attachment_ids: [],
    });
    await vi.waitFor(() => expect(screen.getByLabelText("Wiadomość")).toHaveValue(""));
  });

  it("uploads photos straight to storage before sending the message", async () => {
    serve(buildPage([]));
    const user = userEvent.setup({ applyAccept: false });
    renderPanel();
    await screen.findByLabelText("Wiadomość");
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (input === null) {
      throw new Error("Missing file input");
    }

    await user.upload(input, [
      new File(["jpeg"], "tarcza.jpg", { type: "image/jpeg" }),
      new File(["pdf"], "faktura.pdf", { type: "application/pdf" }),
    ]);

    expect(
      screen.getByText("Plik faktura.pdf nie jest zdjęciem w formacie JPEG, PNG ani WebP."),
    ).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Podgląd zdjęcia tarcza.jpg" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Wyślij" }));

    await vi.waitFor(() => expect(requests("POST", `${CHAT_PATH}/messages`)).toHaveLength(1));
    const upload = requests("POST", `${CHAT_PATH}/attachments`)[0];
    expect(JSON.parse(String(upload?.body))).toEqual({
      content_type: "image/jpeg",
      size_bytes: 4,
      file_name: "tarcza.jpg",
    });
    const stored = recorded.find((item) => item.url.startsWith(STORAGE_URL));
    expect(stored?.body).toBeInstanceOf(FormData);
    expect([...(stored?.body as FormData).keys()]).toEqual(["key", "policy", "file"]);
    expect(JSON.parse(String(requests("POST", `${CHAT_PATH}/messages`)[0]?.body))).toEqual({
      body: null,
      attachment_ids: ["attachment-new"],
    });
  });

  it("keeps closed orders read only", async () => {
    serve(buildPage([buildMessage()], { can_write: false }));
    renderPanel();

    expect(
      await screen.findByText("Zlecenie jest zamknięte, więc rozmowa jest tylko do odczytu."),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Wiadomość")).not.toBeInTheDocument();
  });
});
