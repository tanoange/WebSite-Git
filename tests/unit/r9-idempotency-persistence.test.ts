import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const ORIGINAL_CWD = process.cwd();
let dir = "";
let ipCounter = 0;

function nextIp(): string {
  ipCounter += 1;
  return `10.120.${Math.floor(ipCounter / 200)}.${(ipCounter % 200) + 1}`;
}

const BASE = "http://127.0.0.1/api/orders";
const DEMO_URL = "http://127.0.0.1/api/demo/reset";

const orderBody = {
  customerName: "Cliente R9",
  phone: "333 123 4567",
  address: "Via Roma 1, Legnano",
  slot: "19:30 – 20:15",
  items: [{ itemId: "classiche-margherita", qty: 2 }],
};

type PostResult = {
  status: number;
  data: {
    ok: boolean;
    order?: { id: string; code: string };
    orders?: { id: string }[];
    replay?: boolean;
    error?: string;
  };
};

type RouteModule = { POST: (request: NextRequest) => Promise<Response> };
type StoreModule = typeof import("@/lib/store");

async function loadModules(): Promise<{ route: RouteModule; store: StoreModule }> {
  vi.resetModules();
  const route = (await import("@/app/api/orders/route")) as RouteModule;
  const store = (await import("@/lib/store")) as StoreModule;
  return { route, store };
}

async function postOrder(
  route: RouteModule,
  key: string,
  body: unknown = orderBody,
): Promise<PostResult> {
  const request = new Request(BASE, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": nextIp(),
      "Idempotency-Key": key,
    },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
  const res = await route.POST(request);
  return { status: res.status, data: (await res.json()) as PostResult["data"] };
}

function dataFile(): string {
  return path.join(dir, ".data", "orders.json");
}

type PersistedFile = {
  version: number;
  orders: { id: string }[];
  idempotency: Record<string, { value: string; expiresAt: number }>;
};

async function readPersistedFile(): Promise<PersistedFile> {
  return JSON.parse(await readFile(dataFile(), "utf8")) as PersistedFile;
}

async function patchIdempotency(
  key: string,
  patch: { expiresAt?: number; value?: string },
): Promise<void> {
  const file = await readPersistedFile();
  file.idempotency[key] = { ...file.idempotency[key], ...patch } as {
    value: string;
    expiresAt: number;
  };
  await writeFile(dataFile(), JSON.stringify(file, null, 2), "utf8");
}

function cleanEnv(): void {
  delete process.env.ORDERS_STORAGE;
  delete process.env.KV_REST_API_URL;
  delete process.env.KV_REST_API_TOKEN;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  delete process.env.VERCEL;
  delete process.env.VERCEL_ENV;
}

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "r9-store-"));
  process.chdir(dir);
  cleanEnv();
});

afterEach(async () => {
  process.chdir(ORIGINAL_CWD);
  await rm(dir, { recursive: true, force: true });
  vi.resetModules();
  cleanEnv();
});

