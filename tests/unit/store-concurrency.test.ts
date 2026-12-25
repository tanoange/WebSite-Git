import { beforeEach, describe, expect, it } from "vitest";
import { makeOrder, type Order } from "@/lib/orders";
import {
  commitOrders,
  readOrdersState,
  resetMemoryStore,
  updateOrders,
} from "@/lib/store";

function sampleOrder(seed: number, now = Date.now() + seed): Order {
  return makeOrder(
    {
      customerName: `Cliente ${seed}`,
      phone: "333 123 4567",
      address: "Via Roma 1, Legnano",
      slot: "19:30 – 20:15",
      items: [{ itemId: "classiche-margherita", qty: 2 }],
    },
    `OP-${2000 + seed}`,
    now,
  );
}

beforeEach(() => {
  resetMemoryStore();
  process.env.ORDERS_STORAGE = "memory";
  delete process.env.KV_REST_API_URL;
  delete process.env.KV_REST_API_TOKEN;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
});

describe("store — controllo ottimistico della concorrenza (memoria)", () => {
  it("aggiornamenti simultanei di ordini differenti: nessun aggiornamento perso", async () => {
    const additions = Array.from({ length: 20 }, (_, i) => sampleOrder(i + 1));
    const results = await Promise.all(
      additions.map((order) =>
        updateOrders<never>((orders) => ({ next: [order, ...orders] })),
      ),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    const { orders, version } = await readOrdersState();
    expect(version).toBe(20);
    for (const added of additions) {
      expect(orders.some((o) => o.id === added.id)).toBe(true);
    }
  });

  it("aggiornamenti simultanei dello stesso ordine: uno vince, l'altro rilegge e vede il nuovo stato", async () => {
    const target = sampleOrder(1);
    await updateOrders<never>(() => ({ next: [target] }));
    const first = updateOrders<string>((orders) => {
      const current = orders.find((o) => o.id === target.id);
      if (!current || current.note) return { stop: "già aggiornato" };
      return { next: orders.map((o) => (o.id === target.id ? { ...o, note: "primo" } : o)) };
    });
    const second = updateOrders<string>((orders) => {
      const current = orders.find((o) => o.id === target.id);
      if (!current || current.note) return { stop: "già aggiornato" };
      return { next: orders.map((o) => (o.id === target.id ? { ...o, note: "secondo" } : o)) };
    });
    const [a, b] = await Promise.all([first, second]);
    const successes = [a, b].filter((r) => r.ok);
    const stopped = [a, b].filter((r) => !r.ok && "stop" in r);
    expect(successes).toHaveLength(1);
    expect(stopped).toHaveLength(1);
    const { orders } = await readOrdersState();
    const final = orders.find((o) => o.id === target.id);
    expect(["primo", "secondo"]).toContain(final?.note);
  });

  it("conflitto di versione: un commit con versione obsoleta viene rifiutato", async () => {
    const snapshot = await readOrdersState();
    const added = sampleOrder(7);
    const first = await commitOrders(snapshot.version, [added, ...snapshot.orders]);
    expect(first.ok).toBe(true);
    const stale = await commitOrders(snapshot.version, [sampleOrder(8), ...snapshot.orders]);
    expect(stale).toEqual({ ok: false, conflict: true });
    const { orders } = await readOrdersState();
    expect(orders.some((o) => o.id === added.id)).toBe(true);
    expect(orders).toHaveLength(5);
  });

  it("commit con idempotenza: la seconda scrittura restituisce replay senza duplicare", async () => {
    const snapshot = await readOrdersState();
    const added = sampleOrder(9);
    const idem = { key: "idem:test:store", value: JSON.stringify({ id: added.id }), ttlSeconds: 60 };
    const first = await commitOrders(snapshot.version, [added, ...snapshot.orders], { idem });
    expect(first.ok).toBe(true);
    const secondSnapshot = await readOrdersState();
    const second = await commitOrders(secondSnapshot.version, [sampleOrder(10), ...secondSnapshot.orders], { idem });
    expect(second.ok).toBe(false);
    if (!second.ok && !second.conflict && "replay" in second) {
      expect(JSON.parse(second.replay)).toEqual({ id: added.id });
    } else {
      throw new Error("Atteso replay");
    }
    const { orders } = await readOrdersState();
    expect(orders).toHaveLength(5);
  });
});
