import { describe, expect, it } from "vitest";
import {
  commissionSavedCents,
  localDateKey,
  orderDayKey,
  orderMetrics,
  subtotalCents,
  type Order,
  type OrderStatus,
} from "@/lib/orders";

const TODAY_TS = new Date("2026-12-24T19:00:00+01:00").getTime();

function mk(
  id: string,
  status: OrderStatus,
  opts: Partial<Order> = {},
): Order {
  return {
    id,
    code: `OP-${id}`,
    customerName: "Cliente",
    phone: "3331234567",
    address: "Via Roma 1, Legnano",
    slot: "19:30 – 20:15",
    items: [
      { itemId: "classiche-margherita", name: "Margherita", price: 6.5, qty: 2 },
      { itemId: "bevande-coca-cola", name: "Coca", price: 2.5, qty: 1 },
    ],
    subtotal: 15.5,
    deliveryFee: 2,
    total: 17.5,
    status,
    createdAt: TODAY_TS,
    updatedAt: TODAY_TS,
    etaAt: TODAY_TS + 12 * 60 * 1000,
    source: "direct",
    ...opts,
  };
}

describe("orderMetrics — 14 proprietà, partizione e commissioni", () => {
  const orders: Order[] = [
    mk("1", "confirmed"),
    mk("2", "preparing", { createdAt: TODAY_TS - 10 * 60 * 1000 }),
    mk("3", "ready"),
    mk("4", "delivering"),
    mk("5", "delivered", { deliveredAt: TODAY_TS - 5 * 60 * 1000 }),
    mk("6", "scheduled", { scheduledDate: "2026-12-26" }),
    // Prenotato con data passata: resta scheduled (SCADUTO in UI), non entra in today.
    mk("7", "scheduled", { scheduledDate: "2026-12-20" }),
    mk("8", "cancelled", {
      cancelledAt: TODAY_TS,
      cancelledFrom: "confirmed",
      cancelReason: "",
      cancelledBy: "banco",
      createdAt: TODAY_TS - 30 * 60 * 1000,
    }),
    // Ordine di ieri consegnato: conta in delivered (globale) ma non in today.
    mk("9", "delivered", {
      createdAt: new Date("2026-12-23T20:00:00+01:00").getTime(),
      scheduledDate: undefined,
      deliveredAt: new Date("2026-12-23T21:00:00+01:00").getTime(),
    }),
  ];

  const m = orderMetrics(orders, TODAY_TS);

  it("espone esattamente le 14 proprietà ufficiali", () => {
    expect(Object.keys(m).sort()).toEqual(
      [
        "total",
        "today",
        "scheduled",
        "preparing",
        "ready",
        "delivering",
        "delivered",
        "cancelled",
        "revenueToday",
        "commissionSaved",
        "confirmedToday",
        "readyToday",
        "deliveringToday",
        "deliveredToday",
      ].sort(),
    );
    expect(Object.keys(m)).toHaveLength(14);
  });

  it("conta correttamente i valori", () => {
    expect(m.total).toBe(8); // 9 ordini meno 1 cancellato
    expect(m.today).toBe(5);
    expect(m.scheduled).toBe(2);
    expect(m.preparing).toBe(1);
    expect(m.ready).toBe(1);
    expect(m.delivering).toBe(1);
    expect(m.delivered).toBe(2);
    expect(m.cancelled).toBe(1);
    expect(m.confirmedToday).toBe(1);
    expect(m.readyToday).toBe(1);
    expect(m.deliveringToday).toBe(1);
    expect(m.deliveredToday).toBe(1);
    expect(m.revenueToday).toBe(87.5);
  });

  it("rispetta la partizione esatta e mutualmente esclusiva", () => {
    const nonScheduledNonToday = orders.filter(
      (o) =>
        o.status !== "cancelled" &&
        o.status !== "scheduled" &&
        orderDayKey(o) !== localDateKey(TODAY_TS),
    ).length;
    expect(m.total).toBe(m.today + m.scheduled + nonScheduledNonToday);
    expect(m.today).toBe(
      m.confirmedToday + m.preparing + m.readyToday + m.deliveringToday + m.deliveredToday,
    );
    expect(m.preparing + m.readyToday + m.deliveringToday + m.deliveredToday).toBeLessThanOrEqual(m.today);
    expect(m.ready).toBeGreaterThanOrEqual(m.readyToday);
    expect(m.delivering).toBeGreaterThanOrEqual(m.deliveringToday);
    expect(m.delivered).toBeGreaterThanOrEqual(m.deliveredToday);
  });

  it("esclude i cancellati da total, today, revenueToday e commissionSaved", () => {
    const onlyCancelled = [mk("c", "cancelled", { cancelledAt: TODAY_TS, cancelledFrom: "confirmed" })];
    const cm = orderMetrics(onlyCancelled, TODAY_TS);
    expect(cm.total).toBe(0);
    expect(cm.today).toBe(0);
    expect(cm.revenueToday).toBe(0);
    expect(cm.commissionSaved).toBe(0);
    expect(cm.cancelled).toBe(1);
  });

  it("commissionSaved usa centesimi interi e arrotonda una sola volta", () => {
    // Ogni ordine di oggi: subtotale 15,50 € = 1550 centesimi.
    // 5 ordini di oggi non cancellati: 7750 centesimi di prodotti.
    const subtotal = 1550 * 5;
    expect(subtotalCents(orders[0])).toBe(1550);
    expect(commissionSavedCents(subtotal)).toBe(Math.floor((7750 * 25 + 50) / 100));
    expect(m.commissionSaved).toBe(1938);
    expect(commissionSavedCents(1550)).toBe(388); // 387.5 -> 388
    expect(commissionSavedCents(2)).toBe(1); // 0.5 -> 1
    expect(commissionSavedCents(1)).toBe(0); // 0.25 -> 0
    expect(Number.isInteger(m.commissionSaved)).toBe(true);
  });

  it("a cavallo della mezzanotte Europe/Rome orderDayKey resta stabile", () => {
    const beforeMidnight = new Date("2026-12-24T22:59:00Z").getTime(); // 23:59 a Roma
    const afterMidnight = new Date("2026-12-24T23:01:00Z").getTime(); // 00:01 a Roma
    const order = mk("mid", "confirmed", {
      createdAt: beforeMidnight,
      updatedAt: beforeMidnight,
      etaAt: beforeMidnight + 12 * 60 * 1000,
    });
    expect(orderDayKey(order)).toBe("2026-12-24");
    expect(localDateKey(beforeMidnight)).toBe("2026-12-24");
    expect(localDateKey(afterMidnight)).toBe("2026-12-25");

    const before = orderMetrics([order], beforeMidnight);
    const after = orderMetrics([order], afterMidnight);
    expect(before.today).toBe(1);
    expect(after.today).toBe(0);
    expect(after.total).toBe(1);
    expect(orderDayKey(order)).toBe("2026-12-24");
  });

  it("un prenotato SCADUTO resta scheduled e conta in scheduled", () => {
    const expired = mk("exp", "scheduled", { scheduledDate: "2026-12-20" });
    const em = orderMetrics([expired], TODAY_TS);
    expect(em.scheduled).toBe(1);
    expect(em.today).toBe(0);
    expect(em.total).toBe(1);
  });
});
