"use client";

import { useEffect, useState } from "react";

export type ModalAction = {
  label: string;
  href?: string;
  onClick?: () => void;
  variant?: "primary" | "ghost";
};

type Props = {
  open: boolean;
  title: string;
  subtitle?: string;
  message: string;
  actions: ModalAction[];
  onClose: () => void;
  confetti?: boolean;
  badge?: string;
};

const CONFETTI_COLORS = ["#C62D19", "#2F6B4F", "#F2B544", "#FFF6E8", "#7B2D4E", "#F08A5D"];

export default function WhatsAppModal({
  open,
  title,
  subtitle,
  message,
  actions,
  onClose,
  confetti = false,
  badge = "Anteprima WhatsApp · demo",
}: Props) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) {
      setCopied(false);
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="pn-modal-backdrop" role="presentation" onClick={onClose}>
      {confetti ? (
        <div className="pn-confetti" aria-hidden="true">
          {Array.from({ length: 28 }).map((_, index) => (
            <span
              key={index}
              style={{
                left: `${(index * 37) % 100}%`,
                animationDelay: `${(index % 8) * 0.09}s`,
                background: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
                transform: `rotate(${(index * 53) % 360}deg)`,
              }}
            />
          ))}
        </div>
      ) : null}
      <div
        className="pn-modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" className="pn-modal-close" onClick={onClose} aria-label="Chiudi anteprima">
          ✕
        </button>
        <p className="pn-modal-badge">
          <span className="pn-wa-dot" aria-hidden="true" /> {badge}
        </p>
        <h2 className="pn-modal-title">{title}</h2>
        {subtitle ? <p className="pn-modal-subtitle">{subtitle}</p> : null}

        <div className="pn-wa-chat" aria-label="Testo del messaggio WhatsApp">
          <div className="pn-wa-head">
            <span className="pn-wa-avatar" aria-hidden="true">🍕</span>
            <div>
              <strong>Messaggio pronto</strong>
              <small>Puoi modificarlo prima di inviarlo</small>
            </div>
          </div>
          <pre className="pn-wa-bubble">{message}</pre>
        </div>

        <div className="pn-modal-actions">
          {actions.map((action) =>
            action.href ? (
              <a
                key={action.label}
                className={`pn-btn ${action.variant === "ghost" ? "pn-btn-ghost" : "pn-btn-primary"}`}
                href={action.href}
                target="_blank"
                rel="noreferrer"
                onClick={action.onClick}
              >
                {action.label}
              </a>
            ) : (
              <button
                key={action.label}
                type="button"
                className={`pn-btn ${action.variant === "ghost" ? "pn-btn-ghost" : "pn-btn-primary"}`}
                onClick={action.onClick}
              >
                {action.label}
              </button>
            ),
          )}
          <button type="button" className="pn-btn pn-btn-soft" onClick={copyMessage}>
            {copied ? "✓ Testo copiato!" : "Copia testo"}
          </button>
        </div>
        <p className="pn-modal-fine">
          Prototipo dimostrativo: nessun messaggio viene inviato automaticamente.
        </p>
      </div>
    </div>
  );
}
