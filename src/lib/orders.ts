import { MENU_BY_ID, formatEuro } from "./menu";

export type OrderStatus = "confirmed" | "preparing" | "delivering" | "delivered";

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
};

export type NewOrderInput = {
  customerName: string;
  phone: string;
  address: string;
  slot: string;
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
  confirmed: {
    label: "Ordine confermato",
    short: "Confermato",
    icon: "📝",
    nextLabel: "Inforna",
    nextStatus: "preparing",
  },
  preparing: {
    label: "Nel forno a legna",
    short: "Nel forno",
    icon: "🔥",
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
};

export const TRACKING_STEPS: { status: OrderStatus; label: string; caption: string }[] = [
  { status: "confirmed", label: "Ordine confermato", caption: "Il banco ha ricevuto la comanda" },
  { status: "preparing", label: "Nel forno a legna", caption: "La tua pizza sta cuocendo" },
  { status: "delivering", label: "Rider in viaggio", caption: "Il rider è partito verso di te" },
  { status: "delivered", label: "Consegnato", caption: "Buon appetito!" },
];

export function statusIndex(status: OrderStatus): number {
  return TRACKING_STEPS.findIndex((step) => step.status === status);
}

export function localDayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function isToday(ts: number, now = Date.now()): boolean {
  return localDayKey(ts) === localDayKey(now);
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
  return {
    id: `ord-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    code,
    customerName: input.customerName.trim(),
    phone: input.phone.trim(),
    address: input.address.trim(),
    slot: input.slot,
    note: input.note?.trim() || undefined,
    items,
    subtotal,
    deliveryFee,
    total,
    status: "confirmed",
    createdAt: now,
    updatedAt: now,
    etaAt: now + 30 * 60 * 1000,
    source: "direct",
  };
}

export function createDemoOrders(now = Date.now()): Order[] {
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
  ): Order => {
    const lines = itemIds.map(([itemId, qty]) => {
      const item = MENU_BY_ID[itemId];
      return { itemId, name: item.name, price: item.price, qty };
    });
    const { subtotal, deliveryFee, total } = computeTotals(lines);
    const createdAt = now - minutesAgo * 60 * 1000;
    return {
      id: `demo-${code.toLowerCase()}`,
      code,
      customerName,
      phone,
      address,
      slot,
      items: lines,
      subtotal,
      deliveryFee,
      total,
      status,
      createdAt,
      updatedAt: createdAt,
      etaAt: now + etaOffsetMinutes * 60 * 1000,
      source: "direct",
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
  return `https://wa.me/${toWhatsAppNumber(phone)}?text=${encodeURIComponent(message)}`;
}

export function orderSummaryLines(order: Pick<Order, "items" | "subtotal" | "deliveryFee" | "total">): string {
  const lines = order.items.map(
    (line) => `• ${line.qty}× ${line.name} — ${formatEuro(line.price * line.qty)}`,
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
    `Fascia orario: ${order.slot}`,
    order.note ? `Nota: ${order.note}` : null,
    "",
    orderSummaryLines(order),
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

export function buildReviewRequestWhatsApp(order: Order, pizzeriaName: string): string {
  return [
    `Ciao ${order.customerName.split(" ")[0]}, grazie per aver ordinato da ${pizzeriaName}! 🍕`,
    "Com'era la pizza? Ci farebbe davvero piacere saperlo.",
    "Lascia una recensione su Google, ci aiuti a farci conoscere in città:",
    REVIEW_URL,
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

export const STORAGE_ORDERS_KEY = "piennolo-orders-v1";
export const STORAGE_SETTINGS_KEY = "piennolo-settings-v1";
