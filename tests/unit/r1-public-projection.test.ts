import { beforeEach, describe, expect, it } from "vitest";
import type { NextRequest } from "next/server";
import { DELETE, GET, PATCH, POST } from "@/app/api/orders/route";
import { DELETE as OPERATOR_LOGOUT, POST as OPERATOR_LOGIN } from "@/app/api/operator/session/route";
import { POST as DEMO_RESET } from "@/app/api/demo/reset/route";
import { PUBLIC_ORDER_KEYS } from "@/lib/orders";
import { kvIncrWindow, readOrdersState, resetMemoryStore } from "@/lib/store";

// R1 — Minimizzazione dei dati personali nelle risposte pubbliche di /api/orders.

const BASE = "http://127.0.0.1/api/orders";
const OPERATOR_URL = "http://127.0.0.1/api/operator/session";
const ADMIN_SECRET = "test-admin-secret";

const PERSONAL_KEYS = [
  "customerName",
  "phone",
  "address",
  "note",
  "cancelReason",
  "cancelledBy",
];

// Valori del nuovo ordine e valori demo: nessuno deve comparire nelle risposte pubbliche.
const PERSONAL_VALUES = [
  "Anna Verdi",
  "333 123 4567",
  "Via Roma 1, Legnano",
  "Citofono Rossi",
  "Cliente irreperibile",
  "Marco Bianchi",
  "Giulia Rossi",
  "Luca Esposito",
  "Chiara Fontana",
  "333 214 8890",
  "Via Roma 22, Legnano",
];

const orderBody = {
  customerName: "Anna Verdi",
  phone: "333 123 4567",
  address: "Via Roma 1, Legnano",
  note: "Citofono Rossi",
  slot: "19:30 – 20:15",
  items: [{ itemId: "classiche-margherita", qty: 2 }],
};

let ipCounter = 0;
function nextIp(): string {
  ipCounter += 1;
  return `10.40.${Math.floor(ipCounter / 200)}.${(ipCounter % 200) + 1}`;
}

function req(
  url: string,
  method: string,
  body?: unknown,
  headers: Record<string, string> = {},
): NextRequest {
  return new Request(url, {
    method,
    headers: { "Content-Type": "application/json", "x-forwarded-for": nextIp(), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  }) as unknown as NextRequest;
}

function collectKeys(value: unknown, acc: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const entry of value) collectKeys(entry, acc);
  } else if (value && typeof value === "object") {
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      acc.push(key);
      collectKeys(entry, acc);
    }
  }
  return acc;
}

function expectNoPersonalData(value: unknown): void {
  const text = JSON.stringify(value);
  const keys = collectKeys(value);
  for (const key of PERSONAL_KEYS) {
    expect(keys, `chiave personale esposta: ${key}`).not.toContain(key);
  }
  for (const personal of PERSONAL_VALUES) {
    expect(text, `valore personale esposto: ${personal}`).not.toContain(personal);
  }
}

async function createOrder(headers: Record<string, string> = {}) {
  const res = await POST(req(BASE, "POST", orderBody, headers));
  const data = (await res.json()) as {
    ok: boolean;
    order?: Record<string, unknown> & { id: string };
    orders?: Record<string, unknown>[];
    replay?: boolean;
  };
  return { res, data };
}

async function patch(body: Record<string, unknown>, headers: Record<string, string> = {}) {
  const res = await PATCH(req(BASE, "PATCH", body, headers));
  const data = (await res.json()) as {
    ok?: boolean;
    order?: Record<string, unknown>;
    orders?: Record<string, unknown>[];
  };
  return { res, data };
}

async function login(): Promise<string> {
  const res = await OPERATOR_LOGIN(req(OPERATOR_URL, "POST", { pin: "test-pin-1234" }));
  expect(res.status).toBe(200);
  const data = (await res.json()) as { token: string };
  return data.token;
}

async function getOrders(headers: Record<string, string> = {}) {
  const res = await GET(new Request(BASE, { headers }) as unknown as NextRequest);
  expect(res.status).toBe(200);
  const data = (await res.json()) as { orders: Record<string, unknown>[] };
  return data.orders;
}

