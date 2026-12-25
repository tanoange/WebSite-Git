import { describe, expect, it } from "vitest";
import {
  ADDRESS,
  brandOrderAddress,
  computeTotals,
  formatScheduledDate,
  isValidDateKey,
  localDateKey,
  makeOrder,
  nextSaturdayKey,
  sanitizeBrandText,
  waLink,
  type OrderLine,
} from "@/lib/orders";

const milano = (iso: string) => new Date(iso).getTime();

describe("orders.ts — funzioni di base", () => {
  it("computeTotals calcola subtotale, consegna 2 € e totale", () => {
    const lines: OrderLine[] = [
      { itemId: "a", name: "Margherita", price: 6.5, qty: 2 },
      { itemId: "b", name: "Coca", price: 2.5, qty: 1 },
    ];
    expect(computeTotals(lines)).toEqual({ subtotal: 15.5, deliveryFee: 2, total: 17.5 });
  });

  it("makeOrder crea un ordine di oggi in confirmed con deliveryFee 2", () => {
    const now = milano("2026-12-24T19:00:00+01:00");
    const order = makeOrder(
      {
        customerName: " Anna Verdi ",
        phone: "333 123 4567",
        address: "Via Roma 1, Legnano",
        slot: "19:30 – 20:15",
        items: [{ itemId: "classiche-margherita", qty: 2 }],
      },
      "OP-1042",
      now,
    );
    expect(order.status).toBe("confirmed");
    expect(order.customerName).toBe("Anna Verdi");
    expect(order.total).toBe(15);
    expect(order.deliveryFee).toBe(2);
    expect(order.scheduledDate).toBeUndefined();
  });

  it("makeOrder con data futura nasce scheduled PRENOTATO", () => {
    const now = milano("2026-12-24T19:00:00+01:00");
    const order = makeOrder(
      {
        customerName: "Anna Verdi",
        phone: "3331234567",
        address: "Via Roma 1, Legnano",
        slot: "19:30 – 20:15",
        scheduledDate: "2026-12-26",
        items: [{ itemId: "classiche-margherita", qty: 2 }],
      },
      "OP-1043",
      now,
    );
    expect(order.status).toBe("scheduled");
    expect(order.scheduledDate).toBe("2026-12-26");
  });

  it("localDateKey usa Europe/Rome", () => {
    expect(localDateKey(milano("2026-12-24T22:59:00Z"))).toBe("2026-12-24");
    expect(localDateKey(milano("2026-12-24T23:01:00Z"))).toBe("2026-12-25");
  });

  it("isValidDateKey rifiuta date impossibili", () => {
    expect(isValidDateKey("2026-12-24")).toBe(true);
    expect(isValidDateKey("2026-02-30")).toBe(false);
    expect(isValidDateKey("24/12/2026")).toBe(false);
  });

  it("nextSaturdayKey calcola il prossimo sabato (o il successivo se allowToday=false)", () => {
    const thursday = milano("2026-12-24T10:00:00+01:00");
    expect(nextSaturdayKey(thursday)).toBe("2026-12-26");
    const saturday = milano("2026-12-26T10:00:00+01:00");
    expect(nextSaturdayKey(saturday, true)).toBe("2026-12-26");
    expect(nextSaturdayKey(saturday, false)).toBe("2027-01-02");
  });

  it("formatScheduledDate mostra Oggi, Domani e il nome del giorno", () => {
    const now = milano("2026-12-24T10:00:00+01:00");
    expect(formatScheduledDate("2026-12-24", now)).toBe("Oggi");
    expect(formatScheduledDate("2026-12-25", now)).toBe("Domani");
    expect(formatScheduledDate("2026-12-26", now)).toMatch(/Sabato/i);
  });

  it("sanitizeBrandText e brandOrderAddress rimuovono il brand originale", () => {
    expect(sanitizeBrandText("Da O'Piennolo pizza", "Pizza Pino")).toBe("Da Pizza Pino pizza");
    expect(brandOrderAddress("Via Roma 22, Legnano", "Via Milano 1, Monza")).toBe("Via Roma 22, Monza");
    expect(ADDRESS).toContain("Legnano");
  });

  it("waLink genera il link WhatsApp con prefisso 39", () => {
    const link = waLink("333 214 8890", "Ciao");
    expect(link).toBe("https://wa.me/393332148890?text=Ciao");
  });
});
