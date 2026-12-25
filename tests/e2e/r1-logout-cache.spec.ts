import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import {
  LEGACY_STORAGE_ORDERS_KEY,
  STORAGE_ORDERS_KEY,
  STORAGE_SETTINGS_KEY,
} from "../../src/lib/orders";

// R1 — Logout fail-safe, cache locale e non-ripristino dei dati personali.

const OPERATOR_SESSION_KEY = "piennolo-operator-session-v1";
const PIN = "e2e-operator-pin";
const PERSONAL_KEYS = ["customerName", "phone", "address", "note", "cancelReason", "cancelledBy"];
const PERSONAL_VALUES = [
  "Marco Bianchi",
  "Giulia Rossi",
  "Luca Esposito",
  "Chiara Fontana",
  "333 214 8890",
  "Via Roma 22, Legnano",
];

let resetCounter = 0;
let pageIpCounter = 0;

async function resetDemo(request: APIRequestContext) {
  resetCounter += 1;
  const res = await request.post("/api/demo/reset", {
    headers: { "x-forwarded-for": `10.8.0.${(resetCounter % 200) + 1}` },
  });
  expect(res.ok()).toBeTruthy();
}

// Ogni test usa un IP distinto: il rate limit di login/reset è per IP.

async function loginToBoard(page: Page) {
  await page.goto("/");
  await page.getByRole("tab", { name: /Lavagna Live/ }).click();
  await page.getByLabel("PIN operatore").fill(PIN);
  await page.getByRole("button", { name: "Accedi", exact: true }).click();
  await expect(page.getByText(/Operatore:/)).toBeVisible();
  await expect(page.getByText("Marco Bianchi").first()).toBeVisible();
}

async function expectBoardStripped(page: Page) {
  await expect(page.getByLabel("PIN operatore")).toBeVisible();
  await expect(page.getByText("Dati cliente riservati").first()).toBeVisible();
  for (const value of PERSONAL_VALUES) {
    await expect(page.getByText(value)).toHaveCount(0);
  }
}

async function expectNoPersonalInBrowserStorage(page: Page) {
  const snapshot = await page.evaluate(() => {
    const local: Record<string, string> = {};
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key) local[key] = window.localStorage.getItem(key) ?? "";
    }
    const session: Record<string, string> = {};
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const key = window.sessionStorage.key(i);
      if (key) session[key] = window.sessionStorage.getItem(key) ?? "";
    }
    return { local, session };
  });
  const localText = JSON.stringify(snapshot.local);
  const sessionText = JSON.stringify(snapshot.session);
  for (const key of PERSONAL_KEYS) {
    expect(localText, `chiave personale in localStorage: ${key}`).not.toContain(`"${key}"`);
  }
  for (const value of PERSONAL_VALUES) {
    expect(localText, `valore personale in localStorage: ${value}`).not.toContain(value);
    expect(sessionText, `valore personale in sessionStorage: ${value}`).not.toContain(value);
  }
  expect(snapshot.session[OPERATOR_SESSION_KEY]).toBeUndefined();
}