beforeEach(() => {
  resetMemoryStore();
  process.env.ORDERS_STORAGE = "memory";
  delete process.env.KV_REST_API_URL;
  delete process.env.KV_REST_API_TOKEN;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  delete process.env.VERCEL;
  delete process.env.VERCEL_ENV;
  process.env.ADMIN_RESET_SECRET = ADMIN_SECRET;
  process.env.OPERATOR_PIN = "test-pin-1234";
  process.env.OPERATOR_SESSION_SECRET = "test-session-secret";
  process.env.OPERATOR_ID = "operatore-test";
});

describe("R1 — GET /api/orders pubblico", () => {
  it("non espone dati personali né campi di audit, a nessun livello di annidamento", async () => {
    await createOrder();
    const list = await getOrders();
    expect(list.length).toBeGreaterThan(0);
    expectNoPersonalData(list);
    expect(collectKeys(list)).not.toContain("cancelledAt");
    expect(collectKeys(list)).not.toContain("cancelledFrom");
  });

  it("restituisce solo le chiavi dell'allowlist pubblica, con i campi necessari al client", async () => {
    const created = await createOrder();
    const list = await getOrders();
    const allowed = new Set<string>(PUBLIC_ORDER_KEYS);
    for (const order of list) {
      for (const key of Object.keys(order)) {
        expect(allowed.has(key), `chiave non in allowlist: ${key}`).toBe(true);
      }
      // Le righe prodotto usano solo l'allowlist dei campi prodotto.
      for (const line of order.items as Record<string, unknown>[]) {
        expect(Object.keys(line).sort()).toEqual(["itemId", "name", "price", "qty"]);
      }
    }
    const mine = list.find((order) => order.id === created.data.order!.id)!;
    expect(mine.status).toBe("confirmed");
    expect(mine.code).toBe(created.data.order!.code);
    expect(typeof mine.total).toBe("number");
    expect(typeof mine.etaAt).toBe("number");
    expect(Array.isArray(mine.items)).toBe(true);
  });

  it("con token operatore valido restituisce i dati completi", async () => {
    const created = await createOrder();
    const token = await login();
    const list = await getOrders({ Authorization: `Bearer ${token}` });
    const mine = list.find((order) => order.id === created.data.order!.id)!;
    expect(mine.customerName).toBe("Anna Verdi");
    expect(mine.phone).toBe("333 123 4567");
    expect(mine.address).toBe("Via Roma 1, Legnano");
    expect(mine.note).toBe("Citofono Rossi");
  });

  it("con token admin valido restituisce i dati completi", async () => {
    await createOrder();
    const list = await getOrders({ Authorization: `Bearer ${ADMIN_SECRET}` });
    const demo = list.find((order) => order.code === "OP-1038")!;
    expect(demo.customerName).toBe("Marco Bianchi");
    expect(typeof demo.phone).toBe("string");
    expect(typeof demo.address).toBe("string");
  });

  it("token contraffatto o revocato: si torna alla proiezione pubblica", async () => {
    await createOrder();
    const fake = await getOrders({ Authorization: "Bearer fake.token" });
    expectNoPersonalData(fake);

    const token = await login();
    const logout = await OPERATOR_LOGOUT(
      new Request(OPERATOR_URL, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }) as unknown as NextRequest,
    );
    expect(logout.status).toBe(200);
    const revoked = await getOrders({ Authorization: `Bearer ${token}` });
    expectNoPersonalData(revoked);
  });
});

