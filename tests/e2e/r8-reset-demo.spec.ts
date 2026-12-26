import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

let counter = 0;

const orderBody = {
  customerName: "Marco R8 Marker",
  phone: "333 123 4567",
  address: "Via Roma 1, Legnano",
  slot: "19:30 – 20:15",
  items: [{ itemId: "classiche-margherita", qty: 2 }],
};

async function resetDemo(request: APIRequestContext, ip: string) {
  const res = await request.post("/api/demo/reset", { headers: { "x-forwarded-for": ip } });
  expect(res.ok()).toBeTruthy();
}

async function createMarkerOrder(request: APIRequestContext, ip: string): Promise<string> {
  const res = await request.post("/api/orders", {
    headers: { "x-forwarded-for": ip },
    data: orderBody,
  });
  expect(res.status()).toBe(201);
  const body = (await res.json()) as { order: { code: string } };
  return body.order.code;
}

async function serverIds(request: APIRequestContext): Promise<string[]> {
  const res = await request.get("/api/orders");
  expect(res.ok()).toBeTruthy();
  const body = (await res.json()) as { orders: { id: string }[] };
  return body.orders.map((order) => order.id).sort();
}

function markerCard(page: Page, code: string) {
  return page.getByRole("article").filter({ hasText: code });
}

