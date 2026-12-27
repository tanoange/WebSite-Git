import { beforeEach, describe, expect, it } from "vitest";
import type { NextRequest } from "next/server";
import { DELETE, GET, PATCH, POST } from "@/app/api/orders/route";
import { POST as DEMO_RESET } from "@/app/api/demo/reset/route";
import { DELETE as OPERATOR_LOGOUT, POST as OPERATOR_LOGIN } from "@/app/api/operator/session/route";
import { resetMemoryStore } from "@/lib/store";

const BASE = "http://127.0.0.1/api/orders";

function req(
  url: string,
  method: string,
  body?: unknown,
  headers: Record<string, string> = {},
): NextRequest {
  return new Request(url, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  }) as unknown as NextRequest;
}

const orderBody = {
  customerName: "Anna Verdi",
  phone: "333 123 4567",
  address: "Via Roma 1, Legnano",
  slot: "19:30 – 20:15",
  items: [{ itemId: "classiche-margherita", qty: 2 }],
};

async function createOrder(extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
  const res = await POST(req(BASE, "POST", { ...orderBody, ...extra }, { "x-forwarded-for": "10.0.0.1", ...headers }));
  return { res, data: (await res.json()) as { ok: boolean; order?: { id: string; status: string }; orders?: { id: string }[]; error?: string } };
}

async function patch(body: Record<string, unknown>, headers: Record<string, string> = {}) {
  const res = await PATCH(req(BASE, "PATCH", body, headers));
  return { res, data: (await res.json()) as Record<string, unknown> };
}

async function loginOperator(): Promise<{ Authorization: string }> {
  const res = await OPERATOR_LOGIN(req("http://127.0.0.1/api/operator/session", "POST", { pin: "test-pin-1234" }));
  expect(res.status).toBe(200);
  const data = (await res.json()) as { token: string };
  return { Authorization: `Bearer ${data.token}` };
}

async function toDelivering(id: string) {
  expect((await patch({ id, action: "bake" })).res.status).toBe(200);
  expect((await patch({ id, action: "ready" })).res.status).toBe(200);
  expect((await patch({ id, action: "dispatch" })).res.status).toBe(200);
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
  delete process.env.DISABLE_DEMO_RESET;
  process.env.ADMIN_RESET_SECRET = "test-admin-secret";
  process.env.OPERATOR_PIN = "test-pin-1234";
  process.env.OPERATOR_SESSION_SECRET = "test-session-secret";
  process.env.OPERATOR_ID = "operatore-test";
});

describe("POST /api/orders — validazione, rate limit, idempotenza", () => {
  it("rifiuta input non valido con 400", async () => {
    const res = await POST(
      req(BASE, "POST", { ...orderBody, customerName: "" }, { "x-forwarded-for": "10.0.0.2" }),
    );
    expect(res.status).toBe(400);
  });

  it("rifiuta ordine sotto il minimo di 10 €", async () => {
    const { res, data } = await createOrder({
      items: [{ itemId: "classiche-margherita", qty: 1 }],
    });
    expect(res.status).toBe(400);
    expect(data.ok).toBe(false);
  });

  it("rifiuta data di prenotazione passata", async () => {
    const past = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const { res } = await createOrder({ scheduledDate: past });
    expect(res.status).toBe(400);
  });

  it("crea un ordine di oggi in confirmed (201) e uno futuro in scheduled", async () => {
    const first = await createOrder();
    expect(first.res.status).toBe(201);
    expect(first.data.order?.status).toBe("confirmed");

    const future = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const second = await createOrder({ scheduledDate: future });
    expect(second.res.status).toBe(201);
    expect(second.data.order?.status).toBe("scheduled");
  });

  it("S3: rate limit per IP dopo 10 richieste nella finestra", async () => {
    for (let i = 0; i < 10; i += 1) {
      const { res } = await createOrder({}, { "x-forwarded-for": "10.0.0.50" });
      expect(res.status).toBe(201);
    }
    const eleventh = await createOrder({}, { "x-forwarded-for": "10.0.0.50" });
    expect(eleventh.res.status).toBe(429);
  });

  it("S3: chiave di idempotenza evita ordini duplicati", async () => {
    const first = await createOrder({}, { "Idempotency-Key": "idem-key-001" });
    expect(first.res.status).toBe(201);
    const second = await createOrder({}, { "Idempotency-Key": "idem-key-001" });
    expect(second.res.status).toBe(200);
    expect((second.data as { replay?: boolean }).replay).toBe(true);
    expect(second.data.order?.id).toBe(first.data.order?.id);
    expect(second.data.orders?.filter((o) => o.id === first.data.order?.id)).toHaveLength(1);
  });
});

