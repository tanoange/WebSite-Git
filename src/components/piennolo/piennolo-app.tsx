"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  ADDRESS,
  BRAND_DEFAULT,
  BRAND_PRESETS,
  PHONE_DISPLAY,
  PHONE_WHATSAPP,
  PIZZERIA_DEFAULT,
  LEGACY_STORAGE_ORDERS_KEY,
  REVIEW_URL,
  STORAGE_ORDERS_KEY,
  STORAGE_SETTINGS_KEY,
  createDemoOrders,
  formatScheduledDate,
  inkFor,
  mapsSearchUrl,
  nextStatusFor,
  orderMetrics,
  toPublicOrder,
  toPublicOrders,
  type NewOrderInput,
  type Order,
  type OrderAction,
} from "@/lib/orders";
import { describeResetDemoOutcome, type ResetDemoOutcome } from "@/lib/reset-demo";
import BoardView, { type ActionResult, type ActionOptions } from "./board-view";
import OrderView from "./order-view";
import TrackingView from "./tracking-view";

type TabId = "cliente" | "banco" | "tracking";
type ToastTone = "new" | "info" | "success";
type Toast = { id: number; text: string; tone: ToastTone };

// Token sessione operatore: solo in sessionStorage (mai il PIN, mai in localStorage).
const OPERATOR_SESSION_KEY = "piennolo-operator-session-v1";

type StoredOperatorSession = { token: string; operatorId: string; expiresAt: number };

function readStoredOperatorSession(): StoredOperatorSession | null {
  try {
    const raw = window.sessionStorage.getItem(OPERATOR_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredOperatorSession>;
    if (
      typeof parsed.token === "string" &&
      typeof parsed.operatorId === "string" &&
      typeof parsed.expiresAt === "number" &&
      parsed.expiresAt > Date.now()
    ) {
      return { token: parsed.token, operatorId: parsed.operatorId, expiresAt: parsed.expiresAt };
    }
  } catch {
    // Storage non disponibile.
  }
  return null;
}

function writeStoredOperatorSession(session: StoredOperatorSession | null): void {
  try {
    if (session) window.sessionStorage.setItem(OPERATOR_SESSION_KEY, JSON.stringify(session));
    else window.sessionStorage.removeItem(OPERATOR_SESSION_KEY);
  } catch {
    // Storage non disponibile: la sessione resta solo in memoria.
  }
}

// Operazione di creazione ordine pendente: chiave + payload, persistita in sessionStorage
// per sopravvivere al refresh e riutilizzata sui retry; eliminata solo a esito definitivo.
type PendingOrder = { key: string; input: NewOrderInput; createdAt: number };
const PENDING_ORDER_STORAGE_KEY = "piennolo-pending-order-v1";
const PENDING_RECOVERY_STORAGE_KEY = "piennolo-pending-recovery-v1";

function readPendingOrder(): PendingOrder | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_ORDER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingOrder>;
    if (
      typeof parsed.key === "string" &&
      parsed.key.length > 0 &&
      parsed.input &&
      typeof parsed.input === "object"
    ) {
      return {
        key: parsed.key,
        input: parsed.input as NewOrderInput,
        createdAt: typeof parsed.createdAt === "number" ? parsed.createdAt : Date.now(),
      };
    }
  } catch {
    // Storage non disponibile o dato corrotto.
  }
  return null;
}

function writePendingOrder(pending: PendingOrder | null): void {
  try {
    if (pending) window.sessionStorage.setItem(PENDING_ORDER_STORAGE_KEY, JSON.stringify(pending));
    else window.sessionStorage.removeItem(PENDING_ORDER_STORAGE_KEY);
  } catch {
    // Storage non disponibile: lo stato resta solo in memoria.
  }
}

function readRecoveryList(): PendingOrder[] {
  try {
    const raw = window.sessionStorage.getItem(PENDING_RECOVERY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PendingOrder[]) : [];
  } catch {
    return [];
  }
}

