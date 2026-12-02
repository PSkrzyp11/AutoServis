import path from "node:path";

import { expect, type Locator, type Page, test } from "@playwright/test";

import { estimateClient, manager, serviceBookClient, WORKSHOP_NAME } from "../support/accounts";
import { signIn } from "../support/session";

const OUTPUT_DIRECTORY = process.env.SCREENSHOT_DIR ?? "screenshot-output";
const PHONE_VIEWPORT = { width: 390, height: 844 };
const TALL_VIEWPORT = { width: 1280, height: 1000 };
const SETTLE_MS = 500;

async function capture(page: Page, name: string): Promise<void> {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(SETTLE_MS);
  await page.mouse.move(0, 0);
  await page.screenshot({
    path: path.join(OUTPUT_DIRECTORY, `${name}.png`),
    animations: "disabled",
    caret: "hide",
  });
}

async function scrollToTop(locator: Locator): Promise<void> {
  await locator.evaluate((element) => element.scrollIntoView({ block: "start" }));
}

test("landing page", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await capture(page, "landing");
});

test("booking a visit", async ({ page }) => {
  await signIn(page, serviceBookClient());
  await page.goto("/warsztaty");
  await page.getByRole("link", { name: `Szczegóły i cennik warsztatu ${WORKSHOP_NAME}` }).click();
  await page.getByRole("link", { name: "Zarezerwuj wizytę" }).click();
  await page.getByRole("radio", { name: /Przegląd okresowy/ }).check();
  await page.getByRole("radio", { name: /Toyota Corolla/ }).check();
  const days = page.getByRole("list", { name: "Dostępne dni" }).getByRole("button", {
    disabled: false,
  });
  await days.nth(1).click();
  await page
    .getByRole("list", { name: /^Wolne godziny:/ })
    .getByRole("button")
    .nth(2)
    .click();
  await scrollToTop(page.getByRole("heading", { name: "3. Wybierz dzień" }));
  await capture(page, "booking");
});

test("client approving an estimate", async ({ page }) => {
  await signIn(page, estimateClient());
  await page.goto("/zlecenia");
  await page
    .getByRole("listitem")
    .filter({ hasText: "Czeka na akceptację" })
    .getByRole("link", { name: /^Zlecenie nr/ })
    .first()
    .click();
  await page.setViewportSize(TALL_VIEWPORT);
  await scrollToTop(page.getByRole("heading", { name: "Diagnoza" }).first());
  await capture(page, "estimate-approval");
});

test("service book", async ({ page }) => {
  await signIn(page, serviceBookClient());
  await page.goto("/pojazdy");
  await page.getByRole("link", { name: "Książka serwisowa" }).first().click();
  await expect(page.getByRole("list", { name: "Plan obsługi auta" })).toBeVisible();
  await capture(page, "service-book");
});

test("order board", async ({ page }) => {
  await signIn(page, manager());
  await page.goto("/panel/zlecenia");
  await expect(page.getByRole("heading", { name: "Zlecenia", exact: true })).toBeVisible();
  await scrollToTop(page.getByRole("heading", { name: "Zlecenia", exact: true }));
  await capture(page, "order-board");
});

test("staff order with invoice", async ({ page }) => {
  await signIn(page, manager());
  await page.goto("/panel/zlecenia");
  await page
    .locator("li", { hasText: "WI7742F" })
    .getByRole("link", { name: /^Zlecenie nr/ })
    .first()
    .click();
  await expect(page.getByText(/^Faktura FV\//).first()).toBeVisible();
  await page.setViewportSize(TALL_VIEWPORT);
  await scrollToTop(page.getByRole("heading", { name: "Kosztorys" }).first());
  await capture(page, "staff-order");
});

test("manager dashboard", async ({ page }) => {
  await signIn(page, manager());
  await page.goto("/panel/pulpit");
  await page.getByRole("button", { name: "90 dni" }).click();
  await expect(page).toHaveURL(/from=/);
  await page.setViewportSize(TALL_VIEWPORT);
  await scrollToTop(page.getByRole("heading", { name: "Wyniki za okres" }));
  await capture(page, "dashboard");
});

test.describe("on a phone", () => {
  test.use({ viewport: PHONE_VIEWPORT, isMobile: true, hasTouch: true });

  test("order progress", async ({ page }) => {
    await signIn(page, estimateClient());
    await page.goto("/zlecenia");
    await page
      .getByRole("listitem")
      .filter({ hasText: "Czeka na akceptację" })
      .getByRole("link", { name: /^Zlecenie nr/ })
      .first()
      .click();
    await expect(page.getByRole("heading", { name: /^Zlecenie nr/ })).toBeVisible();
    await capture(page, "phone-order");
  });
});
