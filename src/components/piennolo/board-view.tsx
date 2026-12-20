"use client";

import { useEffect, useMemo, useState } from "react";
import { formatEuro } from "@/lib/menu";
import {
  COMMISSION_RATE,
  STATUS_META,
  buildReviewRequestWhatsApp,
  buildRiderStartedWhatsApp,
  formatTime,
  isToday,
  minutesSince,
  waLink,
  type Order,
  type OrderStatus,
} from "@/lib/orders";
import WhatsAppModal from "./whatsapp-modal";

type Props = {
  orders: Order[];
  pizzeriaName: string;
  onAdvance: (orderId: string, nextStatus: OrderStatus) => Promise<Order | null>;
};

type ColumnDef = {
  id: string;
  title: string;
  caption: string;
  icon: string;
  accent: "ember" | "basil" | "cream";
  statuses: OrderStatus[];
};

const COLUMNS: ColumnDef[] = [
  {
    id: "kitchen",
    title: "In Preparazione / Forno",
    caption: "Comanda confermata, poi nel forno a legna",
    icon: "🔥",
    accent: "ember",
    statuses: ["confirmed", "preparing"],
  },
  {
    id: "rider",
    title: "In Consegna Rider",
    caption: "Il rider della casa è in strada",
    icon: "🛵",
    accent: "basil",
    statuses: ["delivering"],
  },
  {
    id: "done",
    title: "Consegnato",
    caption: "Pizza a destinazione, buon appetito",
    icon: "✅",
    accent: "cream",
    statuses: ["delivered"],
  },
];

type ModalState = { kind: "rider" | "review"; order: Order } | null;

export default function BoardView({ orders, pizzeriaName, onAdvance }: Props) {
  const [now, setNow] = useState<number>(() => Date.now());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalState>(null);
  const [reviewRequested, setReviewRequested] = useState<Set<string>>(new Set());

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(interval);
  }, []);

  const todayOrders = useMemo(() => orders.filter((order) => isToday(order.createdAt, now)), [orders, now]);
  const commissionSaved = useMemo(
    () => todayOrders.reduce((sum, order) => sum + order.subtotal * COMMISSION_RATE, 0),
    [todayOrders],
  );
  const revenueToday = useMemo(
    () => todayOrders.reduce((sum, order) => sum + order.total, 0),
    [todayOrders],
  );

  async function advance(order: Order, nextStatus: OrderStatus) {
    setBusyId(order.id);
    try {
      const updated = await onAdvance(order.id, nextStatus);
      if (updated && nextStatus === "delivering") {
        setModal({ kind: "rider", order: updated });
      }
    } finally {
      setBusyId(null);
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

  if (modal?.kind === "rider") {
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
  } else if (modal?.kind === "review") {
    const order = modal.order;
    const message = buildReviewRequestWhatsApp(order, pizzeriaName);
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

      <section className="pn-stats" aria-label="Contatori della serata">
        <article className="pn-stat pn-stat-main">
          <p className="pn-stat-label">Commissioni Just Eat risparmiate oggi</p>
          <p className="pn-stat-value">{formatEuro(commissionSaved)}</p>
          <p className="pn-stat-note">
            Stima: {Math.round(COMMISSION_RATE * 100)}% di commissione sulle vendite dirette di oggi.
          </p>
        </article>
        <article className="pn-stat">
          <p className="pn-stat-label">Ordini diretti acquisiti</p>
          <p className="pn-stat-value">{todayOrders.length}</p>
          <p className="pn-stat-note">Comande arrivate dal canale diretto.</p>
        </article>
        <article className="pn-stat">
          <p className="pn-stat-label">Incasso diretto oggi</p>
          <p className="pn-stat-value">{formatEuro(revenueToday)}</p>
          <p className="pn-stat-note">Totale con consegna inclusa.</p>
        </article>
      </section>

      <div className="pn-columns">
        {COLUMNS.map((column) => {
          const columnOrders = orders
            .filter((order) => column.statuses.includes(order.status))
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
                <span className="pn-column-count" aria-label={`${columnOrders.length} ordini`}>
                  {columnOrders.length}
                </span>
              </header>

              <div className="pn-column-body">
                {columnOrders.length === 0 ? (
                  <div className="pn-column-empty">
                    <span aria-hidden="true">{column.id === "done" ? "🧾" : column.id === "rider" ? "🛵" : "🍕"}</span>
                    <p>
                      {column.id === "kitchen"
                        ? "Nessuna comanda in cottura. Il forno riposa."
                        : column.id === "rider"
                          ? "Nessun rider in strada. Pronto a partire."
                          : "Ancora nessuna consegna completata."}
                    </p>
                  </div>
                ) : (
                  columnOrders.map((order) => {
                    const meta = STATUS_META[order.status];
                    const canAdvance = meta.nextStatus !== null;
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
                          <h4>{order.customerName}</h4>
                          <p>📞 {order.phone}</p>
                          <p>📍 {order.address}</p>
                          <p>🕒 Fascia {order.slot}</p>
                          {order.note ? <p className="pn-card-note">📝 {order.note}</p> : null}
                        </div>

                        <ul className="pn-card-items">
                          {order.items.map((line) => (
                            <li key={line.itemId}>
                              <span>
                                <strong>{line.qty}×</strong> {line.name}
                              </span>
                              <span>{formatEuro(line.price * line.qty)}</span>
                            </li>
                          ))}
                        </ul>

                        <div className="pn-card-total">
                          <span>
                            Totale · {order.status === "delivered" ? `${meta.label} alle ${formatTime(order.updatedAt)}` : `da ${minutesSince(order.createdAt, now)} min`}
                          </span>
                          <strong>{formatEuro(order.total)}</strong>
                        </div>

                        <div className="pn-card-actions">
                          {canAdvance && meta.nextStatus ? (
                            <button
                              type="button"
                              className="pn-btn pn-btn-primary pn-card-primary"
                              onClick={() => advance(order, meta.nextStatus as OrderStatus)}
                              disabled={isBusy}
                            >
                              {isBusy
                                ? "Aggiorno..."
                                : order.status === "confirmed"
                                  ? `🔥 ${meta.nextLabel}`
                                  : order.status === "preparing"
                                    ? `🛵 ${meta.nextLabel}`
                                    : `✅ ${meta.nextLabel}`}
                            </button>
                          ) : null}

                          {order.status === "delivering" ? (
                            <button
                              type="button"
                              className="pn-btn pn-btn-soft pn-card-secondary"
                              onClick={() => setModal({ kind: "rider", order })}
                            >
                              📲 Avvisa cliente (rider partito)
                            </button>
                          ) : null}

                          {order.status === "delivered" ? (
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
