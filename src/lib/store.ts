import { promises as fs } from "node:fs";
import path from "node:path";
import { Redis } from "@upstash/redis";
import { createDemoOrders, type Order } from "./orders";

// Shared board stored in Upstash Redis (Vercel Marketplace) so iPhone and Mac see the same orders.
// ORDERS_REDIS_KEY permette di isolare i dati su ambiente di Preview/Test (es. piennolo:orders:test).
export function ordersKey(): string {
  return process.env.ORDERS_REDIS_KEY || "piennolo:orders";
}

export function versionKey(): string {
  return `${ordersKey()}:version`;
}

const DATA_DIR = path.join(process.cwd(), ".data");
const DATA_FILE = path.join(DATA_DIR, "orders.json");

let queue: Promise<unknown> = Promise.resolve();

export function serialize<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

export function getRedis(): Redis | null {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  return new Redis({ url, token });
}

function isMemoryStore(): boolean {
  return process.env.ORDERS_STORAGE === "memory";
}

type MemoryState = {
  orders: Order[] | null;
  version: number;
  kv: Map<string, { value: string; expiresAt: number }>;
};

const globalForKey = globalThis as unknown as { __piennoloStore?: MemoryState };

function memory(): MemoryState {
  if (!globalForKey.__piennoloStore) {
    globalForKey.__piennoloStore = { orders: null, version: 0, kv: new Map() };
  }
  return globalForKey.__piennoloStore;
}

export function resetMemoryStore(): void {
  const state = memory();
  state.orders = null;
  state.version = 0;
  state.kv.clear();
}

type PersistedBoard = {
  orders: Order[];
  version: number;
  idempotency?: Record<string, { value: string; expiresAt: number }>;
};

function parseOrders(raw: unknown): Order[] | null {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (Array.isArray(value)) return value as Order[];
  if (value && typeof value === "object" && Array.isArray((value as { orders?: unknown }).orders)) {
    return (value as { orders: Order[] }).orders;
  }
  return null;
}

function parsePersisted(raw: unknown): PersistedBoard | null {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== "object") return null;
  const obj = value as { orders?: unknown; version?: unknown; idempotency?: unknown };
  if (Array.isArray(obj.orders)) {
    const idempotency: Record<string, { value: string; expiresAt: number }> = {};
    if (obj.idempotency && typeof obj.idempotency === "object" && !Array.isArray(obj.idempotency)) {
      for (const [k, v] of Object.entries(obj.idempotency as Record<string, unknown>)) {
        if (v && typeof v === "object") {
          const entry = v as { value?: unknown; expiresAt?: unknown };
          if (typeof entry.value === "string") {
            idempotency[k] = {
              value: entry.value,
              expiresAt: typeof entry.expiresAt === "number" ? entry.expiresAt : Date.now() + 600000,
            };
          }
        }
      }
    }
    return {
      orders: obj.orders as Order[],
      version: Number(obj.version ?? 0) || 0,
      idempotency,
    };
  }
  return null;
}

/** Snapshot letto dallo storage: ordini correnti e versione (per il controllo ottimistico). */
export type OrdersSnapshot = { orders: Order[]; version: number };

export async function readOrdersState(): Promise<OrdersSnapshot> {
  if (isMemoryStore()) {
    const state = memory();
    if (!state.orders) {
      state.orders = createDemoOrders();
      state.version = state.version || 0;
    }
    return { orders: state.orders, version: state.version };
  }
  const redis = getRedis();
  if (redis) {
    const raw = await redis.get(ordersKey());
    const persisted = parsePersisted(raw);
    if (persisted) return { orders: persisted.orders, version: persisted.version };
    // Legacy: ordini salvati come array semplice.
    const legacyOrders = parseOrders(raw);
    if (legacyOrders) return { orders: legacyOrders, version: 0 };
    // Board vuota: si parte dalla demo senza scrivere (il primo commit scrive ordini e versione).
    return { orders: createDemoOrders(), version: 0 };
  }
  try {
    const raw = await fs.readFile(DATA_FILE, "utf8");
    const persisted = parsePersisted(raw);
    if (persisted) return { orders: persisted.orders, version: persisted.version };
    const parsed = JSON.parse(raw) as { orders?: Order[]; version?: number };
    if (Array.isArray(parsed.orders)) {
      return { orders: parsed.orders, version: Number(parsed.version ?? 0) || 0 };
    }
  } catch {
    // File missing or unreadable: seed the demo board.
  }
  return { orders: createDemoOrders(), version: 0 };
}

