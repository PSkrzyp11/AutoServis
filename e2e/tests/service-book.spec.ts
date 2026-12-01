import { expect, test } from "@playwright/test";

import { serviceBookClient } from "../support/accounts";
import { signIn } from "../support/session";

const ENTRY_DESCRIPTION = "Odgrzybianie i uzupełnienie czynnika klimatyzacji";

test("a client keeps the service book of a car up to date", async ({ page }) => {
  await signIn(page, serviceBookClient());
  await page.goto("/pojazdy");
  await page.getByRole("link", { name: "Książka serwisowa" }).first().click();

  const plan = page.getByRole("list", { name: "Plan obsługi auta" });
  const oilChange = plan.getByRole("listitem").filter({ hasText: "Wymiana oleju" });
  const airConditioning = plan.getByRole("listitem").filter({ hasText: "Serwis klimatyzacji" });
  await expect(oilChange.getByText("Po terminie", { exact: true })).toBeVisible();
  await expect(airConditioning.getByText("Brak danych", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Dodaj wpis" }).click();
  await page.getByLabel("Rodzaj obsługi").selectOption({ label: "Serwis klimatyzacji" });
  await page.getByLabel("Co zostało zrobione").fill(ENTRY_DESCRIPTION);
  await page.getByLabel("Warsztat (opcjonalnie)").fill("Klima-Serwis Ursynów");
  await page.getByRole("button", { name: "Dodaj wpis" }).click();
  await expect(page.getByText("Wpis został dodany.")).toBeVisible();
  await expect(airConditioning.getByText("W porządku", { exact: true })).toBeVisible();

  const entry = page
    .getByRole("list", { name: "Historia serwisowa auta" })
    .getByRole("listitem")
    .filter({ hasText: ENTRY_DESCRIPTION });
  await entry.getByRole("button", { name: "Usuń wpis" }).click();
  await entry.getByRole("button", { name: "Tak, usuń" }).click();
  await expect(page.getByText("Wpis został usunięty.")).toBeVisible();
  await expect(airConditioning.getByText("Brak danych", { exact: true })).toBeVisible();
});
