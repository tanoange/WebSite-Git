import { beforeEach, describe, expect, it } from "vitest";
import type { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/orders/route";
import { kvIncrWindow, resetMemoryStore } from "@/lib/store";

const BASE = "http://127.0.0.1/api/orders";

let ipCounter = 0;
function nextIp(): string {
  ipCounter += 1;
  return `10.30.${Math.floor(ipCounter / 200)}.${(ipCounter % 200) + 1}`;
}

function req(body: unknown, headers: Record<string, string> = {}): NextRequest {
  return new Request(BASE, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": nextIp(), ...headers },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

const orderBody = {
  customerName: "Anna Verdi",
  phone: "333 123 4567",
  address: "Via Roma 1, Legnano",
  slot: "19:30 – 20:15",
  items: [{ itemId: "classiche-margherita", qty: 2 }],
};

type PostResult = {
  status: number;
  data: { ok: boolean; order?: { id: string; code: string }; orders?: { id: string; code: string }[]; replay?: boolean; error?: string };
};

async function post(body: unknown = orderBody, headers: Record<string, string> = {}): Promise<PostResult> {
  const res = await POST(req(body, headers));
  return { status: res.status, data: (await res.json()) as PostResult["data"] };
}

async function listOrders(): Promise<{ id: string; code: string }[]> {
  const res = await GET(new Request(BASE) as unknown as NextRequest);
  const data = (await res.json()) as { orders: { id: string; code: string }[] };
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
});

describe("POST /api/orders — idempotenza e concorrenza", () => {
  it("due POST simultanei con la stessa Idempotency-Key → un solo ordine, risposte coerenti", async () => {
    const key = `idem-concurrent-${Date.now()}`;
    const [a, b] = await Promise.all([
      post(orderBody, { "Idempotency-Key": key }),
      post(orderBody, { "Idempotency-Key": key }),
    ]);
    const statuses = [a.status, b.status].sort((x, y) => x - y);
    expect(statuses).toEqual([200, 201]);
    expect(a.data.order?.id).toBe(b.data.order?.id);
    const orders = await listOrders();
    const matching = orders.filter((order) => order.id === a.data.order?.id);
    expect(matching).toHaveLength(1);
    // Nessun ordine duplicato in lavagna (solo i 4 demo + 1 nuovo).
    expect(orders).toHaveLength(5);
  });

  it("due POST simultanei con chiavi diverse → due ordini distinti", async () => {
    const [a, b] = await Promise.all([
      post(orderBody, { "Idempotency-Key": `idem-a-${Date.now()}` }),
      post(orderBody, { "Idempotency-Key": `idem-b-${Date.now()}` }),
    ]);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(a.data.order?.id).not.toBe(b.data.order?.id);
    // Codici distinti assegnati in modo atomico.
    expect(a.data.order?.code).not.toBe(b.data.order?.code);
    const orders = await listOrders();
    expect(orders).toHaveLength(6);
  });

  it("stessa chiave con lo stesso payload → replay 200 con lo stesso ordine", async () => {
    const key = `idem-replay-${Date.now()}`;
    const first = await post(orderBody, { "Idempotency-Key": key });
    const second = await post(orderBody, { "Idempotency-Key": key });
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.data.replay).toBe(true);
    expect(second.data.order?.id).toBe(first.data.order?.id);
  });

  it("stessa chiave con payload diverso → 409", async () => {
    const key = `idem-diff-${Date.now()}`;
    const first = await post(orderBody, { "Idempotency-Key": key });
    expect(first.status).toBe(201);
    const changed = await post({ ...orderBody, customerName: "Mario Rossi" }, { "Idempotency-Key": key });
    expect(changed.status).toBe(409);
    expect(String(changed.data.error)).toContain("payload diverso");
    const orders = await listOrders();
    expect(orders).toHaveLength(5);
  });

  it("chiave mancante: nessuna deduplicazione (comportamento documentato)", async () => {
    const [a, b] = await Promise.all([post(orderBody), post(orderBody)]);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(a.data.order?.id).not.toBe(b.data.order?.id);
  });

  it("chiave vuota, troppo lunga o con caratteri non validi → 400", async () => {
    expect((await post(orderBody, { "Idempotency-Key": "" })).status).toBe(400);
    expect((await post(orderBody, { "Idempotency-Key": "a".repeat(101) })).status).toBe(400);
    expect((await post(orderBody, { "Idempotency-Key": "chiave con spazi" })).status).toBe(400);
    expect((await post(orderBody, { "Idempotency-Key": "ok;drop" })).status).toBe(400);
  });

  it("clientOrderId nel body funziona come chiave di idempotenza", async () => {
    const id = `client-${Date.now()}`;
    const first = await post({ ...orderBody, clientOrderId: id });
    const second = await post({ ...orderBody, clientOrderId: id });
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.data.order?.id).toBe(first.data.order?.id);
  });

  it("richieste concorrenti miste: nessun ordine duplicato per chiave", async () => {
    const key = `idem-mix-${Date.now()}`;
    const results = await Promise.all(
      Array.from({ length: 6 }, () => post(orderBody, { "Idempotency-Key": key })),
    );
    const ids = new Set(results.map((r) => r.data.order?.id));
    expect(ids.size).toBe(1);
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 200)).toHaveLength(5);
    const orders = await listOrders();
    expect(orders).toHaveLength(5);
  });
});

