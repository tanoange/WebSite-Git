"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  ADDRESS,
  BRAND_DEFAULT,
  BRAND_PRESETS,
  DELIVERY_ETA_MIN_COUNTDOWN,
  PHONE_DISPLAY,
  PHONE_WHATSAPP,
  PIZZERIA_DEFAULT,
  REVIEW_URL,
  STORAGE_ORDERS_KEY,
  STORAGE_SETTINGS_KEY,
  createDemoOrders,
  formatScheduledDate,
  inkFor,
  localDateKey,
  makeOrder,
  mapsSearchUrl,
  nextCode,
  type NewOrderInput,
  type Order,
  type OrderStatus,
} from "@/lib/orders";
import BoardView from "./board-view";
import OrderView from "./order-view";
import TrackingView from "./tracking-view";

type TabId = "cliente" | "banco" | "tracking";
type ToastTone = "new" | "info" | "success";
type Toast = { id: number; text: string; tone: ToastTone };

// Personalizzazione da URL: ?nome=...&indirizzo=...&colore=...
type UrlBrand = {
  name: string;
  address: string;
  color: string;
};

function normalizeHexColor(raw: string): string {
  const clean = raw.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return `#${clean}`;
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return `#${clean
      .split("")
      .map((ch) => ch + ch)
      .join("")}`;
  }
  return "";
}

function mirrorLocalOrders(list: Order[]) {
  try {
    window.localStorage.setItem(STORAGE_ORDERS_KEY, JSON.stringify(list));
  } catch {
    // Storage can be unavailable (private mode); the app keeps working in memory.
  }
}

function loadLocalOrders(): Order[] | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_ORDERS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as Order[]) : null;
  } catch {
    return null;
  }
}

function playChime() {
  try {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    const start = ctx.currentTime;
    [880, 1174.66].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const at = start + idx * 0.16;
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.16, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(at);
      osc.stop(at + 0.4);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 1300);
  } catch {
    // Audio is a bonus; visual toast still fires.
  }
}

