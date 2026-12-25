import { expect, test, type Page } from "@playwright/test";

let resetCounter = 0;

async function fillAndSubmit(page: Page) {
  await page.getByRole("button", { name: "Oggi", exact: true }).click();
  await page.getByRole("button", { name: /19:30 – 20:15/ }).click();
  await page.getByRole("button", { name: "Aggiungi Margherita al carrello" }).click();
  await page.getByRole("button", { name: "Aggiungi una porzione di Margherita" }).click();
  await page.getByLabel("Nome e cognome").fill("Anna Verdi");
  await page.getByLabel("Telefono / WhatsApp").fill("333 123 4567");
  await page.getByLabel("Indirizzo di consegna").fill("Via Roma 1, Legnano");
  await page.getByRole("button", { name: /Invia Ordine Diretto/ }).click();
}

test.describe("Idempotenza client — operazione pendente", () => {
  test.beforeEach(async ({ request, page }) => {
    resetCounter += 1;
    const ip = `10.7.0.${(resetCounter % 200) + 1}`;
    await page.setExtraHTTPHeaders({ "x-forwarded-for": ip });
    const res = await request.post("/api/demo/reset", {
      headers: { "x-forwarded-for": ip },
    });
    expect(res.ok()).toBeTruthy();
  });

  test("risposta persa dal client: retry con stessa chiave, un solo ordine sul server", async ({ page }) => {
    await page.goto("/");
    // Intercetta il POST: il server lo processa, ma la risposta si perde.
    await page.route("**/api/orders", async (route) => {
      if (route.request().method() === "POST") {
        await route.fetch();
        await route.abort("failed");
      } else {
        await route.continue();
      }
    });

    await fillAndSubmit(page);
    await expect(page.locator(".pn-submit-error")).toBeVisible();

    await page.unroute("**/api/orders");
    // Retry con lo stesso carrello (stessa operazione pendente).
    await page.getByRole("button", { name: /Invia Ordine Diretto/ }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { name: /Ordine OP-\d+ inviato al banco!/ })).toBeVisible();

    // Un solo ordine in più rispetto ai 4 demo.
    const ordersRes = await page.request.get("/api/orders");
    const data = (await ordersRes.json()) as { orders: unknown[] };
    expect(data.orders).toHaveLength(5);
  });

  test("refresh prima del retry: operazione pendente ripristinata, retry riuscito", async ({ page }) => {
    await page.goto("/");
    await page.route("**/api/orders", async (route) => {
      if (route.request().method() === "POST") {
        await route.fetch();
        await route.abort("failed");
      } else {
        await route.continue();
      }
    });

    await fillAndSubmit(page);
    await expect(page.locator(".pn-submit-error")).toBeVisible();

    await page.unroute("**/api/orders");
    await page.reload();
    await expect(page.locator(".pn-pending-banner")).toBeVisible();

    await page.getByRole("button", { name: /Riprova invio/ }).click();
    await expect(page.getByText(/inviato al banco/i)).toBeVisible();
    const ordersRes = await page.request.get("/api/orders");
    const data = (await ordersRes.json()) as { orders: unknown[] };
    expect(data.orders).toHaveLength(5);
  });

  test("nuovo ordine identico dopo il completamento: nuova chiave e nuovo ordine", async ({ page }) => {
    await page.goto("/");
    await fillAndSubmit(page);
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");

    // Stesso ordine di nuovo.
    await fillAndSubmit(page);
    const dialog2 = page.getByRole("dialog");
    await expect(dialog2).toBeVisible();
    await expect(dialog2.getByRole("heading", { name: /Ordine OP-\d+ inviato al banco!/ })).toBeVisible();

    const ordersRes = await page.request.get("/api/orders");
    const data = (await ordersRes.json()) as { orders: { id: string }[] };
    // 4 demo + 2 nuovi = 6
    expect(data.orders).toHaveLength(6);
  });

  test("modifica del carrello con operazione pendente: nuova operazione, vecchia recuperabile", async ({ page }) => {
    await page.goto("/");
    await page.route("**/api/orders", async (route) => {
      if (route.request().method() === "POST") {
        await route.fetch();
        await route.abort("failed");
      } else {
        await route.continue();
      }
    });

    await fillAndSubmit(page);
    await expect(page.locator(".pn-submit-error")).toBeVisible();
    await page.unroute("**/api/orders");

    // Modifica il carrello: aggiungi una pizza.
    await page.getByRole("button", { name: "Aggiungi una porzione di Margherita" }).click();

    // Invia di nuovo: nuova operazione (payload diverso).
    await page.getByRole("button", { name: /Invia Ordine Diretto/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    // La vecchia operazione resta recuperabile (banner recovery).
    await page.keyboard.press("Escape");
    await expect(page.locator(".pn-pending-banner")).toBeVisible();
    await expect(page.locator(".pn-pending-banner")).toContainText(/operazione/i);
  });

  test("errore di rete: nessun falso messaggio di successo", async ({ page }) => {
    await page.goto("/");
    await page.route("**/api/orders", async (route) => {
      if (route.request().method() === "POST") {
        await route.abort("failed");
      } else {
        await route.continue();
      }
    });

    await fillAndSubmit(page);
    await expect(page.locator(".pn-submit-error")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Nessun nuovo ordine sul server (4 demo).
    const ordersRes = await page.request.get("/api/orders");
    const data = (await ordersRes.json()) as { orders: unknown[] };
    expect(data.orders).toHaveLength(4);
  });

  test("errore HTTP 5xx: operazione pendente conservata", async ({ page }) => {
    await page.goto("/");
    await page.route("**/api/orders", async (route) => {
      if (route.request().method() === "POST") {
        await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ ok: false }) });
      } else {
        await route.continue();
      }
    });

    await fillAndSubmit(page);
    await expect(page.locator(".pn-submit-error")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.unroute("**/api/orders");
    // Retry riuscito.
    await page.getByRole("button", { name: /Invia Ordine Diretto/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
  });

  test("ordine salvato, risposta persa, retry con 429, retry successivo con stessa chiave", async ({ page }) => {
    await page.goto("/");
    const keys: string[] = [];
    let attempt = 0;
    await page.route("**/api/orders", async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }
      keys.push(route.request().headers()["idempotency-key"] ?? "");
      attempt += 1;
      if (attempt === 1) {
        // Il server salva l'ordine, ma la risposta si perde.
        await route.fetch();
        await route.abort("failed");
        return;
      }
      if (attempt === 2) {
        // Il retry riceve 429 con Retry-After.
        await route.fulfill({
          status: 429,
          headers: { "Retry-After": "5" },
          contentType: "application/json",
          body: JSON.stringify({ ok: false, error: "Troppe richieste. Riprova tra un minuto." }),
        });
        return;
      }
      await route.continue();
    });

    await fillAndSubmit(page);
    await expect(page.locator(".pn-submit-error")).toBeVisible();

    // Retry: 429 temporaneo, l'operazione resta pendente.
    await page.getByRole("button", { name: /Invia Ordine Diretto/ }).click();
    await expect(page.locator(".pn-submit-error")).toContainText(/Riprova tra 5 secondi/);
    await expect(page.locator(".pn-pending-banner")).toBeVisible();

    // Retry successivo: stessa chiave, il server restituisce il replay senza duplicare.
    await page.getByRole("button", { name: /Invia Ordine Diretto/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { name: /Ordine OP-\d+ inviato al banco!/ })).toBeVisible();

    expect(keys).toHaveLength(3);
    expect(keys[0].length).toBeGreaterThan(0);
    expect(new Set(keys).size).toBe(1);

    const ordersRes = await page.request.get("/api/orders");
    const data = (await ordersRes.json()) as { orders: unknown[] };
    expect(data.orders).toHaveLength(5);
  });

  test("429 ripetuti senza perdita dell'operazione: stessa chiave a ogni retry, poi successo", async ({ page }) => {
    await page.goto("/");
    const keys: string[] = [];
    let limited = true;
    let attempt = 0;
    await page.route("**/api/orders", async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }
      keys.push(route.request().headers()["idempotency-key"] ?? "");
      attempt += 1;
      if (limited) {
        // Primo 429 con Retry-After, secondo 429 senza header.
        const headers: Record<string, string> = {};
        if (attempt === 1) headers["Retry-After"] = "7";
        await route.fulfill({
          status: 429,
          headers,
          contentType: "application/json",
          body: JSON.stringify({ ok: false, error: "Troppe richieste. Riprova tra un minuto." }),
        });
        return;
      }
      await route.continue();
    });

    await fillAndSubmit(page);
    await expect(page.locator(".pn-submit-error")).toContainText(/Riprova tra 7 secondi/);
    await expect(page.locator(".pn-pending-banner")).toBeVisible();

    // Secondo 429 senza Retry-After: messaggio chiaro e retry manuale disponibile.
    await page.getByRole("button", { name: /Invia Ordine Diretto/ }).click();
    await expect(page.locator(".pn-submit-error")).toContainText(/Troppe richieste\. Riprova tra poco/);
    await expect(page.locator(".pn-pending-banner")).toBeVisible();
    await expect(page.getByRole("button", { name: /Riprova invio/ })).toBeVisible();

    limited = false;
    await page.getByRole("button", { name: /Invia Ordine Diretto/ }).click();
    await expect(page.getByRole("dialog")).toBeVisible();

    expect(keys).toHaveLength(3);
    expect(new Set(keys).size).toBe(1);
    const ordersRes = await page.request.get("/api/orders");
    const data = (await ordersRes.json()) as { orders: unknown[] };
    expect(data.orders).toHaveLength(5);
  });

  test("errore 4xx definitivo: operazione chiusa e nuova chiave al tentativo successivo", async ({ page }) => {
    await page.goto("/");
    const keys: string[] = [];
    let reject = true;
    await page.route("**/api/orders", async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }
      keys.push(route.request().headers()["idempotency-key"] ?? "");
      if (reject) {
        await route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({ ok: false, error: "Ordine già presente in lavagna." }),
        });
        return;
      }
      await route.continue();
    });

    await fillAndSubmit(page);
    await expect(page.locator(".pn-submit-error")).toContainText("Ordine già presente in lavagna.");
    // Esito definitivo: nessuna operazione pendente, anche dopo refresh.
    await expect(page.locator(".pn-pending-banner")).toHaveCount(0);
    await page.reload();
    await expect(page.locator(".pn-pending-banner")).toHaveCount(0);

    reject = false;
    await fillAndSubmit(page);
    await expect(page.getByRole("dialog")).toBeVisible();

    expect(keys).toHaveLength(2);
    expect(keys[0]).not.toBe(keys[1]);
    const ordersRes = await page.request.get("/api/orders");
    const data = (await ordersRes.json()) as { orders: unknown[] };
    expect(data.orders).toHaveLength(5);
  });

  test("refresh durante l'attesa del 429: operazione pendente ripristinata e retry con stessa chiave", async ({ page }) => {
    await page.goto("/");
    const keys: string[] = [];
    let limited = true;
    await page.route("**/api/orders", async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }
      keys.push(route.request().headers()["idempotency-key"] ?? "");
      if (limited) {
        await route.fulfill({
          status: 429,
          headers: { "Retry-After": "10" },
          contentType: "application/json",
          body: JSON.stringify({ ok: false, error: "Troppe richieste. Riprova tra un minuto." }),
        });
        return;
      }
      await route.continue();
    });

    await fillAndSubmit(page);
    await expect(page.locator(".pn-submit-error")).toContainText(/Riprova tra 10 secondi/);

    limited = false;
    await page.reload();
    await expect(page.locator(".pn-pending-banner")).toBeVisible();

    await page.getByRole("button", { name: /Riprova invio/ }).click();
    await expect(page.getByText(/inviato al banco/i)).toBeVisible();

    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(1);
    const ordersRes = await page.request.get("/api/orders");
    const data = (await ordersRes.json()) as { orders: unknown[] };
    expect(data.orders).toHaveLength(5);
  });
});