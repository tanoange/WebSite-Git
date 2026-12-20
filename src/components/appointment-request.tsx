"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { salon } from "@/lib/salon-content";

type Service = { name: string; description: string; price: string };

export default function AppointmentRequest({ services }: { services: Service[] }) {
  const [whatsAppUrl, setWhatsAppUrl] = useState("");
  const [formError, setFormError] = useState("");

  function prepareRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const service = services.find((item) => item.name === formData.get("service"));
    const dateValue = String(formData.get("date"));
    const timeValue = String(formData.get("time"));
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    const today = now.toISOString().slice(0, 10);
    if (dateValue < today) {
      setFormError("Scegli una data di oggi o successiva.");
      setWhatsAppUrl("");
      return;
    }
    if (!service || !dateValue || !timeValue) return;
    setFormError("");

    const [year, month, day] = dateValue.split("-");
    const date = `${day}/${month}/${year}`;
    const message = [
      "Ciao Deborah, vorrei chiedere un appuntamento.",
      `Servizio d’interesse: ${service.name} (prezzo indicativo da confermare).`,
      `Giorno preferito: ${date}.`,
      `Orario preferito: ${timeValue}.`,
      "Mi fai sapere se è disponibile?",
    ].join("\n");
    setWhatsAppUrl(`https://wa.me/${salon.whatsappNumber}?text=${encodeURIComponent(message)}`);
  }

  return (
    <div className="booking-form-wrap">
      <form className="booking-form" onSubmit={prepareRequest} onChange={() => { setWhatsAppUrl(""); setFormError(""); }}>
        <label htmlFor="service">Servizio d’interesse</label>
        <select id="service" name="service" defaultValue="" required>
          <option value="" disabled>Scegli un servizio</option>
          {services.map((service) => <option key={service.name} value={service.name}>{service.name} · {service.price} demo</option>)}
        </select>
        <div className="booking-fields">
          <div><label htmlFor="date">Giorno preferito</label><input id="date" name="date" type="date" required aria-describedby={formError ? "booking-date-error" : undefined} aria-invalid={Boolean(formError)} /></div>
          <div><label htmlFor="time">Orario preferito</label><input id="time" name="time" type="time" required /></div>
        </div>
        <button className="button form-button" type="submit">PREPARA LA RICHIESTA <span>↗</span></button>
      </form>
      {formError && <p className="form-error" id="booking-date-error" role="alert">{formError}</p>}
      {whatsAppUrl && <div className="booking-ready" aria-live="polite"><p>Messaggio pronto. Si aprirà WhatsApp: controlla il numero e premi <strong>Invia</strong>. L’appuntamento sarà confermato solo dopo la risposta del salone.</p><a className="whatsapp-button" href={whatsAppUrl} target="_blank" rel="noreferrer">CONTINUA SU WHATSAPP <span>↗</span></a></div>}
      <p className="booking-privacy">Non raccogliamo né salviamo i dati del cliente su questo sito. Servizio, data e ora vengono inseriti nel messaggio WhatsApp solo quando scegli di aprirlo.</p>
    </div>
  );
}
