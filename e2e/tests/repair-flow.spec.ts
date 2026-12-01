import { expect, type Page, test } from "@playwright/test";

import { manager, mechanic, WORKSHOP_NAME } from "../support/accounts";
import { messagesTo } from "../support/mailpit";
import { openPage, openSignedInPage } from "../support/session";
import { workshopDayKey } from "../support/time";

const CLIENT_PASSWORD = "Testowe-Haslo-2026";
const VEHICLE_MILEAGE_KM = "120000";
const INTAKE_MILEAGE_KM = "120350";
const SERVICE_NAME = "Wymiana oleju i filtrów";
const OIL_PART = "Olej silnikowy 5W-30";
const OIL_LITRES = "4,5";
const LABOR_NAME = "Wymiana oleju i filtra";
const LABOR_HOURS = "1";
const PDF_READY_TIMEOUT_MS = 90_000;
const DOWNLOAD_ATTEMPT_TIMEOUT_MS = 5_000;
const EMAIL_TIMEOUT_MS = 60_000;

type NewClient = {
  fullName: string;
  email: string;
  plateNumber: string;
};

function newClient(): NewClient {
  const stamp = Date.now().toString();
  return {
    fullName: `Klient Testowy ${stamp}`,
    email: `klient.${stamp}@example.com`,
    plateNumber: `WZ${stamp.slice(-5)}`,
  };
}

async function registerClient(page: Page, client: NewClient): Promise<void> {
  await page.goto("/rejestracja");
  await page.getByLabel("Imię i nazwisko").fill(client.fullName);
  await page.getByLabel("Adres e-mail").fill(client.email);
  await page.getByLabel("Hasło", { exact: true }).fill(CLIENT_PASSWORD);
  await page.getByLabel("Powtórz hasło").fill(CLIENT_PASSWORD);
  await page.getByRole("button", { name: "Załóż konto" }).click();
  await expect(page).toHaveURL(/\/konto$/);
}

async function addVehicle(page: Page, client: NewClient): Promise<void> {
  await page.goto("/pojazdy");
  await page.getByRole("button", { name: "Dodaj pojazd" }).click();
  await page.getByLabel("Marka").fill("Skoda");
  await page.getByLabel("Model").fill("Fabia");
  await page.getByLabel("Rok produkcji").fill("2018");
  await page.getByLabel("Numer rejestracyjny").fill(client.plateNumber);
  await page.getByLabel("Przebieg w km (opcjonalnie)").fill(VEHICLE_MILEAGE_KM);
  await page.getByRole("button", { name: "Zapisz zmiany" }).click();
  await expect(page.getByText("Pojazd został zapisany.")).toBeVisible();
}

async function chooseFirstFreeSlot(page: Page): Promise<void> {
  const days = page
    .getByRole("list", { name: "Dostępne dni" })
    .getByRole("button", { disabled: false });
  const slots = page.getByRole("list", { name: /^Wolne godziny:/ }).getByRole("button");
  const noSlots = page.getByText("Brak wolnych terminów w tym dniu. Wybierz inny dzień.");
  const dayCount = await days.count();
  for (let index = 0; index < dayCount; index += 1) {
    await days.nth(index).click();
    await expect(slots.first().or(noSlots)).toBeVisible();
    if ((await slots.count()) > 0) {
      await slots.first().click();
      return;
    }
  }
  throw new Error("No free slot in the whole booking horizon");
}

async function bookVisit(page: Page): Promise<string> {
  await page.goto("/warsztaty");
  await page.getByRole("link", { name: `Szczegóły i cennik warsztatu ${WORKSHOP_NAME}` }).click();
  await page.getByRole("link", { name: "Zarezerwuj wizytę" }).click();
  await page.getByRole("radio", { name: new RegExp(SERVICE_NAME) }).check();
  await page.getByRole("radio", { name: /Skoda Fabia/ }).check();
  await chooseFirstFreeSlot(page);
  await page.getByLabel("Opis problemu").fill("Kontrolka serwisowa przypomina o wymianie oleju.");
  const booking = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" && response.url().endsWith("/api/v1/appointments"),
  );
  await page.getByRole("button", { name: "Potwierdź rezerwację" }).click();
  const appointment: { start_at: string } = await (await booking).json();
  await expect(page.getByText("Wizyta zarezerwowana")).toBeVisible();
  return appointment.start_at;
}

async function checkIn(page: Page, client: NewClient, startAt: string): Promise<string> {
  await page.goto("/panel/kalendarz");
  await page.getByLabel("Dzień", { exact: true }).fill(workshopDayKey(startAt));
  await page
    .getByRole("button", { name: new RegExp(client.fullName) })
    .first()
    .click();
  await page.getByLabel("Przebieg przy przyjęciu (km)").fill(INTAKE_MILEAGE_KM);
  await page.getByRole("button", { name: "Przyjmij auto" }).click();
  const orderLink = page.getByRole("link", { name: /^Otwórz zlecenie nr/ });
  await expect(orderLink).toBeVisible();
  const href = await orderLink.getAttribute("href");
  const orderId = href?.split("/").at(-1);
  if (!orderId) {
    throw new Error("The order link has no order id");
  }
  return orderId;
}

