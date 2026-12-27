"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { formatEuro } from "@/lib/menu";
import {
  COMMISSION_RATE,
  STATUS_META,
  backlogOrders,
  brandDishName,
  brandOrderAddress,
  hasPersonalData,
  REVIEW_URL,
  buildReviewRequestWhatsApp,
  buildRiderStartedWhatsApp,
  formatScheduledDate,
  formatTime,
  localDateKey,
  minutesSince,
  orderDayKey,
  orderMetrics,
  waLink,
  type Order,
  type OrderAction,
} from "@/lib/orders";
import WhatsAppModal from "./whatsapp-modal";

export type ActionOptions = { scheduledDate?: string; cancelReason?: string };

export type ActionResult =
  | { ok: true; order: Order }
  | { ok: false; status?: number; error: string };

type Props = {
  orders: Order[];
  pizzeriaName: string;
  brandAddress?: string;
  reviewUrl?: string;
  operatorId: string | null;
  onOperatorLogin: (pin: string) => Promise<boolean>;
  onOperatorLogout: () => Promise<void>;
  onAction: (orderId: string, action: OrderAction, options?: ActionOptions) => Promise<ActionResult>;
};

type ColumnDef = {
  id: string;
  title: string;
  caption: string;
  icon: string;
  accent: "ember" | "basil" | "cream" | "gold";
  status: "confirmed" | "preparing" | "ready" | "delivering" | "delivered";
  action: OrderAction | null;
  actionLabel: string;
  actionIcon: string;
  cancellable?: boolean;
  requiresReason?: boolean;
};

type BoardViewMode = "today" | "scheduled";

const COLUMNS: ColumnDef[] = [
  {
    id: "confirmed",
    title: "Da Preparare",
    caption: "Comanda di oggi accettata, non ancora in forno",
    icon: "📝",
    accent: "ember",
    status: "confirmed",
    action: "bake",
    actionLabel: "Inforna",
    actionIcon: "🔥",
    cancellable: true,
  },
  {
    id: "preparing",
    title: "In Cottura",
    caption: "Pizza nel forno a legna",
    icon: "🔥",
    accent: "ember",
    status: "preparing",
    action: "ready",
    actionLabel: "Sforna",
    actionIcon: "🍕",
    cancellable: true,
  },
  {
    id: "ready",
    title: "Pronto",
    caption: "Pizza sfornata, pronta per il rider",
    icon: "🍕",
    accent: "gold",
    status: "ready",
    action: "dispatch",
    actionLabel: "Rider partito",
    actionIcon: "🛵",
    cancellable: true,
  },
  {
    id: "rider",
    title: "In Consegna Rider",
    caption: "Il rider della casa è in strada",
    icon: "🛵",
    accent: "basil",
    status: "delivering",
    action: "deliver",
    actionLabel: "Consegnato",
    actionIcon: "✅",
    cancellable: true,
    requiresReason: true,
  },
  {
    id: "done",
    title: "Consegnato",
    caption: "Pizza a destinazione, buon appetito",
    icon: "✅",
    accent: "cream",
    status: "delivered",
    action: null,
    actionLabel: "",
    actionIcon: "",
  },
];

type ModalState = { kind: "rider" | "review"; order: Order } | null;

