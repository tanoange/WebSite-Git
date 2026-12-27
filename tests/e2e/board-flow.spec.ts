import { expect, test, type APIRequestContext } from "@playwright/test";

let resetCounter = 0;
let pageIpCounter = 0;

async function resetDemo(request: APIRequestContext) {
  resetCounter += 1;
  const res = await request.post("/api/demo/reset", {
    headers: { "x-forwarded-for": `10.4.0.${(resetCounter % 200) + 1}` },
  });
  expect(res.ok()).toBeTruthy();
}

test.describe("Lavagna banco e transizioni vietate", () => {
  test.beforeEach(async ({ page, request }) => {
    // IP distinto per test: il rate limit di login è per IP.
    pageIpCounter += 1;
    await page.setExtraHTTPHeaders({
      "x-forwarded-for": `10.4.1.${(pageIpCounter % 200) + 1}`,
    });
    await resetDemo(request);
  });

  test("colonne oggi con PRONTO: Sforna, Rider partito, Consegnato", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: /Lavagna Live/ }).click();

    // R1: la lavagna pubblica non mostra i dati cliente; con il PIN operatore
    // la lavagna ricarica i dati completi e il modal WhatsApp funziona.
    await page.getByLabel("PIN operatore").fill("e2e-operator-pin");
    await page.getByRole("button", { name: "Accedi", exact: true }).click();
    await expect(page.getByText(/Operatore:/)).toBeVisible();
    await expect(page.getByText("Marco Bianchi").first()).toBeVisible();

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

    // R4: servono una sessione operatore valida e un token verificato.
    const login = await request.post("/api/operator/session", {
      data: { pin: "e2e-operator-pin" },
    });
    expect(login.status()).toBe(200);
    const { token } = (await login.json()) as { token: string };

    // Cancellazione normale tracciata (C3 da preparing).
    const cancel = await request.patch("/api/orders", {
      data: { id: preparing.id, action: "cancel" },
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(cancel.status()).toBe(200);
    const body = (await cancel.json()) as { order: Record<string, unknown> };
    expect(body.order.status).toBe("cancelled");
    // R4: la risposta autenticata contiene i campi di audit e l'identità verificata.
    expect(body.order.cancelledFrom).toBe("preparing");
    expect(typeof body.order.cancelledAt).toBe("number");
    expect(body.order.cancelledBy).toBe("operatore-banco");

    // R1: la GET pubblica non espone dati personali né campi di audit.
    const publicList = await request.get("/api/orders");
    const publicOrders = ((await publicList.json()) as { orders: Record<string, unknown>[] }).orders;
    const publicOrder = publicOrders.find((order) => order.id === preparing.id)!;
    expect(publicOrder).not.toHaveProperty("cancelledFrom");
    expect(publicOrder).not.toHaveProperty("cancelledAt");
    expect(publicOrder).not.toHaveProperty("cancelledBy");
    expect(publicOrder).not.toHaveProperty("customerName");
    expect(publicOrder).not.toHaveProperty("phone");
    expect(publicOrder).not.toHaveProperty("address");

    // I campi tracciati restano persistiti e visibili con sessione operatore.
    const fullList = await request.get("/api/orders", {
      headers: { Authorization: `Bearer ${token}` },
    });
    const full = (await fullList.json()) as { orders: Record<string, unknown>[] };
    const stored = full.orders.find((o) => o.id === preparing.id)!;
    expect(stored.cancelledFrom).toBe("preparing");
    expect(typeof stored.cancelledAt).toBe("number");
    expect(stored.cancelledBy).toBe("operatore-banco");
  });

  test("R4: senza login i pulsanti Cancella sono disabilitati con invito ad accedere", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: /Lavagna Live/ }).click();

    await expect(page.getByText("Accedi come operatore per cancellare gli ordini.")).toBeVisible();
    const card = page.getByRole("article").filter({ hasText: "OP-1040" });
    await expect(card.getByRole("button", { name: /Cancella/ })).toBeDisabled();
  });

  test("R4: 403 dal server non lascia l'ordine cancellato e chiude la sessione", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: /Lavagna Live/ }).click();
    await page.getByLabel("PIN operatore").fill("e2e-operator-pin");
    await page.getByRole("button", { name: "Accedi", exact: true }).click();
    await expect(page.getByText(/Operatore:/)).toBeVisible();

    await page.route("**/api/orders", (route) =>
      route.request().method() === "PATCH"
        ? route.fulfill({
            status: 403,
            contentType: "application/json",
            body: JSON.stringify({ ok: false, error: "Credenziale revocata." }),
          })
        : route.fallback(),
    );

    const card = page.getByRole("article").filter({ hasText: "OP-1040" });
    await card.getByRole("button", { name: /Cancella/ }).click();
    const dialog = page.getByRole("dialog", { name: /Cancella ordine OP-1040/ });
    await dialog.getByRole("checkbox").check();
    await dialog.getByRole("button", { name: "Conferma cancellazione" }).click();

    await expect(page.locator(".pn-toast")).toContainText("Accesso negato");
    await expect(dialog).toBeVisible();
    await expect(card.getByText("🔥 In cottura")).toBeVisible();
    await expect(page.getByLabel("PIN operatore")).toBeVisible();
  });

  test("R4: cancellazione offline rifiutata senza mutare lo stato locale", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: /Lavagna Live/ }).click();
    await page.getByLabel("PIN operatore").fill("e2e-operator-pin");
    await page.getByRole("button", { name: "Accedi", exact: true }).click();
    await expect(page.getByText(/Operatore:/)).toBeVisible();

    await page.route("**/api/orders", (route) =>
      route.request().method() === "PATCH" ? route.abort() : route.fallback(),
    );

    const card = page.getByRole("article").filter({ hasText: "OP-1040" });
    await card.getByRole("button", { name: /Cancella/ }).click();
    const dialog = page.getByRole("dialog", { name: /Cancella ordine OP-1040/ });
    await dialog.getByRole("checkbox").check();
    await dialog.getByRole("button", { name: "Conferma cancellazione" }).click();

    await expect(page.locator(".pn-toast")).toContainText(
      "Cancellazione non disponibile offline: serve la verifica del server.",
    );
    await expect(dialog).toBeVisible();
    await expect(card.getByText("🔥 In cottura")).toBeVisible();
    await expect(card.getByRole("button", { name: /Cancella/ })).toBeEnabled();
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

  test("ordini aperti di ieri segnalati come arretrati in lavagna", async ({ page }) => {
    const now = Date.now();
    const yesterday = now - 24 * 60 * 60 * 1000;
    await page.route("**/api/orders", async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const response = await route.fetch();
      const data = (await response.json()) as { orders: Record<string, unknown>[] };
      const base = {
        slot: "19:30 – 20:15",
        items: [{ itemId: "classiche-margherita", name: "Margherita", price: 6.5, qty: 2 }],
        subtotal: 13,
        deliveryFee: 2,
        total: 15,
        source: "direct",
      };
      data.orders = [
        { ...base, id: "backlog-demo-1", code: "OP-9101", status: "confirmed", createdAt: yesterday, updatedAt: yesterday, etaAt: yesterday },
        { ...base, id: "backlog-demo-2", code: "OP-9102", status: "delivered", createdAt: yesterday, updatedAt: yesterday, etaAt: yesterday, deliveredAt: yesterday },
        ...data.orders,
      ];
      await route.fulfill({ response, json: data });
    });

    await page.goto("/");
    await page.getByRole("tab", { name: /Lavagna Live/ }).click();
    const backlog = page.getByRole("region", { name: "Ordini arretrati di giorni precedenti" });
    await expect(backlog).toBeVisible();
    await expect(backlog).toContainText("1 ordine aperto");
    await expect(backlog).toContainText("OP-9101");
    await expect(backlog).not.toContainText("OP-9102");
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
