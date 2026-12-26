import { beforeEach, describe, expect, it } from "vitest";
import type { NextRequest } from "next/server";
import { PATCH, POST } from "@/app/api/orders/route";
import { POST as OPERATOR_LOGIN } from "@/app/api/operator/session/route";
import { readOrdersState, resetMemoryStore } from "@/lib/store";

const BASE = "http://127.0.0.1/api/orders";
const OPERATOR_URL = "http://127.0.0.1/api/operator/session";

let ipCounter = 0;
function nextIp(): string {
  ipCounter += 1;
  return `10.30.${Math.floor(ipCounter / 200)}.${(ipCounter % 200) + 1}`;
}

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

async function createOrder(): Promise<string> {
  const res = await POST(req(BASE, "POST", orderBody, { "x-forwarded-for": nextIp() }));
  expect(res.status).toBe(201);
  const data = (await res.json()) as { order: { id: string } };
  return data.order.id;
}

async function patch(body: Record<string, unknown>, headers: Record<string, string> = {}) {
  const res = await PATCH(req(BASE, "PATCH", body, headers));
  return { res, data: (await res.json()) as Record<string, unknown> };
}

async function toDelivering(id: string) {
  expect((await patch({ id, action: "bake" })).res.status).toBe(200);
  expect((await patch({ id, action: "ready" })).res.status).toBe(200);
  expect((await patch({ id, action: "dispatch" })).res.status).toBe(200);
}

async function operatorAuth(): Promise<Record<string, string>> {
  const res = await OPERATOR_LOGIN(
    req(OPERATOR_URL, "POST", { pin: "test-pin-1234" }, { "x-forwarded-for": nextIp() }),
  );
  expect(res.status).toBe(200);
  const data = (await res.json()) as { token: string };
  return { Authorization: `Bearer ${data.token}` };
}

async function storedOrder(id: string) {
  const { orders } = await readOrdersState();
  return orders.find((order) => order.id === id);
}

function expectNoAudit(order: Awaited<ReturnType<typeof storedOrder>>) {
  expect(order?.cancelledAt).toBeUndefined();
  expect(order?.cancelledFrom).toBeUndefined();
  expect(order?.cancelledBy).toBeUndefined();
  expect(order?.cancelReason).toBeUndefined();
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
  process.env.ADMIN_RESET_SECRET = "test-admin-secret";
  process.env.OPERATOR_PIN = "test-pin-1234";
  process.env.OPERATOR_SESSION_SECRET = "test-session-secret";
  process.env.OPERATOR_ID = "operatore-test";
});

