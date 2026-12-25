import { expect, test, type APIRequestContext } from "@playwright/test";

let resetCounter = 0;

async function resetDemo(request: APIRequestContext) {
  resetCounter += 1;
  const res = await request.post("/api/demo/reset", {
    headers: { "x-forwarded-for": `10.4.0.${(resetCounter % 200) + 1}` },
  });
  expect(res.ok()).toBeTruthy();
}

test.describe("Lavagna banco e transizioni vietate", () => {
  test.beforeEach(async ({ request }) => {
    await resetDemo(request);
  });

  test("colonne oggi con PRONTO: Sforna, Rider partito, Consegnato", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: /Lavagna Live/ }).click();

    // Colonne della lavagna oggi.
    for (const name of ["Da Preparare", "In Cottura", "Pronto", "In Consegna Rider", "Consegnato"]) {
      await expect(page.getByRole("region", { name, exact: true }).first()).toBeVisible();
    }

    // OP-1040 è IN COTTURA: Sforna lo porta in Pronto.
    const preparingCard = page.getByRole("article").filter({ hasText: "OP-1040" });
    await preparingCard.getByRole("button", { name: /Sforna/ }).click();
    await expect(preparingCard.getByText("🍕 Pronto")).toBeVisible();

    // Da Pronto: Rider partito apre il modal e lo porta in In Consegna.
    await preparingCard.getByRole("button", { name: /Rider partito/ }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("button", { name: "Chiudi", exact: true }).click();
    await expect(preparingCard.getByText("🛵 In consegna")).toBeVisible();

    // Consegnato.
    await preparingCard.getByRole("button", { name: /Consegnato/ }).click();
    await expect(preparingCard.getByText("✅ Consegnato")).toBeVisible();

    // Contatori coerenti: tab Lavagna Oggi mostra 3 ordini di oggi.
    await expect(page.getByRole("tab", { name: /Lavagna Oggi/ })).toContainText("3");
  });

  test("transizioni vietate: 409 dall'API, C5 rifiutata senza autorizzazione", async ({ request }) => {
    const list = await request.get("/api/orders");
    const data = (await list.json()) as { orders: { id: string; code: string; status: string }[] };
    const preparing = data.orders.find((o) => o.code === "OP-1040")!;

    // Salto di stato: preparing -> delivering non ammesso.
    const skip = await request.patch("/api/orders", {
      data: { id: preparing.id, action: "dispatch" },
    });
    expect(skip.status()).toBe(409);

    // PATCH con status arbitrario: 409.
    const arbitrary = await request.patch("/api/orders", {
      data: { id: preparing.id, status: "delivered" },
    });
    expect(arbitrary.status()).toBe(409);

    // C5 senza autorizzazione: 401.
    const delivering = data.orders.find((o) => o.code === "OP-1039")!;
    const c5 = await request.patch("/api/orders", {
      data: { id: delivering.id, action: "cancel", cancelReason: "test" },
    });
    expect(c5.status()).toBe(401);

    // Cancellazione normale tracciata (C3 da preparing).
    const cancel = await request.patch("/api/orders", {
      data: { id: preparing.id, action: "cancel" },
    });
    expect(cancel.status()).toBe(200);
    const body = (await cancel.json()) as { order: Record<string, unknown> };
    expect(body.order.status).toBe("cancelled");
    expect(body.order.cancelledFrom).toBe("preparing");
    expect(typeof body.order.cancelledAt).toBe("number");
    expect(body.order.cancelledBy).toBe("banco");
  });

  test("C5 in interfaccia: login PIN, motivo obbligatorio, conferma, logout", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: /Lavagna Live/ }).click();

    // PIN errato: messaggio comprensibile, nessun accesso.
    await page.getByLabel("PIN operatore").fill("pin-sbagliato");
    await page.getByRole("button", { name: "Accedi", exact: true }).click();
    await expect(page.locator(".pn-toast")).toContainText(/Credenziale operatore non valida/);
    await expect(page.getByLabel("PIN operatore")).toBeVisible();

    // Login corretto: identità operatore mostrata, PIN non più in campo.
    await page.getByLabel("PIN operatore").fill("e2e-operator-pin");
    await page.getByRole("button", { name: "Accedi", exact: true }).click();
    await expect(page.getByText(/Operatore:/)).toBeVisible();
    await expect(page.getByLabel("PIN operatore")).toHaveCount(0);
    const storedPin = await page.evaluate(() => window.localStorage.getItem("piennolo-operator-session-v1"));
    expect(storedPin).toBeNull();

    // Cancella da IN CONSEGNA: motivo obbligatorio e conferma esplicita.
    const card = page.getByRole("article").filter({ hasText: "OP-1039" });
    await card.getByRole("button", { name: /Cancella/ }).click();
    const dialog = page.getByRole("dialog", { name: /Cancella ordine OP-1039/ });
    await expect(dialog).toBeVisible();
    const confirmButton = dialog.getByRole("button", { name: "Conferma cancellazione" });
    await expect(confirmButton).toBeDisabled();

    await dialog.getByRole("checkbox").check();
    await expect(confirmButton).toBeDisabled();
    await dialog.getByLabel(/Motivo della cancellazione/).fill("Cliente irreperibile");
    await expect(confirmButton).toBeEnabled();
    await confirmButton.click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("article").filter({ hasText: "OP-1039" })).toHaveCount(0);

    // Logout: il campo PIN torna disponibile.
    await page.getByRole("button", { name: "Esci", exact: true }).click();
    await expect(page.getByLabel("PIN operatore")).toBeVisible();
  });

  test("reset demo: 4 ordini (3 oggi + 1 prenotato) e contatori coerenti", async ({ page, request }) => {
    const res = await request.post("/api/demo/reset", {
      headers: { "x-forwarded-for": "10.4.0.200" },
    });
    expect(res.status()).toBe(200);
    const body = (await res.json()) as { orders: { status: string }[] };
    expect(body.orders).toHaveLength(4);
    expect(body.orders.filter((o) => o.status === "scheduled")).toHaveLength(1);

    await page.goto("/");
    await page.getByRole("tab", { name: /Lavagna Live/ }).click();
    await expect(page.getByRole("tab", { name: /Lavagna Oggi/ })).toContainText("3");
    await expect(page.getByRole("tab", { name: /Prenotati Prossimi Giorni/ })).toContainText("1");
    await expect(page.getByText("Ordini diretti acquisiti")).toBeVisible();
  });
});
