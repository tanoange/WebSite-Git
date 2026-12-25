"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
  CATEGORIES,
  MENU,
  formatEuro,
  formatPrice,
  type CategoryId,
} from "@/lib/menu";
import {
  DELIVERY_FEE,
  MIN_ORDER,
  SLOTS,
  brandDishName,
  buildNewOrderWhatsApp,
  formatScheduledDate,
  nextSaturdayKey,
  waLink,
  type NewOrderInput,
  type Order,
} from "@/lib/orders";
import WhatsAppModal from "./whatsapp-modal";

type Props = {
  pizzeriaName: string;
  whatsappPhone: string;
  onCreateOrder: (input: NewOrderInput) => Promise<Order>;
  onGoTracking: (orderId: string) => void;
};

type FormErrors = Partial<Record<"name" | "phone" | "address" | "slot" | "cart", string>>;

export default function OrderView({ pizzeriaName, whatsappPhone, onCreateOrder, onGoTracking }: Props) {
  const [activeCategory, setActiveCategory] = useState<CategoryId>("classiche");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [peakMode, setPeakMode] = useState(true);
  const [slotLabel, setSlotLabel] = useState<string | null>(null);
  const [slotNotice, setSlotNotice] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [placedOrder, setPlacedOrder] = useState<Order | null>(null);
  const [lastOrder, setLastOrder] = useState<Order | null>(null);

  const category = CATEGORIES.find((entry) => entry.id === activeCategory) ?? CATEGORIES[0];
  const visibleItems = useMemo(
    () => MENU.filter((item) => item.category === activeCategory),
    [activeCategory],
  );

  const cartEntries = useMemo(
    () =>
      Object.entries(cart)
        .filter(([, qty]) => qty > 0)
        .map(([itemId, qty]) => {
          const item = MENU.find((entry) => entry.id === itemId)!;
          return { item, qty };
        }),
    [cart],
  );
  const cartCount = cartEntries.reduce((sum, entry) => sum + entry.qty, 0);
  const subtotal = Math.round(cartEntries.reduce((sum, entry) => sum + entry.item.price * entry.qty, 0) * 100) / 100;
  const total = Math.round((subtotal + (cartCount > 0 ? DELIVERY_FEE : 0)) * 100) / 100;
  const missing = Math.max(0, Math.round((MIN_ORDER - subtotal) * 100) / 100);

  function changeQty(itemId: string, delta: number) {
    setCart((prev) => {
      const nextQty = Math.max(0, Math.min(20, (prev[itemId] ?? 0) + delta));
      const next = { ...prev };
      if (nextQty === 0) delete next[itemId];
      else next[itemId] = nextQty;
      return next;
    });
    setErrors((prev) => ({ ...prev, cart: undefined }));
  }

  function chooseSlot(label: string, isFull: boolean) {
    if (isFull) {
      setSlotNotice(`La fascia ${label} del sabato sera è satura. Scegli un altro orario o ordina in anticipo.`);
      return;
    }
    setSlotNotice(null);
    setSlotLabel(label);
    setErrors((prev) => ({ ...prev, slot: undefined }));
  }

  function togglePeakMode(next: boolean) {
    setPeakMode(next);
    setSlotNotice(null);
    if (next && slotLabel) {
      const current = SLOTS.find((slot) => slot.label === slotLabel);
      if (current && current.saturday === "full") {
        setSlotLabel(null);
        setSlotNotice("Quella fascia è satura il sabato sera: l'abbiamo tolta dal carrello.");
      }
    }
  }

  function clearForm() {
    setName("");
    setPhone("");
    setAddress("");
    setNote("");
    setErrors({});
    setSubmitError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: FormErrors = {};
    if (name.trim().length < 2) nextErrors.name = "Scrivi il tuo nome.";
    if (phone.replace(/[^0-9]/g, "").length < 8) nextErrors.phone = "Scrivi un numero di telefono valido.";
    if (address.trim().length < 5) nextErrors.address = "Scrivi via e numero civico.";
    if (!slotLabel) nextErrors.slot = "Scegli una fascia orario per la consegna.";
    if (cartCount === 0) nextErrors.cart = "Il carrello è vuoto: aggiungi almeno una pizza.";
    else if (subtotal < MIN_ORDER) {
      nextErrors.cart = `Mancano ${formatEuro(missing)} per raggiungere l'ordine minimo di ${formatEuro(MIN_ORDER)}.`;
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setSubmitError("Controlla i campi evidenziati e riprova.");
      return;
    }

    setSubmitError(null);
    setSubmitting(true);
    try {
      const order = await onCreateOrder({
        customerName: name.trim(),
        phone: phone.trim(),
        address: address.trim(),
        slot: slotLabel ?? "",
        scheduledDate: peakMode ? nextSaturdayKey() : undefined,
        note: note.trim() || undefined,
        items: cartEntries.map((entry) => ({ itemId: entry.item.id, qty: entry.qty })),
      });
      // La risposta pubblica non contiene i dati personali (R1): per il riepilogo e
      // l'anteprima WhatsApp uso i dati inseriti dall'utente nel form.
      const displayOrder: Order = {
        ...order,
        customerName: name.trim(),
        phone: phone.trim(),
        address: address.trim(),
        note: note.trim() || undefined,
      };
      setPlacedOrder(displayOrder);
      setLastOrder(displayOrder);
      setCart({});
      setSlotLabel(null);
      setSlotNotice(null);
      clearForm();
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Impossibile inviare l'ordine. Riprova.");
    } finally {
      setSubmitting(false);
    }
  }

  const whatsappMessage = placedOrder ? buildNewOrderWhatsApp(placedOrder, pizzeriaName) : "";

  return (
    <div className="pn-order">
      <section className="pn-order-intro">
        <div>
          <p className="pn-eyebrow"><span aria-hidden="true">🍅</span> Ordina diretto · senza commissioni</p>
          <h2 className="pn-display">
            La pizza del forno, <em>dritta a casa tua.</em>
          </h2>
          <p className="pn-lead">
            Scegli le pizze, la fascia orario e invia la comanda al banco. Minimo{" "}
            {formatEuro(MIN_ORDER)}, consegna {formatEuro(DELIVERY_FEE)} a domicilio.
          </p>
        </div>
        <div className="pn-promise" aria-label="Vantaggi dell'ordine diretto">
          <span>🔥 Forno a legna</span>
          <span>🛵 Rider della casa</span>
          <span>💬 Conferma su WhatsApp</span>
        </div>
      </section>

      {lastOrder && !placedOrder ? (
        <div className="pn-last-order" role="status">
          <span>
            <strong>Ultimo ordine inviato: {lastOrder.code}</strong> · {lastOrder.customerName} ·{" "}
            {formatEuro(lastOrder.total)}
          </span>
          <button type="button" className="pn-btn pn-btn-small pn-btn-soft" onClick={() => onGoTracking(lastOrder.id)}>
            Segui il tuo ordine 🛵
          </button>
        </div>
      ) : null}

      <div className="pn-order-layout">
        <div className="pn-menu-column">
          <div className="pn-cat-scroll" role="tablist" aria-label="Categorie del menu">
            {CATEGORIES.map((entry) => (
              <button
                key={entry.id}
                type="button"
                role="tab"
                aria-selected={activeCategory === entry.id}
                className={`pn-cat-chip ${activeCategory === entry.id ? "is-active" : ""}`}
                onClick={() => setActiveCategory(entry.id)}
              >
                <span aria-hidden="true">{entry.icon}</span> {brandDishName(entry.label, pizzeriaName)}
              </button>
            ))}
          </div>

          <div className="pn-cat-heading">
            <h3>
              <span aria-hidden="true">{category.icon}</span> {brandDishName(category.label, pizzeriaName)}
            </h3>
            <p>{category.note}</p>
          </div>

          <div className="pn-items">
            {visibleItems.map((item) => {
              const qty = cart[item.id] ?? 0;
              const dishName = brandDishName(item.name, pizzeriaName);
              return (
                <article key={item.id} className={`pn-item ${qty > 0 ? "has-qty" : ""}`}>
                  <div className="pn-item-info">
                    <h4>{dishName}</h4>
                    <p className="pn-item-price">{formatPrice(item)}</p>
                  </div>
                  {qty === 0 ? (
                    <button
                      type="button"
                      className="pn-add-btn"
                      onClick={() => changeQty(item.id, 1)}
                      aria-label={`Aggiungi ${dishName} al carrello`}
                    >
                      <span aria-hidden="true">+</span>
                    </button>
                  ) : (
                    <div className="pn-stepper" role="group" aria-label={`Quantità di ${dishName}`}>
                      <button
                        type="button"
                        className="pn-step-btn"
                        onClick={() => changeQty(item.id, -1)}
                        aria-label={`Togli una porzione di ${dishName}`}
                      >
                        −
                      </button>
                      <span className="pn-qty" aria-live="polite">{qty}</span>
                      <button
                        type="button"
                        className="pn-step-btn"
                        onClick={() => changeQty(item.id, 1)}
                        aria-label={`Aggiungi una porzione di ${dishName}`}
                      >
                        +
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
          <p className="pn-menu-fine">
            Listino reale di {pizzeriaName} · prezzi in euro · la disponibilità è confermata dal banco.
          </p>
        </div>

        <aside className="pn-cart-column" id="pn-cart" aria-label="Carrello e invio ordine">
          <form className="pn-cart-card" onSubmit={handleSubmit} noValidate>
            <div className="pn-cart-head">
              <h3><span aria-hidden="true">🧺</span> Il tuo ordine</h3>
              {cartCount > 0 ? (
                <button type="button" className="pn-link-btn" onClick={() => { setCart({}); setErrors((prev) => ({ ...prev, cart: undefined })); }}>
                  Svuota
                </button>
              ) : null}
            </div>

            {cartEntries.length === 0 ? (
              <div className="pn-cart-empty">
                <span aria-hidden="true">🍕</span>
                <p>Il carrello aspetta la sua prima pizza.</p>
                <small>Scegli dal menu: il minimo è {formatEuro(MIN_ORDER)}.</small>
              </div>
            ) : (
              <ul className="pn-cart-lines">
                {cartEntries.map(({ item, qty }) => (
                  <li key={item.id}>
                    <span className="pn-cart-qty">{qty}×</span>
                    <span className="pn-cart-name">{brandDishName(item.name, pizzeriaName)}</span>
                    <span className="pn-cart-amount">{formatEuro(item.price * qty)}</span>
                  </li>
                ))}
              </ul>
            )}

            <div className="pn-totals">
              <div><span>Subtotale</span><span>{formatEuro(subtotal)}</span></div>
              <div><span>Consegna a domicilio</span><span>{cartCount > 0 ? formatEuro(DELIVERY_FEE) : formatEuro(0)}</span></div>
              <div className="pn-total-row"><span>Totale</span><span>{formatEuro(total)}</span></div>
            </div>

            {cartCount > 0 && missing > 0 ? (
              <p className="pn-min-hint" role="status">
                Aggiungi ancora <strong>{formatEuro(missing)}</strong> per raggiungere il minimo di {formatEuro(MIN_ORDER)}.
                <span className="pn-min-track" aria-hidden="true">
                  <span style={{ width: `${Math.min(100, (subtotal / MIN_ORDER) * 100)}%` }} />
                </span>
              </p>
            ) : null}
            {errors.cart ? <p className="pn-field-error" role="alert">{errors.cart}</p> : null}

            <div className="pn-form-section">
              <div className="pn-section-row">
                <h4>Quando la vuoi?</h4>
                <div className="pn-mode-toggle" role="group" aria-label="Giorno di riferimento per le fasce orario">
                  <button type="button" className={peakMode ? "is-active" : ""} onClick={() => togglePeakMode(true)} aria-pressed={peakMode}>
                    Sabato sera
                  </button>
                  <button type="button" className={!peakMode ? "is-active" : ""} onClick={() => togglePeakMode(false)} aria-pressed={!peakMode}>
                    Oggi
                  </button>
                </div>
              </div>
              <p className="pn-slot-tip">
                {peakMode
                  ? "Sabato sera: il forno va a pieno ritmo. Le fasce sature sono bloccate."
                  : "Fasce di oggi: pranzo e cena, senza blocchi."}
              </p>
              <div className="pn-slots" role="group" aria-label="Fascia orario di consegna">
                {SLOTS.map((slot) => {
                  const level = peakMode ? slot.saturday : "open";
                  const isFull = level === "full";
                  const selected = slotLabel === slot.label;
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      className={`pn-slot ${selected ? "is-selected" : ""} ${isFull ? "is-full" : ""} ${level === "warning" ? "is-warning" : ""}`}
                      onClick={() => chooseSlot(slot.label, isFull)}
                      aria-pressed={selected}
                      aria-disabled={isFull}
                    >
                      <span className="pn-slot-time">{slot.label}</span>
                      <span className="pn-slot-tag">
                        {isFull ? "Satura" : level === "warning" ? "Quasi pieno" : slot.part === "pranzo" ? "Pranzo" : "Cena"}
                      </span>
                    </button>
                  );
                })}
              </div>
              {slotNotice ? <p className="pn-slot-notice" role="alert">⚠️ {slotNotice}</p> : null}
              {errors.slot ? <p className="pn-field-error" role="alert">{errors.slot}</p> : null}
            </div>

            <div className="pn-form-section pn-fields">
              <h4>Chi riceve la pizza?</h4>
              <label htmlFor="pn-name">Nome e cognome</label>
              <input
                id="pn-name"
                type="text"
                value={name}
                onChange={(event) => { setName(event.target.value); setErrors((prev) => ({ ...prev, name: undefined })); }}
                placeholder="Es. Anna Verdi"
                autoComplete="name"
                aria-invalid={Boolean(errors.name)}
              />
              {errors.name ? <p className="pn-field-error" role="alert">{errors.name}</p> : null}

              <label htmlFor="pn-phone">Telefono / WhatsApp</label>
              <input
                id="pn-phone"
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(event) => { setPhone(event.target.value); setErrors((prev) => ({ ...prev, phone: undefined })); }}
                placeholder="Es. 333 123 4567"
                autoComplete="tel"
                aria-invalid={Boolean(errors.phone)}
              />
              {errors.phone ? <p className="pn-field-error" role="alert">{errors.phone}</p> : null}

              <label htmlFor="pn-address">Indirizzo di consegna</label>
              <input
                id="pn-address"
                type="text"
                value={address}
                onChange={(event) => { setAddress(event.target.value); setErrors((prev) => ({ ...prev, address: undefined })); }}
                placeholder="Via, numero civico, città"
                autoComplete="street-address"
                aria-invalid={Boolean(errors.address)}
              />
              {errors.address ? <p className="pn-field-error" role="alert">{errors.address}</p> : null}

              <label htmlFor="pn-note">Note per il pizzaiolo <span>(facoltativo)</span></label>
              <textarea
                id="pn-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Citofono, piano, senza basilico..."
                rows={2}
                maxLength={180}
              />
            </div>

            {submitError ? <p className="pn-submit-error" role="alert">{submitError}</p> : null}

            <button type="submit" className="pn-btn pn-btn-primary pn-submit" disabled={submitting}>
              {submitting ? "Invio in corso..." : "Invia Ordine Diretto 🍕"}
            </button>
            <p className="pn-fine">
              Pagamento alla consegna. Il banco riceve la comanda nella lavagna live e conferma la fascia orario.
            </p>
          </form>
        </aside>
      </div>

      {cartCount > 0 ? (
        <div className="pn-mobile-bar">
          <div>
            <strong>{cartCount} {cartCount === 1 ? "articolo" : "articoli"}</strong>
            <span>{formatEuro(total)} · consegna inclusa</span>
          </div>
          <a href="#pn-cart" className="pn-btn pn-btn-primary pn-btn-small">Vai all&apos;ordine ↑</a>
        </div>
      ) : null}

      <WhatsAppModal
        open={Boolean(placedOrder)}
        title={
          placedOrder
            ? placedOrder.status === "scheduled" && placedOrder.scheduledDate
              ? `Ordine ${placedOrder.code} prenotato per ${formatScheduledDate(placedOrder.scheduledDate)}!`
              : `Ordine ${placedOrder.code} inviato al banco!`
            : ""
        }
        subtitle={
          placedOrder?.status === "scheduled"
            ? "Prenotazione salvata: il banco la trova in Lavagna Live → Prenotati Prossimi Giorni. Il messaggio WhatsApp è pronto."
            : "Il messaggio è pronto: aprilo su WhatsApp per inviarlo alla pizzeria. Il banco lo vede già nella lavagna live."
        }
        message={whatsappMessage}
        confetti
        badge="Ordine diretto inviato · anteprima WhatsApp"
        onClose={() => setPlacedOrder(null)}
        actions={[
          {
            label: "Apri WhatsApp",
            href: waLink(whatsappPhone, whatsappMessage),
            variant: "primary",
          },
          {
            label: "Segui il tuo ordine 🛵",
            onClick: () => {
              if (placedOrder) onGoTracking(placedOrder.id);
              setPlacedOrder(null);
            },
            variant: "ghost",
          },
        ]}
      />
    </div>
  );
}
