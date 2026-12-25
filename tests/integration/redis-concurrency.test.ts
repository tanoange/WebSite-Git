import { existsSync, readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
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
    const [a, b] = await Promise.all([
      PATCH(req("PATCH", { id, action: "bake" })),
      PATCH(req("PATCH", { id, action: "cancel", cancelReason: "prova" })),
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
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.99.1.1" },
        body: JSON.stringify({ pin: "e2e-operator-pin" }),
      }) as unknown as NextRequest,
    );
    const data = (await res.json()) as { token: string };
    return data.token;
  }

  async function createOrder(): Promise<string> {
    const res = await POST(req("POST", orderBody));
    const data = (await res.json()) as { order: { id: string } };
    return data.order.id;
  }

  async function getOrderStatus(id: string): Promise<string> {
    const res = await GET(new Request(C5_BASE) as unknown as NextRequest);
    const data = (await res.json()) as { orders: { id: string; status: string }[] };
    return data.orders.find((o) => o.id === id)?.status ?? "unknown";
  }

  it("Scenario 1 — revoca prima del commit: cancellazione rifiutata, ordine resta delivering", async () => {
    const id = await createOrder();
    await toDelivering(id);
    const token = await loginOperator();
    const auth = { Authorization: `Bearer ${token}` };

    // Revoca deterministica PRIMA del commit.
    const logout = await OPERATOR_LOGOUT(
      new Request(OP_URL, { method: "DELETE", headers: auth }) as unknown as NextRequest,
    );
    expect(logout.status).toBe(200);

    const after = await PATCH(
      req("PATCH", { id, action: "cancel", cancelReason: "dopo revoca" }, auth),
    );
    expect(after.status).toBe(403);

    const status = await getOrderStatus(id);
    expect(status).toBe("delivering");
  });

  it("Scenario 2 — commit prima della revoca: cancellazione valida, successive rifiutate", async () => {
    const id = await createOrder();
    await toDelivering(id);
    const token = await loginOperator();
    const auth = { Authorization: `Bearer ${token}` };

    // Commit PRIMA della revoca.
    const first = await PATCH(
      req("PATCH", { id, action: "cancel", cancelReason: "prima revoca" }, auth),
    );
    expect(first.status).toBe(200);
    const firstBody = (await first.json()) as { order?: { status: string; cancelledBy: string } };
    if (firstBody.order) {
      expect(firstBody.order.status).toBe("cancelled");
      expect(firstBody.order.cancelledBy).toBe("operatore-redis-test");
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
    const status2 = await getOrderStatus(id2);
    expect(status2).toBe("delivering");
  });

  it("Scenario concorrente (Promise.all): revoca e cancellazione in parallelo → nessuna cancellazione dopo revoca completata", async () => {
    const id = await createOrder();
    await toDelivering(id);
    const token = await loginOperator();
    const auth = { Authorization: `Bearer ${token}` };

    // Race concorrente (non interleaving deterministico): commit e revoca partono insieme.
    const [cancelRes, logoutRes] = await Promise.all([
      PATCH(req("PATCH", { id, action: "cancel", cancelReason: "race" }, auth)),
      OPERATOR_LOGOUT(new Request(OP_URL, { method: "DELETE", headers: auth }) as unknown as NextRequest),
    ]);
    expect(logoutRes.status).toBe(200);
    // Il cancel può essere 200 (committato prima della revoca) o 403 (revocato prima).
    expect([200, 403]).toContain(cancelRes.status);
    if (cancelRes.status === 403) {
      const status = await getOrderStatus(id);
      expect(status).toBe("delivering");
    } else {
      const cancelBody = (await cancelRes.json()) as { order?: { status: string; cancelledBy: string } };
      expect(cancelBody.order?.status).toBe("cancelled");
      expect(cancelBody.order?.cancelledBy).toBe("operatore-redis-test");
      const status = await getOrderStatus(id);
      expect(status).toBe("cancelled");
    }

    // Revoca già completata: nessuna cancellazione successiva viene committata con quel token.
    const id2 = await createOrder();
    await toDelivering(id2);
    const afterRevoke = await PATCH(
      req("PATCH", { id: id2, action: "cancel", cancelReason: "dopo revoca" }, auth),
    );
    expect(afterRevoke.status).toBe(403);
    expect(await getOrderStatus(id2)).toBe("delivering");
  });
});
