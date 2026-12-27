import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import {
  COMMISSION_RATE,
  DELIVERY_ETA_MIN_COUNTDOWN,
  ORDER_ACTIONS,
  SLOTS,
  buildOrderLines,
  computeTotals,
  createDemoOrders,
  isValidDateKey,
  localDateKey,
  makeOrder,
  nextCode,
  nextStatusFor,
  toPublicOrder,
  toPublicOrders,
  type NewOrderInput,
  type Order,
  type OrderAction,
  type PublicOrder,
} from "@/lib/orders";
import { bearerToken, constantTimeEqual, operatorSecret, verifyOperatorToken } from "@/lib/auth";
import {
  getRedis,
  kvGet,
  kvIncrWindow,
  readIdempotencyEntry,
  readOrdersState,
  updateOrders,
} from "@/lib/store";

const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_WINDOW_SECONDS = 60;
const IDEMPOTENCY_TTL_SECONDS = 600;
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9:_-]{1,100}$/;
// R5: limite server-side del motivo di cancellazione, allineato al client (maxLength 240).
const MAX_CANCEL_REASON_LENGTH = 240;

const graphemeSegmenter =
  typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter("it", { granularity: "grapheme" })
    : null;

/** R5: conta i caratteri visibili (grafemi Unicode), non le unità UTF-16. */
function countCharacters(value: string): number {
  if (graphemeSegmenter) return Array.from(graphemeSegmenter.segment(value)).length;
  return Array.from(value).length;
}

function sortOrders(orders: Order[]): Order[] {
  return [...orders].sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * R1: la lavagna completa (dati personali inclusi) è disponibile solo a chi presenta
 * una credenziale già esistente e verificata lato server: token admin (stesso meccanismo
 * di DELETE /api/orders) oppure sessione operatore valida e non revocata.
 * In assenza di credenziale valida si restituisce solo la proiezione pubblica.
 */
async function hasPrivilegedRead(request: Request): Promise<boolean> {
  const token = bearerToken(request);
  const adminSecret = process.env.ADMIN_RESET_SECRET;
  const adminProvided = request.headers.get("x-admin-token")?.trim() || token || "";
  if (adminSecret && adminProvided && constantTimeEqual(adminProvided, adminSecret)) {
    return true;
  }
  if (!token) return false;
  const verified = verifyOperatorToken(token, operatorSecret());
  if (!verified.ok) return false;
  try {
    const revoked = await kvGet(`op:revoked:${verified.payload.jti}`);
    return !revoked;
  } catch {
    // Fail-closed: se la revoca non è verificabile, nessun accesso completo.
    return false;
  }
}

function orderForResponse(order: Order, full: boolean): Order | PublicOrder {
  return full ? order : toPublicOrder(order);
}

function ordersForResponse(orders: Order[], full: boolean): (Order | PublicOrder)[] {
  const sorted = sortOrders(orders);
  return full ? sorted : toPublicOrders(sorted);
}

function jsonError(message: string, status: number): Response {
  return Response.json({ ok: false, error: message }, { status });
}

function rateLimitResponse(): Response {
  return Response.json(
    { ok: false, error: "Troppe richieste. Riprova tra un minuto." },
    { status: 429, headers: { "Retry-After": String(RATE_LIMIT_WINDOW_SECONDS) } },
  );
}

// Le risposte privilegiate contengono dati personali: non devono essere messe in cache.
function jsonOk(payload: unknown, status: number, full: boolean): Response {
  return Response.json(payload, {
    status,
    headers: full ? { "Cache-Control": "no-store" } : undefined,
  });
}

// Vercel functions have no shared disk: without Redis the preview runs in local mode (browser storage).
function unavailableResponse(): Response | null {
  if (!process.env.VERCEL) return null;
  if (getRedis()) return null;
  return jsonError("Anteprima Vercel: salvataggio locale nel browser.", 503);
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 80);
  }
  const real = request.headers.get("x-real-ip");
  return real ? real.slice(0, 80) : "local";
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

type StoredIdempotency = { id: string; hash?: string };

function parseStoredIdempotency(value: string): StoredIdempotency {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof (parsed as { id?: unknown }).id === "string" &&
      (parsed as { id: string }).id.length > 0
    ) {
      const hash = (parsed as { hash?: unknown }).hash;
      return { id: (parsed as { id: string }).id, hash: typeof hash === "string" ? hash : undefined };
    }
  } catch {
    // Valore legacy: solo l'id dell'ordine.
  }
  return { id: value };
}

