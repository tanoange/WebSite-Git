import { existsSync, readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import type { AddressInfo } from "node:net";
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

const upstreamUrl = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
const upstreamToken = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
const hasRedis = Boolean(upstreamUrl && upstreamToken);

// Fail-closed: in CI i test Redis sono obbligatori e non devono essere saltati.
const requireRedis = process.env.CI === "true" || process.env.REQUIRE_REDIS_TESTS === "1";
const describeRedis = hasRedis || requireRedis ? describe : describe.skip;
const REDIS_REQUIRED_MESSAGE =
  "Redis obbligatorio in CI: impostare KV_REST_API_URL/KV_REST_API_TOKEN (o UPSTASH_REDIS_REST_URL/UPSTASH_REDIS_REST_TOKEN).";

const { GET, POST } = await import("@/app/api/orders/route");
const { getRedis, ordersKey } = await import("@/lib/store");

const BASE = "http://127.0.0.1/api/orders";
const SET_LINE = "redis.call('SET', ordersKey, cjson.encode(persisted))";
const FAULT_SET_LINE = `redis.call('SET', ordersKey, cjson.encode(persisted), 'PIENNOLO_INJECTED_FAULT')`;

type FaultState = {
  mode: "pass" | "fail-set";
  /** Richieste EVAL che contengono lo script di commit (con la SET del blob). */
  commitEvalsSeen: number;
  /** Commit in cui la SET è stata alterata per fallire sul server Redis. */
  faultsInjected: number;
  /** Risposta di errore restituita da Redis al tentativo di SET alterato. */
  lastRedisError: string | null;
};

/**
 * Proxy HTTP locale verso Upstash Redis REST.
 * In modalità "fail-set" riscrive solo la riga SET dello script Lua di commit:
 * Redis esegue il vero script (letture incluse) e rifiuta il comando SET con un errore reale.
 * Nessun mock del percorso di scrittura: la scrittura raggiunge Redis e fallisce lì.
 */
function startProxy(upstream: string, state: FaultState): Promise<{ url: string; close: () => Promise<void> }> {
  const parsedUpstream = new URL(upstream);
  const transport = parsedUpstream.protocol === "http:" ? http : https;
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(chunk as Buffer));
    req.on("end", () => {
      const originalBody = Buffer.concat(chunks);
      let forwardBody = originalBody;
      if (req.method === "POST" && originalBody.length > 0) {
        try {
          // Il client Upstash invia una lista di comandi: [["eval", script, numkeys, ...]].
          const parsedBody = JSON.parse(originalBody.toString("utf8")) as unknown;
          const commands = Array.isArray(parsedBody)
            ? Array.isArray(parsedBody[0])
              ? (parsedBody as unknown[][])
              : [parsedBody as unknown[]]
            : [];
          let rewritten = false;
          for (const command of commands) {
            if (!Array.isArray(command)) continue;
            if (String(command[0]).toLowerCase() !== "eval") continue;
            const script = String(command[1] ?? "");
            if (!script.includes(SET_LINE)) continue;
            state.commitEvalsSeen += 1;
            if (state.mode === "fail-set") {
              command[1] = script.replace(SET_LINE, FAULT_SET_LINE);
              rewritten = true;
              state.faultsInjected += 1;
            }
          }
          if (rewritten) {
            forwardBody = Buffer.from(JSON.stringify(parsedBody), "utf8");
          }
        } catch {
          // Corpo non JSON: inoltrato invariato.
        }
      }
      const headers: Record<string, string | string[] | undefined> = { ...req.headers };
      delete headers.host;
      headers["content-length"] = String(forwardBody.length);
      const upstreamReq = transport.request(
        {
          protocol: parsedUpstream.protocol,
          hostname: parsedUpstream.hostname,
          port: parsedUpstream.port || (parsedUpstream.protocol === "http:" ? 80 : 443),
          path: req.url || "/",
          method: req.method,
          headers,
        },
        (upstreamRes) => {
          const responseChunks: Buffer[] = [];
          upstreamRes.on("data", (chunk) => responseChunks.push(chunk as Buffer));
          upstreamRes.on("end", () => {
            const responseBody = Buffer.concat(responseChunks);
            if (state.mode === "fail-set") {
              const text = responseBody.toString("utf8");
              if ((upstreamRes.statusCode ?? 0) >= 400 || text.includes("error")) {
                state.lastRedisError = text.slice(0, 300);
              }
            }
            res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
            res.end(responseBody);
          });
        },
      );
      upstreamReq.on("error", (error) => {
        res.writeHead(502, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: error.message }));
      });
      upstreamReq.end(forwardBody);
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address() as AddressInfo;
      resolve({
        url: `http://127.0.0.1:${address.port}`,
        close: () => new Promise<void>((done) => server.close(() => done())),
      });
    });
  });
}