describe("R9 — idempotenza persistita nel backend file", () => {
  it("replay dopo riavvio simulato: stessa chiave e payload → 200 stesso ordine, nessun duplicato", async () => {
    const { route, store } = await loadModules();
    const key = "r9-restart-replay";

    const first = await postOrder(route, key);
    expect(first.status).toBe(201);
    const orderId = first.data.order!.id;
    expect((await readPersistedFile()).orders).toHaveLength(5);

    // Riavvio simulato: la memoria del processo si svuota, il file resta su disco.
    store.resetMemoryStore();

    const retry = await postOrder(route, key);
    expect(retry.status).toBe(200);
    expect(retry.data.replay).toBe(true);
    expect(retry.data.order!.id).toBe(orderId);

    const file = await readPersistedFile();
    expect(file.orders).toHaveLength(5);
    expect(file.orders.filter((order) => order.id === orderId)).toHaveLength(1);
    expect(file.idempotency[`idem:orders:${key}`]!.value).toContain(orderId);
    expect(file.idempotency[`idem:orders:${key}`]!.expiresAt).toBeGreaterThan(Date.now());
  });

  it("stessa chiave con hash diverso dopo il riavvio → 409 e nessuna scrittura", async () => {
    const { route, store } = await loadModules();
    const key = "r9-restart-conflict";

    expect((await postOrder(route, key)).status).toBe(201);
    store.resetMemoryStore();

    const conflict = await postOrder(route, key, { ...orderBody, customerName: "Altro Cliente" });
    expect(conflict.status).toBe(409);
    expect(conflict.data.error).toBe("Chiave di idempotenza già usata con un payload diverso.");
    expect((await readPersistedFile()).orders).toHaveLength(5);
  });

  it("voce scaduta dopo il riavvio: rimossa e il retry crea un nuovo ordine", async () => {
    const { route, store } = await loadModules();
    const key = "r9-restart-expired";

    const first = await postOrder(route, key);
    expect(first.status).toBe(201);
    const firstId = first.data.order!.id;

    const fileKey = `idem:orders:${key}`;
    await patchIdempotency(fileKey, { expiresAt: Date.now() - 1000 });
    store.resetMemoryStore();

    const retry = await postOrder(route, key);
    expect(retry.status).toBe(201);
    expect(retry.data.order!.id).not.toBe(firstId);

    const file = await readPersistedFile();
    expect(file.orders).toHaveLength(6);
    // La vecchia voce scaduta è stata potata e sostituita dalla nuova.
    expect(file.idempotency[fileKey]!.expiresAt).toBeGreaterThan(Date.now());
    expect(file.idempotency[fileKey]!.value).toContain(retry.data.order!.id);
  });

  it("chiave nuova dopo il riavvio → 201 con un nuovo ordine", async () => {
    const { route, store } = await loadModules();

    const first = await postOrder(route, "r9-key-a");
    expect(first.status).toBe(201);
    store.resetMemoryStore();

    const second = await postOrder(route, "r9-key-b");
    expect(second.status).toBe(201);
    expect(second.data.order!.id).not.toBe(first.data.order!.id);

    const file = await readPersistedFile();
    expect(file.orders).toHaveLength(6);
    expect(Object.keys(file.idempotency).sort()).toEqual(["idem:orders:r9-key-a", "idem:orders:r9-key-b"]);
  });

  it("readIdempotencyEntry funziona sul backend file prima e dopo la scadenza", async () => {
    const { route, store } = await loadModules();
    const key = "r9-read-entry";
    const fileKey = `idem:orders:${key}`;

    const first = await postOrder(route, key);
    expect(first.status).toBe(201);

    const valid = await store.readIdempotencyEntry(fileKey);
    expect(valid).not.toBeNull();
    expect(valid!.value).toContain(first.data.order!.id);
    expect(valid!.expiresAt).toBeGreaterThan(Date.now());

    await patchIdempotency(fileKey, { expiresAt: Date.now() - 1000 });
    expect(await store.readIdempotencyEntry(fileKey)).toBeNull();
  });

  it("reset demo: le voci idempotenza non scadute restano nel file", async () => {
    const { route, store } = await loadModules();
    const { POST: DEMO_RESET } = (await import("@/app/api/demo/reset/route")) as {
      POST: (request: NextRequest) => Promise<Response>;
    };
    const key = "r9-reset-demo";
    const fileKey = `idem:orders:${key}`;

    const first = await postOrder(route, key);
    expect(first.status).toBe(201);
    const orderId = first.data.order!.id;

    const resetRes = await DEMO_RESET(
      new Request(DEMO_URL, {
        method: "POST",
        headers: { "x-forwarded-for": nextIp() },
      }) as unknown as NextRequest,
    );
    expect(resetRes.status).toBe(200);

    const file = await readPersistedFile();
    expect(file.orders).toHaveLength(4);
    expect(file.idempotency[fileKey]!.value).toContain(orderId);
    expect(await store.readIdempotencyEntry(fileKey)).not.toBeNull();

    // Parità con Redis: la voce resta ma l'ordine non è più in lavagna → 409 «già utilizzata».
    const replay = await postOrder(route, key);
    expect(replay.status).toBe(409);
    expect(replay.data.error).toBe("Chiave di idempotenza già utilizzata.");
  });

  it("concorrenza sul backend file: 10 POST simultanei con la stessa chiave → un solo ordine", async () => {
    const { route } = await loadModules();
    const key = "r9-concurrent-same";

    const results = await Promise.all(
      Array.from({ length: 10 }, () => postOrder(route, key)),
    );
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 200)).toHaveLength(9);
    const ids = new Set(results.map((r) => r.data.order!.id));
    expect(ids.size).toBe(1);
    expect((await readPersistedFile()).orders).toHaveLength(5);
  });

  it("concorrenza sul backend file: chiavi diverse simultanee → nessun aggiornamento perso", async () => {
    const { route } = await loadModules();

    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) => postOrder(route, `r9-concurrent-${i}`)),
    );
    expect(results.every((r) => r.status === 201)).toBe(true);
    const ids = new Set(results.map((r) => r.data.order!.id));
    expect(ids.size).toBe(5);
    const file = await readPersistedFile();
    expect(file.orders).toHaveLength(9);
    for (const id of ids) {
      expect(file.orders.some((order) => order.id === id)).toBe(true);
    }
  });
});

describe("R9 — backend memoria: comportamento effimero documentato", () => {
  beforeEach(() => {
    process.env.ORDERS_STORAGE = "memory";
  });

  it("al riavvio simulato ordini e idempotenza si azzerano insieme (nessun duplicato contro dati esistenti)", async () => {
    const { route, store } = await loadModules();
    const key = "r9-memory";

    const first = await postOrder(route, key);
    expect(first.status).toBe(201);

    // Stesso processo: replay.
    const same = await postOrder(route, key);
    expect(same.status).toBe(200);
    expect(same.data.order!.id).toBe(first.data.order!.id);

    // Riavvio simulato: la memoria è l'unico storage, quindi si azzera tutto.
    store.resetMemoryStore();

    const afterRestart = await postOrder(route, key);
    expect(afterRestart.status).toBe(201);
    expect(afterRestart.data.order!.id).not.toBe(first.data.order!.id);
    expect(afterRestart.data.orders).toHaveLength(5);

    // La modalità memoria non scrive file su disco.
    await expect(readFile(dataFile(), "utf8")).rejects.toThrow();
  });
});
