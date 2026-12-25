import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const { kvGetMock } = vi.hoisted(() => ({ kvGetMock: vi.fn() }));

vi.mock("@/lib/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/store")>();
  return { ...actual, kvGet: kvGetMock };
});

const { PATCH, POST } = await import("@/app/api/orders/route");
const { issueOperatorSession } = await import("@/lib/auth");
const { readOrdersState, resetMemoryStore } = await import("@/lib/store");

const BASE = "http://127.0.0.1/api/orders";

function req(
  method: string,
  body?: unknown,
  headers: Record<string, string> = {},
): NextRequest {
  return new Request(BASE, {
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

beforeEach(() => {
  resetMemoryStore();
  kvGetMock.mockReset();
  process.env.ORDERS_STORAGE = "memory";
  delete process.env.KV_REST_API_URL;
  delete process.env.KV_REST_API_TOKEN;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  delete process.env.VERCEL;
  delete process.env.VERCEL_ENV;
  process.env.ADMIN_RESET_SECRET = "test-admin-secret";
  process.env.OPERATOR_PIN = "test-pin-1234";
  process.env.OPERATOR_SESSION_SECRET = "test-session-secret";
  process.env.OPERATOR_ID = "operatore-test";
});

describe("R4 — errore nella verifica della revoca", () => {
  it("restituisce 503, non cancella e non scrive audit parziale", async () => {
    const create = await POST(req("POST", orderBody, { "x-forwarded-for": "10.60.0.1" }));
    expect(create.status).toBe(201);
    const created = (await create.json()) as { order: { id: string } };
    const orderId = created.order.id;

    const token = issueOperatorSession("operatore-test", "test-session-secret").token;
    kvGetMock.mockRejectedValue(new Error("Redis non raggiungibile"));

    const cancel = await PATCH(
      req(
        "PATCH",
        { id: orderId, action: "cancel" },
        { Authorization: `Bearer ${token}`, "x-forwarded-for": "10.60.0.2" },
      ),
    );
    expect(cancel.status).toBe(503);
    const body = (await cancel.json()) as { ok: boolean; error: string };
    expect(body.ok).toBe(false);
    expect(body.error).toContain("Verifica della revoca");

    const { orders } = await readOrdersState();
    const stored = orders.find((order) => order.id === orderId);
    expect(stored?.status).toBe("confirmed");
    expect(stored?.cancelledAt).toBeUndefined();
    expect(stored?.cancelledFrom).toBeUndefined();
    expect(stored?.cancelledBy).toBeUndefined();
    expect(stored?.cancelReason).toBeUndefined();
  });
});
