import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { AppHeader } from "@/components/app-header";
import { renderWithProviders } from "@/test/render-with-providers";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, className }: { children: ReactNode; className?: string }) => (
    <a href="#" className={className}>
      {children}
    </a>
  ),
  usePathname: () => "/vehicles",
  useRouter: () => ({ replace: vi.fn() }),
}));

vi.mock("@/features/auth/api", () => ({
  useCurrentUser: () => ({ data: { role: "CLIENT" } }),
  useLogout: () => ({ isPending: false, mutate: vi.fn() }),
}));

vi.mock("@/features/notifications/components/notification-bell", () => ({
  NotificationBell: () => null,
}));

describe("AppHeader", () => {
  it("opens the phone menu with the links of the role and closes it with Escape", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppHeader />);

    expect(screen.queryByRole("link", { name: "Moje zlecenia" })).not.toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Ścieżka" })).toHaveTextContent("Moje pojazdy");
    await user.click(screen.getByRole("button", { name: "Otwórz menu" }));

    expect(screen.getByRole("button", { name: "Zamknij menu" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getAllByRole("link", { name: "Moje zlecenia" })).toHaveLength(1);
    expect(screen.queryByRole("link", { name: "Panel warsztatu" })).not.toBeInTheDocument();

    await user.keyboard("{Escape}");

    expect(screen.getByRole("button", { name: "Otwórz menu" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.queryByRole("link", { name: "Moje zlecenia" })).not.toBeInTheDocument();
  });
});
