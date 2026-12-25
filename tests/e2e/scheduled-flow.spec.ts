import { expect, test, type APIRequestContext } from "@playwright/test";

let resetCounter = 0;

async function resetDemo(request: APIRequestContext) {
  resetCounter += 1;
  const res = await request.post("/api/demo/reset", {
    headers: { "x-forwarded-for": `10.3.0.${(resetCounter % 200) + 1}` },
  });
  expect(res.ok()).toBeTruthy();
}

test.describe("Prenotazioni e Sposta a oggi", () => {
  test.beforeEach(async ({ request }) => {
    await resetDemo(request);
  });

  test("PRENOTATO in Prenotati Prossimi Giorni, fuori dalla lavagna oggi", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: /Lavagna Live/ }).click();

    // L'ordine prenotato demo (OP-1041) non è nella lavagna di oggi.
    await expect(page.getByRole("article").filter({ hasText: "OP-1041" })).toHaveCount(0);

    await page.getByRole("tab", { name: /Prenotati Prossimi Giorni/ }).click();
    const card = page.getByRole("article").filter({ hasText: "OP-1041" });
    await expect(card).toBeVisible();
    await expect(card.getByText("📅 Prenotato")).toBeVisible();
  });

  test("Sposta a oggi porta in Da Preparare senza avviare la cottura", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: /Lavagna Live/ }).click();
    await page.getByRole("tab", { name: /Prenotati Prossimi Giorni/ }).click();

    const card = page.getByRole("article").filter({ hasText: "OP-1041" });
    await expect(card.getByLabel("Sposta a:")).toHaveValue("today");
    await card.getByRole("button", { name: "Sposta a oggi" }).click();

    // L'ordine sparisce dai prenotati.
    await expect(page.getByRole("article").filter({ hasText: "OP-1041" })).toHaveCount(0);

    // Compare in lavagna oggi, colonna Da Preparare, con Inforna (non in cottura).
    await page.getByRole("tab", { name: /Lavagna Oggi/ }).click();
    const todayCard = page.getByRole("article").filter({ hasText: "OP-1041" });
    await expect(todayCard).toBeVisible();
    await expect(todayCard.getByText("📝 Da preparare")).toBeVisible();
    await expect(todayCard.getByRole("button", { name: /Inforna/ })).toBeVisible();

    // Inforna manualmente → In Cottura.
    await todayCard.getByRole("button", { name: /Inforna/ }).click();
    await expect(todayCard.getByText("🔥 In cottura")).toBeVisible();
  });

  test("Sposta data futura e Cancella prenotazione", async ({ page, request }) => {
    const future = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const createRes = await request.post("/api/orders", {
      headers: { "Idempotency-Key": `e2e-${Date.now()}-${resetCounter}` },
      data: {
        customerName: "Paolo Neri",
        phone: "333 999 8877",
        address: "Via Milano 5, Legnano",
        slot: "19:30 – 20:15",
        scheduledDate: future,
        items: [{ itemId: "classiche-margherita", qty: 2 }],
      },
    });
    expect(createRes.status()).toBe(201);
    const created = (await createRes.json()) as { order: { id: string; code: string } };

    await page.goto("/");
    await page.getByRole("tab", { name: /Lavagna Live/ }).click();
    await page.getByLabel("PIN operatore").fill("e2e-operator-pin");
    await page.getByRole("button", { name: "Accedi", exact: true }).click();
    await expect(page.getByText(/Operatore:/)).toBeVisible();
    await page.getByRole("tab", { name: /Prenotati Prossimi Giorni/ }).click();

    const card = page.getByRole("article").filter({ hasText: created.order.code });
    await card.getByLabel("Sposta a:").selectOption("future");
    const newDate = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    await card.getByLabel("Nuova data:").fill(newDate);
    await card.getByRole("button", { name: "Sposta data" }).click();
    await expect(card.getByText("📅 Prenotato")).toBeVisible();

    await card.getByRole("button", { name: /Cancella/ }).click();
    const dialog = page.getByRole("dialog", { name: /Cancella ordine/ });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("checkbox").check();
    await dialog.getByRole("button", { name: "Conferma cancellazione" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("article").filter({ hasText: created.order.code })).toHaveCount(0);
  });

  test("badge SCADUTO su prenotato con data passata", async ({ page }) => {
    // Ordine prenotato per data passata inserito direttamente nello store locale del browser.
    await page.route("**/api/orders", async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const now = Date.now();
      const response = await route.fetch();
      const data = (await response.json()) as { orders: Record<string, unknown>[] };
      data.orders = [
        {
          id: "expired-demo",
          code: "OP-9001",
          customerName: "Cliente Scaduto",
          phone: "333 000 1111",
          address: "Via Vecchia 1, Legnano",
          slot: "19:30 – 20:15",
          scheduledDate: "2020-01-01",
          items: [{ itemId: "classiche-margherita", name: "Margherita", price: 6.5, qty: 2 }],
          subtotal: 13,
          deliveryFee: 2,
          total: 15,
          status: "scheduled",
          createdAt: now,
          updatedAt: now,
          etaAt: now,
          source: "direct",
        },
        ...data.orders,
      ];
      await route.fulfill({ response, json: data });
    });

    await page.goto("/");
    await page.getByRole("tab", { name: /Lavagna Live/ }).click();
    await page.getByRole("tab", { name: /Prenotati Prossimi Giorni/ }).click();
    const card = page.getByRole("article").filter({ hasText: "OP-9001" });
    await expect(card.getByText("⚠️ SCADUTO")).toBeVisible();
  });
});
