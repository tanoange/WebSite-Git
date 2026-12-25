"use client";

import { useEffect, useMemo, useState } from "react";
import { formatEuro } from "@/lib/menu";
import {
  PHONE_DISPLAY,
  STATUS_META,
  TRACKING_STEPS,
  brandDishName,
  brandOrderAddress,
  formatCountdown,
  formatScheduledDate,
  formatTime,
  orderDayKey,
  statusIndex,
  type Order,
} from "@/lib/orders";

type Props = {
  orders: Order[];
  selectedId: string | null;
  onSelect: (orderId: string) => void;
  pizzeriaName: string;
  brandAddress?: string;
  pizzeriaPhone?: string;
};

export default function TrackingView({
  orders,
  selectedId,
  onSelect,
  pizzeriaName,
  brandAddress = "",
  pizzeriaPhone = PHONE_DISPLAY,
}: Props) {
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  const fallback = useMemo(() => {
    const activeToday = orders
      .filter(
        (order) =>
          order.status !== "delivered" &&
          order.status !== "scheduled" &&
          order.status !== "cancelled",
      )
      .sort((a, b) => b.createdAt - a.createdAt)[0];
    const active = activeToday;
    return active ?? [...orders].sort((a, b) => b.createdAt - a.createdAt)[0] ?? null;
  }, [orders]);

  const selected = orders.find((order) => order.id === selectedId) ?? fallback;

  if (!selected) {
    return (
      <div className="pn-tracking">
        <section className="pn-board-head">
          <div>
            <p className="pn-eyebrow"><span aria-hidden="true">🛵</span> Vista Cliente · Tracking Live</p>
            <h2 className="pn-display">
              Dov&apos;è la mia pizza? <em>Lo vedi qui.</em>
            </h2>
          </div>
        </section>
        <div className="pn-tracking-empty">
          <span aria-hidden="true">🍕</span>
          <h3>Nessun ordine in giro.</h3>
          <p>Invia un ordine diretto dalla vista Cliente: qui vedrai il viaggio della pizza, passo dopo passo.</p>
        </div>
      </div>
    );
  }

  const meta = STATUS_META[selected.status];
  const index = statusIndex(selected.status);
  const progress = Math.max(0, index) / (TRACKING_STEPS.length - 1);
  const isDelivered = selected.status === "delivered";
  const isCancelled = selected.status === "cancelled";
  const remaining = selected.etaAt - now;
  const remainingMs = Math.max(0, remaining);

  return (
    <div className="pn-tracking">
      <section className="pn-board-head">
        <div>
          <p className="pn-eyebrow"><span aria-hidden="true">🛵</span> Vista Cliente · Tracking Live</p>
          <h2 className="pn-display">
            Dov&apos;è la mia pizza? <em>Lo vedi qui.</em>
          </h2>
          <p className="pn-lead">
            Scegli una comanda e segui il viaggio in diretta. Lo stato cambia quando il banco sposta la card nella
            lavagna.
          </p>
        </div>
        <p className="pn-live-note">
          <span className="pn-live-dot" aria-hidden="true" /> Collegato alla lavagna del banco · {pizzeriaName}
        </p>
      </section>

      <div className="pn-track-picker" role="group" aria-label="Scegli l'ordine da seguire">
        {orders.map((order) => {
          const chipMeta = STATUS_META[order.status];
          const isSelected = order.id === selected.id;
          return (
            <button
              key={order.id}
              type="button"
              className={`pn-track-chip ${isSelected ? "is-selected" : ""}`}
              onClick={() => onSelect(order.id)}
              aria-pressed={isSelected}
            >
              <span className="pn-track-chip-code">{order.code}</span>
              {order.customerName ? (
                <span className="pn-track-chip-name">{order.customerName}</span>
              ) : null}
              <span className="pn-track-chip-status">
                <span aria-hidden="true">{chipMeta.icon}</span> {chipMeta.short}
              </span>
            </button>
          );
        })}
      </div>

      <section className={`pn-track-card ${isDelivered ? "is-delivered" : ""}`} aria-live="polite">
        <header className="pn-track-top">
          <div>
            <p className="pn-track-code">Ordine {selected.code}</p>
            <h3 className="pn-track-status">
              <span aria-hidden="true">{meta.icon}</span> {meta.label}
            </h3>
            <p className="pn-track-caption">
              {selected.status === "scheduled"
                ? "Prenotazione ricevuta: ti aspettiamo nel giorno scelto"
                : isCancelled
                  ? "Ordine cancellato dal banco"
                  : TRACKING_STEPS[Math.max(0, index)]?.caption}
              {selected.customerName ? ` · ${selected.customerName}` : ""}
            </p>
          </div>
          <div className="pn-track-countdown">
            {selected.status === "scheduled" ? (
              <>
                <p className="pn-countdown-label">Ordine prenotato per</p>
                <p className="pn-countdown-value pn-countdown-scheduled">
                  {formatScheduledDate(orderDayKey(selected), now)}
                </p>
                <p className="pn-countdown-sub">Fascia orario: {selected.slot}</p>
              </>
            ) : isCancelled ? (
              <>
                <p className="pn-countdown-label">Ordine cancellato</p>
                <p className="pn-countdown-value pn-countdown-done">🚫</p>
              </>
            ) : isDelivered ? (
              <>
                <p className="pn-countdown-label">
                  Consegnato alle {formatTime(selected.deliveredAt ?? selected.updatedAt)}
                </p>
                <p className="pn-countdown-value pn-countdown-done">Buon appetito! 🍕</p>
              </>
            ) : (
              <>
                <p className="pn-countdown-label">
                  {remainingMs > 0 ? "Arrivo stimato tra" : "Il rider sta arrivando"}
                </p>
                <p className="pn-countdown-value">{formatCountdown(remainingMs)}</p>
                <p className="pn-countdown-sub">
                  {selected.status === "delivering"
                    ? `Consegna prevista entro le ${formatTime(selected.etaAt)}`
                    : `Stima: consegna entro le ${formatTime(selected.etaAt)}`}
                </p>
              </>
            )}
          </div>
        </header>

        <div className="pn-progress" aria-label={`Avanzamento: passo ${Math.max(0, index) + 1} di ${TRACKING_STEPS.length}`}>
          <div className="pn-progress-bar">
            <div className="pn-progress-fill" style={{ width: `${progress * 100}%` }} />
            <div className="pn-progress-runner" style={{ left: `${progress * 100}%` }} aria-hidden="true">
              <span>{isDelivered ? "🏠" : meta.icon}</span>
            </div>
          </div>
          <ol className="pn-steps">
            {TRACKING_STEPS.map((step, stepIdx) => {
              const state = stepIdx < index ? "done" : stepIdx === index ? "active" : "todo";
              return (
                <li key={step.status} className={`pn-step pn-step-${state}`}>
                  <span className="pn-step-dot" aria-hidden="true">
                    {state === "done" ? "✓" : stepIdx + 1}
                  </span>
                  <strong>{step.label}</strong>
                  <small>{step.caption}</small>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="pn-track-details">
          <div className="pn-track-receipt">
            <h4>Il tuo ordine</h4>
            <ul>
              {selected.items.map((line) => (
                <li key={line.itemId}>
                  <span>
                    <strong>{line.qty}×</strong> {brandDishName(line.name, pizzeriaName)}
                  </span>
                  <span>{formatEuro(line.price * line.qty)}</span>
                </li>
              ))}
            </ul>
            <div className="pn-track-total">
              <span>Totale (consegna inclusa)</span>
              <strong>{formatEuro(selected.total)}</strong>
            </div>
          </div>

          <div className="pn-track-info">
            {selected.address ? (
              <div>
                <span className="pn-info-label">Indirizzo di consegna</span>
                <p>{brandOrderAddress(selected.address, brandAddress)}</p>
              </div>
            ) : null}
            <div>
              <span className="pn-info-label">
                {selected.status === "scheduled" ? "Data prenotata e fascia" : "Fascia richiesta"}
              </span>
              <p>
                {selected.status === "scheduled"
                  ? `${formatScheduledDate(orderDayKey(selected), now)} · ${selected.slot}`
                  : selected.slot}
              </p>
            </div>
            <div>
              <span className="pn-info-label">Ordine ricevuto</span>
              <p>Alle {formatTime(selected.createdAt)} · pagamento alla consegna</p>
            </div>
            {selected.status === "delivering" ? (
              <div className="pn-track-livebox">
                <span aria-hidden="true">🛵</span>
                <p>
                  <strong>Il rider è partito!</strong> Se non senti il citofono{" "}
                  {pizzeriaPhone ? (
                    <>
                      chiama <a href={`tel:${pizzeriaPhone.replace(/\s+/g, "")}`}>{pizzeriaPhone}</a>.
                    </>
                  ) : (
                    "chiama il banco."
                  )}
                </p>
              </div>
            ) : null}
            {isDelivered ? (
              <div className="pn-track-livebox pn-livebox-done">
                <span aria-hidden="true">⭐</span>
                <p>
                  <strong>Ti è piaciuta?</strong> Lascia una recensione su Google: per una pizzeria verace vale
                  tantissimo.
                </p>
              </div>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}