function writeRecoveryList(list: PendingOrder[]): void {
  try {
    if (list.length > 0) window.sessionStorage.setItem(PENDING_RECOVERY_STORAGE_KEY, JSON.stringify(list));
    else window.sessionStorage.removeItem(PENDING_RECOVERY_STORAGE_KEY);
  } catch {
    // Storage non disponibile.
  }
}

function payloadEqual(a: NewOrderInput, b: NewOrderInput): boolean {
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

// Legge l'header Retry-After (secondi o data HTTP): null se assente o non valido.
function parseRetryAfterSeconds(res: Response): number | null {
  const raw = res.headers.get("retry-after");
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number.parseInt(trimmed, 10);
    return seconds > 0 ? seconds : null;
  }
  const date = Date.parse(trimmed);
  if (Number.isNaN(date)) return null;
  const delta = Math.ceil((date - Date.now()) / 1000);
  return delta > 0 ? delta : 1;
}

function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// Migrazione dal vecchio formato (solo chiave): se presente, la rimuoviamo per non confondere.
function migrateLegacyIdempotencyKey(): void {
  try {
    window.sessionStorage.removeItem("piennolo-idempotency-key-v1");
  } catch {
    // Ignore.
  }
}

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

const ORDERS_CACHE_VERSION = 2;
const NETWORK_TIMEOUT_MS = 8000;

function timeoutSignal(): AbortSignal | undefined {
  try {
    return AbortSignal.timeout(NETWORK_TIMEOUT_MS);
  } catch {
    return undefined;
  }
}

// Strategia cache locale (R1): localStorage contiene solo la proiezione pubblica,
// in un involucro versionato. I dati personali non vengono mai scritti su disco.
function mirrorLocalOrders(list: Order[]) {
  try {
    window.localStorage.setItem(
      STORAGE_ORDERS_KEY,
      JSON.stringify({ version: ORDERS_CACHE_VERSION, orders: toPublicOrders(list) }),
    );
  } catch {
    // Storage can be unavailable (private mode); the app keeps working in memory.
  }
}

function sanitizeCachedOrder(raw: unknown): Order | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  if (
    typeof value.id !== "string" ||
    typeof value.code !== "string" ||
    typeof value.status !== "string" ||
    !Array.isArray(value.items)
  ) {
    return null;
  }
  // Ri-proietto con l'allowlist pubblica: anche una cache manomessa non reintroduce dati personali.
  return toPublicOrder(value as unknown as Order) as unknown as Order;
}

function loadLocalOrders(): Order[] | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_ORDERS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const envelope = parsed as { version?: unknown; orders?: unknown };
    if (envelope.version !== ORDERS_CACHE_VERSION || !Array.isArray(envelope.orders)) return null;
    const list = envelope.orders
      .map(sanitizeCachedOrder)
      .filter((order): order is Order => order !== null);
    return list.length > 0 ? list : null;
  } catch {
    return null;
  }
}