export async function readOrders(): Promise<Order[]> {
  const snapshot = await readOrdersState();
  return snapshot.orders;
}

/** Legge la mappa idempotenza persistita (solo Redis; memoria/file usano kv separato). */
export async function readPersistedIdempotency(): Promise<Record<string, { value: string; expiresAt: number }>> {
  if (isMemoryStore()) return {};
  const redis = getRedis();
  if (redis) {
    const raw = await redis.get(ordersKey());
    const persisted = parsePersisted(raw);
    return persisted?.idempotency ?? {};
  }
  try {
    const raw = await fs.readFile(DATA_FILE, "utf8");
    const persisted = parsePersisted(raw);
    return persisted?.idempotency ?? {};
  } catch {
    return {};
  }
}

/** Legge una voce di idempotenza ancora valida (stessa logica del commit: Redis, file o memoria). */
export async function readIdempotencyEntry(key: string): Promise<{ value: string; expiresAt: number } | null> {
  const redis = getRedis();
  if (redis && !isMemoryStore()) {
    const raw = await redis.get(ordersKey());
    const persisted = parsePersisted(raw);
    const entry = persisted?.idempotency?.[key];
    return entry && entry.expiresAt > Date.now() ? entry : null;
  }
  if (!isMemoryStore()) {
    // Backend file: la mappa idempotenza vive nel documento ordini persistito.
    try {
      const raw = await fs.readFile(DATA_FILE, "utf8");
      const entry = parsePersisted(raw)?.idempotency?.[key];
      return entry && entry.expiresAt > Date.now() ? entry : null;
    } catch {
      return null;
    }
  }
  const entry = memory().kv.get(key);
  return kvEntryValid(entry) ? entry! : null;
}

/**
 * Commit atomico con controllo ottimistico della concorrenza (CAS sulla versione).
 * Su Redis uno script Lua verifica versione, revoca (se fornita) e chiave di idempotenza
 * e scrive l'intero stato (ordini + versione + mappa idempotenza) con una sola SET atomica.
 * Restituisce `conflict` se un'altra istanza ha scritto nel frattempo,
 * `replay` con il valore già salvato per la chiave di idempotenza, `revoked` se il token è revocato,
 * oppure `ok`.
 */
export type CommitResult =
  | { ok: true; version: number }
  | { ok: false; conflict: true }
  | { ok: false; conflict: false; replay: string }
  | { ok: false; conflict: false; revoked: true };

export type IdempotencyCommit = { key: string; value: string; ttlSeconds: number };

const COMMIT_SCRIPT = `
local ordersKey = KEYS[1]
local revokeKey = KEYS[2] or ''
local idemKey = KEYS[3] or ''
local hasIdem = ARGV[4] == '1'
local expectedVersion = tonumber(ARGV[1])
local nowMs = tonumber(ARGV[7])

-- Revoca: controllo fail-closed prima di qualsiasi scrittura.
if revokeKey ~= '' then
  if redis.call('GET', revokeKey) then return {'revoked'} end
end

local raw = redis.call('GET', ordersKey)
local cur = {}
if raw then
  local ok, decoded = pcall(cjson.decode, raw)
  if ok and type(decoded) == 'table' then cur = decoded end
end
local curVersion = tonumber(cur.version) or 0

-- Idempotenza: se la chiave esiste e non è scaduta, replay senza scrivere.
if hasIdem and idemKey ~= '' then
  local idemMap = cur.idempotency
  if type(idemMap) == 'table' then
    local entry = idemMap[idemKey]
    if type(entry) == 'table' and type(entry.expiresAt) == 'number' and entry.expiresAt > nowMs and type(entry.value) == 'string' then
      return {'replay', entry.value}
    end
  end
end

if curVersion ~= expectedVersion then
  return {'conflict', curVersion}
end

-- Costruzione della nuova mappa idempotenza: copia le voci non scadute + nuova voce.
local nextIdem = {}
local idemMap = cur.idempotency
if type(idemMap) == 'table' then
  for k, v in pairs(idemMap) do
    if type(v) == 'table' and type(v.expiresAt) == 'number' and v.expiresAt > nowMs and type(v.value) == 'string' then
      nextIdem[k] = v
    end
  end
end
if hasIdem and idemKey ~= '' then
  nextIdem[idemKey] = { value = ARGV[5], expiresAt = nowMs + (tonumber(ARGV[6]) * 1000) }
end

local nextOrders = cjson.decode(ARGV[2])
local nextVersion = expectedVersion + 1
local persisted = { version = nextVersion, orders = nextOrders, idempotency = nextIdem }
redis.call('SET', ordersKey, cjson.encode(persisted))
return {'ok', nextVersion}
`;

