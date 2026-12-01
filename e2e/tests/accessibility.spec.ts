import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

import { manager, serviceBookClient } from "../support/accounts";
import { signIn } from "../support/session";

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const BLOCKING_IMPACTS = new Set(["serious", "critical"]);

type AuditedPage = {
  path: string;
  heading: string | RegExp;
};

async function violationsOnCurrentPage(page: Page, heading: string | RegExp): Promise<string[]> {
  await expect(page.getByRole("heading", { name: heading }).first()).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const path = new URL(page.url()).pathname;
  return results.violations
    .filter((violation) => BLOCKING_IMPACTS.has(violation.impact ?? ""))
    .map(
      (violation) =>
        `${path}: ${violation.id} (${violation.impact}) ${violation.help} -> ${violation.nodes
          .map((node) => node.target.join(" "))
          .join(", ")}`,
    );
}

async function auditPages(page: Page, pages: readonly AuditedPage[]): Promise<string[]> {
  const violations: string[] = [];
  for (const audited of pages) {
    await page.goto(audited.path);
    violations.push(...(await violationsOnCurrentPage(page, audited.heading)));
  }
  return violations;
}

const PUBLIC_PAGES: readonly AuditedPage[] = [
  { path: "/", heading: /Serwis samochodowy/ },
  { path: "/warsztaty", heading: "Znajdź warsztat" },
  { path: "/logowanie", heading: "Zaloguj się" },
  { path: "/rejestracja", heading: "Załóż konto" },
  { path: "/nie-ma-takiej-strony", heading: "Nie znaleziono strony" },
];

const CLIENT_PAGES: readonly AuditedPage[] = [
  { path: "/pojazdy", heading: "Moje pojazdy" },
  { path: "/wizyty", heading: "Moje wizyty" },
  { path: "/zlecenia", heading: "Moje zlecenia" },
  { path: "/konto", heading: /Moje konto|Konto/ },
];

const MANAGER_PAGES: readonly AuditedPage[] = [
  { path: "/panel/pulpit", heading: "Teraz w warsztacie" },
  { path: "/panel/kalendarz", heading: "Kalendarz wizyt" },
  { path: "/panel/zlecenia", heading: "Zlecenia" },
  { path: "/panel/magazyn", heading: "Magazyn części" },
  { path: "/panel/faktury", heading: "Faktury" },
];

test("public pages have no serious accessibility issues", async ({ page }) => {
  const violations = await auditPages(page, PUBLIC_PAGES);
  await page.goto("/warsztaty");
  await page
    .getByRole("link", { name: /^Szczegóły i cennik warsztatu/ })
    .first()
    .click();
  violations.push(...(await violationsOnCurrentPage(page, "Usługi i ceny")));

  expect(violations).toEqual([]);
});

test("client pages have no serious accessibility issues", async ({ page }) => {
  await signIn(page, serviceBookClient());
  const violations = await auditPages(page, CLIENT_PAGES);

  await page.goto("/pojazdy");
  await page.getByRole("link", { name: "Książka serwisowa" }).first().click();
  violations.push(...(await violationsOnCurrentPage(page, "Książka serwisowa")));

  await page.goto("/zlecenia");
  await page
    .getByRole("link", { name: /^Zlecenie nr/ })
    .first()
    .click();
  violations.push(...(await violationsOnCurrentPage(page, /^Zlecenie nr/)));

  expect(violations).toEqual([]);
});

test("workshop panel pages have no serious accessibility issues", async ({ page }) => {
  await signIn(page, manager());
  const violations = await auditPages(page, MANAGER_PAGES);

  await page.goto("/panel/zlecenia");
  await page
    .getByRole("link", { name: /^Zlecenie nr/ })
    .first()
    .click();
  violations.push(...(await violationsOnCurrentPage(page, /^Zlecenie nr/)));

  expect(violations).toEqual([]);
});
