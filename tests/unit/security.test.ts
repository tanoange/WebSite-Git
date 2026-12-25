import { beforeEach, describe, expect, it } from "vitest";
import type { NextRequest } from "next/server";
import { DELETE, GET } from "@/app/api/orders/route";
import { POST as DEMO_RESET } from "@/app/api/demo/reset/route";
import { resetMemoryStore } from "@/lib/store";

const DEMO_URL = "http://127.0.0.1/api/demo/reset";
const BASE = "http://127.0.0.1/api/orders";

let ipCounter = 0;
function nextIp(): string {
  ipCounter += 1;
  return `10.50.${Math.floor(ipCounter / 200)}.${(ipCounter % 200) + 1}`;
}

function demoReq(headers: Record<string, string> = {}): NextRequest {
  return new Request(DEMO_URL, {
    method: "POST",
    headers: { "x-forwarded-for": nextIp(), ...headers },
  }) as unknown as NextRequest;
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
  delete process.env.DEMO_RESET_TOKEN;
  process.env.ADMIN_RESET_SECRET = "test-admin-secret";
});

describe("reset demo — protezione e autorizzazione", () => {
  it("bloccato in produzione (VERCEL_ENV=production) → 403", async () => {
    process.env.VERCEL_ENV = "production";
    const res = await DEMO_RESET(demoReq());
    expect(res.status).toBe(403);
  });

  it("disattivabile con DISABLE_DEMO_RESET=1 → 403", async () => {
    process.env.DISABLE_DEMO_RESET = "1";
    const res = await DEMO_RESET(demoReq());
    expect(res.status).toBe(403);
  });

  it("DEMO_RESET_TOKEN configurato: senza credenziale 401, errata 403, corretta 200", async () => {
    process.env.DEMO_RESET_TOKEN = "demo-token-segreto";
    expect((await DEMO_RESET(demoReq())).status).toBe(401);
    expect((await DEMO_RESET(demoReq({ "x-demo-reset-token": "sbagliato" }))).status).toBe(403);
    expect(
      (await DEMO_RESET(demoReq({ Authorization: "Bearer sbagliato" }))).status,
    ).toBe(403);
    const ok = await DEMO_RESET(demoReq({ "x-demo-reset-token": "demo-token-segreto" }));
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { orders: unknown[] };
    expect(body.orders).toHaveLength(4);
  });

  it("Origin di un altro sito → 403; stessa origine → 200", async () => {
    const cross = await DEMO_RESET(demoReq({ Origin: "https://sito-esterno.example" }));
    expect(cross.status).toBe(403);
    const same = await DEMO_RESET(demoReq({ Origin: "http://127.0.0.1" }));
    expect(same.status).toBe(200);
  });

  it("rate limit: dopo 10 reset nella finestra → 429", async () => {
    const ip = "10.50.88.88";
    for (let i = 0; i < 10; i += 1) {
      const res = await DEMO_RESET(
        new Request(DEMO_URL, { method: "POST", headers: { "x-forwarded-for": ip, Origin: "http://127.0.0.1" } }) as unknown as NextRequest,
      );
      expect(res.status).toBe(200);
    }
    const blocked = await DEMO_RESET(
      new Request(DEMO_URL, { method: "POST", headers: { "x-forwarded-for": ip, Origin: "http://127.0.0.1" } }) as unknown as NextRequest,
    );
    expect(blocked.status).toBe(429);
  });
});