async function replayIdempotent(
  storedValue: string,
  payloadHash: string,
  full: boolean,
): Promise<Response | null> {
  const stored = parseStoredIdempotency(storedValue);
  if (stored.hash && stored.hash !== payloadHash) {
    return jsonError("Chiave di idempotenza già usata con un payload diverso.", 409);
  }
  const { orders } = await readOrdersState();
  const existing = orders.find((order) => order.id === stored.id);
  if (!existing) {
    return jsonError("Chiave di idempotenza già utilizzata.", 409);
  }
  return jsonOk(
    {
      ok: true,
      order: orderForResponse(existing, full),
      orders: ordersForResponse(orders, full),
      replay: true,
    },
    200,
    full,
  );
}

export async function GET(request: Request) {
  // Touch the request URL so this handler always runs at request time.
  void request.url;
  const blocked = unavailableResponse();
  if (blocked) return blocked;
  try {
    const full = await hasPrivilegedRead(request);
    const { orders } = await readOrdersState();
    return jsonOk(
      {
        ok: true,
        orders: ordersForResponse(orders, full),
        commissionRate: COMMISSION_RATE,
        savedAt: Date.now(),
      },
      200,
      full,
    );
  } catch {
    return jsonError("Impossibile leggere la lavagna ordini.", 500);
  }
}

export async function POST(request: NextRequest) {
  const blocked = unavailableResponse();
  if (blocked) return blocked;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonError("Richiesta non valida.", 400);
  }
  if (!isPlainObject(rawBody)) return jsonError("Richiesta non valida.", 400);
  const body = rawBody as Partial<NewOrderInput> & { clientOrderId?: unknown };

  const customerName = typeof body.customerName === "string" ? body.customerName.trim() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const address = typeof body.address === "string" ? body.address.trim() : "";
  const slot = typeof body.slot === "string" ? body.slot.trim() : "";
  const scheduledDate = typeof body.scheduledDate === "string" ? body.scheduledDate.trim() : "";
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 180) : "";
  const rawItems = Array.isArray(body.items) ? body.items : [];

  if (customerName.length < 2 || customerName.length > 80) {
    return jsonError("Inserisci il nome del cliente (max 80 caratteri).", 400);
  }
  if (phone.replace(/[^0-9]/g, "").length < 8 || phone.length > 30) {
    return jsonError("Inserisci un numero di telefono valido.", 400);
  }
  if (address.length < 5 || address.length > 160) {
    return jsonError("Inserisci l'indirizzo di consegna (max 160 caratteri).", 400);
  }
  if (!SLOTS.some((s) => s.label === slot)) return jsonError("Scegli una fascia orario valida.", 400);
  if (scheduledDate && !isValidDateKey(scheduledDate)) {
    return jsonError("Data di prenotazione non valida.", 400);
  }
  if (scheduledDate && scheduledDate < localDateKey()) {
    return jsonError("La data di prenotazione è già passata.", 400);
  }
  if (rawItems.length > 40) return jsonError("Troppi articoli nell'ordine.", 400);

  const items = buildOrderLines(
    rawItems.map((entry) => {
      const row: Record<string, unknown> = isPlainObject(entry) ? entry : {};
      return { itemId: String(row.itemId ?? ""), qty: Number(row.qty ?? 0) };
    }),
  );
  if (items.length === 0) return jsonError("Il carrello è vuoto.", 400);

  const { subtotal } = computeTotals(items);
  if (subtotal < 10) return jsonError("L'ordine minimo è di 10,00 €.", 400);

  // Chiave di idempotenza: header Idempotency-Key oppure clientOrderId nel body.
  // - assente: nessuna protezione anti-duplicato (comportamento consentito);
  // - presente ma vuota o non valida: 400;
  // - già usata con lo stesso payload: 200 con lo stesso ordine (replay);
  // - già usata con payload diverso: 409.
  const idemHeaderRaw = request.headers.get("idempotency-key");
  const idemHeader = idemHeaderRaw === null ? "" : idemHeaderRaw.trim();
  if (idemHeaderRaw !== null && !idemHeader) {
    return jsonError("Chiave di idempotenza non valida.", 400);
  }
  const clientOrderId = typeof body.clientOrderId === "string" ? body.clientOrderId.trim() : "";
  const idempotencyKey = idemHeader || clientOrderId;
  if (idempotencyKey && !IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) {
    return jsonError("Chiave di idempotenza non valida.", 400);
  }
  const idemStoreKey = idempotencyKey ? `idem:orders:${idempotencyKey}` : "";
  const payloadHash = createHash("sha256")
    .update(
      JSON.stringify({
        customerName,
        phone,
        address,
        slot,
        scheduledDate,
        note,
        items: items.map((line) => ({ itemId: line.itemId, qty: line.qty })),
      }),
    )
    .digest("hex");

  try {
    const full = await hasPrivilegedRead(request);
    // Replay prima del rate limit: una chiave già registrata e non scaduta ottiene lo stesso
    // ordine (200) o il conflitto di payload (409), senza consumare il contatore di creazione
    // e senza alcuna scrittura. Le chiavi nuove restano sottoposte al rate limit per IP.
    if (idempotencyKey) {
      const recorded = await readIdempotencyEntry(idemStoreKey);
      if (recorded) {
        const replay = await replayIdempotent(recorded.value, payloadHash, full);
        if (replay) return replay;
      }
    }
    // Rate limiting per IP/sessione (S3).
    const hits = await kvIncrWindow(
      `rl:orders:${clientIp(request)}`,
      RATE_LIMIT_WINDOW_SECONDS,
    );
    if (hits > RATE_LIMIT_MAX) {
      return rateLimitResponse();
    }
    // La deduplicazione è gestita atomicamente dal commit (idempotency dentro lo stato consolidato).
    // Nessun pre-check separato: evita race e stati parziali.

    let createdOrder: Order | null = null;
    const outcome = await updateOrders<Response>(
      (orders) => {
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
        createdOrder = order;
        return {
          next: [order, ...orders],
          idemValue: idempotencyKey
            ? JSON.stringify({ id: order.id, hash: payloadHash })
            : undefined,
        };
      },
      idempotencyKey ? { idemKey: idemStoreKey, idemTtlSeconds: IDEMPOTENCY_TTL_SECONDS } : {},
    );
    if (!outcome.ok) {
      if ("stop" in outcome) return outcome.stop;
      if ("replay" in outcome) {
        const replay = await replayIdempotent(outcome.replay, payloadHash, full);
        if (replay) return replay;
      }
      return jsonError("Lavagna occupata da un'altra modifica. Riprova.", 409);
    }
    const order = createdOrder as Order | null;
    if (!order) return jsonError("Impossibile salvare l'ordine.", 500);
    return jsonOk(
      { ok: true, order: orderForResponse(order, full), orders: ordersForResponse(outcome.orders, full) },
      201,
      full,
    );
  } catch {
    return jsonError("Impossibile salvare l'ordine.", 500);
  }
}