describe("PATCH /api/orders — macchina a stati (S1)", () => {
  it("rifiuta ordine inesistente con 404", async () => {
    const { res } = await patch({ id: "non-esiste", action: "bake" });
    expect(res.status).toBe(404);
  });

  it("rifiuta azione non valida con 400", async () => {
    const { data } = await createOrder();
    const id = data.order!.id;
    expect((await patch({ id, action: "vola" })).res.status).toBe(400);
    expect((await patch({ id })).res.status).toBe(400);
  });

  it("PATCH con campo status arbitrario risponde 409", async () => {
    const { data } = await createOrder();
    const id = data.order!.id;
    expect((await patch({ id, status: "delivered" })).res.status).toBe(409);
    expect((await patch({ id, status: "preparing" })).res.status).toBe(409);
  });

  it("esegue il flusso completo confirmed -> preparing -> ready -> delivering -> delivered", async () => {
    const { data } = await createOrder();
    const id = data.order!.id;

    const bake = await patch({ id, action: "bake" });
    expect(bake.res.status).toBe(200);
    expect(bake.data.order && (bake.data.order as { status: string }).status).toBe("preparing");

    const ready = await patch({ id, action: "ready" });
    expect((ready.data.order as { status: string }).status).toBe("ready");

    const dispatch = await patch({ id, action: "dispatch" });
    const dispatched = dispatch.data.order as { status: string; etaAt: number };
    expect(dispatched.status).toBe("delivering");
    const etaAt = dispatched.etaAt;

    const deliver = await patch({ id, action: "deliver" });
    const delivered = deliver.data.order as {
      status: string;
      etaAt: number;
      deliveredAt?: number;
    };
    expect(deliver.res.status).toBe(200);
    expect(delivered.status).toBe("delivered");
    expect(delivered.etaAt).toBe(etaAt);
    expect(typeof delivered.deliveredAt).toBe("number");
  });

  it("blocca salti di stato e ritorni indietro con 409", async () => {
    const { data } = await createOrder();
    const id = data.order!.id;
    expect((await patch({ id, action: "ready" })).res.status).toBe(409);
    expect((await patch({ id, action: "dispatch" })).res.status).toBe(409);
    expect((await patch({ id, action: "deliver" })).res.status).toBe(409);
    await patch({ id, action: "bake" });
    expect((await patch({ id, action: "bake" })).res.status).toBe(409);
    expect((await patch({ id, action: "moveToToday" })).res.status).toBe(409);
    await patch({ id, action: "ready" });
    await patch({ id, action: "dispatch" });
    await patch({ id, action: "deliver" });
    expect((await patch({ id, action: "bake" })).res.status).toBe(409);
    expect((await patch({ id, action: "cancel" }, await loginOperator())).res.status).toBe(409);
  });

  it("reschedule accetta solo date future, altrimenti 400; moveToToday porta in confirmed", async () => {
    const future = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const future2 = new Date(Date.now() + 6 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());
    const { data } = await createOrder({ scheduledDate: future });
    const id = data.order!.id;

    expect((await patch({ id, action: "reschedule", scheduledDate: today })).res.status).toBe(400);
    expect((await patch({ id, action: "reschedule", scheduledDate: "2020-01-01" })).res.status).toBe(400);

    const moved = await patch({ id, action: "reschedule", scheduledDate: future2 });
    expect(moved.res.status).toBe(200);
    expect((moved.data.order as { status: string; scheduledDate?: string })).toMatchObject({
      status: "scheduled",
      scheduledDate: future2,
    });

    const toToday = await patch({ id, action: "moveToToday" });
    expect(toToday.res.status).toBe(200);
    expect((toToday.data.order as { status: string; scheduledDate?: string })).toMatchObject({
      status: "confirmed",
      scheduledDate: today,
    });
  });

  it("cancellazione tracciata con tutti i campi; non riattivabile", async () => {
    const { data } = await createOrder();
    const id = data.order!.id;
    const auth = await loginOperator();
    const cancel = await patch({ id, action: "cancel" }, auth);
    expect(cancel.res.status).toBe(200);
    // Con sessione operatore la risposta è completa e contiene l'audit verificato.
    const authenticatedOrder = cancel.data.order as Record<string, unknown>;
    expect(authenticatedOrder.status).toBe("cancelled");
    expect(authenticatedOrder.cancelledBy).toBe("operatore-test");
    expect(typeof authenticatedOrder.cancelledAt).toBe("number");
    expect(authenticatedOrder.cancelledFrom).toBe("confirmed");
    // La proiezione pubblica resta priva dei campi di audit (R1).
    const publicRes = await GET(new Request(BASE) as unknown as NextRequest);
    const publicOrders = ((await publicRes.json()) as { orders: Record<string, unknown>[] }).orders;
    const publicOrder = publicOrders.find((order) => order.id === id)!;
    expect(publicOrder).not.toHaveProperty("cancelledAt");
    expect(publicOrder).not.toHaveProperty("cancelledFrom");
    expect(publicOrder).not.toHaveProperty("cancelReason");
    expect(publicOrder).not.toHaveProperty("cancelledBy");
    // I campi tracciati restano persistiti e visibili solo con credenziale autorizzata.
    const fullRes = await GET(
      new Request(BASE, { headers: { Authorization: "Bearer test-admin-secret" } }) as unknown as NextRequest,
    );
    const full = (await fullRes.json()) as {
      orders: {
        id: string;
        cancelledAt?: number;
        cancelledFrom?: string;
        cancelReason?: string;
        cancelledBy?: string;
      }[];
    };
    const stored = full.orders.find((o) => o.id === id)!;
    expect(typeof stored.cancelledAt).toBe("number");
    expect(stored.cancelledFrom).toBe("confirmed");
    expect(stored.cancelReason).toBe("");
    expect(stored.cancelledBy).toBe("operatore-test");
    expect((await patch({ id, action: "bake" })).res.status).toBe(409);
  });
});

