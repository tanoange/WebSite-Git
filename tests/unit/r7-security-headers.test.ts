import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { POST as OPERATOR_LOGIN } from "@/app/api/operator/session/route";
import { resetMemoryStore } from "@/lib/store";

const OPERATOR_URL = "http://127.0.0.1/api/operator/session";

type HeaderRule = { source: string; headers: { key: string; value: string }[] };
type NextConfigShape = {
  poweredByHeader?: boolean;
  headers?: () => Promise<HeaderRule[]>;
};

// Importa next.config con NODE_ENV controllato: la CSP dipende dall'ambiente al caricamento.
async function loadConfig(nodeEnv: string): Promise<NextConfigShape> {
  vi.resetModules();
  vi.stubEnv("NODE_ENV", nodeEnv);
  const mod = (await import("../../next.config")) as { default: NextConfigShape };
  return mod.default;
}

async function headersFor(nodeEnv: string): Promise<Record<string, string>> {
  const config = await loadConfig(nodeEnv);
  expect(typeof config.headers).toBe("function");
  const rules = await config.headers!();
  expect(rules).toHaveLength(1);
  expect(rules[0]!.source).toBe("/:path*");
  return Object.fromEntries(rules[0]!.headers.map((h) => [h.key.toLowerCase(), h.value]));
}

function directives(csp: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const part of csp.split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const [name, ...values] = trimmed.split(/\s+/);
    map.set(name!, values.join(" "));
  }
  return map;
}

beforeEach(() => {
  resetMemoryStore();
  process.env.ORDERS_STORAGE = "memory";
  delete process.env.KV_REST_API_URL;
  delete process.env.KV_REST_API_TOKEN;
  process.env.OPERATOR_PIN = "test-pin-1234";
  process.env.OPERATOR_SESSION_SECRET = "test-session-secret";
  process.env.OPERATOR_ID = "operatore-test";
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("R7 — security headers in next.config", () => {
  it("presenza di tutte le intestazioni per /:path*", async () => {
    const headers = await headersFor("production");
    expect(headers["content-security-policy"]).toBeTruthy();
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["permissions-policy"]).toBe("camera=(), microphone=(), geolocation=(), payment=()");
    expect(headers["cross-origin-opener-policy"]).toBe("same-origin");
  });

  it("direttive CSP in produzione, senza origini esterne", async () => {
    const headers = await headersFor("production");
    const csp = directives(headers["content-security-policy"]!);
    expect(csp.get("default-src")).toBe("'self'");
    expect(csp.get("script-src")).toBe("'self' 'unsafe-inline'");
    expect(csp.get("style-src")).toBe("'self' 'unsafe-inline'");
    expect(csp.get("img-src")).toBe("'self' data: blob:");
    expect(csp.get("font-src")).toBe("'self'");
    expect(csp.get("connect-src")).toBe("'self'");
    expect(csp.get("object-src")).toBe("'none'");
    expect(csp.get("base-uri")).toBe("'self'");
    expect(csp.get("form-action")).toBe("'self'");
    expect(csp.get("frame-ancestors")).toBe("'none'");
    expect(csp.has("upgrade-insecure-requests")).toBe(true);
    expect(headers["content-security-policy"]).not.toMatch(/https?:\/\//);
  });

  it("unsafe-eval solo in development; upgrade-insecure-requests assente in development", async () => {
    const prod = directives((await headersFor("production"))["content-security-policy"]!);
    expect(prod.get("script-src")).not.toContain("unsafe-eval");

    const devHeaders = await headersFor("development");
    const dev = directives(devHeaders["content-security-policy"]!);
    expect(dev.get("script-src")).toBe("'self' 'unsafe-inline' 'unsafe-eval'");
    expect(dev.has("upgrade-insecure-requests")).toBe(false);
    // Le altre direttive restano identiche in development.
    for (const name of ["default-src", "style-src", "img-src", "font-src", "connect-src", "object-src", "base-uri", "form-action", "frame-ancestors"]) {
      expect(dev.get(name)).toBe(prod.get(name));
    }
  });

  it("poweredByHeader === false e configurazione esistente preservata", async () => {
    const config = (await loadConfig("production")) as NextConfigShape & {
      cacheComponents?: boolean;
      partialPrefetching?: boolean;
    };
    expect(config.poweredByHeader).toBe(false);
    expect(config.cacheComponents).toBe(true);
    expect(config.partialPrefetching).toBe(true);
  });
});

describe("R7 — Cache-Control no-store sulla risposta positiva del login", () => {
  it("login valido: 200, corpo invariato, Cache-Control no-store", async () => {
    const req = new Request(OPERATOR_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "10.80.0.1" },
      body: JSON.stringify({ pin: "test-pin-1234" }),
    }) as unknown as NextRequest;
    const res = await OPERATOR_LOGIN(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const data = (await res.json()) as Record<string, unknown>;
    expect(data.ok).toBe(true);
    expect(typeof data.token).toBe("string");
    expect(data.operatorId).toBe("operatore-test");
    expect(typeof data.expiresAt).toBe("number");
  });

  it("le risposte di errore restano invariate (401 e 429)", async () => {
    const make = (pin: string, ip: string) =>
      new Request(OPERATOR_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": ip },
        body: JSON.stringify({ pin }),
      }) as unknown as NextRequest;

    const bad = await OPERATOR_LOGIN(make("pin-sbagliato", "10.80.0.2"));
    expect(bad.status).toBe(401);
    expect(((await bad.json()) as { error?: string }).error).toBe("Credenziale operatore non valida.");

    for (let i = 0; i < 9; i += 1) {
      expect((await OPERATOR_LOGIN(make("pin-sbagliato", "10.80.0.2"))).status).toBe(401);
    }
    const limited = await OPERATOR_LOGIN(make("pin-sbagliato", "10.80.0.2"));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("60");
    expect(limited.headers.get("cache-control")).toBeNull();
  });
});
