import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import type { NextRequest } from "next/server";
import { DELETE as OPERATOR_LOGOUT, POST as OPERATOR_LOGIN } from "@/app/api/operator/session/route";
import { verifyOperatorToken } from "@/lib/auth";
import { resetMemoryStore } from "@/lib/store";

const OPERATOR_URL = "http://127.0.0.1/api/operator/session";
const SECRET = "test-session-secret";

function b64url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

// Costruisce un token firmato con un payload arbitrario (per provare casi che l'emittente non produce).
function signPayload(payload: unknown): string {
  const body = b64url(JSON.stringify(payload));
  const signature = b64url(createHmac("sha256", SECRET).update(body).digest());
  return `${body}.${signature}`;
}

function basePayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const nowSeconds = Math.floor(Date.now() / 1000);
  return {
    sub: "operatore-test",
    role: "operator",
    jti: "jti-r6-test",
    iat: nowSeconds,
    exp: nowSeconds + 1800,
    ...overrides,
  };
}

function loginRequest(pin: string, headers: Record<string, string> = {}): NextRequest {
  return new Request(OPERATOR_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify({ pin }),
  }) as unknown as NextRequest;
}

async function attemptLogin(pin: string, headers: Record<string, string> = {}) {
  const res = await OPERATOR_LOGIN(loginRequest(pin, headers));
  const data = (await res.json()) as { ok?: boolean; error?: string; token?: string };
  return { res, data };
}

// Esegue 10 tentativi falliti (401) e restituisce l'undicesimo (429 atteso).
async function exhaustLogin(headers: Record<string, string>) {
  for (let i = 0; i < 10; i += 1) {
    const attempt = await attemptLogin("pin-sbagliato", headers);
    expect(attempt.res.status).toBe(401);
  }
  return attemptLogin("pin-sbagliato", headers);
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
  process.env.OPERATOR_PIN = "test-pin-1234";
  process.env.OPERATOR_SESSION_SECRET = SECRET;
  process.env.OPERATOR_ID = "operatore-test";
});