describe("R1 — POST /api/orders pubblico", () => {
  it("la risposta 201 non espone dati personali; i dati completi restano persistiti", async () => {
    const { res, data } = await createOrder();
    expect(res.status).toBe(201);
    expectNoPersonalData(data);
    expect(data.order).not.toHaveProperty("note");
    expect(data.order?.status).toBe("confirmed");

    // Persistenza interna: dati completi presenti nello store.
    const snapshot = await readOrdersState();
    const stored = snapshot.orders.find((order) => order.id === data.order!.id)!;
    expect(stored.customerName).toBe("Anna Verdi");
    expect(stored.phone).toBe("333 123 4567");
    expect(stored.address).toBe("Via Roma 1, Legnano");
    expect(stored.note).toBe("Citofono Rossi");

    // Accesso autorizzato: dati completi presenti nella risposta.
    const token = await login();
    const full = await getOrders({ Authorization: `Bearer ${token}` });
    const fullOrder = full.find((order) => order.id === data.order!.id)!;
    expect(fullOrder.customerName).toBe("Anna Verdi");
    expect(fullOrder.phone).toBe("333 123 4567");
    expect(fullOrder.address).toBe("Via Roma 1, Legnano");
  });

  it("replay idempotente 200: nessuna esposizione di dati personali", async () => {
    const key = `r1-replay-${Date.now()}`;
    const first = await createOrder({ "Idempotency-Key": key });
    const second = await createOrder({ "Idempotency-Key": key });
    expect(first.res.status).toBe(201);
    expect(second.res.status).toBe(200);
    expect(second.data.replay).toBe(true);
    expect(second.data.order?.id).toBe(first.data.order?.id);
    expectNoPersonalData(first.data);
    expectNoPersonalData(second.data);
  });
});

describe("R1 — PATCH /api/orders pubblico", () => {
  it("le transizioni pubbliche non espongono dati personali e restano corrette", async () => {
    const { data } = await createOrder();
    const id = data.order!.id;

    const bake = await patch({ id, action: "bake" });
    expect(bake.res.status).toBe(200);
    expect(bake.data.order?.status).toBe("preparing");
    expectNoPersonalData(bake.data);

    const ready = await patch({ id, action: "ready" });
    expect(ready.res.status).toBe(200);
    expect(ready.data.order?.status).toBe("ready");
    expectNoPersonalData(ready.data);

    const dispatch = await patch({ id, action: "dispatch" });
    expect(dispatch.res.status).toBe(200);
    expect(dispatch.data.order?.status).toBe("delivering");
    expectNoPersonalData(dispatch.data);
    const etaAt = dispatch.data.order?.etaAt as number;

    const deliver = await patch({ id, action: "deliver" });
    expect(deliver.res.status).toBe(200);
    expect(deliver.data.order?.status).toBe("delivered");
    expect(deliver.data.order?.etaAt).toBe(etaAt);
    expect(typeof deliver.data.order?.deliveredAt).toBe("number");
    expectNoPersonalData(deliver.data);

    // R4: la cancellazione C1-C4 senza sessione è rifiutata; nessun dato nella risposta.
    const second = await createOrder();
    const cancel = await patch({ id: second.data.order!.id, action: "cancel", cancelReason: "Cliente irreperibile" });
    expect(cancel.res.status).toBe(401);
    expectNoPersonalData(cancel.data);
  });

  it("PATCH con sessione operatore restituisce i dati completi della lavagna", async () => {
    const { data } = await createOrder();
    const id = data.order!.id;
    const token = await login();
    const auth = { Authorization: `Bearer ${token}` };
    expect((await patch({ id, action: "bake" }, auth)).res.status).toBe(200);
    const done = await patch({ id, action: "cancel", cancelReason: "Cliente ha chiamato" }, auth);
    expect(done.res.status).toBe(200);
    expect(done.data.order?.customerName).toBe("Anna Verdi");
    expect(done.data.order?.cancelledBy).toBe("operatore-test");
    expect(done.data.order?.cancelledFrom).toBe("preparing");
  });

  it("transizioni vietate restano 409 anche con proiezione pubblica", async () => {
    const { data } = await createOrder();
    const id = data.order!.id;
    const skip = await patch({ id, action: "dispatch" });
    expect(skip.res.status).toBe(409);
    expectNoPersonalData(skip.data);
    const arbitrary = await patch({ id, status: "delivered" });
    expect(arbitrary.res.status).toBe(409);
  });

  it("cancellazione C5 senza credenziale: 401, nessuna esposizione", async () => {
    const { data } = await createOrder();
    const id = data.order!.id;
    for (const action of ["bake", "ready", "dispatch"]) {
      expect((await patch({ id, action })).res.status).toBe(200);
    }
    const c5 = await patch({ id, action: "cancel", cancelReason: "Cliente irreperibile" });
    expect(c5.res.status).toBe(401);
    expectNoPersonalData(c5.data);
  });
});