describe("C5 — cancellazione da IN CONSEGNA con autorizzazione server", () => {
  it("senza token → 401; token non valido → 403", async () => {
    const { data } = await createOrder();
    const id = data.order!.id;
    await toDelivering(id);
    expect((await patch({ id, action: "cancel", cancelReason: "Cliente assente" })).res.status).toBe(401);
    expect(
      (await patch({ id, action: "cancel", cancelReason: "Cliente assente" }, { Authorization: "Bearer fake.token" }))
        .res.status,
    ).toBe(403);
  });

  it("login operatore, motivo obbligatorio, cancelledBy dall'identità, revoca", async () => {
    const { data } = await createOrder();
    const id = data.order!.id;
    await toDelivering(id);

    const badLogin = await OPERATOR_LOGIN(req("http://127.0.0.1/api/operator/session", "POST", { pin: "sbagliato" }));
    expect(badLogin.status).toBe(401);

    const login = await OPERATOR_LOGIN(req("http://127.0.0.1/api/operator/session", "POST", { pin: "test-pin-1234" }));
    expect(login.status).toBe(200);
    const { token } = (await login.json()) as { token: string; operatorId: string };
    const auth = { Authorization: `Bearer ${token}` };

    const noReason = await patch({ id, action: "cancel", cancelReason: "" }, auth);
    expect(noReason.res.status).toBe(400);

    const ok = await patch({ id, action: "cancel", cancelReason: "Cliente irreperibile" }, auth);
    expect(ok.res.status).toBe(200);
    const cancelled = ok.data.order as {
      status: string;
      cancelledFrom: string;
      cancelledBy: string;
      cancelReason: string;
      cancelledAt: number;
    };
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.cancelledFrom).toBe("delivering");
    expect(cancelled.cancelledBy).toBe("operatore-test");
    expect(cancelled.cancelReason).toBe("Cliente irreperibile");
    expect(typeof cancelled.cancelledAt).toBe("number");

    // Il client non può attribuirsi identità né autorizzazione con campi nel body.
    const { data: data2 } = await createOrder();
    const id2 = data2.order!.id;
    await toDelivering(id2);
    const spoof = await patch({
      id: id2,
      action: "cancel",
      cancelReason: "tentativo",
      cancelledBy: "admin",
      cancelAuthorized: true,
    });
    expect(spoof.res.status).toBe(401);

    // Revoca del token: non più utilizzabile.
    const logout = await OPERATOR_LOGOUT(
      new Request("http://127.0.0.1/api/operator/session", { method: "DELETE", headers: auth }) as unknown as NextRequest,
    );
    expect(logout.status).toBe(200);
    const revoked = await patch({ id: id2, action: "cancel", cancelReason: "dopo revoca" }, auth);
    expect(revoked.res.status).toBe(403);
  });
});

