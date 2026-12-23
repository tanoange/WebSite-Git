import { promises as fs } from "node:fs";
import path from "node:path";
import { Redis } from "@upstash/redis";
import type { NextRequest } from "next/server";
import {
  COMMISSION_RATE,
  DELIVERY_ETA_MIN_COUNTDOWN,
  SLOTS,
  STATUS_META,
  buildOrderLines,
  computeTotals,
  createDemoOrders,
  isValidDateKey,
  localDateKey,
  makeOrder,
  nextCode,
  type NewOrderInput,
  type Order,
  type OrderStatus,
} from "@/lib/orders";

const DATA_DIR = path.join(process.cwd(), ".data");
const DATA_FILE = path.join(DATA_DIR, "orders.json");

// Shared board stored in Upstash Redis (Vercel Marketplace) so iPhone and Mac see the same orders.
const REDIS_KEY = "piennolo:orders";

let queue: Promise<unknown> = Promise.resolve();

function serialize<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

function getRedis(): Redis | null {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  return new Redis({ url, token });
}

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

async function readOrders(): Promise<Order[]> {
  const redis = getRedis();
  if (redis) {
    const raw = await redis.get(REDIS_KEY);
    const parsed = parseOrders(raw);
    if (parsed) return parsed;
    const demo = createDemoOrders();
    await writeOrders(demo);
    return demo;
  }
  try {
    const raw = await fs.readFile(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw) as { orders?: Order[] };
    if (Array.isArray(parsed.orders)) return parsed.orders;
  } catch {
    // File missing or unreadable: seed the demo board.
  }
  const demo = createDemoOrders();
  await writeOrders(demo);
  return demo;
}

async function writeOrders(orders: Order[]): Promise<void> {
  const redis = getRedis();
  if (redis) {
    await redis.set(REDIS_KEY, { orders });
    return;
  }
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(DATA_FILE, JSON.stringify({ orders }, null, 2), "utf8");
}

function sortOrders(orders: Order[]): Order[] {
  return [...orders].sort((a, b) => b.createdAt - a.createdAt);
}

function jsonError(message: string, status: number): Response {
  return Response.json({ ok: false, error: message }, { status });
}

// Vercel functions have no shared disk: without Redis the preview runs in local mode (browser storage).
function unavailableResponse(): Response | null {
  if (!process.env.VERCEL) return null;
  if (getRedis()) return null;
  return jsonError("Anteprima Vercel: salvataggio locale nel browser.", 503);
}

export async function GET(request: Request) {
  // Touch the request URL so this handler always runs at request time.
  void request.url;
  const blocked = unavailableResponse();
  if (blocked) return blocked;
  try {
    const orders = await serialize(readOrders);
    return Response.json({
      ok: true,
      orders: sortOrders(orders),
      commissionRate: COMMISSION_RATE,
      savedAt: Date.now(),
    });
  } catch {
    return jsonError("Impossibile leggere la lavagna ordini.", 500);
  }
}

export async function POST(request: NextRequest) {
  const blocked = unavailableResponse();
  if (blocked) return blocked;
  let body: Partial<NewOrderInput>;
  try {
    body = (await request.json()) as Partial<NewOrderInput>;
  } catch {
    return jsonError("Richiesta non valida.", 400);
  }

  const customerName = typeof body.customerName === "string" ? body.customerName.trim() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const address = typeof body.address === "string" ? body.address.trim() : "";
  const slot = typeof body.slot === "string" ? body.slot.trim() : "";
  const scheduledDate = typeof body.scheduledDate === "string" ? body.scheduledDate.trim() : "";
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 180) : "";
  const rawItems = Array.isArray(body.items) ? body.items : [];

  if (customerName.length < 2) return jsonError("Inserisci il nome del cliente.", 400);
  if (phone.replace(/[^0-9]/g, "").length < 8) return jsonError("Inserisci un numero di telefono valido.", 400);
  if (address.length < 5) return jsonError("Inserisci l'indirizzo di consegna.", 400);
  if (!SLOTS.some((s) => s.label === slot)) return jsonError("Scegli una fascia orario valida.", 400);
  if (scheduledDate && !isValidDateKey(scheduledDate)) return jsonError("Data di prenotazione non valida.", 400);
  if (scheduledDate && scheduledDate < localDateKey()) {
    return jsonError("La data di prenotazione è già passata.", 400);
  }

  const items = buildOrderLines(
    rawItems.map((entry) => ({
      itemId: String(entry?.itemId ?? ""),
      qty: Number(entry?.qty ?? 0),
    })),
  );
  if (items.length === 0) return jsonError("Il carrello è vuoto.", 400);

  const { subtotal } = computeTotals(items);
  if (subtotal < 10) return jsonError("L'ordine minimo è di 10,00 €.", 400);

  try {
    const result = await serialize(async () => {
      const orders = await readOrders();
      const order = makeOrder(
        {
          customerName,
          phone,
          address,
          slot,
          scheduledDate: scheduledDate || undefined,
          note: note || undefined,
          items,
        },
        nextCode(orders),
      );
      const updated = [order, ...orders];
      await writeOrders(updated);
      return { order, orders: sortOrders(updated) };
    });
    return Response.json({ ok: true, ...result }, { status: 201 });
  } catch {
    return jsonError("Impossibile salvare l'ordine.", 500);
  }
}

export async function PATCH(request: NextRequest) {
  const blocked = unavailableResponse();
  if (blocked) return blocked;
  let body: { id?: string; status?: string };
  try {
    body = (await request.json()) as { id?: string; status?: string };
  } catch {
    return jsonError("Richiesta non valida.", 400);
  }

  const id = typeof body.id === "string" ? body.id : "";
  const status = body.status as OrderStatus;
  if (!id || !(status in STATUS_META)) return jsonError("Ordine o stato non valido.", 400);

  try {
    const result = await serialize(async () => {
      const orders = await readOrders();
      const index = orders.findIndex((order) => order.id === id);
      if (index === -1) return null;
      const current = orders[index];
      const now = Date.now();
      const next: Order = { ...current, status, updatedAt: now };
      // Un ordine prenotato che passa in lavorazione entra nella lavagna di oggi.
      if (current.status === "scheduled" && status !== "scheduled") {
        next.scheduledDate = localDateKey(now);
      }
      if (status === "delivering") {
        next.etaAt = now + DELIVERY_ETA_MIN_COUNTDOWN * 60 * 1000;
      }
      if (status === "delivered") {
        next.etaAt = Math.min(next.etaAt, now);
      }
      orders[index] = next;
      await writeOrders(orders);
      return { order: next, orders: sortOrders(orders) };
    });
    if (!result) return jsonError("Ordine non trovato.", 404);
    return Response.json({ ok: true, ...result });
  } catch {
    return jsonError("Impossibile aggiornare l'ordine.", 500);
  }
}

export async function DELETE(request: Request) {
  void request.url;
  const blocked = unavailableResponse();
  if (blocked) return blocked;
  try {
    const result = await serialize(async () => {
      const demo = createDemoOrders();
      await writeOrders(demo);
      return { orders: sortOrders(demo) };
    });
    return Response.json({ ok: true, ...result });
  } catch {
    return jsonError("Impossibile resettare la demo.", 500);
  }
}