describe("DELETE /api/orders — credenziali amministrative", () => {
  it("senza credenziale → 401; credenziale errata → 403; segreto mancante → 403", async () => {
    expect((await DELETE(new Request(BASE, { method: "DELETE" }) as unknown as NextRequest)).status).toBe(401);
    expect(
      (
        await DELETE(
          new Request(BASE, { method: "DELETE", headers: { "x-admin-token": "errato" } }) as unknown as NextRequest,
        )
      ).status,
    ).toBe(403);

    delete process.env.ADMIN_RESET_SECRET;
    const missing = await DELETE(
      new Request(BASE, {
        method: "DELETE",
        headers: { "x-admin-token": "qualsiasi" },
      }) as unknown as NextRequest,
    );
    expect(missing.status).toBe(403);
  });

  it("credenziale valida via Bearer → 200 e reset a 4 ordini demo", async () => {
    const res = await DELETE(
      new Request(BASE, {
        method: "DELETE",
        headers: { Authorization: "Bearer test-admin-secret" },
      }) as unknown as NextRequest,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { orders: unknown[] };
    expect(body.orders).toHaveLength(4);
    const get = await GET(new Request(BASE) as unknown as NextRequest);
    expect(get.status).toBe(200);
  });
});

describe("demo reset — fail-closed Preview/Production/dev", () => {
  beforeEach(() => {
    resetMemoryStore();
    process.env.ORDERS_STORAGE = "memory";
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.DISABLE_DEMO_RESET;
    delete process.env.DEMO_RESET_TOKEN;
    process.env.ADMIN_RESET_SECRET = "test-admin-secret";
  });

  it("Preview senza token configurato → 403 (disabilitato)", async () => {
    process.env.VERCEL = "1";
    process.env.VERCEL_ENV = "preview";
    delete process.env.DEMO_RESET_TOKEN;
    const res = await DEMO_RESET(demoReq({ Origin: "http://127.0.0.1" }));
    expect(res.status).toBe(403);
  });

  it("Preview con token assente nella richiesta → 401", async () => {
    process.env.VERCEL = "1";
    process.env.VERCEL_ENV = "preview";
    process.env.DEMO_RESET_TOKEN = "demo-token-segreto";
    const res = await DEMO_RESET(demoReq({ Origin: "http://127.0.0.1" }));
    expect(res.status).toBe(401);
  });

  it("Preview con token errato → 403", async () => {
    process.env.VERCEL = "1";
    process.env.VERCEL_ENV = "preview";
    process.env.DEMO_RESET_TOKEN = "demo-token-segreto";
    const res = await DEMO_RESET(demoReq({ "x-demo-reset-token": "sbagliato", Origin: "http://127.0.0.1" }));
    expect(res.status).toBe(403);
  });

  it("Preview con token valido senza Origin → 403", async () => {
    process.env.VERCEL = "1";
    process.env.VERCEL_ENV = "preview";
    process.env.DEMO_RESET_TOKEN = "demo-token-segreto";
    const res = await DEMO_RESET(demoReq({ "x-demo-reset-token": "demo-token-segreto" }));
    expect(res.status).toBe(403);
  });

  it("Preview con token valido e Origin autorizzato → 200", async () => {
    process.env.VERCEL = "1";
    process.env.VERCEL_ENV = "preview";
    process.env.DEMO_RESET_TOKEN = "demo-token-segreto";
    const res = await DEMO_RESET(
      demoReq({ "x-demo-reset-token": "demo-token-segreto", Origin: "http://127.0.0.1" }),
    );
    expect(res.status).toBe(200);
  });

  it("Preview senza Origin e senza token → 403", async () => {
    process.env.VERCEL = "1";
    process.env.VERCEL_ENV = "preview";
    delete process.env.DEMO_RESET_TOKEN;
    const res = await DEMO_RESET(demoReq());
    expect(res.status).toBe(403);
  });

  it("Production → 403", async () => {
    process.env.VERCEL = "1";
    process.env.VERCEL_ENV = "production";
    process.env.DEMO_RESET_TOKEN = "demo-token-segreto";
    const res = await DEMO_RESET(demoReq({ "x-demo-reset-token": "demo-token-segreto", Origin: "http://127.0.0.1" }));
    expect(res.status).toBe(403);
  });

  it("locale/dev senza Origin → 200 (pulsante demo same-origin)", async () => {
    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;
    const res = await DEMO_RESET(demoReq());
    expect(res.status).toBe(200);
  });

  it("locale/dev con Origin della stessa origine → 200", async () => {
    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;
    const res = await DEMO_RESET(demoReq({ Origin: "http://127.0.0.1" }));
    expect(res.status).toBe(200);
  });
});
