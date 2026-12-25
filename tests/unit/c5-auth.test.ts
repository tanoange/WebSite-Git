import { beforeEach, describe, expect, it } from "vitest";
import type { NextRequest } from "next/server";
import { GET, PATCH, POST } from "@/app/api/orders/route";
import { DELETE as OPERATOR_LOGOUT, POST as OPERATOR_LOGIN } from "@/app/api/operator/session/route";
import { issueOperatorSession } from "@/lib/auth";
import { resetMemoryStore } from "@/lib/store";

const BASE = "http://127.0.0.1/api/orders";
const OPERATOR_URL = "http://127.0.0.1/api/operator/session";

let ipCounter = 0;
function nextIp(): string {
  ipCounter += 1;
  return `10.20.${Math.floor(ipCounter / 200)}.${(ipCounter % 200) + 1}`;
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

async function createOrder(extra: Record<string, unknown> = {}): Promise<string> {
  const res = await POST(req(BASE, "POST", { ...orderBody, ...extra }, { "x-forwarded-for": nextIp() }));
  expect(res.status).toBe(201);
  const data = (await res.json()) as { order: { id: string } };
  return data.order.id;
}

async function statusOf(id: string): Promise<string> {
  const res = await GET(new Request(BASE) as unknown as NextRequest);
  const data = (await res.json()) as { orders: { id: string; status: string }[] };
  return data.orders.find((order) => order.id === id)?.status ?? "unknown";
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

async function login(pin = "test-pin-1234", ip = nextIp()) {
  const res = await OPERATOR_LOGIN(
    req(OPERATOR_URL, "POST", { pin }, { "x-forwarded-for": ip }),
  );
  const data = (await res.json()) as {
    ok?: boolean;
    token?: string;
    operatorId?: string;
    expiresAt?: number;
    error?: string;
  };
  return { res, data };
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

describe("C5 — login operatore e sessione", () => {
  it("PIN corretto → 200 con token, operatorId, expiresAt; PIN errato → 401", async () => {
    const bad = await login("pin-sbagliato");
    expect(bad.res.status).toBe(401);
    expect(bad.data.token).toBeUndefined();

    const good = await login();
    expect(good.res.status).toBe(200);
    expect(good.data.ok).toBe(true);
    expect(typeof good.data.token).toBe("string");
    expect(good.data.operatorId).toBe("operatore-test");
    expect(typeof good.data.expiresAt).toBe("number");
  });

  it("segreti mancanti: login 503 e nessun fallback su ADMIN_RESET_SECRET o Redis", async () => {
    delete process.env.OPERATOR_SESSION_SECRET;
    process.env.KV_REST_API_TOKEN = "redis-token-non-usare";
    const res = await login();
    expect(res.res.status).toBe(503);
    expect(res.data.token).toBeUndefined();
  });

  it("rate limit login: dopo 10 tentativi nella finestra → 429", async () => {
    const ip = "10.20.99.9";
    for (let i = 0; i < 10; i += 1) {
      const attempt = await login("sbagliato", ip);
      expect(attempt.res.status).toBe(401);
    }
    const limited = await login("sbagliato", ip);
    expect(limited.res.status).toBe(429);
  });

  it("logout revoca il token; token revocato → 403", async () => {
    const id = await createOrder();
    await toDelivering(id);
    const { data } = await login();
    const auth = { Authorization: `Bearer ${data.token}` };

    const logout = await OPERATOR_LOGOUT(
      new Request(OPERATOR_URL, { method: "DELETE", headers: auth }) as unknown as NextRequest,
    );
    expect(logout.status).toBe(200);
    const logoutBody = (await logout.json()) as { revoked: boolean };
    expect(logoutBody.revoked).toBe(true);

    const after = await patch({ id, action: "cancel", cancelReason: "dopo revoca" }, auth);
    expect(after.res.status).toBe(403);
  });
});

describe("C5 — cancellazione da IN CONSEGNA", () => {
  it("con motivo e token valido → 200, cancelledBy dall'identità verificata", async () => {
    const id = await createOrder();
    await toDelivering(id);
    const { data } = await login();
    const ok = await patch(
      { id, action: "cancel", cancelReason: "Cliente irreperibile" },
      { Authorization: `Bearer ${data.token}` },
    );
    expect(ok.res.status).toBe(200);
    const order = ok.data.order as Record<string, unknown>;
    expect(order.status).toBe("cancelled");
    expect(order.cancelledFrom).toBe("delivering");
    expect(order.cancelledBy).toBe("operatore-test");
    expect(order.cancelReason).toBe("Cliente irreperibile");
    expect(typeof order.cancelledAt).toBe("number");
  });

  it("motivo mancante → 400; motivo di soli spazi → 400", async () => {
    const id = await createOrder();
    await toDelivering(id);
    const { data } = await login();
    const auth = { Authorization: `Bearer ${data.token}` };
    expect((await patch({ id, action: "cancel", cancelReason: "" }, auth)).res.status).toBe(400);
    expect((await patch({ id, action: "cancel" }, auth)).res.status).toBe(400);
    expect((await patch({ id, action: "cancel", cancelReason: "   " }, auth)).res.status).toBe(400);
  });

  it("senza token → 401; token contraffatto o firmato con altro segreto → 403", async () => {
    const id = await createOrder();
    await toDelivering(id);
    expect((await patch({ id, action: "cancel", cancelReason: "test" })).res.status).toBe(401);
    expect(
      (await patch({ id, action: "cancel", cancelReason: "test" }, { Authorization: "Bearer fake.token" }))
        .res.status,
    ).toBe(403);

    const forged = issueOperatorSession("operatore-test", "altro-segreto");
    expect(
      (
        await patch(
          { id, action: "cancel", cancelReason: "test" },
          { Authorization: `Bearer ${forged.token}` },
        )
      ).res.status,
    ).toBe(403);

    const valid = await login();
    const [body, signature] = valid.data.token!.split(".");
    const tampered = `${body}.${signature.slice(0, -2)}xx`;
    expect(
      (
        await patch(
          { id, action: "cancel", cancelReason: "test" },
          { Authorization: `Bearer ${tampered}` },
        )
      ).res.status,
    ).toBe(403);
  });

  it("token scaduto → 401", async () => {
    const id = await createOrder();
    await toDelivering(id);
    const expired = issueOperatorSession(
      "operatore-test",
      "test-session-secret",
      Date.now() - 2 * 60 * 60 * 1000,
      60,
    );
    const res = await patch(
      { id, action: "cancel", cancelReason: "test" },
      { Authorization: `Bearer ${expired.token}` },
    );
    expect(res.res.status).toBe(401);
    expect(String(res.data.error)).toContain("scaduta");
  });

  it("spoofing di cancelledBy/cancelAuthorized nel body: ignorati", async () => {
    const id = await createOrder();
    await toDelivering(id);
    const noAuth = await patch({
      id,
      action: "cancel",
      cancelReason: "tentativo",
      cancelledBy: "admin",
      cancelAuthorized: true,
    });
    expect(noAuth.res.status).toBe(401);

    const { data } = await login();
    const ok = await patch(
      {
        id,
        action: "cancel",
        cancelReason: "Cliente assente",
        cancelledBy: "admin",
        cancelAuthorized: false,
      },
      { Authorization: `Bearer ${data.token}` },
    );
    expect(ok.res.status).toBe(200);
    expect((ok.data.order as Record<string, unknown>).cancelledBy).toBe("operatore-test");
  });

  it("segreti mancanti: token non verificabile → 403", async () => {
    const id = await createOrder();
    await toDelivering(id);
    const { data } = await login();
    delete process.env.OPERATOR_SESSION_SECRET;
    const res = await patch(
      { id, action: "cancel", cancelReason: "test" },
      { Authorization: `Bearer ${data.token}` },
    );
    expect(res.res.status).toBe(403);
  });

  it("R4: C1-C4 senza token 401; token scaduto 401; token invalido 403; stato invariato", async () => {
    const future = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const scheduled = await createOrder({ scheduledDate: future });
    const confirmed = await createOrder();
    const preparing = await createOrder();
    expect((await patch({ id: preparing, action: "bake" })).res.status).toBe(200);
    const ready = await createOrder();
    expect((await patch({ id: ready, action: "bake" })).res.status).toBe(200);
    expect((await patch({ id: ready, action: "ready" })).res.status).toBe(200);

    const expired = issueOperatorSession(
      "operatore-test",
      "test-session-secret",
      Date.now() - 2 * 60 * 60 * 1000,
      60,
    );
    const cases: { id: string; status: string }[] = [
      { id: scheduled, status: "scheduled" },
      { id: confirmed, status: "confirmed" },
      { id: preparing, status: "preparing" },
      { id: ready, status: "ready" },
    ];

    for (const entry of cases) {
      expect((await patch({ id: entry.id, action: "cancel" })).res.status).toBe(401);
      expect(
        (
          await patch(
            { id: entry.id, action: "cancel" },
            { Authorization: `Bearer ${expired.token}` },
          )
        ).res.status,
      ).toBe(401);
      expect(
        (
          await patch(
            { id: entry.id, action: "cancel" },
            { Authorization: "Bearer fake.token" },
          )
        ).res.status,
      ).toBe(403);
      expect(await statusOf(entry.id)).toBe(entry.status);
    }
  });

  it("R4: token valido per C1-C4, cancelledBy dal server e spoofing ignorato", async () => {
    const first = await createOrder();
    const { data } = await login();
    const auth = { Authorization: `Bearer ${data.token}` };
    const cancelled = await patch({ id: first, action: "cancel" }, auth);
    expect(cancelled.res.status).toBe(200);
    expect((cancelled.data.order as Record<string, unknown>).cancelledBy).toBe("operatore-test");
    expect((cancelled.data.order as Record<string, unknown>).cancelledFrom).toBe("confirmed");

    const second = await createOrder();
    const spoof = await patch(
      {
        id: second,
        action: "cancel",
        cancelledBy: "admin",
        cancelAuthorized: true,
      },
      auth,
    );
    expect(spoof.res.status).toBe(200);
    expect((spoof.data.order as Record<string, unknown>).cancelledBy).toBe("operatore-test");
  });

  it("R4: token revocato su C1-C4 → 403 e stato invariato", async () => {
    const id = await createOrder();
    const { data } = await login();
    const auth = { Authorization: `Bearer ${data.token}` };
    const logout = await OPERATOR_LOGOUT(
      new Request(OPERATOR_URL, { method: "DELETE", headers: auth }) as unknown as NextRequest,
    );
    expect(logout.status).toBe(200);
    expect((await patch({ id, action: "cancel" }, auth)).res.status).toBe(403);
    expect(await statusOf(id)).toBe("confirmed");
  });

  it("R4: ADMIN_RESET_SECRET e x-admin-token da soli non cancellano", async () => {
    const id = await createOrder();
    expect((await patch({ id, action: "cancel" }, { "x-admin-token": "test-admin-secret" })).res.status).toBe(401);
    expect((await patch({ id, action: "cancel" }, { Authorization: "Bearer test-admin-secret" })).res.status).toBe(403);
    expect(await statusOf(id)).toBe("confirmed");
  });
});

describe("C5 — revoca atomica con commit della cancellazione", () => {
  it("token revocato non può autorizzare un commit di cancellazione", async () => {
    const id = await createOrder();
    await toDelivering(id);
    const { data } = await login();
    const auth = { Authorization: `Bearer ${data.token}` };

    // Revoca prima del commit: il commit deve rifiutare.
    const logout = await OPERATOR_LOGOUT(
      new Request(OPERATOR_URL, { method: "DELETE", headers: auth }) as unknown as NextRequest,
    );
    expect(logout.status).toBe(200);

    const after = await patch({ id, action: "cancel", cancelReason: "dopo revoca" }, auth);
    expect(after.res.status).toBe(403);

    const orders = (await (await (await import("@/app/api/orders/route")).GET(new Request(BASE) as unknown as NextRequest)).json()) as { orders: { id: string; status: string }[] };
    const final = orders.orders.find((o) => o.id === id);
    expect(final?.status).toBe("delivering");
  });

  it("interleaving cancellazione e logout: nessun commit dopo revoca", async () => {
    const id = await createOrder();
    await toDelivering(id);
    const { data } = await login();
    const auth = { Authorization: `Bearer ${data.token}` };

    const [cancelRes, logoutRes] = await Promise.all([
      patch({ id, action: "cancel", cancelReason: "race" }, auth),
      OPERATOR_LOGOUT(new Request(OPERATOR_URL, { method: "DELETE", headers: auth }) as unknown as NextRequest),
    ]);
    expect(logoutRes.status).toBe(200);
    // Il cancel può essere 200 (se committato prima della revoca) o 403 (se revocato prima).
    expect([200, 403]).toContain(cancelRes.res.status);
    if (cancelRes.res.status === 403) {
      const orders = (await (await (await import("@/app/api/orders/route")).GET(new Request(BASE) as unknown as NextRequest)).json()) as { orders: { id: string; status: string }[] };
      const final = orders.orders.find((o) => o.id === id);
      expect(final?.status).toBe("delivering");
    }
  });
});
