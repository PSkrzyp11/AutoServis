import { expect, test } from "@playwright/test";

import { manager, mechanic } from "../support/accounts";
import { signIn } from "../support/session";

test("a manager starts at the dashboard and changes the period", async ({ page }) => {
  await signIn(page, manager());
  await page.getByRole("link", { name: "Panel warsztatu" }).click();

  await expect(page).toHaveURL(/\/panel\/pulpit$/);
  await expect(page.getByRole("heading", { name: "Teraz w warsztacie" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Najważniejsze wyniki" })).toBeVisible();
  await expect(page.getByText("Wystawione faktury i wpłaty dzień po dniu.")).toBeVisible();

  await page.getByRole("button", { name: "90 dni" }).click();

  await expect(page).toHaveURL(/from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}/);
  await expect(page.getByRole("button", { name: "90 dni" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(
    page.getByText("Wystawione faktury i wpłaty w kolejnych tygodniach, od poniedziałku."),
  ).toBeVisible();
});

test("a mechanic has no access to the dashboard", async ({ page }) => {
  await signIn(page, mechanic());

  await expect(page.getByRole("link", { name: "Panel warsztatu" })).toHaveAttribute(
    "href",
    "/panel/kalendarz",
  );
  await page.goto("/panel/pulpit");
  await expect(
    page.getByText("Pulpit z wynikami warsztatu jest dostępny tylko dla kierownika."),
  ).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Sekcje panelu warsztatu" }).getByRole("link", {
      name: "Pulpit",
    }),
  ).toHaveCount(0);
});
