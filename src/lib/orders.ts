import { MENU_BY_ID, formatEuro } from "./menu";

export type OrderStatus =
  | "scheduled"
  | "confirmed"
  | "preparing"
  | "ready"
  | "delivering"
  | "delivered"
  | "cancelled";

export type OrderAction =
  | "reschedule"
  | "moveToToday"
  | "bake"
  | "ready"
  | "dispatch"
  | "deliver"
  | "cancel";

export const ORDER_ACTIONS: OrderAction[] = [
  "reschedule",
  "moveToToday",
  "bake",
  "ready",
  "dispatch",
  "deliver",
  "cancel",
];

export type TransitionContext = {
  now: number;
  newDate?: string;
  cancelReason?: string;
  cancelAuthorized?: boolean;
  cancelledBy?: string;
};

export type TransitionResult =
  | { ok: true; status: OrderStatus }
  | { ok: false; code: 400 | 409; reason: string };

export type OrderLine = {
  itemId: string;
  name: string;
  price: number;
  qty: number;
};

export type Order = {
  id: string;
  code: string;
  customerName: string;
  phone: string;
  address: string;
  slot: string;
  scheduledDate?: string;
  note?: string;
  items: OrderLine[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  status: OrderStatus;
  createdAt: number;
  updatedAt: number;
  etaAt: number;
  source: "direct";
  deliveredAt?: number;
  cancelledAt?: number;
  cancelledFrom?: OrderStatus;
  cancelReason?: string;
  cancelledBy?: string;
};

/**
 * Proiezione pubblica di un ordine (R1): allowlist esplicita dei soli campi
 * necessari al client pubblico. Esclude i dati personali del cliente
 * (customerName, phone, address, note) e i campi di audit della cancellazione.
 */
export type PublicOrder = {
  id: string;
  code: string;
  slot: string;
  scheduledDate?: string;
  items: OrderLine[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  status: OrderStatus;
  createdAt: number;
  updatedAt: number;
  etaAt: number;
  source: "direct";
  deliveredAt?: number;
};

export const PUBLIC_ORDER_KEYS = [
  "id",
  "code",
  "slot",
  "scheduledDate",
  "items",
  "subtotal",
  "deliveryFee",
  "total",
  "status",
  "createdAt",
  "updatedAt",
  "etaAt",
  "source",
  "deliveredAt",
] as const;

export function toPublicOrder(order: Order): PublicOrder {
  const projected: PublicOrder = {
    id: order.id,
    code: order.code,
    slot: order.slot,
    items: order.items.map((line) => ({
      itemId: line.itemId,
      name: line.name,
      price: line.price,
      qty: line.qty,
    })),
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    total: order.total,
    status: order.status,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    etaAt: order.etaAt,
    source: order.source,
  };
  if (typeof order.scheduledDate === "string" && order.scheduledDate) {
    projected.scheduledDate = order.scheduledDate;
  }
  if (typeof order.deliveredAt === "number") {
    projected.deliveredAt = order.deliveredAt;
  }
  return projected;
}

export function toPublicOrders(orders: Order[]): PublicOrder[] {
  return orders.map(toPublicOrder);
}

/** Vero solo se l'ordine contiene i dati personali del cliente (vista autorizzata). */
export function hasPersonalData(order: Order): boolean {
  return (
    typeof order.customerName === "string" &&
    order.customerName.length > 0 &&
    typeof order.phone === "string" &&
    order.phone.length > 0 &&
    typeof order.address === "string" &&
    order.address.length > 0
  );
}

export type NewOrderInput = {
  customerName: string;
  phone: string;
  address: string;
  slot: string;
  scheduledDate?: string;
  note?: string;
  items: { itemId: string; qty: number }[];
};

export const BRAND_DEFAULT = "#C62D19";
export const PIZZERIA_DEFAULT = "'O Piennolo";
export const ADDRESS = "Corso Giuseppe Garibaldi 145, Legnano";
export const PHONE_DISPLAY = "+39 351 837 7625";
export const PHONE_WHATSAPP = "393518377625";
export const REVIEW_URL =
  "https://search.google.com/local/writereview?placeid=ChIJe-uD9_ONhkcRquxOaz75l4A";

export const DELIVERY_FEE = 2;
export const MIN_ORDER = 10;
export const COMMISSION_RATE = 0.25;
export const DELIVERY_ETA_MIN_COUNTDOWN = 12;

export const BRAND_PRESETS = [
  { label: "Pomodorino", value: "#C62D19" },
  { label: "Basilico", value: "#2F6B4F" },
  { label: "Oro del forno", value: "#A86412" },
  { label: "Cipolla rossa", value: "#7B2D4E" },
];

export type Slot = {
  id: string;
  label: string;
  part: "pranzo" | "cena";
  saturday: "open" | "warning" | "full";
};

export const SLOTS: Slot[] = [
  { id: "11:45", label: "11:45 – 12:30", part: "pranzo", saturday: "open" },
  { id: "12:30", label: "12:30 – 13:15", part: "pranzo", saturday: "open" },
  { id: "13:15", label: "13:15 – 14:00", part: "pranzo", saturday: "open" },
  { id: "18:45", label: "18:45 – 19:30", part: "cena", saturday: "open" },
  { id: "19:30", label: "19:30 – 20:15", part: "cena", saturday: "warning" },
  { id: "20:15", label: "20:15 – 21:00", part: "cena", saturday: "full" },
  { id: "21:00", label: "21:00 – 21:45", part: "cena", saturday: "full" },
  { id: "21:45", label: "21:45 – 22:30", part: "cena", saturday: "warning" },
];

export const STATUS_META: Record<
  OrderStatus,
  { label: string; short: string; icon: string; nextLabel: string | null; nextStatus: OrderStatus | null }
> = {
  scheduled: {
    label: "Prenotato",
    short: "Prenotato",
    icon: "📅",
    nextLabel: "Sposta a oggi",
    nextStatus: "confirmed",
  },
  confirmed: {
    label: "Da preparare",
    short: "Da preparare",
    icon: "📝",
    nextLabel: "Inforna",
    nextStatus: "preparing",
  },
  preparing: {
    label: "Nel forno a legna",
    short: "In cottura",
    icon: "🔥",
    nextLabel: "Sforna",
    nextStatus: "ready",
  },
  ready: {
    label: "Pronto per il rider",
    short: "Pronto",
    icon: "🍕",
    nextLabel: "Rider partito",
    nextStatus: "delivering",
  },
  delivering: {
    label: "Rider in viaggio",
    short: "In consegna",
    icon: "🛵",
    nextLabel: "Consegnato",
    nextStatus: "delivered",
  },
  delivered: {
    label: "Consegnato",
    short: "Consegnato",
    icon: "✅",
    nextLabel: null,
    nextStatus: null,
  },
  cancelled: {
    label: "Cancellato",
    short: "Cancellato",
    icon: "🚫",
    nextLabel: null,
    nextStatus: null,
  },
};

export const TRACKING_STEPS: { status: OrderStatus; label: string; caption: string }[] = [
  { status: "confirmed", label: "Da preparare", caption: "Il banco ha ricevuto la comanda" },
  { status: "preparing", label: "In cottura", caption: "La tua pizza sta cuocendo" },
  { status: "ready", label: "Pronto", caption: "La pizza è sfornata e pronta per il rider" },
  { status: "delivering", label: "In consegna", caption: "Il rider è partito verso di te" },
  { status: "delivered", label: "Consegnato", caption: "Buon appetito!" },
];

export function statusIndex(status: OrderStatus): number {
  return TRACKING_STEPS.findIndex((step) => step.status === status);
}

// Sostituisce ogni riferimento al nome del locale (O'Piennolo, 'O Piennolo, O Piennolo).
export function sanitizeBrandText(text: string, brandName: string): string {
  const name = brandName.trim();
  if (!name) return text;
  return text.replace(/o['’]?\s*piennolo/gi, name);
}

// Nomi di pizze e categorie: "O'Piennolo Special" -> "Pizza Pino Special".
export function brandDishName(name: string, brandName: string): string {
  const clean = brandName.trim();
  if (!clean) return name;
  const replacement = /^pizza\b/i.test(clean) ? clean : `Pizza ${clean}`;
  return name.replace(/o['’]?\s*piennolo/gi, replacement);
}

// Sostituisce la città dell'indirizzo del locale negli indirizzi degli ordini demo.
export function brandOrderAddress(address: string, brandAddress: string): string {
  const parts = brandAddress.split(",").map((part) => part.trim()).filter(Boolean);
  const city = parts.length > 1 ? parts[parts.length - 1] : "";
  if (city) return address.replace(/\bLegnano\b/gi, city);
  return address.replace(/,\s*Legnano\b/gi, "");
}

// Link Google Maps per il locale passato da URL (recensione generica).
export function mapsSearchUrl(pizzeriaName: string, address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${pizzeriaName} ${address}`.trim())}`;
}

// Tutte le date usano il fuso del locale, così server (UTC) e browser danno lo stesso giorno.
export const BUSINESS_TIME_ZONE = "Europe/Rome";

const dateKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: BUSINESS_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function localDateKey(ts = Date.now()): string {
  return dateKeyFormatter.format(new Date(ts));
}

export function localDayKey(ts: number): string {
  return localDateKey(ts);
}

export function isToday(ts: number, now = Date.now()): boolean {
  return localDayKey(ts) === localDayKey(now);
}

function keyToUtcDate(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function utcDateToKey(date: Date): string {
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${date.getUTCFullYear()}-${month}-${day}`;
}

export function isValidDateKey(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  return (
    !Number.isNaN(date.getTime()) &&
    date.getFullYear() === Number(match[1]) &&
    date.getMonth() === Number(match[2]) - 1 &&
    date.getDate() === Number(match[3])
  );
}

export function parseDateKey(key: string): Date | null {
  if (!isValidDateKey(key)) return null;
  const [year, month, day] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12));
}

// Data del prossimo sabato (chiave YYYY-MM-DD, ora italiana). Se oggi è sabato, di default è oggi.
export function nextSaturdayKey(now = Date.now(), allowToday = true): string {
  const base = keyToUtcDate(localDateKey(now));
  let diff = (6 - base.getUTCDay() + 7) % 7;
  if (diff === 0 && !allowToday) diff = 7;
  base.setUTCDate(base.getUTCDate() + diff);
  return utcDateToKey(base);
}

export function formatScheduledDate(key: string, now = Date.now()): string {
  const date = parseDateKey(key);
  if (!date) return key;
  if (key === localDateKey(now)) return "Oggi";
  const tomorrow = keyToUtcDate(localDateKey(now));
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  if (key === utcDateToKey(tomorrow)) return "Domani";
  const label = new Intl.DateTimeFormat("it-IT", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

// Giorno operativo dell'ordine: la data prenotata se c'è, altrimenti il giorno di creazione.
export function orderDayKey(order: Pick<Order, "createdAt" | "scheduledDate">): string {
  return order.scheduledDate && isValidDateKey(order.scheduledDate)
    ? order.scheduledDate
    : localDateKey(order.createdAt);
}

// Ordini ancora aperti di giorni precedenti: restano nel loro giorno operativo
// (orderDayKey stabile), ma devono essere segnalati in lavagna come arretrati.
export function backlogOrders<T extends Pick<Order, "status" | "createdAt" | "scheduledDate">>(
  orders: T[],
  now = Date.now(),
): T[] {
  const todayKey = localDateKey(now);
  const openStatuses: OrderStatus[] = ["confirmed", "preparing", "ready", "delivering"];
  return orders
    .filter((order) => openStatuses.includes(order.status) && orderDayKey(order) < todayKey)
    .sort((a, b) => orderDayKey(a).localeCompare(orderDayKey(b)) || a.createdAt - b.createdAt);
}

export const CANCELLABLE_FROM: OrderStatus[] = ["scheduled", "confirmed", "preparing", "ready"];

// Tabella unica delle transizioni ammesse (Sezione 3.1 di docs/qualita-e-rilascio.md).
export function nextStatusFor(
  current: OrderStatus,
  action: OrderAction,
  ctx: TransitionContext,
): TransitionResult {
  const now = ctx.now;
  switch (action) {
    case "reschedule":
      if (current !== "scheduled") {
        return { ok: false, code: 409, reason: "Solo un ordine PRENOTATO può spostare la data." };
      }
      if (!ctx.newDate || !isValidDateKey(ctx.newDate)) {
        return { ok: false, code: 400, reason: "Data di prenotazione non valida." };
      }
      if (ctx.newDate <= localDateKey(now)) {
        return { ok: false, code: 400, reason: "La nuova data deve essere strettamente futura. Per oggi usa Sposta a oggi." };
      }
      return { ok: true, status: "scheduled" };
    case "moveToToday":
      if (current !== "scheduled") {
        return { ok: false, code: 409, reason: "Solo un ordine PRENOTATO può essere spostato a oggi." };
      }
      return { ok: true, status: "confirmed" };
    case "bake":
      if (current !== "confirmed") {
        return { ok: false, code: 409, reason: "Si può infornare solo un ordine DA PREPARARE." };
      }
      return { ok: true, status: "preparing" };
    case "ready":
      if (current !== "preparing") {
        return { ok: false, code: 409, reason: "Si può sfornare solo un ordine IN COTTURA." };
      }
      return { ok: true, status: "ready" };
    case "dispatch":
      if (current !== "ready") {
        return { ok: false, code: 409, reason: "Si può assegnare al rider solo un ordine PRONTO." };
      }
      return { ok: true, status: "delivering" };
    case "deliver":
      if (current !== "delivering") {
        return { ok: false, code: 409, reason: "Si può consegnare solo un ordine IN CONSEGNA." };
      }
      return { ok: true, status: "delivered" };
    case "cancel": {
      // R4: nessuna cancellazione è ammessa senza identità verificata lato server.
      if (!ctx.cancelAuthorized || !ctx.cancelledBy) {
        return { ok: false, code: 409, reason: "Cancellazione non autorizzata." };
      }
      if (current === "delivered") {
        return { ok: false, code: 409, reason: "Un ordine CONSEGNATO non può essere cancellato." };
      }
      if (current === "cancelled") {
        return { ok: false, code: 409, reason: "L'ordine è già cancellato." };
      }
      if (current === "delivering") {
        if (!ctx.cancelReason || !ctx.cancelReason.trim()) {
          return { ok: false, code: 400, reason: "Per cancellare da IN CONSEGNA serve un motivo." };
        }
        return { ok: true, status: "cancelled" };
      }
      if (!CANCELLABLE_FROM.includes(current)) {
        return { ok: false, code: 409, reason: "Transizione non ammessa." };
      }
      return { ok: true, status: "cancelled" };
    }
    default:
      return { ok: false, code: 400, reason: "Azione non valida." };
  }
}

export type OrderMetrics = {
  total: number;
  today: number;
  scheduled: number;
  preparing: number;
  ready: number;
  delivering: number;
  delivered: number;
  cancelled: number;
  revenueToday: number;
  commissionSaved: number;
  confirmedToday: number;
  readyToday: number;
  deliveringToday: number;
  deliveredToday: number;
};

export function subtotalCents(order: Pick<Order, "items">): number {
  return order.items.reduce((sum, line) => sum + Math.round(line.price * 100) * line.qty, 0);
}

// Formula unica approvata: 25% del subtotale prodotti, arrotondato una sola volta, in centesimi interi.
export function commissionSavedCents(totalProductSubtotalCents: number): number {
  return Math.floor((totalProductSubtotalCents * 25 + 50) / 100);
}

export function orderMetrics(
  orders: Pick<Order, "status" | "items" | "total" | "createdAt" | "scheduledDate">[],
  now = Date.now(),
): OrderMetrics {
  const todayKey = localDateKey(now);
  let total = 0;
  let today = 0;
  let scheduled = 0;
  let preparing = 0;
  let ready = 0;
  let delivering = 0;
  let delivered = 0;
  let cancelled = 0;
  let revenueCents = 0;
  let productSubtotalCents = 0;
  let confirmedToday = 0;
  let readyToday = 0;
  let deliveringToday = 0;
  let deliveredToday = 0;

  for (const order of orders) {
    if (order.status === "cancelled") {
      cancelled += 1;
      continue;
    }
    total += 1;
    const isToday = orderDayKey(order) === todayKey;
    if (order.status === "scheduled") {
      scheduled += 1;
    } else if (isToday) {
      today += 1;
      revenueCents += Math.round(order.total * 100);
      productSubtotalCents += subtotalCents(order);
      if (order.status === "confirmed") confirmedToday += 1;
      if (order.status === "preparing") preparing += 1;
      if (order.status === "ready") readyToday += 1;
      if (order.status === "delivering") deliveringToday += 1;
      if (order.status === "delivered") deliveredToday += 1;
    }
    if (order.status === "ready") ready += 1;
    if (order.status === "delivering") delivering += 1;
    if (order.status === "delivered") delivered += 1;
  }

  return {
    total,
    today,
    scheduled,
    preparing,
    ready,
    delivering,
    delivered,
    cancelled,
    revenueToday: revenueCents / 100,
    commissionSaved: commissionSavedCents(productSubtotalCents),
    confirmedToday,
    readyToday,
    deliveringToday,
    deliveredToday,
  };
}

export function computeTotals(items: OrderLine[]): { subtotal: number; deliveryFee: number; total: number } {
  const subtotal = Math.round(items.reduce((sum, line) => sum + line.price * line.qty, 0) * 100) / 100;
  const deliveryFee = DELIVERY_FEE;
  return { subtotal, deliveryFee, total: Math.round((subtotal + deliveryFee) * 100) / 100 };
}

export function buildOrderLines(raw: { itemId: string; qty: number }[]): OrderLine[] {
  const lines: OrderLine[] = [];
  for (const entry of raw) {
    const menuItem = MENU_BY_ID[entry.itemId];
    const qty = Math.floor(Number(entry.qty));
    if (!menuItem || !Number.isFinite(qty) || qty <= 0) continue;
    lines.push({ itemId: menuItem.id, name: menuItem.name, price: menuItem.price, qty: Math.min(qty, 30) });
  }
  return lines;
}

export function nextCode(orders: Order[]): string {
  const numbers = orders
    .map((o) => Number(o.code.replace(/[^0-9]/g, "")))
    .filter((n) => Number.isFinite(n));
  const max = numbers.length ? Math.max(...numbers) : 1040;
  return `OP-${max + 1}`;
}

export function makeOrder(input: NewOrderInput, code: string, now = Date.now()): Order {
  const items = buildOrderLines(input.items);
  const { subtotal, deliveryFee, total } = computeTotals(items);
  const today = localDateKey(now);
  const wanted = typeof input.scheduledDate === "string" && isValidDateKey(input.scheduledDate)
    ? input.scheduledDate
    : undefined;
  // Un ordine per un giorno diverso da oggi nasce come "Prenotato" (fuori dalla lavagna di oggi).
  const futureDate = wanted && wanted !== today ? wanted : undefined;
  return {
    id: `ord-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    code,
    customerName: input.customerName.trim(),
    phone: input.phone.trim(),
    address: input.address.trim(),
    slot: input.slot,
    scheduledDate: futureDate,
    note: input.note?.trim() || undefined,
    items,
    subtotal,
    deliveryFee,
    total,
    status: futureDate ? "scheduled" : "confirmed",
    createdAt: now,
    updatedAt: now,
    etaAt: now + 30 * 60 * 1000,
    source: "direct",
  };
}

export function createDemoOrders(now = Date.now()): Order[] {
  // Vicino alla mezzanotte gli orari demo restano dentro il giorno di oggi (ora italiana).
  const timeParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: BUSINESS_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(now));
  const pick = (type: string) => Number(timeParts.find((part) => part.type === type)?.value ?? 0);
  const elapsedMin = Math.max(1, Math.floor(pick("hour") * 60 + pick("minute") + pick("second") / 60));
  const makeDemo = (
    code: string,
    customerName: string,
    phone: string,
    address: string,
    slot: string,
    status: OrderStatus,
    minutesAgo: number,
    itemIds: [string, number][],
    etaOffsetMinutes: number,
    scheduledDate?: string,
  ): Order => {
    const lines = itemIds.map(([itemId, qty]) => {
      const item = MENU_BY_ID[itemId];
      return { itemId, name: item.name, price: item.price, qty };
    });
    const { subtotal, deliveryFee, total } = computeTotals(lines);
    const safeAgo = Math.min(minutesAgo, Math.max(0, elapsedMin - 1));
    const createdAt = now - safeAgo * 60 * 1000;
    return {
      id: `demo-${code.toLowerCase()}`,
      code,
      customerName,
      phone,
      address,
      slot,
      scheduledDate,
      items: lines,
      subtotal,
      deliveryFee,
      total,
      status,
      createdAt,
      updatedAt: createdAt,
      etaAt: now + etaOffsetMinutes * 60 * 1000,
      source: "direct",
      deliveredAt: status === "delivered" ? now - 20 * 60 * 1000 : undefined,
    };
  };

  return [
    makeDemo(
      "OP-1038",
      "Marco Bianchi",
      "333 214 8890",
      "Via Roma 22, Legnano",
      "19:30 – 20:15",
      "delivered",
      52,
      [
        ["classiche-margherita", 1],
        ["classiche-diavola", 1],
        ["bevande-coca-cola", 2],
      ],
      0,
    ),
    makeDemo(
      "OP-1039",
      "Giulia Rossi",
      "347 902 1145",
      "Corso Magenta 8, Legnano",
      "20:15 – 21:00",
      "delivering",
      19,
      [
        ["special-ariccia", 1],
        ["sfizi-montanarine", 1],
        ["bevande-acqua-naturale", 1],
      ],
      9,
    ),
    makeDemo(
      "OP-1040",
      "Luca Esposito",
      "349 556 7712",
      "Via San Bernardino 41, Legnano",
      "20:15 – 21:00",
      "preparing",
      7,
      [
        ["special-opiennolo-special", 1],
        ["panuozzi-contadino", 1],
        ["bevande-birra", 1],
      ],
      23,
    ),
    makeDemo(
      "OP-1041",
      "Chiara Fontana",
      "331 442 9087",
      "Via Mazzini 14, Legnano",
      "20:15 – 21:00",
      "scheduled",
      4,
      [
        ["classiche-margherita", 2],
        ["sfizi-crocche", 1],
        ["bevande-coca-cola", 1],
      ],
      0,
      nextSaturdayKey(now, false),
    ),
  ];
}

export function formatTime(ts: number): string {
  return new Intl.DateTimeFormat("it-IT", { hour: "2-digit", minute: "2-digit" }).format(new Date(ts));
}

export function minutesSince(ts: number, now = Date.now()): number {
  return Math.max(0, Math.floor((now - ts) / 60000));
}

export function formatCountdown(ms: number): string {
  const clamped = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(clamped / 60);
  const seconds = clamped % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function toWhatsAppNumber(phone: string): string {
  const digits = phone.replace(/[^0-9]/g, "");
  if (digits.startsWith("39")) return digits;
  return `39${digits}`;
}

export function waLink(phone: string, message: string): string {
  const digits = phone.replace(/[^0-9]/g, "");
  if (!digits) return `https://wa.me/?text=${encodeURIComponent(message)}`;
  return `https://wa.me/${toWhatsAppNumber(phone)}?text=${encodeURIComponent(message)}`;
}

export function orderSummaryLines(
  order: Pick<Order, "items" | "subtotal" | "deliveryFee" | "total">,
  brandName?: string,
): string {
  const lines = order.items.map(
    (line) =>
      `• ${line.qty}× ${brandName ? brandDishName(line.name, brandName) : line.name} — ${formatEuro(line.price * line.qty)}`,
  );
  lines.push("");
  lines.push(`Subtotale: ${formatEuro(order.subtotal)}`);
  lines.push(`Consegna: ${formatEuro(order.deliveryFee)}`);
  lines.push(`TOTALE: ${formatEuro(order.total)}`);
  return lines.join("\n");
}

export function buildNewOrderWhatsApp(order: Order, pizzeriaName: string): string {
  return [
    `🍕 NUOVO ORDINE DIRETTO — ${pizzeriaName}`,
    `Comanda ${order.code}`,
    "",
    `Cliente: ${order.customerName}`,
    `Telefono: ${order.phone}`,
    `Indirizzo: ${order.address}`,
    order.scheduledDate
      ? `Prenotato per: ${formatScheduledDate(order.scheduledDate)} · fascia ${order.slot}`
      : `Fascia orario: ${order.slot}`,
    order.note ? `Nota: ${order.note}` : null,
    "",
    orderSummaryLines(order, pizzeriaName),
    "",
    "Pagamento: alla consegna",
  ]
    .filter((row): row is string => row !== null)
    .join("\n");
}

export function buildRiderStartedWhatsApp(order: Order, pizzeriaName: string): string {
  return [
    `Ciao ${order.customerName.split(" ")[0]}! 🛵`,
    `Il rider di ${pizzeriaName} è partito con il tuo ordine ${order.code}.`,
    `Arrivo stimato: ${formatTime(order.etaAt)}.`,
    `Consegna in ${order.address}.`,
    "Tieniti pronto al citofono: buon appetito! 🍕",
  ].join("\n");
}

export function buildReviewRequestWhatsApp(
  order: Order,
  pizzeriaName: string,
  reviewUrl: string = REVIEW_URL,
): string {
  return [
    `Ciao ${order.customerName.split(" ")[0]}, grazie per aver ordinato da ${pizzeriaName}! 🍕`,
    "Com'era la pizza? Ci farebbe davvero piacere saperlo.",
    "Lascia una recensione su Google, ci aiuti a farci conoscere in città:",
    reviewUrl,
    "Grazie e a presto!",
  ].join("\n");
}

export function luminance(hex: string): number {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return 0;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function inkFor(hex: string): string {
  return luminance(hex) > 0.62 ? "#1B1412" : "#FFF8EC";
}

// Cache locale ordini: la v2 contiene solo la proiezione pubblica (nessun dato personale).
// La chiave v1 della versione precedente può contenere dati personali completi e va rimossa al boot.
export const STORAGE_ORDERS_KEY = "piennolo-orders-v2";
export const LEGACY_STORAGE_ORDERS_KEY = "piennolo-orders-v1";
export const STORAGE_SETTINGS_KEY = "piennolo-settings-v1";