function kvEntryValid(entry: { value: string; expiresAt: number } | undefined): boolean {
  return Boolean(entry && entry.expiresAt > Date.now());
}

// Copia della mappa idempotenza senza le voci scadute (stessa semantica dello script Lua).
function pruneIdempotency(
  map: Record<string, { value: string; expiresAt: number }>,
  now: number,
): Record<string, { value: string; expiresAt: number }> {
  const next: Record<string, { value: string; expiresAt: number }> = {};
  for (const [key, entry] of Object.entries(map)) {
    if (entry && typeof entry.expiresAt === "number" && entry.expiresAt > now && typeof entry.value === "string") {
      next[key] = entry;
    }
  }
  return next;
}

export async function commitOrders(
  expectedVersion: number,
  nextOrders: Order[],
  options?: { idem?: IdempotencyCommit; revokeKey?: string },
): Promise<CommitResult> {
  const idem = options?.idem;
  const revokeKey = options?.revokeKey;
  const nextVersion = expectedVersion + 1;
  if (isMemoryStore()) {
    const state = memory();
    if (revokeKey) {
      const entry = state.kv.get(revokeKey);
      if (kvEntryValid(entry)) return { ok: false, conflict: false, revoked: true };
    }
    if (idem) {
      // Memoria: idempotenza su kv separato (single-process, atomico per single-thread JS).
      const entry = state.kv.get(idem.key);
      if (kvEntryValid(entry)) return { ok: false, conflict: false, replay: entry!.value };
    }
    if (state.version !== expectedVersion) return { ok: false, conflict: true };
    state.orders = nextOrders;
    state.version = nextVersion;
    if (idem) {
      state.kv.set(idem.key, {
        value: idem.value,
        expiresAt: Date.now() + idem.ttlSeconds * 1000,
      });
    }
    return { ok: true, version: nextVersion };
  }
  const redis = getRedis();
  if (redis) {
    const args = [
      String(expectedVersion),
      JSON.stringify(nextOrders),
      revokeKey ? revokeKey : "",
      idem ? "1" : "0",
      idem ? idem.value : "",
      idem ? String(idem.ttlSeconds) : "0",
      String(Date.now()),
    ];
    const keys = [ordersKey(), revokeKey ? revokeKey : "", idem ? idem.key : ""];
    const result = (await redis.eval(COMMIT_SCRIPT, keys, args)) as unknown;
    const rows = Array.isArray(result) ? (result as unknown[]) : [];
    const kind = String(rows[0] ?? "");
    if (kind === "ok") return { ok: true, version: nextVersion };
    if (kind === "replay") {
      const replayValue = rows[1];
      const replay =
        typeof replayValue === "string" ? replayValue : JSON.stringify(replayValue ?? "");
      return { ok: false, conflict: false, replay };
    }
    if (kind === "revoked") return { ok: false, conflict: false, revoked: true };
    return { ok: false, conflict: true };
  }
  return serialize(async () => {
    let current: OrdersSnapshot = { orders: createDemoOrders(), version: 0 };
    let currentIdempotency: Record<string, { value: string; expiresAt: number }> = {};
    try {
      const raw = await fs.readFile(DATA_FILE, "utf8");
      const persisted = parsePersisted(raw);
      if (persisted) {
        current = { orders: persisted.orders, version: persisted.version };
        currentIdempotency = persisted.idempotency ?? {};
      } else {
        const parsed = JSON.parse(raw) as { orders?: Order[]; version?: number };
        if (Array.isArray(parsed.orders)) {
          current = { orders: parsed.orders, version: Number(parsed.version ?? 0) || 0 };
        }
      }
    } catch {
      // File assente: versione 0.
    }
    if (revokeKey) {
      const entry = memory().kv.get(revokeKey);
      if (kvEntryValid(entry)) return { ok: false, conflict: false, revoked: true } as CommitResult;
    }
    // Backend file: l'idempotenza vive nel documento persistito, non in memory().kv.
    const now = Date.now();
    const validIdempotency = pruneIdempotency(currentIdempotency, now);
    if (idem) {
      const entry = validIdempotency[idem.key];
      if (entry) return { ok: false, conflict: false, replay: entry.value } as CommitResult;
    }
    if (current.version !== expectedVersion) return { ok: false, conflict: true } as CommitResult;
    const nextIdempotency = { ...validIdempotency };
    if (idem) {
      nextIdempotency[idem.key] = {
        value: idem.value,
        expiresAt: now + idem.ttlSeconds * 1000,
      };
    }
    await fs.mkdir(DATA_DIR, { recursive: true });
    const persisted: PersistedBoard = {
      version: nextVersion,
      orders: nextOrders,
      idempotency: nextIdempotency,
    };
    await fs.writeFile(DATA_FILE, JSON.stringify(persisted, null, 2), "utf8");
    return { ok: true, version: nextVersion } as CommitResult;
  });
}

