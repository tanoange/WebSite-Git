import type { NextRequest } from "next/server";
import { bearerToken, constantTimeEqual } from "@/lib/auth";
import { createDemoOrders, toPublicOrders } from "@/lib/orders";
import { kvIncrWindow, updateOrders } from "@/lib/store";

const DEMO_RESET_RATE_LIMIT = 10;
const DEMO_RESET_WINDOW_SECONDS = 60;

function isProductionEnv(): boolean {
  if (process.env.VERCEL_ENV === "production") return true;
  if (!process.env.VERCEL && process.env.NODE_ENV === "production") return true;
  return false;
}

function isPreviewEnv(): boolean {
  if (process.env.VERCEL_ENV === "preview") return true;
  if (process.env.VERCEL && process.env.VERCEL_ENV !== "production") return true;
  return false;
}

function demoResetAllowed(): boolean {
  if (process.env.DISABLE_DEMO_RESET === "1") return false;
  if (isProductionEnv()) return false;
  if (isPreviewEnv() && !process.env.DEMO_RESET_TOKEN) return false;
  return true;
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 80);
  }
  return "local";
}

function jsonError(message: string, status: number): Response {
  return Response.json({ ok: false, error: message }, { status });
}

// Protezione aggiuntiva al rate limit:
// - se DEMO_RESET_TOKEN è configurato, serve la credenziale server-side (header x-demo-reset-token o Bearer);
// - se non è configurato: Production/Preview → disabilitato (fail-closed); locale/dev → richiede Origin valido della stessa origine.
// Il controllo Origin è una protezione aggiuntiva, mai un sostituto dell'autenticazione.
function extraProtection(request: Request): Response | null {
  const expectedToken = process.env.DEMO_RESET_TOKEN;
  if (expectedToken) {
    const provided = request.headers.get("x-demo-reset-token")?.trim() || bearerToken(request) || "";
    if (!provided) return jsonError("Autenticazione richiesta per il reset demo.", 401);
    if (!constantTimeEqual(provided, expectedToken)) return jsonError("Credenziale reset demo non valida.", 403);
    // In Preview/Production verifico anche l'Origin attendibile (protezione aggiuntiva).
    if (isPreviewEnv() || isProductionEnv() || process.env.VERCEL) {
      const origin = request.headers.get("origin");
      if (!origin) return jsonError("Origine della richiesta non consentita.", 403);
      try {
        const originHost = new URL(origin).host;
        const requestHost = new URL(request.url).host;
        if (originHost !== requestHost) return jsonError("Origine della richiesta non consentita.", 403);
      } catch {
        return jsonError("Origine della richiesta non valida.", 403);
      }
    }
    return null;
  }
  // Nessun token configurato: fail-closed in Preview/Production.
  if (isPreviewEnv() || isProductionEnv() || process.env.VERCEL) {
    return jsonError("Reset demo non configurato su questo ambiente.", 403);
  }
  // Ambiente locale/dev: se Origin è presente viene validato (stessa origine);
  // se assente la richiesta è consentita (pulsante demo same-origin, nessun token).
  const origin = request.headers.get("origin");
  if (!origin) return null;
  try {
    const originHost = new URL(origin).host;
    const requestHost = new URL(request.url).host;
    if (originHost !== requestHost) return jsonError("Origine della richiesta non consentita.", 403);
  } catch {
    return jsonError("Origine della richiesta non valida.", 403);
  }
  return null;
}

// Endpoint demo separato per il pulsante "Reset Demo": attivo solo in sviluppo e Preview, con rate limit.
export async function POST(request: NextRequest) {
  if (!demoResetAllowed()) {
    return jsonError("Reset demo non disponibile in questo ambiente.", 403);
  }
  const blocked = extraProtection(request);
  if (blocked) return blocked;
  try {
    const hits = await kvIncrWindow(`rl:demo-reset:${clientIp(request)}`, DEMO_RESET_WINDOW_SECONDS);
    if (hits > DEMO_RESET_RATE_LIMIT) {
      return jsonError("Troppi reset. Riprova tra un minuto.", 429);
    }
    const demo = createDemoOrders();
    const outcome = await updateOrders<never>(() => ({ next: demo }));
    if (!outcome.ok) return jsonError("Lavagna occupata da un'altra modifica. Riprova.", 409);
    // R1: anche il reset demo restituisce solo la proiezione pubblica (allowlist, nessun dato personale).
    return Response.json({
      ok: true,
      orders: toPublicOrders([...outcome.orders].sort((a, b) => b.createdAt - a.createdAt)),
    });
  } catch {
    return jsonError("Impossibile resettare la demo.", 500);
  }
}