describe("R6 — formato del token e claim iat", () => {
  it("token valido a due segmenti → accettato", () => {
    const result = verifyOperatorToken(signPayload(basePayload()), SECRET);
    expect(result.ok).toBe(true);
  });

  it("token con segmento aggiuntivo → 403", () => {
    const valid = signPayload(basePayload());
    for (const suffix of [".x", ".x.y", "."]) {
      const result = verifyOperatorToken(`${valid}${suffix}`, SECRET);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.code).toBe(403);
        expect(result.error).toBe("Credenziale non valida.");
      }
    }
  });

  it("token con un solo segmento → 403", () => {
    const result = verifyOperatorToken("solo-una-parte", SECRET);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe(403);
  });

  it("iat assente → 403", () => {
    const payload = basePayload();
    delete payload.iat;
    const result = verifyOperatorToken(signPayload(payload), SECRET);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe(403);
  });

  it("iat stringa → 403", () => {
    const payload = basePayload({ iat: String(Math.floor(Date.now() / 1000)) });
    const result = verifyOperatorToken(signPayload(payload), SECRET);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe(403);
  });

  it("iat nel futuro oltre 300 secondi → 403", () => {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const payload = basePayload({ iat: nowSeconds + 3600, exp: nowSeconds + 7200 });
    const result = verifyOperatorToken(signPayload(payload), SECRET);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe(403);
  });

  it("iat nel futuro entro 300 secondi → accettato", () => {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const payload = basePayload({ iat: nowSeconds + 120, exp: nowSeconds + 1800 });
    expect(verifyOperatorToken(signPayload(payload), SECRET).ok).toBe(true);
  });

  it("iat nel passato con exp valido → accettato", () => {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const payload = basePayload({ iat: nowSeconds - 600, exp: nowSeconds + 600 });
    expect(verifyOperatorToken(signPayload(payload), SECRET).ok).toBe(true);
  });

  it("token scaduto → resta 401, non 403", async () => {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const expired = signPayload(basePayload({ iat: nowSeconds - 3600, exp: nowSeconds - 60 }));
    const result = verifyOperatorToken(expired, SECRET);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe(401);
      expect(result.error).toBe("Credenziale scaduta.");
    }
    const res = await OPERATOR_LOGOUT(
      new Request(OPERATOR_URL, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${expired}` },
      }) as unknown as NextRequest,
    );
    expect(res.status).toBe(401);
  });

  it("token scaduto con iat nel futuro → 403 (formato prima della scadenza)", () => {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const payload = basePayload({ iat: nowSeconds + 3600, exp: nowSeconds - 60 });
    const result = verifyOperatorToken(signPayload(payload), SECRET);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe(403);
  });
});

describe("R6 — rate limit login, Retry-After e risoluzione IP", () => {
  it("l'undicesimo tentativo risponde 429 con Retry-After: 60 e corpo invariato", async () => {
    const limited = await exhaustLogin({ "x-forwarded-for": "10.70.0.1" });
    expect(limited.res.status).toBe(429);
    expect(limited.res.headers.get("retry-after")).toBe("60");
    expect(limited.data).toEqual({
      ok: false,
      error: "Troppi tentativi. Riprova tra un minuto.",
    });
  });

  it("fallback su x-real-ip quando x-forwarded-for manca", async () => {
    const limited = await exhaustLogin({ "x-real-ip": "10.70.1.1" });
    expect(limited.res.status).toBe(429);
    expect(limited.res.headers.get("retry-after")).toBe("60");
    // Un altro IP resta libero.
    const other = await attemptLogin("pin-sbagliato", { "x-real-ip": "10.70.1.2" });
    expect(other.res.status).toBe(401);
  });

  it("x-forwarded-for vuoto → usa x-real-ip", async () => {
    const headers = { "x-forwarded-for": "", "x-real-ip": "10.70.1.3" };
    for (let i = 0; i < 10; i += 1) {
      expect((await attemptLogin("pin-sbagliato", headers)).res.status).toBe(401);
    }
    // Lo stesso IP via x-real-ip è bloccato: il contatore è condiviso.
    const sameIp = await attemptLogin("pin-sbagliato", { "x-real-ip": "10.70.1.3" });
    expect(sameIp.res.status).toBe(429);
    const other = await attemptLogin("pin-sbagliato", { "x-real-ip": "10.70.1.4" });
    expect(other.res.status).toBe(401);
  });

  it("nessun header proxy → fallback local, 429 dopo 10 tentativi", async () => {
    const limited = await exhaustLogin({});
    expect(limited.res.status).toBe(429);
    expect(limited.res.headers.get("retry-after")).toBe("60");
  });

  it("IP molto lungo: tagliato a 80 caratteri, nessun errore", async () => {
    const longIp = `${"a".repeat(300)}-diverso`;
    const limited = await exhaustLogin({ "x-forwarded-for": longIp });
    expect(limited.res.status).toBe(429);
    // Un valore che differisce solo oltre gli 80 caratteri cade nello stesso contatore.
    const sameKey = await attemptLogin("pin-sbagliato", { "x-forwarded-for": `${"a".repeat(80)}-altro` });
    expect(sameKey.res.status).toBe(429);
    // Un valore con prefisso diverso resta libero.
    const other = await attemptLogin("pin-sbagliato", { "x-forwarded-for": `${"b".repeat(300)}-diverso` });
    expect(other.res.status).toBe(401);
  });

  it("contatori isolati tra IP differenti (x-forwarded-for)", async () => {
    for (let i = 0; i < 10; i += 1) {
      expect((await attemptLogin("pin-sbagliato", { "x-forwarded-for": "10.70.2.1" })).res.status).toBe(401);
    }
    const blocked = await attemptLogin("pin-sbagliato", { "x-forwarded-for": "10.70.2.1" });
    expect(blocked.res.status).toBe(429);
    const free = await attemptLogin("pin-sbagliato", { "x-forwarded-for": "10.70.2.2" });
    expect(free.res.status).toBe(401);
    const good = await attemptLogin("test-pin-1234", { "x-forwarded-for": "10.70.2.2" });
    expect(good.res.status).toBe(200);
  });

  it("header multipli in x-forwarded-for: usa il primo valore", async () => {
    const limited = await exhaustLogin({ "x-forwarded-for": "10.70.3.1, 198.51.100.1" });
    expect(limited.res.status).toBe(429);
    const sameFirst = await attemptLogin("pin-sbagliato", { "x-forwarded-for": "10.70.3.1" });
    expect(sameFirst.res.status).toBe(429);
    const other = await attemptLogin("pin-sbagliato", { "x-forwarded-for": "10.70.3.2, 198.51.100.1" });
    expect(other.res.status).toBe(401);
  });
});
