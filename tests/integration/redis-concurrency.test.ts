import { existsSync, readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

// Carica solo le credenziali Redis del file locale (nessun valore viene stampato).
function loadLocalEnv(): void {
  const candidates = [".env.local", ".env"];
  for (const file of candidates) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, "utf8").split("\n")) {
      const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
      if (!match) continue;
      const [, key, rawValue] = match;
      if (process.env[key] === undefined) {
        process.env[key] = rawValue.replace(/^["']|["']$/g, "");
      }
    }
  }
}
loadLocalEnv();

const hasRedis = Boolean(
  (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL) &&
    (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN),
);

// Fail-closed: in CI i test Redis sono obbligatori e non devono essere saltati.
const requireRedis = process.env.CI === "true" || process.env.REQUIRE_REDIS_TESTS === "1";
const describeRedis = hasRedis || requireRedis ? describe : describe.skip;
const REDIS_REQUIRED_MESSAGE =
  "Redis obbligatorio in CI: impostare KV_REST_API_URL/KV_REST_API_TOKEN (o UPSTASH_REDIS_REST_URL/UPSTASH_REDIS_REST_TOKEN).";

const { GET, PATCH, POST } = await import("@/app/api/orders/route");
const operatorSessionModule = await import("@/app/api/operator/session/route");
const OPERATOR_LOGIN = operatorSessionModule.POST;
const OPERATOR_LOGOUT = operatorSessionModule.DELETE;
const { commitOrders, getRedis, kvIncrWindow, ordersKey, readOrdersState, updateOrders } =
  await import("@/lib/store");
const { makeOrder } = await import("@/lib/orders");
const { issueOperatorSession } = await import("@/lib/auth");

const BASE = "http://127.0.0.1/api/orders";
const createdKeys: string[] = [];
let ipCounter = 0;

function nextIp(): string {
  ipCounter += 1;
  return `10.99.${Math.floor(ipCounter / 200)}.${(ipCounter % 200) + 1}`;
}