test.describe("R8 — Reset Demo: messaggi veritieri e fallback locale", () => {
  let ip = "";

  test.beforeEach(async ({ request, page }) => {
    counter += 1;
    ip = `10.11.0.${(counter % 200) + 1}`;
    await page.setExtraHTTPHeaders({ "x-forwarded-for": ip });
    await resetDemo(request, ip);
  });

  test("HTTP 403: messaggio esplicito, nessun reset server, polling ripristina gli ordini del server", async ({
    page,
    request,
  }) => {
    const code = await createMarkerOrder(request, ip);
    const before = await serverIds(request);
    expect(before).toHaveLength(5);

    let requestHeaders: Record<string, string> = {};
    await page.route("**/api/demo/reset", async (route) => {
      requestHeaders = route.request().headers();
      await route.fulfill({
        status: 403,
        contentType: "application/json",
        body: JSON.stringify({ ok: false, error: "Credenziale reset demo non valida." }),
      });
    });

    await page.goto("/");
    await page.getByRole("tab", { name: /Lavagna Live/ }).click();
    await expect(markerCard(page, code)).toHaveCount(1);

    await page.getByRole("button", { name: /Reset Demo/ }).click();

    // Messaggio vero: rifiuto HTTP e reset solo locale.
    const toast = page.getByText(/la lavagna condivisa non è stata resettata/);
    await expect(toast.first()).toBeVisible();
    await expect(page.getByText(/Reset demo non consentito dal server/).first()).toBeVisible();
    await expect(page.getByText(/HTTP 403/).first()).toBeVisible();
    await expect(page.getByText("Demo ripartita da zero")).toHaveCount(0);
    await expect(page.getByText(/Demo resettata sul server/)).toHaveCount(0);

    // Nessuna credenziale inviata dal browser.
    expect(requestHeaders["x-demo-reset-token"]).toBeUndefined();
    expect(requestHeaders["authorization"]).toBeUndefined();

    // Il server non è cambiato.
    expect(await serverIds(request)).toEqual(before);

    // Fallback locale applicato: la lavagna mostra gli ordini demo locali senza il marker.
    await page.getByRole("tab", { name: /Lavagna Live/ }).click();
    await expect(markerCard(page, code)).toHaveCount(0);

    // Documentato e verificato: il polling ogni 3 s riporta la lista del server.
    await expect(markerCard(page, code)).toHaveCount(1, { timeout: 12_000 });
    expect(await serverIds(request)).toEqual(before);
  });

  test("HTTP 500: messaggio esplicito, nessun reset server", async ({ page, request }) => {
    const code = await createMarkerOrder(request, ip);
    const before = await serverIds(request);

    await page.route("**/api/demo/reset", async (route) => {
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ ok: false, error: "Impossibile resettare la demo." }),
      });
    });

    await page.goto("/");
    await page.getByRole("button", { name: /Reset Demo/ }).click();

    await expect(page.getByText(/Il server non ha resettato la demo/).first()).toBeVisible();
    await expect(page.getByText(/HTTP 500/).first()).toBeVisible();
    await expect(page.getByText(/la lavagna condivisa non è stata resettata/).first()).toBeVisible();
    await expect(page.getByText("Demo ripartita da zero")).toHaveCount(0);
    await expect(page.getByText(/Demo resettata sul server/)).toHaveCount(0);

    expect(await serverIds(request)).toEqual(before);

    // Fallback locale: la lavagna mostra gli ordini demo locali, senza il marker.
    await page.getByRole("tab", { name: /Lavagna Live/ }).click();
    await expect(markerCard(page, code)).toHaveCount(0);
  });

  test("rete interrotta: server non raggiungibile, fallback locale e nessun vecchio toast", async ({
    page,
    request,
  }) => {
    const code = await createMarkerOrder(request, ip);
    const before = await serverIds(request);

    await page.route("**/api/demo/reset", async (route) => {
      await route.abort("failed");
    });
    // Anche il polling fallisce: la lavagna resta in modalità locale.
    await page.route("**/api/orders", async (route) => {
      if (route.request().method() === "GET") await route.abort("failed");
      else await route.continue();
    });

    await page.goto("/");
    // La home parte in locale perché GET /api/orders fallisce.
    await page.getByRole("tab", { name: /Lavagna Live/ }).click();
    await expect(page.getByRole("button", { name: /Reset Demo/ })).toBeVisible();

    await page.getByRole("button", { name: /Reset Demo/ }).click();

    await expect(page.getByText(/Server non raggiungibile/).first()).toBeVisible();
    await expect(page.getByText(/la lavagna condivisa non è stata resettata/).first()).toBeVisible();
    await expect(page.getByText("Demo ripartita da zero")).toHaveCount(0);
    await expect(page.getByText(/Demo resettata sul server/)).toHaveCount(0);

    // Fallback locale: 4 ordini demo, nessun marker.
    await page.getByRole("tab", { name: /Lavagna Live/ }).click();
    await expect(markerCard(page, code)).toHaveCount(0);

    // Il server non è stato toccato.
    expect(await serverIds(request)).toEqual(before);
  });

  test("reset server riuscito: messaggio esplicito e lista del server applicata", async ({
    page,
    request,
    baseURL,
  }) => {
    const code = await createMarkerOrder(request, ip);
    const before = await serverIds(request);
    expect(before).toHaveLength(5);

    // In sviluppo Next normalizza l'host della richiesta a `localhost`: il browser usa `localhost`
    // come origine, così l'Origin coincide con l'host della richiesta e il reset server risponde 200.
    const localBase = (baseURL ?? "http://127.0.0.1:3100").replace("127.0.0.1", "localhost");
    await page.goto(`${localBase}/`);
    await page.getByRole("tab", { name: /Lavagna Live/ }).click();
    await expect(markerCard(page, code)).toHaveCount(1);

    await page.getByRole("button", { name: /Reset Demo/ }).click();

    await expect(page.getByText(/Demo resettata sul server/).first()).toBeVisible();
    await expect(page.getByText("Demo ripartita da zero")).toHaveCount(0);
    await expect(page.getByText(/solo in questo browser/)).toHaveCount(0);

    // Il server è stato resettato: 4 ordini demo, marker rimosso.
    const after = await serverIds(request);
    expect(after).toHaveLength(4);
    expect(after).not.toContain(code);

    await page.getByRole("tab", { name: /Lavagna Live/ }).click();
    await expect(markerCard(page, code)).toHaveCount(0);
    await expect(page.getByRole("article").first()).toBeVisible();
  });
});