async function moveOrder(page: Page, status: string): Promise<void> {
  await page.getByRole("button", { name: `Przenieś: ${status}` }).click();
  await expect(page.getByText("Status zlecenia został zmieniony.")).toBeVisible();
}

async function prepareEstimate(page: Page): Promise<void> {
  await moveOrder(page, "Diagnoza");
  await page
    .getByLabel("Opis diagnozy")
    .fill("Olej przepracowany, filtr do wymiany. Bez wycieków.");
  await page.getByRole("button", { name: "Zapisz diagnozę" }).click();
  await expect(page.getByText("Diagnoza została zapisana.")).toBeVisible();

  await page.getByRole("button", { name: "Przygotuj kosztorys" }).click();
  await page.getByLabel("Dodaj część z magazynu").fill("OLEJ");
  await page.getByRole("button", { name: `Dodaj część ${OIL_PART} do kosztorysu` }).click();
  const lines = page.getByRole("list", { name: "Pozycje kosztorysu" });
  await lines
    .getByRole("listitem")
    .filter({ hasText: OIL_PART })
    .getByLabel(/^Ilość/)
    .fill(OIL_LITRES);
  await page.getByRole("button", { name: "Dodaj robociznę" }).click();
  const laborLine = lines.getByRole("listitem").filter({ has: page.getByLabel("Opis pracy") });
  await laborLine.getByLabel("Opis pracy").fill(LABOR_NAME);
  await laborLine.getByLabel("Godziny pracy").fill(LABOR_HOURS);
  await page.getByRole("button", { name: "Zapisz szkic" }).click();
  await expect(page.getByText("Kosztorys został zapisany.")).toBeVisible();
  await page.getByRole("button", { name: "Wyślij klientowi" }).click();
  await page.getByRole("button", { name: "Tak, wyślij" }).click();
  await expect(page.getByText("Czeka na decyzję klienta").first()).toBeVisible();
}

async function acceptEstimate(page: Page, orderId: string): Promise<void> {
  await page.goto(`/zlecenia/${orderId}`);
  await page.getByRole("button", { name: /^Akceptuję/ }).click();
  await page.getByRole("button", { name: "Tak, akceptuję" }).click();
  await expect(page.getByText(/^Zaakceptowany/).first()).toBeVisible();
}

async function recordPaymentAndComplete(page: Page, orderId: string): Promise<void> {
  await page.goto(`/panel/zlecenia/${orderId}`);
  await page.getByLabel("Sposób płatności").selectOption({ label: "Karta" });
  await page.getByRole("button", { name: /^Zapisz płatność/ }).click();
  await expect(page.getByText(/^Opłacona/).first()).toBeVisible();
  await moveOrder(page, "Zakończone");
  await expect(page.getByText("Zlecenie jest zamknięte.")).toBeVisible();
}

async function downloadInvoice(page: Page, orderId: string): Promise<string> {
  await page.goto(`/zlecenia/${orderId}`);
  await expect(page.getByText(/^Faktura opłacona/)).toBeVisible();
  let fileName = "";
  await expect(async () => {
    const download = page.waitForEvent("download", { timeout: DOWNLOAD_ATTEMPT_TIMEOUT_MS });
    await page.getByRole("button", { name: /^Pobierz PDF faktury/ }).click();
    fileName = (await download).suggestedFilename();
  }).toPass({ timeout: PDF_READY_TIMEOUT_MS });
  return fileName;
}

test("a new client books a visit, approves the estimate and gets a paid invoice", async ({
  browser,
  request,
}) => {
  const client = newClient();
  const clientPage = await openPage(browser);

  await test.step("the client registers and adds a car", async () => {
    await registerClient(clientPage, client);
    await addVehicle(clientPage, client);
  });

  const startAt = await test.step("the client books an oil change", () => bookVisit(clientPage));

  const managerPage = await openSignedInPage(browser, manager());
  const orderId = await test.step("the manager checks the car in with its mileage", () =>
    checkIn(managerPage, client, startAt));

  const mechanicPage = await openSignedInPage(browser, mechanic());
  await test.step("the mechanic diagnoses the car and sends an estimate", async () => {
    await mechanicPage.goto(`/panel/zlecenia/${orderId}`);
    await prepareEstimate(mechanicPage);
  });

  await test.step("the client approves the estimate", () => acceptEstimate(clientPage, orderId));

  await test.step("the mechanic finishes the repair and the invoice is issued", async () => {
    await mechanicPage.reload();
    await moveOrder(mechanicPage, "Gotowe do odbioru");
    await expect(mechanicPage.getByText(/^Faktura FV\//).first()).toBeVisible();
  });

  await test.step("the manager records the card payment and completes the order", () =>
    recordPaymentAndComplete(managerPage, orderId));

  await test.step("the client downloads the paid invoice and has it by email", async () => {
    expect(await downloadInvoice(clientPage, orderId)).toMatch(/\.pdf$/);
    await expect
      .poll(
        async () =>
          (await messagesTo(request, client.email)).some((message) => message.Attachments > 0),
        { timeout: EMAIL_TIMEOUT_MS },
      )
      .toBe(true);
  });
});
