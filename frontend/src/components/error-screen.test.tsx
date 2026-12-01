import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { ErrorScreen } from "@/components/error-screen";
import { renderWithProviders } from "@/test/render-with-providers";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, className }: { children: ReactNode; className?: string }) => (
    <a href="#" className={className}>
      {children}
    </a>
  ),
}));

describe("ErrorScreen", () => {
  it("offers a retry and shows the reference of a server error", async () => {
    const retry = vi.fn();
    const user = userEvent.setup();
    const error = Object.assign(new Error("Server failure"), { digest: "abc123" });
    renderWithProviders(<ErrorScreen error={error} retry={retry} />);

    expect(screen.getByRole("heading", { name: "Coś poszło nie tak" })).toBeInTheDocument();
    expect(screen.getByText("Kod błędu: abc123")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));

    expect(retry).toHaveBeenCalledOnce();
    expect(screen.getByRole("link", { name: "Wróć na stronę główną" })).toBeInTheDocument();
  });

  it("skips the reference when the thrown value has none", () => {
    renderWithProviders(<ErrorScreen error="unexpected" retry={vi.fn()} />);

    expect(screen.queryByText(/Kod błędu/)).not.toBeInTheDocument();
  });
});