export default function PiennoloApp() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [apiOnline, setApiOnline] = useState(true);
  const [tab, setTab] = useState<TabId>("cliente");
  const [pizzeriaName, setPizzeriaName] = useState(PIZZERIA_DEFAULT);
  const [brandColor, setBrandColor] = useState(BRAND_DEFAULT);
  const [toast, setToast] = useState<Toast | null>(null);
  const [selectedTrackingId, setSelectedTrackingId] = useState<string | null>(null);
  const [urlBrand, setUrlBrand] = useState<UrlBrand | null>(null);

  // Legge i parametri URL solo nel browser, dopo il primo render.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const nome = params.get("nome")?.trim();
    if (!nome) return;
    setUrlBrand({
      name: nome.slice(0, 60),
      address: (params.get("indirizzo")?.trim() || "").slice(0, 140),
      color: normalizeHexColor(params.get("colore") || ""),
    });
  }, []);

  const ordersRef = useRef<Order[]>([]);
  const knownIdsRef = useRef<Set<string> | null>(null);
  // Conta le modifiche in corso: il polling salta l'aggiornamento per non sovrascriverle.
  const mutatingRef = useRef(0);
  const [resetNonce, setResetNonce] = useState(0);
  const toastTimer = useRef<number | null>(null);
  const settingsLoaded = useRef(false);

  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);

  const runMutation = useCallback(async <T,>(task: () => Promise<T>): Promise<T> => {
    mutatingRef.current += 1;
    try {
      return await task();
    } finally {
      mutatingRef.current -= 1;
    }
  }, []);

  const showToast = useCallback((text: string, tone: ToastTone = "info") => {
    setToast({ id: Date.now(), text, tone });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { pizzeriaName?: unknown; brandColor?: unknown };
        if (typeof parsed.pizzeriaName === "string" && parsed.pizzeriaName.trim()) {
          setPizzeriaName(parsed.pizzeriaName.slice(0, 40));
        }
        if (typeof parsed.brandColor === "string" && /^#[0-9a-fA-F]{6}$/.test(parsed.brandColor)) {
          setBrandColor(parsed.brandColor);
        }
      }
    } catch {
      // Ignore broken storage.
    }
    settingsLoaded.current = true;
  }, []);

  useEffect(() => {
    if (!settingsLoaded.current) return;
    try {
      window.localStorage.setItem(
        STORAGE_SETTINGS_KEY,
        JSON.stringify({ pizzeriaName, brandColor }),
      );
    } catch {
      // Ignore storage errors.
    }
  }, [pizzeriaName, brandColor]);

  const applyServerOrders = useCallback(
    (list: Order[], notify: boolean) => {
      const known = knownIdsRef.current;
      if (notify && known) {
        const fresh = list.filter((order) => !known.has(order.id));
        if (fresh.length > 0) {
          playChime();
          showToast(`Nuova comanda da ${fresh[0].customerName}: ${fresh[0].code} 🍕`, "new");
        }
      }
      knownIdsRef.current = new Set(list.map((order) => order.id));
      ordersRef.current = list;
      setOrders(list);
      mirrorLocalOrders(list);
    },
    [showToast],
  );

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        const res = await fetch("/api/orders", { cache: "no-store" });
        if (!res.ok) throw new Error("api");
        const data = (await res.json()) as { orders?: Order[] };
        if (!Array.isArray(data.orders)) throw new Error("api");
        if (cancelled) return;
        setApiOnline(true);
        knownIdsRef.current = new Set(data.orders.map((order) => order.id));
        ordersRef.current = data.orders;
        setOrders(data.orders);
        mirrorLocalOrders(data.orders);
      } catch {
        if (cancelled) return;
        setApiOnline(false);
        const local = loadLocalOrders();
        const list = local && local.length > 0 ? local : createDemoOrders();
        knownIdsRef.current = new Set(list.map((order) => order.id));
        ordersRef.current = list;
        setOrders(list);
        mirrorLocalOrders(list);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (loading) return;
    const interval = window.setInterval(async () => {
      if (mutatingRef.current > 0) return;
      try {
        const res = await fetch("/api/orders", { cache: "no-store" });
        if (!res.ok) throw new Error("api");
        const data = (await res.json()) as { orders?: Order[] };
        if (!Array.isArray(data.orders)) throw new Error("api");
        // Se una modifica è partita durante la richiesta, non applico dati vecchi.
        if (mutatingRef.current > 0) return;
        setApiOnline(true);
        applyServerOrders(data.orders, true);
      } catch {
        if (mutatingRef.current === 0) setApiOnline(false);
      }
    }, 3000);
    return () => window.clearInterval(interval);
  }, [loading, applyServerOrders]);

  const createOrder = useCallback(
    (input: NewOrderInput): Promise<Order> =>
      runMutation(async () => {
      const saveLocal = (): Order => {
        const order = makeOrder(input, nextCode(ordersRef.current));
        const next = [order, ...ordersRef.current];
        knownIdsRef.current?.add(order.id);
        ordersRef.current = next;
        setOrders(next);
        mirrorLocalOrders(next);
        setApiOnline(false);
        showToast(
          order.status === "scheduled" && order.scheduledDate
            ? `Ordine ${order.code} prenotato per ${formatScheduledDate(order.scheduledDate)} (salvato in locale).`
            : `Ordine ${order.code} salvato in locale (lavagna offline).`,
          "success",
        );
        return order;
      };

      let res: Response;
      try {
        res = await fetch("/api/orders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });
      } catch {
        return saveLocal();
      }

      if (res.status >= 500) return saveLocal();

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        order?: Order;
        orders?: Order[];
      };
      if (!res.ok || !data.ok || !data.order) {
        throw new Error(
          typeof data.error === "string" ? data.error : "Impossibile inviare l'ordine. Riprova.",
        );
      }
      const order = data.order;
      setApiOnline(true);
      if (Array.isArray(data.orders)) {
        const list = data.orders;
        knownIdsRef.current = new Set(list.map((entry) => entry.id));
        ordersRef.current = list;
        setOrders(list);
        mirrorLocalOrders(list);
      } else {
        knownIdsRef.current?.add(order.id);
        const next = [order, ...ordersRef.current.filter((entry) => entry.id !== order.id)];
        ordersRef.current = next;
        setOrders(next);
        mirrorLocalOrders(next);
      }
      showToast(
        order.status === "scheduled" && order.scheduledDate
          ? `Ordine ${order.code} prenotato per ${formatScheduledDate(order.scheduledDate)} 📅`
          : `Ordine ${order.code} inviato al banco! 🔥`,
        "success",
      );
      return order;
      }),
    [runMutation, showToast],
  );

  const advanceOrder = useCallback(
    (orderId: string, nextStatus: OrderStatus): Promise<Order | null> =>
      runMutation(async () => {
      const current = ordersRef.current.find((order) => order.id === orderId);
      if (!current) return null;

      const applyLocal = (): Order => {
        const stamp = Date.now();
        const next: Order = {
          ...current,
          status: nextStatus,
          updatedAt: stamp,
          scheduledDate:
            current.status === "scheduled" && nextStatus !== "scheduled"
              ? localDateKey(stamp)
              : current.scheduledDate,
          etaAt:
            nextStatus === "delivering"
              ? stamp + DELIVERY_ETA_MIN_COUNTDOWN * 60 * 1000
              : nextStatus === "delivered"
                ? Math.min(current.etaAt, stamp)
                : current.etaAt,
        };
        const list = ordersRef.current.map((order) => (order.id === orderId ? next : order));
        knownIdsRef.current?.add(next.id);
        ordersRef.current = list;
        setOrders(list);
        mirrorLocalOrders(list);
        return next;
      };

      try {
        const res = await fetch("/api/orders", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: orderId, status: nextStatus }),
        });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; order?: Order };
        if (!res.ok || !data.ok || !data.order) throw new Error("api");
        const updated = data.order;
        const list = ordersRef.current.map((order) => (order.id === orderId ? updated : order));
        ordersRef.current = list;
        setOrders(list);
        mirrorLocalOrders(list);
        setApiOnline(true);
        return updated;
      } catch {
        setApiOnline(false);
        return applyLocal();
      }
      }),
    [runMutation],
  );

  const resetDemo = useCallback(() => runMutation(async () => {
    setPizzeriaName(PIZZERIA_DEFAULT);
    setBrandColor(BRAND_DEFAULT);
    try {
      window.localStorage.removeItem(STORAGE_SETTINGS_KEY);
    } catch {
      // Ignore.
    }
    try {
      const res = await fetch("/api/orders", { method: "DELETE" });
      if (!res.ok) throw new Error("api");
      const data = (await res.json()) as { orders?: Order[] };
      if (!Array.isArray(data.orders)) throw new Error("api");
      knownIdsRef.current = new Set(data.orders.map((order) => order.id));
      ordersRef.current = data.orders;
      setOrders(data.orders);
      mirrorLocalOrders(data.orders);
      setApiOnline(true);
    } catch {
      setApiOnline(false);
      const list = createDemoOrders();
      knownIdsRef.current = new Set(list.map((order) => order.id));
      ordersRef.current = list;
      setOrders(list);
      mirrorLocalOrders(list);
    }
    setSelectedTrackingId(null);
    setTab("cliente");
    setResetNonce((value) => value + 1);
    showToast("Demo ripartita da zero: 3 comande di oggi e 1 prenotata. ✨", "info");
  }), [runMutation, showToast]);

  const displayName = urlBrand?.name || pizzeriaName.trim() || PIZZERIA_DEFAULT;
  const displayAddress = urlBrand?.address || ADDRESS;
  const displayColor = urlBrand?.color || brandColor;
  const activeCount = useMemo(
    () => orders.filter((order) => order.status !== "delivered").length,
    [orders],
  );

  useEffect(() => {
    document.title = `${displayName} · Ordina Diretto & Rider Board`;
  }, [displayName]);

  const rootStyle = {
    "--brand": displayColor,
    "--brand-ink": inkFor(displayColor),
  } as CSSProperties;

  const reviewUrl = urlBrand
    ? mapsSearchUrl(urlBrand.name, displayAddress)
    : REVIEW_URL;
  const whatsappPhone = urlBrand ? "" : PHONE_WHATSAPP;
  const trackingPhone = urlBrand ? "" : PHONE_DISPLAY;

  function goToTracking(orderId: string) {
    setSelectedTrackingId(orderId);
    setTab("tracking");
  }

  return (
    <div className="pn-root" style={rootStyle}>
      {urlBrand ? null : (
        <div className="pn-demo-bar" aria-label="Modalità demo live">
          <div className="pn-demo-tag">
            <span className="pn-demo-pulse" aria-hidden="true" /> Modalità Demo Live
          </div>
          <label className="pn-demo-field">
            <span>Nome pizzeria</span>
            <input
              type="text"
              value={pizzeriaName}
              onChange={(event) => setPizzeriaName(event.target.value.slice(0, 40))}
              maxLength={40}
              aria-label="Nome pizzeria (modificabile in demo)"
            />
          </label>
          <div className="pn-demo-field pn-demo-colors">
            <span>Colore primario</span>
            <div className="pn-swatches" role="group" aria-label="Scegli il colore primario della demo">
              {BRAND_PRESETS.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  className={`pn-swatch ${brandColor.toLowerCase() === preset.value.toLowerCase() ? "is-active" : ""}`}
                  style={{ background: preset.value }}
                  onClick={() => setBrandColor(preset.value)}
                  aria-label={`Colore ${preset.label}`}
                  aria-pressed={brandColor.toLowerCase() === preset.value.toLowerCase()}
                  title={preset.label}
                />
              ))}
              <label className="pn-color-picker" title="Colore personalizzato">
                <input
                  type="color"
                  value={brandColor}
                  onChange={(event) => setBrandColor(event.target.value)}
                  aria-label="Colore personalizzato"
                />
                <span aria-hidden="true">🎨</span>
              </label>
            </div>
          </div>
          <div className="pn-demo-actions">
            <span className={`pn-sync ${apiOnline ? "is-on" : "is-off"}`}>
              {apiOnline ? "● Lavagna sincronizzata" : "● Salvataggio locale"}
            </span>
            <button type="button" className="pn-reset-btn" onClick={resetDemo}>
              ↺ Reset Demo
            </button>
          </div>
        </div>
      )}

      <header className="pn-header">
        <div className="pn-brand">
          <span className="pn-logo" aria-hidden="true">
            <svg viewBox="0 0 64 64" width="52" height="52" focusable="false">
              <ellipse cx="32" cy="38" rx="24" ry="21" fill="var(--brand)" />
              <path
                d="M32 20c-3-5-10-8-16-6 4 2 7 5 8 9-5-2-10-1-13 2 5 1 9 3 12 6 3-3 6-5 9-6 3 1 6 3 9 6 3-3 7-5 12-6-3-3-8-4-13-2 1-4 4-7 8-9-6-2-13 1-16 6Z"
                fill="#2F6B4F"
              />
              <ellipse
                cx="22"
                cy="33"
                rx="5"
                ry="3"
                fill="#FFF8EC"
                opacity="0.35"
                transform="rotate(-25 22 33)"
              />
            </svg>
          </span>
          <div>
            <p className="pn-kicker">
              {urlBrand ? "Pizzeria verace" : "Pizzeria verace · Legnano"}
            </p>
            <h1 className="pn-brand-name">{displayName}</h1>
            <p className="pn-brand-sub">{displayAddress}</p>
          </div>
        </div>
        <div className="pn-header-note">
          <span className="pn-header-pill">🍅 Ordina diretto</span>
          <span className="pn-header-pill">🛵 Rider della casa</span>
        </div>
      </header>

      <nav className="pn-tabs" role="tablist" aria-label="Sezioni del prototipo">
        <button
          type="button"
          role="tab"
          id="pn-tab-cliente"
          aria-selected={tab === "cliente"}
          aria-controls="pn-panel-cliente"
          className={`pn-tab ${tab === "cliente" ? "is-active" : ""}`}
          onClick={() => setTab("cliente")}
        >
          <span className="pn-tab-icon" aria-hidden="true">🍕</span>
          <span className="pn-tab-text">
            <strong>Ordina Diretto</strong>
            <small>Vista Cliente</small>
          </span>
        </button>
        <button
          type="button"
          role="tab"
          id="pn-tab-banco"
          aria-selected={tab === "banco"}
          aria-controls="pn-panel-banco"
          className={`pn-tab ${tab === "banco" ? "is-active" : ""}`}
          onClick={() => setTab("banco")}
        >
          <span className="pn-tab-icon" aria-hidden="true">🔥</span>
          <span className="pn-tab-text">
            <strong>Lavagna Live</strong>
            <small>Vista Banco &amp; Rider</small>
          </span>
          {activeCount > 0 ? (
            <span className="pn-tab-badge" aria-label={`${activeCount} ordini attivi`}>
              {activeCount}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          role="tab"
          id="pn-tab-tracking"
          aria-selected={tab === "tracking"}
          aria-controls="pn-panel-tracking"
          className={`pn-tab ${tab === "tracking" ? "is-active" : ""}`}
          onClick={() => setTab("tracking")}
        >
          <span className="pn-tab-icon" aria-hidden="true">🛵</span>
          <span className="pn-tab-text">
            <strong>Tracking Live</strong>
            <small>Vista Cliente</small>
          </span>
        </button>
      </nav>

      <main className="pn-main">
        {loading ? (
          <div className="pn-loading" role="status" aria-live="polite">
            <span className="pn-loading-pizza" aria-hidden="true">🍕</span>
            <p>Accendo il forno e carico la lavagna...</p>
          </div>
        ) : (
          <>
            <div
              id="pn-panel-cliente"
              role="tabpanel"
              aria-labelledby="pn-tab-cliente"
              hidden={tab !== "cliente"}
            >
              <OrderView
                key={`order-${resetNonce}`}
                pizzeriaName={displayName}
                whatsappPhone={whatsappPhone}
                onCreateOrder={createOrder}
                onGoTracking={goToTracking}
              />
            </div>
            <div
              id="pn-panel-banco"
              role="tabpanel"
              aria-labelledby="pn-tab-banco"
              hidden={tab !== "banco"}
            >
              <BoardView
                key={`board-${resetNonce}`}
                orders={orders}
                pizzeriaName={displayName}
                brandAddress={urlBrand ? displayAddress : ""}
                reviewUrl={reviewUrl}
                onAdvance={advanceOrder}
              />
            </div>
            <div
              id="pn-panel-tracking"
              role="tabpanel"
              aria-labelledby="pn-tab-tracking"
              hidden={tab !== "tracking"}
            >
              <TrackingView
                orders={orders}
                selectedId={selectedTrackingId}
                onSelect={setSelectedTrackingId}
                pizzeriaName={displayName}
                brandAddress={urlBrand ? displayAddress : ""}
                pizzeriaPhone={trackingPhone}
              />
            </div>
          </>
        )}
      </main>

      <footer className="pn-footer">
        {urlBrand ? (
          <>
            <span>
              <strong>{displayName}</strong> · Ordina diretto, senza commissioni
            </span>
            <span>Menu, lavagna live banco e rider, tracking del cliente.</span>
          </>
        ) : (
          <>
            <span>
              <strong>{displayName}</strong> · Prototipo dimostrativo del Micro-Tool AI
            </span>
            <span>Menu reale · I messaggi WhatsApp sono anteprime: nessun invio automatico.</span>
          </>
        )}
      </footer>

      {toast ? (
        <div key={toast.id} className={`pn-toast pn-toast-${toast.tone}`} role="status" aria-live="polite">
          {toast.text}
        </div>
      ) : null}
    </div>
  );
}