function req(method: string, body?: unknown, headers: Record<string, string> = {}): NextRequest {
  return new Request(BASE, {
    method,
    headers: { "Content-Type": "application/json", "x-forwarded-for": nextIp(), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  }) as unknown as NextRequest;
}

const orderBody = {
  customerName: "Cliente Redis",
  phone: "333 123 4567",
  address: "Via Roma 1, Legnano",
  slot: "19:30 – 20:15",
  items: [{ itemId: "classiche-margherita", qty: 2 }],
};

async function listOrders(): Promise<{ id: string; code: string; status: string }[]> {
  const res = await GET(new Request(BASE) as unknown as NextRequest);
  const data = (await res.json()) as { orders: { id: string; code: string; status: string }[] };
  return data.orders;
}

function sampleOrder(seed: number) {
  return makeOrder(
    {
      customerName: `Cliente Redis ${seed}`,
      phone: "333 123 4567",
      address: "Via Roma 1, Legnano",
      slot: "19:30 – 20:15",
      items: [{ itemId: "classiche-margherita", qty: 2 }],
    },
    `OP-${3000 + seed}`,
    Date.now() + seed,
  );
}

describeRedis("Redis reale — concorrenza e idempotenza", () => {
  beforeAll(() => {
    if (!hasRedis) throw new Error(REDIS_REQUIRED_MESSAGE);
    delete process.env.ORDERS_STORAGE;
    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;
    process.env.ORDERS_REDIS_KEY = `vitest:orders:${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    process.env.OPERATOR_PIN = "e2e-operator-pin";
    process.env.OPERATOR_SESSION_SECRET = "e2e-operator-session-secret";
    process.env.OPERATOR_ID = "operatore-concorrenza";
    createdKeys.push(ordersKey(), `${ordersKey()}:version`);
  });

  beforeEach(async () => {
    // Ogni test parte da una lavagna pulita (chiave di test dedicata, mai la chiave della Preview).
    const redis = getRedis();
    if (!redis) throw new Error("Redis non configurato");
    await redis.del(ordersKey(), `${ordersKey()}:version`);
  });

  afterAll(async () => {
    const redis = getRedis();
    if (redis) {
      for (const key of createdKeys) await redis.del(key);
    }
  });

  it("sanity: Redis configurato e raggiungibile", async () => {
    const redis = getRedis();
    expect(redis).not.toBeNull();
    expect(await redis!.ping()).toBe("PONG");
  });

  it("15 aggiornamenti simultanei di ordini differenti: nessun aggiornamento perso", async () => {
    const additions = Array.from({ length: 15 }, (_, i) => sampleOrder(i + 1));
    const results = await Promise.all(
      additions.map((order) => updateOrders<never>((orders) => ({ next: [order, ...orders] }))),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    const { orders, version } = await readOrdersState();
    expect(version).toBe(15);
    for (const added of additions) {
      expect(orders.some((o) => o.id === added.id)).toBe(true);
    }
  });

  it("conflitto di versione su Redis: commit con versione obsoleta rifiutato", async () => {
    const snapshot = await readOrdersState();
    const added = sampleOrder(50);
    const first = await commitOrders(snapshot.version, [sampleOrder(51), ...snapshot.orders]);
    expect(first.ok).toBe(true);
    const stale = await commitOrders(snapshot.version, [added, ...snapshot.orders]);
    expect(stale).toEqual({ ok: false, conflict: true });
    const { orders } = await readOrdersState();
    expect(orders).toHaveLength(5);
  });

  it("due POST simultanei con stessa Idempotency-Key su Redis → un solo ordine", async () => {
    const key = `vitest-idem-${Date.now()}`;
    createdKeys.push(`idem:orders:${key}`);
    const [a, b] = await Promise.all([
      POST(req("POST", orderBody, { "Idempotency-Key": key })),
      POST(req("POST", orderBody, { "Idempotency-Key": key })),
    ]);
    const statuses = [a.status, b.status].sort((x, y) => x - y);
    expect(statuses).toEqual([200, 201]);
    const bodyA = (await a.json()) as { order: { id: string } };
    const bodyB = (await b.json()) as { order: { id: string } };
    expect(bodyA.order.id).toBe(bodyB.order.id);
    const orders = await listOrders();
    expect(orders).toHaveLength(5);
    expect(orders.filter((o) => o.id === bodyA.order.id)).toHaveLength(1);
    // Stessa chiave, payload diverso → 409.
    const different = await POST(
      req("POST", { ...orderBody, customerName: "Altro Cliente" }, { "Idempotency-Key": key }),
    );
    expect(different.status).toBe(409);
  });

  it("nuova istanza della route (moduli ricaricati) sullo stesso Redis: replay 200 e nessun duplicato", async () => {
    const key = `vitest-idem-restart-${Date.now()}`;
    createdKeys.push(`idem:orders:${key}`);
    const first = await POST(req("POST", orderBody, { "Idempotency-Key": key }));
    expect(first.status).toBe(201);
    const firstBody = (await first.json()) as { order: { id: string } };

    // Simula un nuovo processo/serverless: moduli rivalutati, stesso storage Redis condiviso.
    vi.resetModules();
    const freshRoute = (await import("@/app/api/orders/route")) as {
      POST: (request: NextRequest) => Promise<Response>;
    };
    const freshStore = (await import("@/lib/store")) as {
      readPersistedIdempotency: () => Promise<Record<string, { value: string; expiresAt: number }>>;
    };

    const retry = await freshRoute.POST(req("POST", orderBody, { "Idempotency-Key": key }));
    expect(retry.status).toBe(200);
    const retryBody = (await retry.json()) as { order: { id: string }; replay: boolean };
    expect(retryBody.replay).toBe(true);
    expect(retryBody.order.id).toBe(firstBody.order.id);

    const orders = await listOrders();
    expect(orders).toHaveLength(5);
    expect(orders.filter((o) => o.id === firstBody.order.id)).toHaveLength(1);
    const persisted = await freshStore.readPersistedIdempotency();
    expect(persisted[`idem:orders:${key}`]?.value).toContain(firstBody.order.id);
  });

  it("due POST simultanei con chiavi differenti → due ordini con codici distinti", async () => {
    const keyA = `vitest-a-${Date.now()}`;
    const keyB = `vitest-b-${Date.now()}`;
    createdKeys.push(`idem:orders:${keyA}`, `idem:orders:${keyB}`);
    const [a, b] = await Promise.all([
      POST(req("POST", orderBody, { "Idempotency-Key": keyA })),
      POST(req("POST", orderBody, { "Idempotency-Key": keyB })),
    ]);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    const bodyA = (await a.json()) as { order: { id: string; code: string } };
    const bodyB = (await b.json()) as { order: { id: string; code: string } };
    expect(bodyA.order.id).not.toBe(bodyB.order.id);
    expect(bodyA.order.code).not.toBe(bodyB.order.code);
    const orders = await listOrders();
    expect(orders).toHaveLength(6);
  });

  it("rate limit raggiunto su Redis: il replay con la stessa chiave resta disponibile, chiave nuova 429", async () => {
    const key = `vitest-rl-${Date.now()}`;
    const ip = "10.98.0.1";
    createdKeys.push(`idem:orders:${key}`, `rl:orders:${ip}`);
    const first = await POST(
      req("POST", orderBody, { "Idempotency-Key": key, "x-forwarded-for": ip }),
    );
    expect(first.status).toBe(201);
    const firstBody = (await first.json()) as { order: { id: string } };

    // Porta il contatore dell'IP al limite della finestra.
    for (let i = 0; i < 9; i += 1) {
      await kvIncrWindow(`rl:orders:${ip}`, 60);
    }

    const replay = await POST(
      req("POST", orderBody, { "Idempotency-Key": key, "x-forwarded-for": ip }),
    );
    expect(replay.status).toBe(200);
    const replayBody = (await replay.json()) as { order: { id: string }; replay: boolean };
    expect(replayBody.replay).toBe(true);
    expect(replayBody.order.id).toBe(firstBody.order.id);
    const orders = await listOrders();
    expect(orders).toHaveLength(5);
    expect(orders.filter((o) => o.id === firstBody.order.id)).toHaveLength(1);

    const fresh = await POST(
      req("POST", orderBody, { "Idempotency-Key": `vitest-rl-new-${Date.now()}`, "x-forwarded-for": ip }),
    );
    expect(fresh.status).toBe(429);
    expect(fresh.headers.get("retry-after")).toBe("60");
  });

  it("PATCH simultanei su ordini differenti: entrambi salvati", async () => {
    const created = await Promise.all([
      POST(req("POST", orderBody)),
      POST(req("POST", orderBody)),
    ]);
    const ids = await Promise.all(
      created.map(async (res) => ((await res.json()) as { order: { id: string } }).order.id),
    );
    const [a, b] = await Promise.all([
      PATCH(req("PATCH", { id: ids[0], action: "bake" })),
      PATCH(req("PATCH", { id: ids[1], action: "bake" })),
    ]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    const orders = await listOrders();
    expect(orders.find((o) => o.id === ids[0])?.status).toBe("preparing");
    expect(orders.find((o) => o.id === ids[1])?.status).toBe("preparing");
  });

  it("PATCH simultanei sullo stesso ordine: una sola transizione vince, l'altra riceve 409", async () => {
    const res = await POST(req("POST", orderBody));
    const id = ((await res.json()) as { order: { id: string } }).order.id;
    const [a, b] = await Promise.all([
      PATCH(req("PATCH", { id, action: "bake" })),
      PATCH(req("PATCH", { id, action: "bake" })),
    ]);
    expect([a.status, b.status].sort((x, y) => x - y)).toEqual([200, 409]);
    const orders = await listOrders();
    expect(orders.find((o) => o.id === id)?.status).toBe("preparing");
  });

  it("PATCH simultanei con azioni concorrenti (bake e cancel) sullo stesso ordine: nessuna perdita, esito coerente", async () => {
    const res = await POST(req("POST", orderBody));
    const id = ((await res.json()) as { order: { id: string } }).order.id;
    const login = await OPERATOR_LOGIN(
      new Request("http://127.0.0.1/api/operator/session", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": nextIp() },
        body: JSON.stringify({ pin: "e2e-operator-pin" }),
      }) as unknown as NextRequest,
    );
    expect(login.status).toBe(200);
    const { token } = (await login.json()) as { token: string };
    const auth = { Authorization: `Bearer ${token}` };
    const [a, b] = await Promise.all([
      PATCH(req("PATCH", { id, action: "bake" })),
      PATCH(req("PATCH", { id, action: "cancel", cancelReason: "prova" }, auth)),
    ]);
    // Entrambe le sequenze sono valide: cancel vince per prima (bake → 409) oppure bake vince
    // e cancel è ammesso anche da IN COTTURA (C3). In ogni caso lo stato finale è "cancelled".
    const statuses = [a.status, b.status].sort((x, y) => x - y);
    expect([[200, 200], [200, 409]]).toContainEqual(statuses);
    const orders = await listOrders();
    const final = orders.find((o) => o.id === id);
    expect(final?.status).toBe("cancelled");
  });
});

// C5 — revoca token e cancellazione su Redis reale (sincronizzazione deterministica).
describeRedis("Redis reale — C5 revoca e cancellazione", () => {
  const C5_BASE = "http://127.0.0.1/api/orders";
  const OP_URL = "http://127.0.0.1/api/operator/session";
  beforeAll(() => {
    if (!hasRedis) throw new Error(REDIS_REQUIRED_MESSAGE);
    delete process.env.ORDERS_STORAGE;
    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;
    process.env.OPERATOR_PIN = "e2e-operator-pin";
    process.env.OPERATOR_SESSION_SECRET = "e2e-operator-session-secret";
    process.env.OPERATOR_ID = "operatore-redis-test";
    process.env.ORDERS_REDIS_KEY = `vitest:c5:${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  });

  beforeEach(async () => {
    const redis = getRedis();
    if (!redis) throw new Error("Redis non configurato");
    await redis.del(ordersKey());
  });

  afterAll(async () => {
    const redis = getRedis();
    if (redis) await redis.del(ordersKey());
  });

  async function toDelivering(id: string) {
    await PATCH(req("PATCH", { id, action: "bake" }));
    await PATCH(req("PATCH", { id, action: "ready" }));
    await PATCH(req("PATCH", { id, action: "dispatch" }));
  }

  async function loginOperator(): Promise<string> {
    const res = await OPERATOR_LOGIN(
      new Request(OP_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": nextIp() },
        body: JSON.stringify({ pin: "e2e-operator-pin" }),
      }) as unknown as NextRequest,
    );
    const data = (await res.json()) as { token: string };
    return data.token;
  }

  async function createOrder(extra: Record<string, unknown> = {}): Promise<string> {
    const res = await POST(req("POST", { ...orderBody, ...extra }));
    expect(res.status).toBe(201);
    const data = (await res.json()) as { order: { id: string } };
    return data.order.id;
  }

  async function persistedOrder(id: string) {
    const { orders } = await readOrdersState();
    return orders.find((order) => order.id === id);
  }

  async function expectUnchanged(id: string, status: string): Promise<void> {
    const stored = await persistedOrder(id);
    expect(stored?.status, `stato persistito per ${id}`).toBe(status);
    expect(stored?.cancelledAt, `cancelledAt per ${id}`).toBeUndefined();
    expect(stored?.cancelledFrom, `cancelledFrom per ${id}`).toBeUndefined();
    expect(stored?.cancelledBy, `cancelledBy per ${id}`).toBeUndefined();
    expect(stored?.cancelReason, `cancelReason per ${id}`).toBeUndefined();
  }

  async function getOrderStatus(id: string): Promise<string> {
    const res = await GET(new Request(C5_BASE) as unknown as NextRequest);
    const data = (await res.json()) as { orders: { id: string; status: string }[] };
    return data.orders.find((o) => o.id === id)?.status ?? "unknown";
  }

  it("Scenario 1 — revoca prima del commit: C1-C4/C5 rifiutate, stato persistito invariato", async () => {
    const id = await createOrder();
    await toDelivering(id);

    const future = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const c1 = await createOrder({ scheduledDate: future });
    const c2 = await createOrder();
    const c3 = await createOrder();
    expect((await PATCH(req("PATCH", { id: c3, action: "bake" }))).status).toBe(200);
    const c4 = await createOrder();
    expect((await PATCH(req("PATCH", { id: c4, action: "bake" }))).status).toBe(200);
    expect((await PATCH(req("PATCH", { id: c4, action: "ready" }))).status).toBe(200);
    const cases: { id: string; status: string }[] = [
      { id: c1, status: "scheduled" },
      { id: c2, status: "confirmed" },
      { id: c3, status: "preparing" },
      { id: c4, status: "ready" },
    ];
    const expired = issueOperatorSession(
      "operatore-redis-test",
      "e2e-operator-session-secret",
      Date.now() - 2 * 60 * 60 * 1000,
      60,
    );

    // Rifiuti espliciti prima della revoca: nessuna scrittura, audit assente.
    for (const entry of cases) {
      expect((await PATCH(req("PATCH", { id: entry.id, action: "cancel" }))).status).toBe(401);
      expect(
        (
          await PATCH(
            req("PATCH", { id: entry.id, action: "cancel" }, { Authorization: `Bearer ${expired.token}` }),
          )
        ).status,
      ).toBe(401);
      expect(
        (
          await PATCH(
            req("PATCH", { id: entry.id, action: "cancel" }, { Authorization: "Bearer fake.token" }),
          )
        ).status,
      ).toBe(403);
      await expectUnchanged(entry.id, entry.status);
    }

    const token = await loginOperator();
    const auth = { Authorization: `Bearer ${token}` };

    // Revoca deterministica PRIMA del commit C5.
    const logout = await OPERATOR_LOGOUT(
      new Request(OP_URL, { method: "DELETE", headers: auth }) as unknown as NextRequest,
    );
    expect(logout.status).toBe(200);

    const after = await PATCH(
      req("PATCH", { id, action: "cancel", cancelReason: "dopo revoca" }, auth),
    );
    expect(after.status).toBe(403);
    await expectUnchanged(id, "delivering");

    // Token revocato su C1-C4: nessuna scrittura e stato persistito invariato.
    for (const entry of cases) {
      expect((await PATCH(req("PATCH", { id: entry.id, action: "cancel" }, auth))).status).toBe(403);
      await expectUnchanged(entry.id, entry.status);
    }
    expect(await getOrderStatus(id)).toBe("delivering");
  });

  it("Scenario 2 — commit prima della revoca: C1-C4/C5 valide, identità e stato persistito", async () => {
    const id = await createOrder();
    await toDelivering(id);
    const token = await loginOperator();
    const auth = { Authorization: `Bearer ${token}` };

    // Commit PRIMA della revoca C5.
    const first = await PATCH(
      req("PATCH", { id, action: "cancel", cancelReason: "prima revoca" }, auth),
    );
    expect(first.status).toBe(200);
    const stored5 = await persistedOrder(id);
    expect(stored5?.status).toBe("cancelled");
    expect(stored5?.cancelledBy).toBe("operatore-redis-test");
    expect(stored5?.cancelledFrom).toBe("delivering");
    expect(typeof stored5?.cancelledAt).toBe("number");

    // Cancellazioni autenticate C1-C4: identità e audit devono essere persistiti.
    const future = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const c1 = await createOrder({ scheduledDate: future });
    const c2 = await createOrder();
    const c3 = await createOrder();
    expect((await PATCH(req("PATCH", { id: c3, action: "bake" }))).status).toBe(200);
    const c4 = await createOrder();
    expect((await PATCH(req("PATCH", { id: c4, action: "bake" }))).status).toBe(200);
    expect((await PATCH(req("PATCH", { id: c4, action: "ready" }))).status).toBe(200);
    const cases: { id: string; status: string }[] = [
      { id: c1, status: "scheduled" },
      { id: c2, status: "confirmed" },
      { id: c3, status: "preparing" },
      { id: c4, status: "ready" },
    ];
    for (const entry of cases) {
      const cancelled = await PATCH(
        req(
          "PATCH",
          { id: entry.id, action: "cancel", cancelledBy: "spoof", cancelAuthorized: false },
          auth,
        ),
      );
      expect(cancelled.status).toBe(200);
      const stored = await persistedOrder(entry.id);
      expect(stored?.status).toBe("cancelled");
      expect(stored?.cancelledBy).toBe("operatore-redis-test");
      expect(stored?.cancelledFrom).toBe(entry.status);
      expect(typeof stored?.cancelledAt).toBe("number");
    }

    // Revoca successiva.
    const logout = await OPERATOR_LOGOUT(
      new Request(OP_URL, { method: "DELETE", headers: auth }) as unknown as NextRequest,
    );
    expect(logout.status).toBe(200);

    // Crea un altro ordine delivering e prova a cancellarlo con lo stesso token revocato.
    const id2 = await createOrder();
    await toDelivering(id2);
    const after = await PATCH(
      req("PATCH", { id: id2, action: "cancel", cancelReason: "dopo revoca" }, auth),
    );
    expect(after.status).toBe(403);
    expect(await getOrderStatus(id2)).toBe("delivering");
    await expectUnchanged(id2, "delivering");
  });

  it("Scenario concorrente: race logout/cancel C1-C4/C5 e retry con revoca già presente", async () => {
    const id = await createOrder();
    await toDelivering(id);
    const token = await loginOperator();
    const auth = { Authorization: `Bearer ${token}` };

    // Race concorrente C5 (non interleaving deterministico).
    const [cancelRes, logoutRes] = await Promise.all([
      PATCH(req("PATCH", { id, action: "cancel", cancelReason: "race" }, auth)),
      OPERATOR_LOGOUT(new Request(OP_URL, { method: "DELETE", headers: auth }) as unknown as NextRequest),
    ]);
    expect(logoutRes.status).toBe(200);
    expect([200, 403]).toContain(cancelRes.status);
    if (cancelRes.status === 403) {
      await expectUnchanged(id, "delivering");
    } else {
      const stored = await persistedOrder(id);
      expect(stored?.status).toBe("cancelled");
      expect(stored?.cancelledBy).toBe("operatore-redis-test");
    }

    // Revoca già completata: nessuna cancellazione successiva viene committata con quel token.
    const id2 = await createOrder();
    await toDelivering(id2);
    const afterRevoke = await PATCH(
      req("PATCH", { id: id2, action: "cancel", cancelReason: "dopo revoca" }, auth),
    );
    expect(afterRevoke.status).toBe(403);
    expect(await getOrderStatus(id2)).toBe("delivering");
    await expectUnchanged(id2, "delivering");

    // Race logout/cancel per C1-C4: lo stato persistito deve essere coerente con l'esito.
    const future = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const raceC1 = await createOrder({ scheduledDate: future });
    const raceC2 = await createOrder();
    const raceC3 = await createOrder();
    expect((await PATCH(req("PATCH", { id: raceC3, action: "bake" }))).status).toBe(200);
    const raceC4 = await createOrder();
    expect((await PATCH(req("PATCH", { id: raceC4, action: "bake" }))).status).toBe(200);
    expect((await PATCH(req("PATCH", { id: raceC4, action: "ready" }))).status).toBe(200);
    const raceCases: { id: string; status: string }[] = [
      { id: raceC1, status: "scheduled" },
      { id: raceC2, status: "confirmed" },
      { id: raceC3, status: "preparing" },
      { id: raceC4, status: "ready" },
    ];
    for (const entry of raceCases) {
      const raceToken = await loginOperator();
      const raceAuth = { Authorization: `Bearer ${raceToken}` };
      const [raceCancel, raceLogout] = await Promise.all([
        PATCH(req("PATCH", { id: entry.id, action: "cancel" }, raceAuth)),
        OPERATOR_LOGOUT(
          new Request(OP_URL, { method: "DELETE", headers: raceAuth }) as unknown as NextRequest,
        ),
      ]);
      expect(raceLogout.status).toBe(200);
      expect([200, 403]).toContain(raceCancel.status);
      const stored = await persistedOrder(entry.id);
      if (raceCancel.status === 403) {
        await expectUnchanged(entry.id, entry.status);
      } else {
        expect(stored?.status).toBe("cancelled");
        expect(stored?.cancelledBy).toBe("operatore-redis-test");
        expect(stored?.cancelledFrom).toBe(entry.status);
      }
    }

    // Conflitto di versione deterministico: la prima callback resta sospesa,
    // un'altra scrittura cambia versione, poi la revoca precede il retry.
    const conflictId = await createOrder();
    const conflictToken = await loginOperator();
    const conflictAuth = { Authorization: `Bearer ${conflictToken}` };
    const payload = JSON.parse(
      Buffer.from(conflictToken.split(".")[0]!, "base64url").toString("utf8"),
    ) as { jti?: unknown };
    expect(typeof payload.jti).toBe("string");
    let attempts = 0;
    let entered = () => {};
    const enteredP = new Promise<void>((resolve) => {
      entered = resolve;
    });
    let release = () => {};
    const releaseP = new Promise<void>((resolve) => {
      release = resolve;
    });
    const pendingCancel = updateOrders<never>(async (orders) => {
      attempts += 1;
      if (attempts === 1) {
        entered();
        await releaseP;
      }
      return {
        next: orders.map((order) =>
          order.id === conflictId
            ? { ...order, status: "cancelled" as const, updatedAt: Date.now() }
            : order,
        ),
        revokeKey: `op:revoked:${String(payload.jti)}`,
      };
    });
    await enteredP;
    expect((await POST(req("POST", orderBody))).status).toBe(201);
    const conflictLogout = await OPERATOR_LOGOUT(
      new Request(OP_URL, { method: "DELETE", headers: conflictAuth }) as unknown as NextRequest,
    );
    expect(conflictLogout.status).toBe(200);
    release();
    expect(await pendingCancel).toEqual({ ok: false, revoked: true });
    await expectUnchanged(conflictId, "confirmed");
  });
});