const state: FaultState = {
  mode: "pass",
  commitEvalsSeen: 0,
  faultsInjected: 0,
  lastRedisError: null,
};

let proxy: { url: string; close: () => Promise<void> } | null = null;
let ipCounter = 0;

function nextIp(): string {
  ipCounter += 1;
  return `10.97.${Math.floor(ipCounter / 200)}.${(ipCounter % 200) + 1}`;
}

function postReq(body: unknown, key: string): NextRequest {
  return new Request(BASE, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": nextIp(),
      "Idempotency-Key": key,
    },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

const orderBody = {
  customerName: "Cliente Fault Injection",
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

async function rawBoard(): Promise<string> {
  const redis = getRedis();
  if (!redis) throw new Error("Redis non configurato");
  const raw = await redis.get(ordersKey());
  return JSON.stringify(raw ?? null);
}

describeRedis("Redis reale — fault injection sul comando SET del commit", () => {
  beforeAll(async () => {
    if (!hasRedis) throw new Error(REDIS_REQUIRED_MESSAGE);
    // Stato persistente sul namespace sacrificabile, non sulla chiave della Preview.
    delete process.env.ORDERS_STORAGE;
    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;
    process.env.ORDERS_REDIS_KEY = `vitest:fault:${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    proxy = await startProxy(upstreamUrl, state);
    process.env.KV_REST_API_URL = proxy.url;
    process.env.KV_REST_API_TOKEN = upstreamToken;
    process.env.UPSTASH_REDIS_REST_URL = proxy.url;
    process.env.UPSTASH_REDIS_REST_TOKEN = upstreamToken;
  });

  afterAll(async () => {
    if (proxy) {
      process.env.KV_REST_API_URL = upstreamUrl;
      process.env.UPSTASH_REDIS_REST_URL = upstreamUrl;
    }
    const redis = getRedis();
    if (redis) {
      await redis.del(ordersKey());
      await redis.del(`idem:orders:vitest-fault-seed`);
    }
    if (proxy) {
      await proxy.close();
      proxy = null;
    }
  });

  beforeEach(async () => {
    state.mode = "pass";
    const redis = getRedis();
    if (!redis) throw new Error("Redis non configurato");
    await redis.del(ordersKey());
  });

  it("SET fallita nel commit: 500, nessuno stato parziale, versione e idempotenza invariate, retry riuscito", async () => {
    const redis = getRedis();
    expect(redis).not.toBeNull();
    expect(await redis!.ping()).toBe("PONG");

    // 1. Stato iniziale noto: un ordine valido committato con successo (versione 1).
    const seedKey = `vitest-fault-seed`;
    const seed = await POST(postReq(orderBody, seedKey));
    expect(seed.status).toBe(201);
    const seedBody = (await seed.json()) as { order: { id: string } };
    const rawAfterSeed = await rawBoard();
    const parsedSeed = JSON.parse(rawAfterSeed) as { version: number; orders: unknown[]; idempotency: Record<string, unknown> };
    expect(parsedSeed.version).toBe(1);
    expect(parsedSeed.orders).toHaveLength(5);
    expect(Object.keys(parsedSeed.idempotency)).toHaveLength(1);

    // 2. Fault injection: il payload raggiunge Redis e il comando SET dello script fallisce.
    state.mode = "fail-set";
    const evalsBefore = state.commitEvalsSeen;
    const faultsBefore = state.faultsInjected;
    const faultKey = `vitest-fault-${Date.now()}-a`;
    const failed = await POST(
      postReq({ ...orderBody, customerName: "Cliente Fault Injection A" }, faultKey),
    );
    expect(failed.status).toBe(500);
    expect(state.commitEvalsSeen).toBeGreaterThan(evalsBefore);
    expect(state.faultsInjected).toBe(faultsBefore + 1);
    expect(state.lastRedisError ?? "").toMatch(/ERR/i);

    // 3. Nessun ordine parziale, versione e mappa idempotenza non aggiornate in modo parziale.
    const rawAfterFault = await rawBoard();
    expect(rawAfterFault).toBe(rawAfterSeed);
    const parsedAfterFault = JSON.parse(rawAfterFault) as {
      version: number;
      orders: { id: string }[];
      idempotency: Record<string, unknown>;
    };
    expect(parsedAfterFault.version).toBe(1);
    expect(parsedAfterFault.orders).toHaveLength(5);
    expect(parsedAfterFault.orders.some((o) => o.id === seedBody.order.id)).toBe(true);
    expect(Object.keys(parsedAfterFault.idempotency)).toEqual(Object.keys(parsedSeed.idempotency));

    // 4. Rimozione del guasto: la stessa operazione (stessa chiave, stesso payload) riesce.
    state.mode = "pass";
    const retried = await POST(
      postReq({ ...orderBody, customerName: "Cliente Fault Injection A" }, faultKey),
    );
    expect(retried.status).toBe(201);
    const retriedBody = (await retried.json()) as { order: { id: string; code: string } };
    const ordersAfterRetry = await listOrders();
    expect(ordersAfterRetry).toHaveLength(6);
    expect(ordersAfterRetry.filter((o) => o.id === retriedBody.order.id)).toHaveLength(1);
    const parsedAfterRetry = JSON.parse(await rawBoard()) as {
      version: number;
      orders: unknown[];
      idempotency: Record<string, unknown>;
    };
    expect(parsedAfterRetry.version).toBe(2);
    expect(parsedAfterRetry.orders).toHaveLength(6);

    // Replay con la stessa chiave: nessuna duplicazione, stessa risposta.
    const replay = await POST(
      postReq({ ...orderBody, customerName: "Cliente Fault Injection A" }, faultKey),
    );
    expect(replay.status).toBe(200);
    const replayBody = (await replay.json()) as { order: { id: string }; replay: boolean };
    expect(replayBody.replay).toBe(true);
    expect(replayBody.order.id).toBe(retriedBody.order.id);
    expect(await listOrders()).toHaveLength(6);

    // Il secondo ordine valido (con chiave nuova) è una successiva operazione completata correttamente.
    const next = await POST(
      postReq({ ...orderBody, customerName: "Cliente Fault Injection B" }, `vitest-fault-${Date.now()}-b`),
    );
    expect(next.status).toBe(201);
    expect(await listOrders()).toHaveLength(7);
  });

  it("riproducibilità: 3 cicli di SET fallita, stato sempre invariato, poi operazione valida", async () => {
    const seed = await POST(postReq(orderBody, "vitest-fault-seed-2"));
    expect(seed.status).toBe(201);
    let baseline = await rawBoard();
    let version = (JSON.parse(baseline) as { version: number }).version;

    for (let i = 0; i < 3; i += 1) {
      state.mode = "fail-set";
      const faultsBefore = state.faultsInjected;
      const key = `vitest-fault-loop-${Date.now()}-${i}`;
      const failed = await POST(
        postReq({ ...orderBody, customerName: `Cliente Fault Loop ${i}` }, key),
      );
      expect(failed.status).toBe(500);
      expect(state.faultsInjected).toBe(faultsBefore + 1);
      expect(await rawBoard()).toBe(baseline);

      // Stessa chiave dopo la rimozione del guasto: crea un solo ordine.
      state.mode = "pass";
      const retry = await POST(
        postReq({ ...orderBody, customerName: `Cliente Fault Loop ${i}` }, key),
      );
      expect(retry.status).toBe(201);
      const created = (await retry.json()) as { order: { id: string } };
      version += 1;
      baseline = await rawBoard();
      const current = JSON.parse(baseline) as {
        version: number;
        orders: { id: string }[];
      };
      expect(current.version).toBe(version);
      expect(current.orders.filter((o) => o.id === created.order.id)).toHaveLength(1);
    }
  });
});