describe("R5 — limite server-side del motivo di cancellazione", () => {
  it("C5 con 240 caratteri (multibyte) → 200 e motivo salvato intero", async () => {
    const id = await createOrder();
    await toDelivering(id);
    const auth = await operatorAuth();
    const reason = "à".repeat(240);

    const result = await patch({ id, action: "cancel", cancelReason: reason }, auth);
    expect(result.res.status).toBe(200);
    const stored = await storedOrder(id);
    expect(stored?.status).toBe("cancelled");
    expect(stored?.cancelReason).toBe(reason);
  });

  it("C5 con 240 emoji (2 unità UTF-16 ciascuna) → 200: si contano i caratteri, non le unità", async () => {
    const id = await createOrder();
    await toDelivering(id);
    const auth = await operatorAuth();
    const reason = "🍕".repeat(240);
    expect(reason.length).toBe(480);

    const result = await patch({ id, action: "cancel", cancelReason: reason }, auth);
    expect(result.res.status).toBe(200);
    expect((await storedOrder(id))?.cancelReason).toBe(reason);
  });

  it("C5 con 241 caratteri → 400, nessuna modifica a ordine e audit", async () => {
    const id = await createOrder();
    await toDelivering(id);
    const auth = await operatorAuth();

    const result = await patch({ id, action: "cancel", cancelReason: "a".repeat(241) }, auth);
    expect(result.res.status).toBe(400);
    expect(String(result.data.error)).toContain("troppo lungo");

    const stored = await storedOrder(id);
    expect(stored?.status).toBe("delivering");
    expectNoAudit(stored);
  });

  it("C5 con 241 emoji → 400", async () => {
    const id = await createOrder();
    await toDelivering(id);
    const auth = await operatorAuth();

    const result = await patch({ id, action: "cancel", cancelReason: "🍕".repeat(241) }, auth);
    expect(result.res.status).toBe(400);
    expect((await storedOrder(id))?.status).toBe("delivering");
  });

  it("C1–C4 con motivo oltre il limite → 400, ordine resta confermato", async () => {
    const id = await createOrder();
    const auth = await operatorAuth();

    const result = await patch({ id, action: "cancel", cancelReason: "x".repeat(500) }, auth);
    expect(result.res.status).toBe(400);

    const stored = await storedOrder(id);
    expect(stored?.status).toBe("confirmed");
    expectNoAudit(stored);
  });

  it("motivo numerico o oggetto → 400, anche se non sarebbe obbligatorio (C1–C4)", async () => {
    const id = await createOrder();
    const auth = await operatorAuth();

    const numeric = await patch({ id, action: "cancel", cancelReason: 12345 }, auth);
    expect(numeric.res.status).toBe(400);
    expect(String(numeric.data.error)).toContain("non valido");

    const object = await patch({ id, action: "cancel", cancelReason: { testo: "x" } }, auth);
    expect(object.res.status).toBe(400);
    expect(String(object.data.error)).toContain("non valido");

    const nullValue = await patch({ id, action: "cancel", cancelReason: null }, auth);
    expect(nullValue.res.status).toBe(400);

    const stored = await storedOrder(id);
    expect(stored?.status).toBe("confirmed");
    expectNoAudit(stored);
  });

  it("C1–C4 senza motivo → comportamento invariato: 200 con cancelReason vuoto", async () => {
    const id = await createOrder();
    const auth = await operatorAuth();

    const result = await patch({ id, action: "cancel" }, auth);
    expect(result.res.status).toBe(200);

    const stored = await storedOrder(id);
    expect(stored?.status).toBe("cancelled");
    expect(stored?.cancelReason).toBe("");
    expect(typeof stored?.cancelledAt).toBe("number");
    expect(stored?.cancelledFrom).toBe("confirmed");
    expect(stored?.cancelledBy).toBe("operatore-test");
  });

  it("C5 senza motivo → 400, invariato rispetto a R4", async () => {
    const id = await createOrder();
    await toDelivering(id);
    const auth = await operatorAuth();

    const missing = await patch({ id, action: "cancel" }, auth);
    expect(missing.res.status).toBe(400);
    expect(String(missing.data.error)).toContain("serve un motivo");

    const blank = await patch({ id, action: "cancel", cancelReason: "   " }, auth);
    expect(blank.res.status).toBe(400);

    const stored = await storedOrder(id);
    expect(stored?.status).toBe("delivering");
    expectNoAudit(stored);
  });

  it("precedenza R4: senza token un motivo troppo lungo resta 401, con token valido è 400", async () => {
    const id = await createOrder();
    await toDelivering(id);
    const tooLong = "z".repeat(241);

    expect((await patch({ id, action: "cancel", cancelReason: tooLong })).res.status).toBe(401);

    const auth = await operatorAuth();
    expect((await patch({ id, action: "cancel", cancelReason: tooLong }, auth)).res.status).toBe(400);
  });

  it("M1: 230 caratteri utili + 70 spazi finali → 200, motivo salvato con 230 caratteri", async () => {
    const id = await createOrder();
    await toDelivering(id);
    const auth = await operatorAuth();
    const useful = "a".repeat(230);
    const reason = `${useful}${" ".repeat(70)}`;
    expect(reason.length).toBe(300);

    const result = await patch({ id, action: "cancel", cancelReason: reason }, auth);
    expect(result.res.status).toBe(200);

    const stored = await storedOrder(id);
    expect(stored?.status).toBe("cancelled");
    expect(stored?.cancelReason).toBe(useful);
    expect(stored?.cancelReason?.length).toBe(230);
  });

  it("M1: 50 spazi iniziali + 241 caratteri utili → 400, il trim non salva l'eccesso", async () => {
    const id = await createOrder();
    await toDelivering(id);
    const auth = await operatorAuth();
    const reason = `${" ".repeat(50)}${"c".repeat(241)}`;

    const result = await patch({ id, action: "cancel", cancelReason: reason }, auth);
    expect(result.res.status).toBe(400);
    expect(String(result.data.error)).toContain("troppo lungo");

    const stored = await storedOrder(id);
    expect(stored?.status).toBe("delivering");
    expectNoAudit(stored);
  });

  it("L1: C1–C4 con esattamente 240 caratteri → 200, limite incluso", async () => {
    const id = await createOrder();
    const auth = await operatorAuth();
    const reason = "d".repeat(240);

    const result = await patch({ id, action: "cancel", cancelReason: reason }, auth);
    expect(result.res.status).toBe(200);

    const stored = await storedOrder(id);
    expect(stored?.status).toBe("cancelled");
    expect(stored?.cancelReason).toBe(reason);
  });

  it("L2: C5 con motivo numerico → 400 con messaggio di tipo non valido", async () => {
    const id = await createOrder();
    await toDelivering(id);
    const auth = await operatorAuth();

    const result = await patch({ id, action: "cancel", cancelReason: 12345 }, auth);
    expect(result.res.status).toBe(400);
    expect(String(result.data.error)).toContain("non valido");

    const stored = await storedOrder(id);
    expect(stored?.status).toBe("delivering");
    expectNoAudit(stored);
  });
});
