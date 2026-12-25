import { describe, expect, it } from "vitest";
import { nextStatusFor, type OrderAction, type OrderStatus } from "@/lib/orders";

const NOW = new Date("2026-12-24T19:00:00+01:00").getTime();
const TODAY = "2026-12-24";

describe("macchina a stati — nextStatusFor", () => {
  const allowed: [OrderStatus, OrderAction, OrderStatus][] = [
    ["scheduled", "reschedule", "scheduled"],
    ["scheduled", "moveToToday", "confirmed"],
    ["confirmed", "bake", "preparing"],
    ["preparing", "ready", "ready"],
    ["ready", "dispatch", "delivering"],
    ["delivering", "deliver", "delivered"],
    ["scheduled", "cancel", "cancelled"],
    ["confirmed", "cancel", "cancelled"],
    ["preparing", "cancel", "cancelled"],
    ["ready", "cancel", "cancelled"],
  ];

  for (const [from, action, to] of allowed) {
    it(`${from} + ${action} -> ${to}`, () => {
      const result = nextStatusFor(from, action, {
        now: NOW,
        newDate: action === "reschedule" ? "2026-12-26" : undefined,
        ...(action === "cancel"
          ? { cancelAuthorized: true, cancelledBy: "operatore-banco" }
          : {}),
      });
      expect(result).toEqual({ ok: true, status: to });
    });
  }

  it("nessuna cancellazione senza autorizzazione e identità, per tutti gli stati", () => {
    for (const status of ["scheduled", "confirmed", "preparing", "ready", "delivering"] as OrderStatus[]) {
      expect(
        nextStatusFor(status, "cancel", { now: NOW, cancelReason: "motivo" }),
      ).toMatchObject({ ok: false, code: 409 });
      expect(
        nextStatusFor(status, "cancel", {
          now: NOW,
          cancelReason: "motivo",
          cancelAuthorized: true,
        }),
      ).toMatchObject({ ok: false, code: 409 });
    }
  });

  it("C5 delivering + cancel richiede autorizzazione, motivo e identità", () => {
    expect(
      nextStatusFor("delivering", "cancel", {
        now: NOW,
        cancelReason: "Cliente irreperibile",
        cancelAuthorized: true,
        cancelledBy: "operatore-banco",
      }),
    ).toEqual({ ok: true, status: "cancelled" });

    expect(
      nextStatusFor("delivering", "cancel", { now: NOW, cancelReason: "x" }),
    ).toMatchObject({ ok: false, code: 409 });

    expect(
      nextStatusFor("delivering", "cancel", {
        now: NOW,
        cancelReason: "   ",
        cancelAuthorized: true,
        cancelledBy: "operatore-banco",
      }),
    ).toMatchObject({ ok: false, code: 400 });

    expect(
      nextStatusFor("delivering", "cancel", { now: NOW, cancelAuthorized: true, cancelledBy: "op" }),
    ).toMatchObject({ ok: false, code: 400 });
  });

  it("reschedule accetta solo date strettamente future", () => {
    expect(nextStatusFor("scheduled", "reschedule", { now: NOW, newDate: TODAY })).toMatchObject({
      ok: false,
      code: 400,
    });
    expect(nextStatusFor("scheduled", "reschedule", { now: NOW, newDate: "2026-12-23" })).toMatchObject({
      ok: false,
      code: 400,
    });
    expect(nextStatusFor("scheduled", "reschedule", { now: NOW, newDate: "not-a-date" })).toMatchObject({
      ok: false,
      code: 400,
    });
    expect(nextStatusFor("confirmed", "reschedule", { now: NOW, newDate: "2026-12-26" })).toMatchObject({
      ok: false,
      code: 409,
    });
  });

  const forbidden: [OrderStatus, OrderAction][] = [
    ["scheduled", "bake"],
    ["scheduled", "ready"],
    ["scheduled", "dispatch"],
    ["scheduled", "deliver"],
    ["confirmed", "moveToToday"],
    ["confirmed", "ready"],
    ["confirmed", "dispatch"],
    ["confirmed", "deliver"],
    ["preparing", "bake"],
    ["preparing", "moveToToday"],
    ["preparing", "dispatch"],
    ["preparing", "deliver"],
    ["ready", "bake"],
    ["ready", "deliver"],
    ["delivering", "bake"],
    ["delivering", "ready"],
    ["delivering", "dispatch"],
    ["delivered", "cancel"],
    ["delivered", "bake"],
    ["delivered", "deliver"],
    ["cancelled", "cancel"],
    ["cancelled", "bake"],
    ["cancelled", "moveToToday"],
  ];

  for (const [from, action] of forbidden) {
    it(`${from} + ${action} -> 409`, () => {
      const result = nextStatusFor(from, action, {
        now: NOW,
        newDate: "2026-12-26",
        cancelReason: "motivo",
        cancelAuthorized: true,
        cancelledBy: "operatore",
      });
      expect(result).toMatchObject({ ok: false, code: 409 });
    });
  }
});
