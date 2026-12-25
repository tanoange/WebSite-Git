import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

// Simula un errore di persistenza sul primo tentativo di scrittura.
const failure = { pending: false };

vi.mock("@/lib/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/store")>();
  return {
    ...actual,
    updateOrders: async (...args: Parameters<typeof actual.updateOrders>) => {
      if (failure.pending) {
        failure.pending = false;
        throw new Error("Errore di persistenza simulato");
      }
      return actual.updateOrders(...args);
    },
  };
});

const { GET, POST } = await import("@/app/api/orders/route");
const { resetMemoryStore } = await import("@/lib/store");

const BASE = "http://127.0.0.1/api/orders";

function req(body: unknown, headers: Record<string, string> = {}): NextRequest {
  return new Request(BASE, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "10.40.0.1", ...headers },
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

beforeEach(() => {
  failure.pending = false;
  resetMemoryStore();
  process.env.ORDERS_STORAGE = "memory";
  delete process.env.KV_REST_API_URL;
  delete process.env.KV_REST_API_TOKEN;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  delete process.env.VERCEL;
  delete process.env.VERCEL_ENV;
});

describe("POST /api/orders — errore di persistenza e retry", () => {
  it("errore durante la persistenza → 500 senza ordine né chiave salvati; il retry crea un solo ordine", async () => {
    const key = `idem-errore-${Date.now()}`;
    failure.pending = true;
    const failed = await POST(req(orderBody, { "Idempotency-Key": key }));
    expect(failed.status).toBe(500);

    const afterError = (await (await GET(new Request(BASE) as unknown as NextRequest)).json()) as {
      orders: unknown[];
    };
    expect(afterError.orders).toHaveLength(4);

    const retry = await POST(req(orderBody, { "Idempotency-Key": key }));
    expect(retry.status).toBe(201);
    const retryBody = (await retry.json()) as { order: { id: string } };

    const replay = await POST(req(orderBody, { "Idempotency-Key": key }));
    expect(replay.status).toBe(200);
    const replayBody = (await replay.json()) as { order: { id: string }; replay: boolean };
    expect(replayBody.order.id).toBe(retryBody.order.id);
    expect(replayBody.replay).toBe(true);

    const finalList = (await (await GET(new Request(BASE) as unknown as NextRequest)).json()) as {
      orders: { id: string }[];
    };
    expect(finalList.orders).toHaveLength(5);
    expect(finalList.orders.filter((o) => o.id === retryBody.order.id)).toHaveLength(1);
  });
});