export async function PATCH(request: NextRequest) {
  const blocked = unavailableResponse();
  if (blocked) return blocked;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonError("Richiesta non valida.", 400);
  }
  if (!isPlainObject(rawBody)) return jsonError("Richiesta non valida.", 400);

  const id = typeof rawBody.id === "string" ? rawBody.id.trim() : "";
  if (!id || id.length > 120) return jsonError("Ordine non valido.", 400);

  // S1: un PATCH con uno stato arbitrario non è una transizione ammessa.
  if (rawBody.status !== undefined && rawBody.action === undefined) {
    return jsonError("Transizione non ammessa: usare una azione valida.", 409);
  }
  const action = rawBody.action;
  if (typeof action !== "string" || !ORDER_ACTIONS.includes(action as OrderAction)) {
    return jsonError("Azione non valida.", 400);
  }
  const orderAction = action as OrderAction;
  const scheduledDate = typeof rawBody.scheduledDate === "string" ? rawBody.scheduledDate.trim() : undefined;
  // R5: il tipo va distinto dal valore vuoto; un valore presente e non stringa è un errore.
  const rawCancelReason = rawBody.cancelReason;
  const cancelReasonProvided = rawCancelReason !== undefined;
  const cancelReasonIsString = typeof rawCancelReason === "string";
  const cancelReason = cancelReasonIsString ? rawCancelReason.trim() : "";

  try {
    const full = await hasPrivilegedRead(request);
    let updatedOrder: Order | null = null;
    const outcome = await updateOrders<Response>(async (orders) => {
      let revokeKey: string | undefined;
      const index = orders.findIndex((order) => order.id === id);
      if (index === -1) return { stop: jsonError("Ordine non trovato.", 404) };
      const current = orders[index];
      const now = Date.now();

      // R4: ogni cancellazione C1-C5 richiede una sessione operatore valida.
      // cancelledBy e autorizzazione vengono solo dal token verificato lato server.
      // Nessun campo del body (cancelledBy, cancelAuthorized, ...) viene letto.
      let cancelledBy: string | undefined;
      let cancelAuthorized = false;
      const isCancellation = orderAction === "cancel";
      const requiresC5 = isCancellation && current.status === "delivering";

      if (isCancellation) {
        const token = bearerToken(request);
        const verified = verifyOperatorToken(token, operatorSecret(), now);
        if (!verified.ok) {
          return { stop: jsonError(verified.error, verified.code) };
        }
        let revoked: string | null;
        try {
          revoked = await kvGet(`op:revoked:${verified.payload.jti}`);
        } catch {
          // Fail-closed: senza verifica della revoca non si cancella.
          return {
            stop: jsonError("Verifica della revoca non disponibile: cancellazione rifiutata.", 503),
          };
        }
        if (revoked) {
          return { stop: jsonError("Credenziale revocata.", 403) };
        }
        // R5: validazione del motivo dopo autenticazione e revoca (precedenza R4 invariata).
        if (cancelReasonProvided && !cancelReasonIsString) {
          return { stop: jsonError("Motivo della cancellazione non valido.", 400) };
        }
        if (countCharacters(cancelReason) > MAX_CANCEL_REASON_LENGTH) {
          return {
            stop: jsonError(
              `Il motivo della cancellazione è troppo lungo (max ${MAX_CANCEL_REASON_LENGTH} caratteri).`,
              400,
            ),
          };
        }
        if (requiresC5 && !cancelReason) {
          return { stop: jsonError("Per cancellare da IN CONSEGNA serve un motivo.", 400) };
        }
        cancelledBy = verified.payload.sub;
        cancelAuthorized = true;
        // Revoca verificata atomicamente con il commit, per tutte le cancellazioni.
        revokeKey = `op:revoked:${verified.payload.jti}`;
      }

      const transition = nextStatusFor(current.status, orderAction, {
        now,
        newDate: scheduledDate,
        cancelReason,
        cancelAuthorized,
        cancelledBy,
      });
      if (!transition.ok) {
        return { stop: jsonError(transition.reason, transition.code) };
      }

      const next: Order = { ...current, status: transition.status, updatedAt: now };
      if (orderAction === "reschedule") {
        next.scheduledDate = scheduledDate;
      }
      if (orderAction === "moveToToday") {
        next.scheduledDate = localDateKey(now);
      }
      if (orderAction === "dispatch") {
        next.etaAt = now + DELIVERY_ETA_MIN_COUNTDOWN * 60 * 1000;
      }
      if (orderAction === "deliver") {
        // T6: etaAt resta la stima originale, si registra solo deliveredAt.
        next.deliveredAt = now;
      }
      if (orderAction === "cancel") {
        next.cancelledAt = now;
        next.cancelledFrom = current.status;
        next.cancelReason = cancelReason;
        next.cancelledBy = cancelledBy;
      }
      updatedOrder = next;
      const nextOrders = [...orders];
      nextOrders[index] = next;
      // Il commit rilegge questo valore nello stesso step: la revoca è atomica.
      return { next: nextOrders, revokeKey };
    });
    if (!outcome.ok) {
      if ("stop" in outcome) return outcome.stop;
      if ("revoked" in outcome && outcome.revoked) return jsonError("Credenziale revocata.", 403);
      return jsonError("Ordine modificato da un'altra operazione. Riprova.", 409);
    }
    const order = updatedOrder as Order | null;
    if (!order) return jsonError("Impossibile aggiornare l'ordine.", 500);
    return jsonOk(
      {
        ok: true,
        order: orderForResponse(order, full),
        orders: ordersForResponse(outcome.orders, full),
      },
      200,
      full,
    );
  } catch {
    return jsonError("Impossibile aggiornare l'ordine.", 500);
  }
}

// S2: reset amministrativo protetto da credenziale lato server (header x-admin-token o Bearer).
export async function DELETE(request: Request) {
  void request.url;
  const blocked = unavailableResponse();
  if (blocked) return blocked;
  const secret = process.env.ADMIN_RESET_SECRET;
  const provided = request.headers.get("x-admin-token")?.trim() || bearerToken(request) || "";
  if (!provided) return jsonError("Autenticazione richiesta.", 401);
  if (!secret) return jsonError("Reset non configurato su questo ambiente.", 403);
  if (!constantTimeEqual(provided, secret)) return jsonError("Credenziale non valida.", 403);
  try {
    const demo = createDemoOrders();
    const outcome = await updateOrders<never>(() => ({ next: demo }));
    if (!outcome.ok) return jsonError("Lavagna occupata da un'altra modifica. Riprova.", 409);
    return Response.json(
      { ok: true, orders: sortOrders(outcome.orders) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return jsonError("Impossibile resettare la demo.", 500);
  }
}
