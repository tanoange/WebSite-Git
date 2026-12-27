import { describe, expect, it } from "vitest";
import { backlogOrders, type Order, type OrderStatus } from "@/lib/orders";

const NOW = new Date("2026-12-27T10:00:00+01:00").getTime();

function mk(id: string, status: OrderStatus, createdAt: number, extra: Partial<Order> = {}): Order {
  return {
    id,
    code: `OP-${id}`,
    customerName: "Cliente",
    phone: "3331234567",
    address: "Via Roma 1, Legnano",
    slot: "19:30 – 20:15",
    items: [{ itemId: "classiche-margherita", name: "Margherita", price: 6.5, qty: 2 }],
    subtotal: 13,
    deliveryFee: 2,
    total: 15,
    status,
    createdAt,
    updatedAt: createdAt,
    etaAt: createdAt,
    source: "direct",
    ...extra,
  };
}

describe("backlogOrders — ordini aperti di giorni precedenti", () => {
  const yesterday = new Date("2026-12-26T20:00:00+01:00").getTime();
  const today = new Date("2026-12-27T09:00:00+01:00").getTime();

  it("segnala solo gli ordini aperti di giorni precedenti", () => {
    const orders: Order[] = [
      mk("1", "confirmed", yesterday),
      mk("2", "preparing", yesterday),
      mk("3", "ready", yesterday),
      mk("4", "delivering", yesterday),
      mk("5", "delivered", yesterday),
      mk("6", "cancelled", yesterday),
      mk("7", "confirmed", today),
      mk("8", "preparing", today),
    ];
    expect(backlogOrders(orders, NOW).map((o) => o.id).sort()).toEqual(["1", "2", "3", "4"]);
  });

  it("esclude prenotati (anche con data passata) e ordini di oggi", () => {
    const orders: Order[] = [
      mk("1", "scheduled", today, { scheduledDate: "2026-12-20" }),
      mk("2", "scheduled", today, { scheduledDate: "2026-12-30" }),
      mk("3", "confirmed", today),
    ];
    expect(backlogOrders(orders, NOW)).toEqual([]);
  });

  it("usa la data prenotata come giorno operativo", () => {
    const orders: Order[] = [
      mk("1", "confirmed", today, { scheduledDate: "2026-12-26" }),
      mk("2", "confirmed", yesterday, { scheduledDate: "2026-12-27" }),
    ];
    expect(backlogOrders(orders, NOW).map((o) => o.id)).toEqual(["1"]);
  });

  it("ordina per giorno operativo e poi per creazione", () => {
    const twoDaysAgo = new Date("2026-12-25T20:00:00+01:00").getTime();
    const orders: Order[] = [
      mk("b", "confirmed", yesterday),
      mk("c", "delivering", twoDaysAgo + 60_000),
      mk("a", "preparing", twoDaysAgo),
    ];
    expect(backlogOrders(orders, NOW).map((o) => o.id)).toEqual(["a", "c", "b"]);
  });
});