describe("Cache-Control no-store sulle risposte con dati personali", () => {
  it("GET pubblico: nessun dato personale e nessun no-store", async () => {
    const res = await GET(new Request(BASE) as unknown as NextRequest);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBeNull();
    const body = (await res.json()) as { orders: Record<string, unknown>[] };
    expect(body.orders.length).toBeGreaterThan(0);
    expect(body.orders.every((o) => !("customerName" in o) && !("phone" in o) && !("address" in o))).toBe(true);
  });

  it("GET con credenziale admin: dati completi e Cache-Control no-store", async () => {
    const created = await createOrder();
    const res = await GET(
      new Request(BASE, { headers: { "x-admin-token": "test-admin-secret" } }) as unknown as NextRequest,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as { orders: { id: string; customerName?: string }[] };
    const mine = body.orders.find((o) => o.id === created.data.order!.id);
    expect(mine?.customerName).toBe("Anna Verdi");
  });

  it("GET con sessione operatore: Cache-Control no-store", async () => {
    const auth = await loginOperator();
    const res = await GET(new Request(BASE, { headers: auth }) as unknown as NextRequest);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("POST, replay e PATCH con credenziale: Cache-Control no-store", async () => {
    const auth = await loginOperator();
    const created = await createOrder({}, { "Idempotency-Key": "cache-no-store-1", "x-admin-token": "test-admin-secret" });
    expect(created.res.status).toBe(201);
    expect(created.res.headers.get("cache-control")).toBe("no-store");

    const replay = await createOrder({}, { "Idempotency-Key": "cache-no-store-1", "x-admin-token": "test-admin-secret" });
    expect(replay.res.status).toBe(200);
    expect(replay.res.headers.get("cache-control")).toBe("no-store");

    const updated = await patch({ id: created.data.order!.id, action: "bake" }, auth);
    expect(updated.res.status).toBe(200);
    expect(updated.res.headers.get("cache-control")).toBe("no-store");
  });
});

describe("DELETE /api/orders (S2) e reset demo", () => {
  it("richiede credenziale admin valida", async () => {
    const noAuth = await DELETE(new Request(BASE, { method: "DELETE" }) as unknown as NextRequest);
    expect(noAuth.status).toBe(401);
    const wrong = await DELETE(
      new Request(BASE, { method: "DELETE", headers: { "x-admin-token": "sbagliato" } }) as unknown as NextRequest,
    );
    expect(wrong.status).toBe(403);
    const ok = await DELETE(
      new Request(BASE, {
        method: "DELETE",
        headers: { "x-admin-token": "test-admin-secret" },
      }) as unknown as NextRequest,
    );
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store");
    const body = (await ok.json()) as { orders: unknown[] };
    expect(body.orders).toHaveLength(4);

    const get = await GET(new Request(BASE) as unknown as NextRequest);
    expect(get.status).toBe(200);
  });

  it("endpoint demo separato: attivo in prova e disattivabile", async () => {
    const allowed = await DEMO_RESET(req("http://127.0.0.1/api/demo/reset", "POST", undefined, { Origin: "http://127.0.0.1", "x-forwarded-for": "10.0.0.7" }));
    expect(allowed.status).toBe(200);
    const body = (await allowed.json()) as { orders: unknown[] };
    expect(body.orders).toHaveLength(4);

    process.env.DISABLE_DEMO_RESET = "1";
    const blocked = await DEMO_RESET(req("http://127.0.0.1/api/demo/reset", "POST", undefined, { "x-forwarded-for": "10.0.0.9" }));
    expect(blocked.status).toBe(403);
  });
});