test.describe("R1 — logout fail-safe e cache locale", () => {
  test.beforeEach(async ({ page, request }) => {
    pageIpCounter += 1;
    await page.setExtraHTTPHeaders({
      "x-forwarded-for": `10.9.0.${(pageIpCounter % 200) + 1}`,
    });
    await resetDemo(request);
  });

  test("logout con rete disponibile: dati personali rimossi subito e non ricompaiono", async ({ page }) => {
    await loginToBoard(page);
    await page.getByRole("button", { name: "Esci", exact: true }).click();
    await expectBoardStripped(page);
    await expectNoPersonalInBrowserStorage(page);

    await page.reload();
    await page.getByRole("tab", { name: /Lavagna Live/ }).click();
    for (const value of PERSONAL_VALUES) {
      await expect(page.getByText(value)).toHaveCount(0);
    }
  });

  test("logout con errore di rete: fail-safe e nessun ripristino dalla cache", async ({ page }) => {
    await loginToBoard(page);

    await page.route("**/api/operator/session", (route) =>
      route.request().method() === "DELETE" ? route.abort("failed") : route.continue(),
    );
    await page.route("**/api/orders", (route) =>
      route.request().method() === "GET" ? route.abort("failed") : route.continue(),
    );

    await page.getByRole("button", { name: "Esci", exact: true }).click();
    await expectBoardStripped(page);
    await expectNoPersonalInBrowserStorage(page);

    await page.unroute("**/api/orders");
    await page.reload();
    await page.getByRole("tab", { name: /Lavagna Live/ }).click();
    for (const value of PERSONAL_VALUES) {
      await expect(page.getByText(value)).toHaveCount(0);
    }
  });

  test("logout con risposta HTTP non valida: stato già pulito e token revocato", async ({ page }) => {
    await loginToBoard(page);
    const token = await page.evaluate((key) => {
      const raw = window.sessionStorage.getItem(key);
      return raw ? ((JSON.parse(raw) as { token?: string }).token ?? null) : null;
    }, OPERATOR_SESSION_KEY);
    expect(typeof token).toBe("string");

    await page.route("**/api/orders", (route) =>
      route.request().method() === "GET"
        ? route.fulfill({ status: 200, contentType: "application/json", body: "not-json" })
        : route.continue(),
    );

    await page.getByRole("button", { name: "Esci", exact: true }).click();
    await expectBoardStripped(page);
    await expectNoPersonalInBrowserStorage(page);

    // Il token revocato non permette di recuperare i dati personali dal server.
    const res = await page.request.get("/api/orders", {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status()).toBe(200);
    const body = await res.text();
    expect(body).not.toContain('"customerName"');
    expect(body).not.toContain("Marco Bianchi");
  });

  test("polling tardivo: risposta completa partita prima del logout non ripristina dati personali", async ({
    page,
  }) => {
    await loginToBoard(page);

    let releasePoll = () => {};
    const pollReleased = new Promise<void>((resolve) => {
      releasePoll = resolve;
    });
    let notifyStarted = () => {};
    const pollStarted = new Promise<void>((resolve) => {
      notifyStarted = resolve;
    });
    let delayPoll = false;
    await page.route("**/api/orders", async (route) => {
      if (route.request().method() === "GET" && delayPoll) {
        delayPoll = false;
        notifyStarted();
        await pollReleased;
      }
      await route.continue();
    });

    // Il prossimo polling resta in volo con il token operatore ancora presente.
    delayPoll = true;
    await pollStarted;

    // Logout mentre la richiesta di polling è sospesa; poi arriva la risposta completa.
    await page.getByRole("button", { name: "Esci", exact: true }).click();
    await expectBoardStripped(page);
    releasePoll();
    await page.waitForTimeout(600);

    await expectBoardStripped(page);
    await expectNoPersonalInBrowserStorage(page);
    for (const value of PERSONAL_VALUES) {
      await expect(page.getByText(value)).toHaveCount(0);
    }
  });

  test("primo avvio con cache completa della versione precedente: nessun dato personale mostrato", async ({
    page,
  }) => {
    const legacyOrder = {
      id: "legacy-cache-1",
      code: "OP-9000",
      customerName: "Cliente Cache Segreto",
      phone: "399 111 2222",
      address: "Via Segreta 99, Legnano",
      note: "Nota privata",
      slot: "19:30 – 20:15",
      items: [{ itemId: "classiche-margherita", name: "Margherita", price: 6.5, qty: 2 }],
      subtotal: 13,
      deliveryFee: 2,
      total: 15,
      status: "confirmed",
      createdAt: Date.now(),
      updatedAt: Date.now(),
      etaAt: Date.now() + 600000,
      source: "direct",
    };

    // API non disponibile: il boot deve usare solo la cache ripulita/nuova.
    await page.route("**/api/orders", (route) =>
      route.request().method() === "GET" ? route.abort("failed") : route.continue(),
    );

    // Carico l'origine, poi scrivo la cache della versione precedente e ricarico
    // (simula il primo avvio dopo l'aggiornamento con dati completi già salvati).
    await page.goto("/");
    await page.evaluate(
      ({ legacyKey, settingsKey, legacyValue, settingsValue }: Record<string, string>) => {
        window.localStorage.setItem(legacyKey, legacyValue);
        window.localStorage.setItem(settingsKey, settingsValue);
      },
      {
        legacyKey: LEGACY_STORAGE_ORDERS_KEY,
        settingsKey: STORAGE_SETTINGS_KEY,
        legacyValue: JSON.stringify([legacyOrder]),
        settingsValue: JSON.stringify({ pizzeriaName: "Pizzeria Locale", brandColor: "#2F6B4F" }),
      },
    );
    await page.reload();
    const bodyText = await page.locator("body").innerText();
    expect(bodyText).not.toContain("Cliente Cache Segreto");
    expect(bodyText).not.toContain("399 111 2222");
    expect(bodyText).not.toContain("Via Segreta 99");
    expect(bodyText).not.toContain("Nota privata");

    await page.getByRole("tab", { name: /Lavagna Live/ }).click();
    await expect(page.getByText("OP-1038").first()).toBeVisible();
    await expect(page.getByText("Cliente Cache Segreto")).toHaveCount(0);
    await expect(page.getByText("399 111 2222")).toHaveCount(0);
    await expect(page.getByText("Via Segreta 99, Legnano")).toHaveCount(0);

    const storage = await page.evaluate(
      ({ legacyKey, cacheKey }: Record<string, string>) => ({
        legacy: window.localStorage.getItem(legacyKey),
        cache: window.localStorage.getItem(cacheKey),
        settings: window.localStorage.getItem("piennolo-settings-v1"),
      }),
      { legacyKey: LEGACY_STORAGE_ORDERS_KEY, cacheKey: STORAGE_ORDERS_KEY },
    );
    expect(storage.legacy).toBeNull();
    // I dati non personali necessari al funzionamento non vengono cancellati.
    expect(storage.settings).not.toBeNull();
    expect(storage.settings ?? "").toContain("pizzeriaName");
    expect(storage.cache ?? "").not.toContain("Cliente Cache Segreto");
    expect(storage.cache ?? "").not.toContain("customerName");
    expect(storage.cache ?? "").not.toContain("399 111 2222");
  });

  test("dopo il logout i dati personali non sono ripristinabili da storage, cache o server", async ({ page }) => {
    await loginToBoard(page);
    const token = await page.evaluate((key) => {
      const raw = window.sessionStorage.getItem(key);
      return raw ? ((JSON.parse(raw) as { token?: string }).token ?? null) : null;
    }, OPERATOR_SESSION_KEY);
    expect(typeof token).toBe("string");

    await page.getByRole("button", { name: "Esci", exact: true }).click();
    await expectBoardStripped(page);
    await expectNoPersonalInBrowserStorage(page);

    // Server: il vecchio token è revocato e restituisce solo la proiezione pubblica.
    const res = await page.request.get("/api/orders", {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status()).toBe(200);
    const text = await res.text();
    expect(text).not.toContain('"customerName"');
    expect(text).not.toContain("Marco Bianchi");

    // Client: ricarica e controllo di tutte le cache del browser.
    await page.reload();
    await page.getByRole("tab", { name: /Lavagna Live/ }).click();
    for (const value of PERSONAL_VALUES) {
      await expect(page.getByText(value)).toHaveCount(0);
    }
    const cache = await page.evaluate(
      ({ legacyKey, cacheKey }: Record<string, string>) => ({
        legacy: window.localStorage.getItem(legacyKey),
        cache: window.localStorage.getItem(cacheKey),
      }),
      { legacyKey: LEGACY_STORAGE_ORDERS_KEY, cacheKey: STORAGE_ORDERS_KEY },
    );
    expect(cache.legacy).toBeNull();
    expect(cache.cache ?? "").not.toContain("customerName");
    expect(cache.cache ?? "").not.toContain("Marco Bianchi");
  });

  test("nessuna regressione nel login operatore: dati completi, transizioni e nuovo login", async ({ page }) => {
    await loginToBoard(page);
    await expect(page.getByText("333 214 8890").first()).toBeVisible();

    const preparingCard = page.getByRole("article").filter({ hasText: "OP-1040" });
    await preparingCard.getByRole("button", { name: /Sforna/ }).click();
    await expect(preparingCard.getByText("🍕 Pronto")).toBeVisible();

    await page.getByRole("button", { name: "Esci", exact: true }).click();
    await expectBoardStripped(page);

    await page.getByLabel("PIN operatore").fill(PIN);
    await page.getByRole("button", { name: "Accedi", exact: true }).click();
    await expect(page.getByText(/Operatore:/)).toBeVisible();
    await expect(page.getByText("Marco Bianchi").first()).toBeVisible();
  });
});
