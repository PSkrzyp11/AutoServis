import { type Browser, expect, type Page } from "@playwright/test";

import type { Account } from "./accounts";

export async function signIn(page: Page, account: Account): Promise<void> {
  await page.goto("/logowanie");
  await page.getByLabel("Adres e-mail").fill(account.email);
  await page.getByLabel("Hasło", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Zaloguj się" }).click();
  await expect(page).toHaveURL(/\/konto$/);
}

export async function openPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  return context.newPage();
}

export async function openSignedInPage(browser: Browser, account: Account): Promise<Page> {
  const page = await openPage(browser);
  await signIn(page, account);
  return page;
}