function addDaysKey(key: string, days: number): string {
  const [year, month, day] = key.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${date.getUTCFullYear()}-${m}-${d}`;
}

export default function BoardView({
  orders,
  pizzeriaName,
  brandAddress = "",
  reviewUrl = REVIEW_URL,
  operatorId,
  onOperatorLogin,
  onOperatorLogout,
  onAction,
}: Props) {
  const [now, setNow] = useState<number>(() => Date.now());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelConfirmed, setCancelConfirmed] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [modal, setModal] = useState<ModalState>(null);
  const [reviewRequested, setReviewRequested] = useState<Set<string>>(new Set());
  const [view, setView] = useState<BoardViewMode>("today");
  const [moveChoice, setMoveChoice] = useState<Record<string, "today" | "future">>({});
  const [moveDate, setMoveDate] = useState<Record<string, string>>({});

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(interval);
  }, []);

  const todayKey = localDateKey(now);
  const metrics = useMemo(() => orderMetrics(orders, now), [orders, now]);
  const todayOrders = useMemo(
    () =>
      orders.filter(
        (order) =>
          order.status !== "scheduled" &&
          order.status !== "cancelled" &&
          orderDayKey(order) === todayKey,
      ),
    [orders, todayKey],
  );
  const scheduledOrders = useMemo(
    () =>
      orders
        .filter((order) => order.status === "scheduled")
        .sort(
          (a, b) =>
            orderDayKey(a).localeCompare(orderDayKey(b)) ||
            a.slot.localeCompare(b.slot) ||
            a.createdAt - b.createdAt,
        ),
    [orders],
  );
  const backlog = useMemo(() => backlogOrders(orders, now), [orders, now]);

  const columnCounts: Record<ColumnDef["status"], number> = {
    confirmed: metrics.confirmedToday,
    preparing: metrics.preparing,
    ready: metrics.readyToday,
    delivering: metrics.deliveringToday,
    delivered: metrics.deliveredToday,
  };

  async function act(order: Order, action: OrderAction, options?: ActionOptions): Promise<ActionResult> {
    setBusyId(order.id);
    try {
      const result = await onAction(order.id, action, options);
      if (result.ok && action === "dispatch" && hasPersonalData(result.order)) {
        setModal({ kind: "rider", order: result.order });
      }
      return result;
    } finally {
      setBusyId(null);
    }
  }

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pin.trim() || loggingIn) return;
    setLoggingIn(true);
    try {
      await onOperatorLogin(pin);
      setPin("");
    } finally {
      setLoggingIn(false);
    }
  }

  function openCancel(order: Order) {
    setCancelTarget(order);
    setCancelReason("");
    setCancelConfirmed(false);
    setCancelError("");
  }

  async function confirmCancel() {
    if (!cancelTarget) return;
    const reason = cancelReason.trim();
    if (cancelTarget.status === "delivering" && !reason) {
      setCancelError("Per cancellare da IN CONSEGNA serve un motivo.");
      return;
    }
    if (!cancelConfirmed) {
      setCancelError("Conferma esplicitamente la cancellazione.");
      return;
    }
    setCancelling(true);
    setCancelError("");
    try {
      const result = await act(cancelTarget, "cancel", { cancelReason: reason });
      if (result.ok) {
        setCancelTarget(null);
      } else {
        setCancelError(result.error);
      }
    } finally {
      setCancelling(false);
    }
  }

  function markReviewRequested(orderId: string) {
    setReviewRequested((prev) => {
      const next = new Set(prev);
      next.add(orderId);
      return next;
    });
  }

  let modalProps: {
    title: string;
    subtitle: string;
    message: string;
    actions: { label: string; href?: string; onClick?: () => void; variant?: "primary" | "ghost" }[];
    badge: string;
  } | null = null;

  if (modal?.kind === "rider" && hasPersonalData(modal.order)) {
    const order = modal.order;
    const message = buildRiderStartedWhatsApp(order, pizzeriaName);
    modalProps = {
      title: `Rider partito! Avvisa ${order.customerName.split(" ")[0]}`,
      subtitle: `Messaggio pronto per il cliente · ordine ${order.code}`,
      message,
      badge: "Notifica rider partito · anteprima WhatsApp",
      actions: [
        { label: "Invia su WhatsApp", href: waLink(order.phone, message), variant: "primary" },
        { label: "Chiudi", onClick: () => setModal(null), variant: "ghost" },
      ],
    };
  } else if (modal?.kind === "review" && hasPersonalData(modal.order)) {
    const order = modal.order;
    const message = buildReviewRequestWhatsApp(order, pizzeriaName, reviewUrl);
    modalProps = {
      title: `Chiedi una recensione a ${order.customerName.split(" ")[0]}`,
      subtitle: `Ordine ${order.code} consegnato · porta il cliente sulla scheda Google di ${pizzeriaName}`,
      message,
      badge: "Richiesta recensione Google · anteprima WhatsApp",
      actions: [
        {
          label: "Invia su WhatsApp",
          href: waLink(order.phone, message),
          onClick: () => markReviewRequested(order.id),
          variant: "primary",
        },
        { label: "Chiudi", onClick: () => setModal(null), variant: "ghost" },
      ],
    };
  }

  return (
    <div className="pn-board">
      <section className="pn-board-head">
        <div>
          <p className="pn-eyebrow"><span aria-hidden="true">🔥</span> Vista Banco &amp; Rider · Lavagna Live</p>
          <h2 className="pn-display">
            Tutte le comande, <em>un solo sguardo.</em>
          </h2>
        </div>
        <p className="pn-live-note">
          <span className="pn-live-dot" aria-hidden="true" /> Si aggiorna da sola ogni 3 secondi. Sposta le card per far
          avanzare il tracking del cliente.
        </p>
      </section>

      {backlog.length > 0 ? (
        <section className="pn-backlog" aria-label="Ordini arretrati di giorni precedenti">
          <p className="pn-backlog-title">
            ⚠️ <strong>{backlog.length} {backlog.length === 1 ? "ordine aperto" : "ordini aperti"} di giorni precedenti (arretrati)</strong>
          </p>
          <ul className="pn-backlog-list">
            {backlog.map((order) => (
              <li key={order.id}>
                <strong>{order.code}</strong> · {STATUS_META[order.status].short} · {formatScheduledDate(orderDayKey(order), now)} · fascia {order.slot}
              </li>
            ))}
          </ul>
          <p className="pn-backlog-note">Restano nel giorno di creazione: non entrano nella lavagna di oggi.</p>
        </section>
      ) : null}

      <section className="pn-operator" aria-label="Sessione operatore">
        {operatorId ? (
          <>
            <span className="pn-operator-state">
              👤 Operatore: <strong>{operatorId}</strong>
            </span>
            <button type="button" className="pn-btn pn-btn-soft" onClick={() => void onOperatorLogout()}>
              Esci
            </button>
          </>
        ) : (
          <>
            <span className="pn-operator-state">Accedi come operatore per cancellare gli ordini.</span>
            <form className="pn-operator-form" onSubmit={handleLogin}>
            <label htmlFor="pn-operator-pin">PIN operatore</label>
            <input
              id="pn-operator-pin"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={120}
              value={pin}
              onChange={(event) => setPin(event.target.value)}
            />
            <button type="submit" className="pn-btn pn-btn-primary" disabled={loggingIn || !pin.trim()}>
              {loggingIn ? "Verifico..." : "Accedi"}
            </button>
            </form>
          </>
        )}
      </section>

      <div className="pn-board-switch" role="tablist" aria-label="Scegli cosa vedere in lavagna">
        <button
          type="button"
          role="tab"
          aria-selected={view === "today"}
          className={view === "today" ? "is-active" : ""}
          onClick={() => setView("today")}
        >
          <span aria-hidden="true">🔥</span> Lavagna Oggi
          <span className="pn-board-switch-count">{metrics.today}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === "scheduled"}
          className={view === "scheduled" ? "is-active" : ""}
          onClick={() => setView("scheduled")}
        >
          <span aria-hidden="true">📅</span> Prenotati Prossimi Giorni
          <span className="pn-board-switch-count">{metrics.scheduled}</span>
        </button>
      </div>

      {view === "today" ? (
        <>
          <section className="pn-stats" aria-label="Contatori della serata">
            <article className="pn-stat pn-stat-main">
              <p className="pn-stat-label">Commissioni Just Eat risparmiate oggi</p>
              <p className="pn-stat-value">{formatEuro(metrics.commissionSaved / 100)}</p>
              <p className="pn-stat-note">
                Stima: {Math.round(COMMISSION_RATE * 100)}% di commissione sulle vendite dirette di oggi.
              </p>
            </article>
            <article className="pn-stat">
              <p className="pn-stat-label">Ordini diretti acquisiti</p>
              <p className="pn-stat-value">{metrics.today}</p>
              <p className="pn-stat-note">Comande arrivate dal canale diretto.</p>
            </article>
            <article className="pn-stat">
              <p className="pn-stat-label">Incasso diretto oggi</p>
              <p className="pn-stat-value">{formatEuro(metrics.revenueToday)}</p>
              <p className="pn-stat-note">Totale con consegna inclusa.</p>
            </article>
          </section>

          <div className="pn-columns">
            {COLUMNS.map((column) => {
              const columnOrders = todayOrders
                .filter((order) => order.status === column.status)
                .sort((a, b) =>
                  column.id === "done" ? b.updatedAt - a.updatedAt : a.createdAt - b.createdAt,
                );
              return (
                <section key={column.id} className={`pn-column pn-column-${column.accent}`} aria-label={column.title}>
                  <header className="pn-column-head">
                    <div>
                      <h3>
                        <span aria-hidden="true">{column.icon}</span> {column.title}
                      </h3>
                      <p>{column.caption}</p>
                    </div>
                    <span className="pn-column-count" aria-label={`${columnCounts[column.status]} ordini`}>
                      {columnCounts[column.status]}
                    </span>
                  </header>

                  <div className="pn-column-body">
                    {columnOrders.length === 0 ? (
                      <div className="pn-column-empty">
                        <span aria-hidden="true">
                          {column.id === "done"
                            ? "🧾"
                            : column.id === "rider"
                              ? "🛵"
                              : column.id === "ready"
                                ? "🍕"
                                : "🍅"}
                        </span>
                        <p>
                          {column.id === "confirmed"
                            ? "Nessun ordine da preparare."
                            : column.id === "preparing"
                              ? "Nessuna comanda in cottura. Il forno riposa."
                              : column.id === "ready"
                                ? "Nessuna pizza pronta sul banco."
                                : column.id === "rider"
                                  ? "Nessun rider in strada. Pronto a partire."
                                  : "Ancora nessuna consegna completata."}
                        </p>
                      </div>
                    ) : (
                      columnOrders.map((order) => {
                        const meta = STATUS_META[order.status];
                        const isBusy = busyId === order.id;
                        return (
                          <article key={order.id} className={`pn-order-card pn-status-${order.status}`}>
                            <header className="pn-card-head">
                              <span className="pn-order-code">{order.code}</span>
                              <span className={`pn-status-chip pn-chip-${order.status}`}>
                                <span aria-hidden="true">{meta.icon}</span> {meta.short}
                              </span>
                            </header>

                            <div className="pn-card-customer">
                              {hasPersonalData(order) ? (
                                <>
                                  <h4>{order.customerName}</h4>
                                  <p>📞 {order.phone}</p>
                                  <p>📍 {brandOrderAddress(order.address, brandAddress)}</p>
                                  <p>🕒 Fascia {order.slot}</p>
                                  {order.note ? <p className="pn-card-note">📝 {order.note}</p> : null}
                                </>
                              ) : (
                                <>
                                  <h4>Dati cliente riservati</h4>
                                  <p>Accedi come operatore per vedere nome, telefono e indirizzo.</p>
                                  <p>🕒 Fascia {order.slot}</p>
                                </>
                              )}
                            </div>

                            <ul className="pn-card-items">
                              {order.items.map((line) => (
                                <li key={line.itemId}>
                                  <span>
                                    <strong>{line.qty}×</strong> {brandDishName(line.name, pizzeriaName)}
                                  </span>
                                  <span>{formatEuro(line.price * line.qty)}</span>
                                </li>
                              ))}
                            </ul>

                            <div className="pn-card-total">
                              <span>
                                Totale ·{" "}
                                {order.status === "delivered"
                                  ? `${meta.label} alle ${formatTime(order.deliveredAt ?? order.updatedAt)}`
                                  : `da ${minutesSince(order.createdAt, now)} min`}
                              </span>
                              <strong>{formatEuro(order.total)}</strong>
                            </div>

                            <div className="pn-card-actions">
                              {column.action ? (
                                <button
                                  type="button"
                                  className="pn-btn pn-btn-primary pn-card-primary"
                                  onClick={() => act(order, column.action as OrderAction)}
                                  disabled={isBusy}
                                >
                                  {isBusy
                                    ? "Aggiorno..."
                                    : `${column.actionIcon} ${column.actionLabel}`}
                                </button>
                              ) : null}

                              {column.cancellable ? (
                                <button
                                  type="button"
                                  className="pn-btn pn-btn-soft pn-card-secondary"
                                  onClick={() => openCancel(order)}
                                  disabled={isBusy || !operatorId}
                                  title={!operatorId ? "Accedi come operatore per cancellare" : undefined}
                                >
                                  🚫 Cancella
                                </button>
                              ) : null}

                              {order.status === "delivering" && hasPersonalData(order) ? (
                                <button
                                  type="button"
                                  className="pn-btn pn-btn-soft pn-card-secondary"
                                  onClick={() => setModal({ kind: "rider", order })}
                                >
                                  📲 Avvisa cliente (rider partito)
                                </button>
                              ) : null}

                              {order.status === "delivered" && hasPersonalData(order) ? (
                                <button
                                  type="button"
                                  className={`pn-btn pn-card-secondary ${reviewRequested.has(order.id) ? "pn-btn-done" : "pn-btn-soft"}`}
                                  onClick={() => setModal({ kind: "review", order })}
                                >
                                  {reviewRequested.has(order.id) ? "⭐ Recensione chiesta ✓" : "⭐ Chiedi recensione Google"}
                                </button>
                              ) : null}
                            </div>
                          </article>
                        );
                      })
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </>
      ) : (
        <section aria-label="Ordini prenotati per i prossimi giorni">
          <p className="pn-sched-intro">
            <span aria-hidden="true">📅</span> Comande prenotate per i prossimi giorni. Non occupano il forno di oggi:
            scegli <strong>Sposta a</strong> (Oggi o un altro giorno futuro) e premi <strong>Sposta</strong>. Un ordine
            spostato a oggi arriva in <strong>Da Preparare</strong>, senza avviare la cottura.
          </p>
          {scheduledOrders.length === 0 ? (
            <div className="pn-scheduled-empty">
              <span aria-hidden="true">📅</span>
              <p>Nessun ordine prenotato per i prossimi giorni.</p>
            </div>
          ) : (
            <div className="pn-scheduled-grid">
              {scheduledOrders.map((order) => {
                const isBusy = busyId === order.id;
                const dayKey = orderDayKey(order);
                const expired = dayKey < todayKey;
                const choice = moveChoice[order.id] ?? "today";
                const futureDate = moveDate[order.id] ?? addDaysKey(todayKey, 1);
                const selectId = `pn-move-${order.id}`;
                const dateId = `pn-move-date-${order.id}`;
                return (
                  <article key={order.id} className="pn-order-card pn-scheduled-card">
                    <header className="pn-sched-when">
                      <span className="pn-sched-day">
                        📅 {formatScheduledDate(dayKey, now)}
                      </span>
                      <span className="pn-sched-slot">🕒 {order.slot}</span>
                    </header>

                    <div className="pn-card-head">
                      <span className="pn-order-code">{order.code}</span>
                      <span className="pn-status-chip pn-chip-scheduled">📅 Prenotato</span>
                      {expired ? (
                        <span className="pn-status-chip pn-chip-expired" role="status">⚠️ SCADUTO</span>
                      ) : null}
                    </div>

                    <div className="pn-card-customer">
                      {hasPersonalData(order) ? (
                        <>
                          <h4>{order.customerName}</h4>
                          <p>📞 {order.phone}</p>
                          <p>📍 {brandOrderAddress(order.address, brandAddress)}</p>
                          {order.note ? <p className="pn-card-note">📝 {order.note}</p> : null}
                        </>
                      ) : (
                        <>
                          <h4>Dati cliente riservati</h4>
                          <p>Accedi come operatore per vedere nome, telefono e indirizzo.</p>
                        </>
                      )}
                    </div>

                    <ul className="pn-card-items">
                      {order.items.map((line) => (
                        <li key={line.itemId}>
                          <span>
                            <strong>{line.qty}×</strong> {brandDishName(line.name, pizzeriaName)}
                          </span>
                          <span>{formatEuro(line.price * line.qty)}</span>
                        </li>
                      ))}
                    </ul>

                    <div className="pn-card-total">
                      <span>Totale prenotazione</span>
                      <strong>{formatEuro(order.total)}</strong>
                    </div>

                    <div className="pn-card-actions">
                      <label htmlFor={selectId} className="pn-move-label">
                        Sposta a:
                      </label>
                      <select
                        id={selectId}
                        className="pn-select"
                        value={choice}
                        onChange={(event) =>
                          setMoveChoice((prev) => ({
                            ...prev,
                            [order.id]: event.target.value === "future" ? "future" : "today",
                          }))
                        }
                        disabled={isBusy}
                      >
                        <option value="today">Oggi</option>
                        <option value="future">Altro giorno futuro</option>
                      </select>
                      {choice === "future" ? (
                        <>
                          <label htmlFor={dateId} className="pn-move-label">
                            Nuova data:
                          </label>
                          <input
                            id={dateId}
                            type="date"
                            className="pn-select"
                            min={addDaysKey(todayKey, 1)}
                            value={futureDate}
                            onChange={(event) =>
                              setMoveDate((prev) => ({ ...prev, [order.id]: event.target.value }))
                            }
                            disabled={isBusy}
                          />
                        </>
                      ) : null}
                      <button
                        type="button"
                        className="pn-btn pn-btn-primary pn-card-primary"
                        onClick={() =>
                          choice === "today"
                            ? act(order, "moveToToday")
                            : act(order, "reschedule", { scheduledDate: futureDate })
                        }
                        disabled={isBusy || (choice === "future" && futureDate <= todayKey)}
                      >
                        {isBusy ? "Aggiorno..." : choice === "today" ? "Sposta a oggi" : "Sposta data"}
                      </button>
                      <button
                        type="button"
                        className="pn-btn pn-btn-soft pn-card-secondary"
                        onClick={() => openCancel(order)}
                        disabled={isBusy || !operatorId}
                        title={!operatorId ? "Accedi come operatore per cancellare" : undefined}
                      >
                        🚫 Cancella
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {cancelTarget ? (
        <div className="pn-dialog-backdrop">
          <div
            className="pn-cancel-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={`Cancella ordine ${cancelTarget.code}`}
          >
            <h3>Cancella ordine {cancelTarget.code}</h3>
            <p>La cancellazione è definitiva. L&apos;ordine resta in archivio come CANCELLATO.</p>
            {cancelTarget.status === "delivering" ? (
              <p className="pn-cancel-warn">
                Ordine IN CONSEGNA: servono l&apos;accesso operatore con PIN e un motivo.
              </p>
            ) : null}
            <label htmlFor="pn-cancel-reason">
              {cancelTarget.status === "delivering"
                ? "Motivo della cancellazione (obbligatorio)"
                : "Motivo della cancellazione (facoltativo)"}
            </label>
            <textarea
              id="pn-cancel-reason"
              value={cancelReason}
              onChange={(event) => {
                setCancelReason(event.target.value);
                setCancelError("");
              }}
              maxLength={240}
              rows={2}
            />
            <label className="pn-cancel-confirm">
              <input
                type="checkbox"
                checked={cancelConfirmed}
                onChange={(event) => {
                  setCancelConfirmed(event.target.checked);
                  setCancelError("");
                }}
              />
              Confermo la cancellazione dell&apos;ordine {cancelTarget.code}
            </label>
            {cancelError ? (
              <p role="alert" className="pn-cancel-error">
                {cancelError}
              </p>
            ) : null}
            <div className="pn-cancel-actions">
              <button
                type="button"
                className="pn-btn pn-btn-primary"
                onClick={() => void confirmCancel()}
                disabled={
                  cancelling ||
                  !cancelConfirmed ||
                  (cancelTarget.status === "delivering" && !cancelReason.trim())
                }
              >
                {cancelling ? "Cancello..." : "Conferma cancellazione"}
              </button>
              <button
                type="button"
                className="pn-btn pn-btn-soft"
                onClick={() => setCancelTarget(null)}
                disabled={cancelling}
              >
                Annulla
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {modal && modalProps ? (
        <WhatsAppModal
          open
          title={modalProps.title}
          subtitle={modalProps.subtitle}
          message={modalProps.message}
          actions={modalProps.actions}
          badge={modalProps.badge}
          onClose={() => setModal(null)}
        />
      ) : null}
    </div>
  );
}