// La cache v1 della versione precedente poteva contenere dati personali completi:
// viene rimossa al primo avvio e non viene mai mostrata.
function purgeLegacyOrdersCache(): void {
  try {
    window.localStorage.removeItem(LEGACY_STORAGE_ORDERS_KEY);
  } catch {
    // Ignore.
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
  const [operatorId, setOperatorId] = useState<string | null>(null);
  const operatorSessionRef = useRef<StoredOperatorSession | null>(null);
  const pendingOrderRef = useRef<PendingOrder | null>(null);
  const [pendingOrder, setPendingOrder] = useState<PendingOrder | null>(null);
  const [recoveryList, setRecoveryList] = useState<PendingOrder[]>([]);

  // Rilegge la sessione operatore da sessionStorage a ogni caricamento della pagina.
  useEffect(() => {
    const stored = readStoredOperatorSession();
    if (!stored) {
      writeStoredOperatorSession(null);
      return;
    }
    operatorSessionRef.current = stored;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOperatorId(stored.operatorId);
  }, []);

  // Ripristina l'operazione pendente sopravvissuta al refresh.
  useEffect(() => {
    migrateLegacyIdempotencyKey();
    const restored = readPendingOrder();
    if (restored) {
      pendingOrderRef.current = restored;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPendingOrder(restored);
    }
    const restoredRecovery = readRecoveryList();
    if (restoredRecovery.length > 0) setRecoveryList(restoredRecovery);
  }, []);

  const clearOperatorSession = useCallback(() => {
    operatorSessionRef.current = null;
    setOperatorId(null);
    writeStoredOperatorSession(null);
  }, []);

  // Legge i parametri URL solo nel browser, dopo il primo render.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const nome = params.get("nome")?.trim();
    if (!nome) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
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

  // R1: la lavagna completa richiede la sessione operatore; senza token si riceve la proiezione pubblica.
  const fetchOrdersList = useCallback(async (forceToken?: string): Promise<Order[] | null> => {
    const session = operatorSessionRef.current;
    const token =
      forceToken ?? (session && session.expiresAt > Date.now() ? session.token : null);
    try {
      const res = await fetch("/api/orders", {
        cache: "no-store",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        signal: timeoutSignal(),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { orders?: unknown };
      if (!Array.isArray(data.orders)) return null;
      const list = data.orders as Order[];
      // Se nel frattempo la sessione è stata chiusa o cambiata, non riapplico dati completi.
      const currentToken = operatorSessionRef.current?.token;
      if (!token || currentToken !== token) {
        return toPublicOrders(list) as unknown as Order[];
      }
      return list;
    } catch {
      return null;
    }
  }, []);

  // Fail-safe logout: rimuove subito i dati personali da stato visibile e cache locale,
  // senza dipendere dall'esito della richiesta di rete.
  const stripPersonalFromClient = useCallback(() => {
    const stripped = toPublicOrders(ordersRef.current) as unknown as Order[];
    knownIdsRef.current = new Set(stripped.map((order) => order.id));
    ordersRef.current = stripped;
    setOrders(stripped);
    mirrorLocalOrders(stripped);
  }, []);

  const loginOperator = useCallback(
    async (pin: string): Promise<boolean> => {
      let res: Response;
      try {
        res = await fetch("/api/operator/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pin }),
        });
      } catch {
        showToast("Operatore non raggiungibile. Riprova.", "info");
        return false;
      }
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        token?: string;
        operatorId?: string;
        expiresAt?: number;
        error?: string;
      };
      if (!res.ok || !data.ok || typeof data.token !== "string" || typeof data.operatorId !== "string") {
        const fallback =
          res.status === 401
            ? "PIN operatore non valido."
            : res.status === 429
              ? "Troppi tentativi di accesso. Riprova tra un minuto."
              : res.status === 503
                ? "Accesso operatore non configurato su questo ambiente."
                : "Accesso operatore non riuscito.";
        showToast(typeof data.error === "string" ? data.error : fallback, "info");
        return false;
      }
      const session: StoredOperatorSession = {
        token: data.token,
        operatorId: data.operatorId,
        expiresAt: typeof data.expiresAt === "number" ? data.expiresAt : Date.now() + 30 * 60 * 1000,
      };
      operatorSessionRef.current = session;
      writeStoredOperatorSession(session);
      setOperatorId(session.operatorId);
      // Con la sessione operatore ricarico la lavagna completa (dati personali inclusi).
      const fullList = await fetchOrdersList(session.token);
      if (fullList) {
        knownIdsRef.current = new Set(fullList.map((order) => order.id));
        ordersRef.current = fullList;
        setOrders(fullList);
        mirrorLocalOrders(fullList);
      }
      showToast(`Operatore ${session.operatorId} autenticato.`, "success");
      return true;
    },
    [showToast, fetchOrdersList],
  );

  const logoutOperator = useCallback(async () => {
    const token = operatorSessionRef.current?.token;
    clearOperatorSession();
    // Fail-safe: pulizia immediata, prima e indipendentemente dalla rete.
    stripPersonalFromClient();
    if (token) {
      try {
        await fetch("/api/operator/session", {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
          signal: timeoutSignal(),
        });
      } catch {
        // La sessione locale è già stata rimossa.
      }
    }
    // Best-effort: ricarico la proiezione pubblica. Se la rete fallisce, resta la lista già ripulita.
    const publicList = await fetchOrdersList();
    if (publicList) {
      knownIdsRef.current = new Set(publicList.map((order) => order.id));
      ordersRef.current = publicList;
      setOrders(publicList);
      mirrorLocalOrders(publicList);
    }
    showToast("Operatore disconnesso.", "info");
  }, [clearOperatorSession, showToast, fetchOrdersList, stripPersonalFromClient]);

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
          // eslint-disable-next-line react-hooks/set-state-in-effect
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
          const freshOrder = fresh[0];
          showToast(
            freshOrder.customerName
              ? `Nuova comanda da ${freshOrder.customerName}: ${freshOrder.code} 🍕`
              : `Nuova comanda ${freshOrder.code} 🍕`,
            "new",
          );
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
      // Rimuove la cache della versione precedente (poteva contenere dati personali completi).
      purgeLegacyOrdersCache();
      try {
        const list = await fetchOrdersList();
        if (!list) throw new Error("api");
        if (cancelled) return;
        setApiOnline(true);
        knownIdsRef.current = new Set(list.map((order) => order.id));
        ordersRef.current = list;
        setOrders(list);
        mirrorLocalOrders(list);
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
  }, [fetchOrdersList]);

  useEffect(() => {
    if (loading) return;
    const interval = window.setInterval(async () => {
      if (mutatingRef.current > 0) return;
      try {
        const list = await fetchOrdersList();
        if (!list) throw new Error("api");
        // Se una modifica è partita durante la richiesta, non applico dati vecchi.
        if (mutatingRef.current > 0) return;
        setApiOnline(true);
        applyServerOrders(list, true);
      } catch {
        if (mutatingRef.current === 0) setApiOnline(false);
      }
    }, 3000);
    return () => window.clearInterval(interval);
  }, [loading, applyServerOrders, fetchOrdersList]);

  const createOrder = useCallback(
    (input: NewOrderInput): Promise<Order> =>
      runMutation(async () => {
      // Determina se questa è un retry dell'operazione pendente (stesso payload).
      const currentPending = pendingOrderRef.current ?? readPendingOrder();
      const isRetry = !!currentPending && payloadEqual(currentPending.input, input);

      let idempotencyKey: string;
      if (isRetry && currentPending) {
        // Retry: stessa chiave, stesso payload.
        idempotencyKey = currentPending.key;
        pendingOrderRef.current = currentPending;
        writePendingOrder(currentPending);
      } else {
        // Nuova operazione (payload diverso o nessun pendente).
        // Se esisteva un pendente precedente con payload diverso, lo spostiamo nel recovery
        // per non perderlo.
        if (currentPending && !payloadEqual(currentPending.input, input)) {
          const recovery = readRecoveryList();
          if (!recovery.some((p) => p.key === currentPending.key)) {
            recovery.push(currentPending);
            writeRecoveryList(recovery);
            setRecoveryList(recovery);
          }
        }
        idempotencyKey = newIdempotencyKey();
        const newPending: PendingOrder = { key: idempotencyKey, input, createdAt: Date.now() };
        pendingOrderRef.current = newPending;
        writePendingOrder(newPending);
        setPendingOrder(newPending);
      }

      // Persiste lo stato pendente anche in caso di retry.
      if (!pendingOrderRef.current) {
        const np: PendingOrder = { key: idempotencyKey, input, createdAt: Date.now() };
        pendingOrderRef.current = np;
        writePendingOrder(np);
        setPendingOrder(np);
      }

      let res: Response;
      try {
        res = await fetch("/api/orders", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify(input),
        });
      } catch {
        // Errore di rete: nessun fallback locale. L'operazione resta pendente (in verifica).
        setApiOnline(false);
        showToast("Ordine in verifica: il server non ha risposto. Riprova con lo stesso carrello.", "info");
        throw new Error("Ordine in verifica. Riprova.");
      }

      if (res.status === 429) {
        // Errore temporaneo (rate limit): stessa chiave e stesso payload restano pendenti.
        const retryAfter = parseRetryAfterSeconds(res);
        const message = retryAfter
          ? `Troppe richieste. Riprova tra ${retryAfter} secondi: l'ordine resta in verifica.`
          : "Troppe richieste. Riprova tra poco: l'ordine resta in verifica.";
        showToast(message, "info");
        throw new Error(message);
      }

      if (res.status >= 500) {
        // Risposta ambigua/server error: nessun falso successo locale; operazione pendente conservata.
        showToast("Ordine in verifica: il server non ha confermato l'ordine. Riprova.", "info");
        throw new Error("Ordine in verifica. Riprova.");
      }

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        order?: Order;
        orders?: Order[];
      };
      if (!res.ok || !data.ok || !data.order) {
        // Esito definitivo non riuscito (4xx di validazione o conflitto): l'operazione pendente è eliminata.
        pendingOrderRef.current = null;
        writePendingOrder(null);
        setPendingOrder(null);
        throw new Error(
          typeof data.error === "string" ? data.error : "Impossibile inviare l'ordine. Riprova.",
        );
      }
      const order = data.order;
      // Successo (o replay): l'operazione pendente è consumata e non verrà riutilizzata.
      pendingOrderRef.current = null;
      writePendingOrder(null);
      setPendingOrder(null);
      // Il recovery delle operazioni precedenti resta disponibile per il recupero.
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

  const performAction = useCallback(
    (
      orderId: string,
      action: OrderAction,
      options?: ActionOptions,
    ): Promise<ActionResult> =>
      runMutation(async () => {
      const current = ordersRef.current.find((order) => order.id === orderId);
      if (!current) return { ok: false, error: "Ordine non trovato." };

      const applyLocal = (): ActionResult => {
        // R4: ogni cancellazione richiede la verifica del server e della sessione.
        if (action === "cancel") {
          const message = "Cancellazione non disponibile offline: serve la verifica del server.";
          showToast(message, "info");
          return { ok: false, error: message };
        }
        const stamp = Date.now();
        const transition = nextStatusFor(current.status, action, {
          now: stamp,
          newDate: options?.scheduledDate,
          cancelReason: options?.cancelReason,
        });
        if (!transition.ok) {
          showToast(transition.reason, "info");
          return { ok: false, error: transition.reason };
        }
        const next: Order = {
          ...current,
          status: transition.status,
          updatedAt: stamp,
        };
        if (action === "reschedule") next.scheduledDate = options?.scheduledDate;
        if (action === "moveToToday") {
          next.scheduledDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date(stamp));
        }
        if (action === "dispatch") next.etaAt = stamp + 12 * 60 * 1000;
        if (action === "deliver") next.deliveredAt = stamp;
        const list = ordersRef.current.map((order) => (order.id === orderId ? next : order));
        knownIdsRef.current?.add(next.id);
        ordersRef.current = list;
        setOrders(list);
        mirrorLocalOrders(list);
        return { ok: true, order: next };
      };

      // Se la sessione locale è scaduta, il token non viene inviato e i dati completi vengono rimossi.
      const session = operatorSessionRef.current;
      if (session && session.expiresAt <= Date.now()) {
        clearOperatorSession();
        stripPersonalFromClient();
      }
      const activeSession = operatorSessionRef.current;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (activeSession) headers.Authorization = `Bearer ${activeSession.token}`;

      try {
        const res = await fetch("/api/orders", {
          method: "PATCH",
          headers,
          body: JSON.stringify({ id: orderId, action, ...options }),
        });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; order?: Order; error?: string };
        if (res.status === 401 || res.status === 403) {
          const message =
            res.status === 401
              ? typeof data.error === "string"
                ? `Sessione operatore non valida: ${data.error}`
                : "Sessione operatore mancante o scaduta. Accedi con il PIN."
              : typeof data.error === "string"
                ? `Accesso negato: ${data.error}`
                : "Accesso negato.";
          clearOperatorSession();
          stripPersonalFromClient();
          showToast(message, "info");
          return { ok: false, status: res.status, error: message };
        }
        if (res.status === 400 || res.status === 404 || res.status === 409 || res.status === 429) {
          const fallback: Record<number, string> = {
            400: "Dati non validi.",
            404: "Ordine non trovato.",
            409: "Operazione non ammessa: ricarica la lavagna.",
            429: "Troppe richieste. Riprova tra un minuto.",
          };
          const message = typeof data.error === "string" ? data.error : fallback[res.status];
          showToast(message, "info");
          return { ok: false, status: res.status, error: message };
        }
        if (!res.ok || !data.ok || !data.order) throw new Error("api");
        const updated = data.order;
        const list = ordersRef.current.map((order) => (order.id === orderId ? updated : order));
        ordersRef.current = list;
        setOrders(list);
        mirrorLocalOrders(list);
        setApiOnline(true);
        return { ok: true, order: updated };
      } catch {
        setApiOnline(false);
        return applyLocal();
      }
      }),
    [runMutation, showToast, clearOperatorSession, stripPersonalFromClient],
  );

  const resetDemo = useCallback(() => runMutation(async () => {
    setPizzeriaName(PIZZERIA_DEFAULT);
    setBrandColor(BRAND_DEFAULT);
    try {
      window.localStorage.removeItem(STORAGE_SETTINGS_KEY);
    } catch {
      // Ignore.
    }
    // R8: il fallback locale resta come rete di sicurezza, ma il messaggio dice sempre l'esito reale.
    const applyLocalFallback = () => {
      setApiOnline(false);
      const list = createDemoOrders();
      knownIdsRef.current = new Set(list.map((order) => order.id));
      ordersRef.current = list;
      setOrders(list);
      mirrorLocalOrders(list);
    };
    let outcome: ResetDemoOutcome;
    try {
      const res = await fetch("/api/demo/reset", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { orders?: Order[]; error?: string };
      if (res.ok && Array.isArray(data.orders)) {
        knownIdsRef.current = new Set(data.orders.map((order) => order.id));
        ordersRef.current = data.orders;
        setOrders(data.orders);
        mirrorLocalOrders(data.orders);
        setApiOnline(true);
        outcome = describeResetDemoOutcome({ kind: "server" });
      } else {
        applyLocalFallback();
        outcome = describeResetDemoOutcome({
          kind: "http",
          status: res.status,
          serverError: typeof data.error === "string" && data.error ? data.error : undefined,
        });
      }
    } catch {
      applyLocalFallback();
      outcome = describeResetDemoOutcome({ kind: "network" });
    }
    setSelectedTrackingId(null);
    setTab("cliente");
    setResetNonce((value) => value + 1);
    showToast(outcome.message, "info");
  }), [runMutation, showToast]);

  const displayName = urlBrand?.name || pizzeriaName.trim() || PIZZERIA_DEFAULT;
  const displayAddress = urlBrand?.address || ADDRESS;
  const displayColor = urlBrand?.color || brandColor;
  const activeCount = useMemo(() => {
    const metrics = orderMetrics(orders, 0);
    return Math.max(0, metrics.total - metrics.delivered);
  }, [orders]);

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
              {pendingOrder || recoveryList.length > 0 ? (
                <div className="pn-pending-banner" role="status" aria-live="polite">
                  {pendingOrder ? (
                    <>
                      <p>
                        <strong>Ordine in verifica.</strong> Il server non ha confermato l&apos;invio. Riprova con lo
                        stesso carrello.
                      </p>
                      <button
                        type="button"
                        className="pn-btn pn-btn-small pn-btn-primary"
                        onClick={() => {
                          void createOrder(pendingOrder.input).catch(() => undefined);
                        }}
                      >
                        Riprova invio
                      </button>
                    </>
                  ) : null}
                  {recoveryList.length > 0 ? (
                    <p className="pn-pending-recovery">
                      Hai {recoveryList.length} operazione/i precedente/i ancora in verifica.
                    </p>
                  ) : null}
                </div>
              ) : null}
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
                operatorId={operatorId}
                onOperatorLogin={loginOperator}
                onOperatorLogout={logoutOperator}
                onAction={performAction}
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