describe("R1 — risposte di errore e altri endpoint pubblici", () => {
  it("nessun dato personale nelle risposte 400 / 404 / 409 / 429 / 401 / 403", async () => {
    // 400 input non valido (payload con dati personali).
    const bad = await POST(req(BASE, "POST", { ...orderBody, customerName: "" }));
    expect(bad.status).toBe(400);
    expectNoPersonalData(await bad.json());

    // 404 ordine inesistente.
    const notFound = await PATCH(req(BASE, "PATCH", { id: "non-esiste", action: "bake" }));
    expect(notFound.status).toBe(404);
    expectNoPersonalData(await notFound.json());

    // 409 chiave di idempotenza con payload diverso (payload con altri dati personali).
    const key = `r1-err-${Date.now()}`;
    const first = await createOrder({ "Idempotency-Key": key });
    expect(first.res.status).toBe(201);
    const conflict = await POST(
      req(
        BASE,
        "POST",
        { ...orderBody, customerName: "Mario Rossi", phone: "399 888 7777" },
        { "Idempotency-Key": key },
      ),
    );
    expect(conflict.status).toBe(409);
    expectNoPersonalData(await conflict.json());

    // 409 transizione vietata.
    const skip = await patch({ id: first.data.order!.id, action: "dispatch" });
    expect(skip.res.status).toBe(409);
    expectNoPersonalData(skip.data);

    // 401/403 C5 senza token e con token falso.
    const id = first.data.order!.id;
    for (const action of ["bake", "ready", "dispatch"]) {
      expect((await patch({ id, action })).res.status).toBe(200);
    }
    const c5NoAuth = await patch({ id, action: "cancel", cancelReason: "Cliente irreperibile" });
    expect(c5NoAuth.res.status).toBe(401);
    expectNoPersonalData(c5NoAuth.data);
    const c5Fake = await patch(
      { id, action: "cancel", cancelReason: "Cliente irreperibile" },
      { Authorization: "Bearer fake.token" },
    );
    expect(c5Fake.res.status).toBe(403);
    expectNoPersonalData(c5Fake.data);

    // 401/403 DELETE senza credenziale o con credenziale errata.
    const delNoAuth = await DELETE(new Request(BASE, { method: "DELETE" }) as unknown as NextRequest);
    expect(delNoAuth.status).toBe(401);
    expectNoPersonalData(await delNoAuth.json());
    const delWrong = await DELETE(
      new Request(BASE, { method: "DELETE", headers: { "x-admin-token": "sbagliato" } }) as unknown as NextRequest,
    );
    expect(delWrong.status).toBe(403);
    expectNoPersonalData(await delWrong.json());

    // 429 rate limit POST con chiave nuova.
    const ip = "10.41.0.9";
    for (let i = 0; i < 10; i += 1) await kvIncrWindow(`rl:orders:${ip}`, 60);
    const limited = await POST(
      req(BASE, "POST", orderBody, {
        "Idempotency-Key": `r1-rl-${Date.now()}`,
        "x-forwarded-for": ip,
      }),
    );
    expect(limited.status).toBe(429);
    expectNoPersonalData(await limited.json());
  });

  it("reset demo locale: risposta con sola proiezione pubblica", async () => {
    const res = await DEMO_RESET(
      req("http://127.0.0.1/api/demo/reset", "POST", undefined, { Origin: "http://127.0.0.1" }),
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as { orders: Record<string, unknown>[] };
    expect(data.orders).toHaveLength(4);
    expectNoPersonalData(data);
    const allowed = new Set<string>(PUBLIC_ORDER_KEYS);
    for (const order of data.orders) {
      for (const key of Object.keys(order)) {
        expect(allowed.has(key), `chiave non in allowlist: ${key}`).toBe(true);
      }
    }
  });
});

describe("R1 — DELETE /api/orders amministrativo autorizzato", () => {
  it("con credenziale admin continua a funzionare e restituisce la lavagna completa", async () => {
    const res = await DELETE(
      new Request(BASE, { method: "DELETE", headers: { "x-admin-token": ADMIN_SECRET } }) as unknown as NextRequest,
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as { orders: Record<string, unknown>[] };
    expect(data.orders).toHaveLength(4);
    const demo = data.orders.find((order) => order.code === "OP-1038")!;
    expect(demo.customerName).toBe("Marco Bianchi");
    expect(typeof demo.phone).toBe("string");
  });
});
