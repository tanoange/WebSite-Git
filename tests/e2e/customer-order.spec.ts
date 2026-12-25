import { expect, test, type APIRequestContext } from "@playwright/test";

let resetCounter = 0;

async function resetDemo(request: APIRequestContext) {
  resetCounter += 1;
  const res = await request.post("/api/demo/reset", {
    headers: { "x-forwarded-for": `10.2.0.${(resetCounter % 200) + 1}` },
  });
  expect(res.ok()).toBeTruthy();
}

test.describe("Flusso cliente oggi", () => {
  test.beforeEach(async ({ request }) => {
    await resetDemo(request);
  });

  test("apertura senza login, minimo 10 €, consegna 2 €, fasce sature bloccate, invio ordine e WhatsApp", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 2, name: /La pizza del forno/i })).toBeVisible();

    // Consegna 2 € e minimo 10 € mostrati nel carrello/intro.
    await expect(page.getByText(/Minimo\s+10,00\s*€,\s*consegna\s+2,00\s*€/i)).toBeVisible();

    // Fascia satura del sabato sera bloccata (modalità predefinita).
    const fullSlot = page.getByRole("button", { name: /20:15 – 21:00/ });
    await expect(fullSlot).toHaveAttribute("aria-disabled", "true");
    await fullSlot.click({ force: true });
    await expect(page.getByText(/è satura/i)).toBeVisible();

    // Ordine di oggi: attiva "Oggi".
    await page.getByRole("button", { name: "Oggi", exact: true }).click();
    await page.getByRole("button", { name: /19:30 – 20:15/ }).click();

    // Aggiungi 2 Margherita (6,50 € × 2 = 13,00 € ≥ minimo).
    await page.getByRole("button", { name: "Aggiungi Margherita al carrello" }).click();
    await page.getByRole("button", { name: "Aggiungi una porzione di Margherita" }).click();

    // Sotto il minimo: con 1 sola margherita il bottone mostra errore.
    await page.getByLabel("Nome e cognome").fill("Anna Verdi");
    await page.getByLabel("Telefono / WhatsApp").fill("333 123 4567");
    await page.getByLabel("Indirizzo di consegna").fill("Via Roma 1, Legnano");

    await page.getByRole("button", { name: /Invia Ordine Diretto/ }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { name: /Ordine OP-\d+ inviato al banco!/ })).toBeVisible();
    await expect(dialog.getByText(/Subtotale:\s*13,00\s*€/)).toBeVisible();
    await expect(dialog.getByText(/Consegna:\s*2,00\s*€/)).toBeVisible();
    await expect(dialog.getByText(/TOTALE:\s*15,00\s*€/)).toBeVisible();
    await expect(dialog.getByRole("link", { name: "Apri WhatsApp" })).toHaveAttribute(
      "href",
      /https:\/\/wa\.me\/393518377625\?text=/,
    );
  });

  test("ordine sotto il minimo rifiutato lato form", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Oggi", exact: true }).click();
    await page.getByRole("button", { name: /19:30 – 20:15/ }).click();
    await page.getByRole("button", { name: "Aggiungi Margherita al carrello" }).click();
    await page.getByLabel("Nome e cognome").fill("Anna Verdi");
    await page.getByLabel("Telefono / WhatsApp").fill("333 123 4567");
    await page.getByLabel("Indirizzo di consegna").fill("Via Roma 1, Legnano");
    await page.getByRole("button", { name: /Invia Ordine Diretto/ }).click();
    await expect(page.locator(".pn-field-error").filter({ hasText: /3,50/ })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});