export type MutationResult<T> =
  | { ok: true; orders: Order[] }
  | { ok: false; stop: T }
  | { ok: false; replay: string }
  | { ok: false; conflict: true }
  | { ok: false; revoked: true };

export type MutationStep<T> =
  | { next: Order[]; idemValue?: string; revokeKey?: string }
  | { stop: T };

const MAX_MUTATION_ATTEMPTS = 64;

/**
 * Lettura-modifica-scrittura con retry su conflitto di versione.
 * La mutazione viene rieseguita su uno snapshot fresco a ogni conflitto, quindi nessun aggiornamento va perso.
 */
export async function updateOrders<T>(
  mutator: (orders: Order[]) => MutationStep<T> | Promise<MutationStep<T>>,
  options: { idemKey?: string; idemTtlSeconds?: number; revokeKey?: string } = {},
): Promise<MutationResult<T>> {
  for (let attempt = 0; attempt < MAX_MUTATION_ATTEMPTS; attempt += 1) {
    const snapshot = await readOrdersState();
    const step = await mutator(snapshot.orders);
    if ("stop" in step) return { ok: false, stop: step.stop };
    const idem =
      options.idemKey && options.idemTtlSeconds
        ? {
            key: options.idemKey,
            value: step.idemValue ?? "",
            ttlSeconds: options.idemTtlSeconds,
          }
        : undefined;
    const revokeKey = step.revokeKey ?? options.revokeKey;
    const committed = await commitOrders(snapshot.version, step.next, {
      idem,
      revokeKey,
    });
    if (committed.ok) return { ok: true, orders: step.next };
    if (committed.conflict) continue;
    if ("revoked" in committed && committed.revoked) return { ok: false, revoked: true };
    if ("replay" in committed) return { ok: false, replay: committed.replay };
    return { ok: false, conflict: true };
  }
  return { ok: false, conflict: true };
}

export async function writeOrders(orders: Order[]): Promise<void> {
  const result = await updateOrders<never>(() => ({ next: orders }));
  if (!result.ok && "conflict" in result) throw new Error("Conflitto di scrittura concorrente.");
}

export async function kvGet(key: string): Promise<string | null> {
  const redis = getRedis();
  if (redis && !isMemoryStore()) {
    const value = await redis.get<string | null>(key);
    if (value === null || value === undefined) return null;
    return typeof value === "string" ? value : JSON.stringify(value);
  }
  const entry = memory().kv.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    memory().kv.delete(key);
    return null;
  }
  return entry.value;
}

export async function kvSetEx(key: string, value: string, ttlSeconds: number): Promise<void> {
  const redis = getRedis();
  if (redis && !isMemoryStore()) {
    await redis.set(key, value, { ex: ttlSeconds });
    return;
  }
  memory().kv.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
}

const INCR_WINDOW_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
end
return count
`;

// Finestra fissa: incrementa il contatore della chiave e imposta la scadenza al primo colpo (atomico su Redis).
export async function kvIncrWindow(key: string, windowSeconds: number): Promise<number> {
  const redis = getRedis();
  if (redis && !isMemoryStore()) {
    const count = (await redis.eval(INCR_WINDOW_SCRIPT, [key], [String(windowSeconds)])) as unknown;
    return Number(count);
  }
  const state = memory();
  const entry = state.kv.get(key);
  const now = Date.now();
  if (!entry || entry.expiresAt <= now) {
    state.kv.set(key, { value: "1", expiresAt: now + windowSeconds * 1000 });
    return 1;
  }
  const next = Number(entry.value) + 1;
  entry.value = String(next);
  return next;
}

export async function kvDel(key: string): Promise<void> {
  const redis = getRedis();
  if (redis && !isMemoryStore()) {
    await redis.del(key);
    return;
  }
  memory().kv.delete(key);
}