describe("POST /api/orders — rate limit 429, Retry-After e replay idempotente", () => {
  const IP = "10.31.0.1";

  async function exhaustRateLimit(ip: string): Promise<void> {
    for (let i = 0; i < 10; i += 1) {
      await kvIncrWindow(`rl:orders:${ip}`, 60);
    }
  }

  it("rate limit raggiunto: il replay con la stessa chiave restituisce l'ordine già salvato", async () => {
    const key = `idem-rl-replay-${Date.now()}`;
    const first = await post(orderBody, { "Idempotency-Key": key, "x-forwarded-for": IP });
    expect(first.status).toBe(201);
    const orderId = first.data.order?.id;

    await exhaustRateLimit(IP);

    const replay = await post(orderBody, { "Idempotency-Key": key, "x-forwarded-for": IP });
    expect(replay.status).toBe(200);
    expect(replay.data.replay).toBe(true);
    expect(replay.data.order?.id).toBe(orderId);

    const orders = await listOrders();
    expect(orders).toHaveLength(5);
    expect(orders.filter((o) => o.id === orderId)).toHaveLength(1);
  });

  it("rate limit raggiunto: chiave nuova riceve 429 con Retry-After, nessuna scrittura", async () => {
    const IP2 = "10.31.0.2";
    await exhaustRateLimit(IP2);
    const res = await POST(
      req(orderBody, { "Idempotency-Key": `idem-rl-new-${Date.now()}`, "x-forwarded-for": IP2 }),
    );
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
    const data = (await res.json()) as { ok: boolean; error?: string };
    expect(data.ok).toBe(false);
    expect(String(data.error)).toContain("Troppe richieste");
    const orders = await listOrders();
    expect(orders).toHaveLength(4);
  });

  it("replay sotto rate limit con payload diverso resta un conflitto 409 senza duplicati", async () => {
    const IP3 = "10.31.0.3";
    const key = `idem-rl-conflict-${Date.now()}`;
    const first = await post(orderBody, { "Idempotency-Key": key, "x-forwarded-for": IP3 });
    expect(first.status).toBe(201);
    await exhaustRateLimit(IP3);
    const conflict = await post(
      { ...orderBody, customerName: "Mario Rossi" },
      { "Idempotency-Key": key, "x-forwarded-for": IP3 },
    );
    expect(conflict.status).toBe(409);
    const orders = await listOrders();
    expect(orders).toHaveLength(5);
  });
});
