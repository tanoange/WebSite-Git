import type { NextRequest } from "next/server";
import {
  bearerToken,
  constantTimeEqual,
  issueOperatorSession,
  operatorSecret,
  verifyOperatorToken,
} from "@/lib/auth";
import { kvGet, kvIncrWindow, kvSetEx } from "@/lib/store";

const LOGIN_RATE_LIMIT = 10;
const LOGIN_WINDOW_SECONDS = 60;

function jsonError(message: string, status: number): Response {
  return Response.json({ ok: false, error: message }, { status });
}

// Login operatore: PIN verificato lato server; restituisce un token firmato con scadenza e jti revocabile.
export async function POST(request: NextRequest) {
  const secret = operatorSecret();
  const pin = process.env.OPERATOR_PIN;
  if (!secret || !pin) return jsonError("Autenticazione operatore non configurata.", 503);

  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const hits = await kvIncrWindow(
    `rl:operator-login:${forwarded || "local"}`,
    LOGIN_WINDOW_SECONDS,
  );
  if (hits > LOGIN_RATE_LIMIT) return jsonError("Troppi tentativi. Riprova tra un minuto.", 429);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Richiesta non valida.", 400);
  }
  const candidate = typeof (body as { pin?: unknown })?.pin === "string" ? (body as { pin: string }).pin : "";
  if (!candidate || !constantTimeEqual(candidate.slice(0, 120), pin)) {
    return jsonError("Credenziale operatore non valida.", 401);
  }
  const operatorId = (process.env.OPERATOR_ID || "operatore-banco").slice(0, 80);
  const { token, payload } = issueOperatorSession(operatorId, secret);
  return Response.json({ ok: true, token, operatorId: payload.sub, expiresAt: payload.exp * 1000 });
}

// Logout: revoca il token corrente (jti) fino alla scadenza naturale.
export async function DELETE(request: Request) {
  const secret = operatorSecret();
  const token = bearerToken(request);
  const verified = verifyOperatorToken(token, secret);
  if (!verified.ok) return jsonError(verified.error, verified.code);
  const remaining = Math.max(1, verified.payload.exp - Math.floor(Date.now() / 1000));
  await kvSetEx(`op:revoked:${verified.payload.jti}`, "1", remaining);
  const revoked = await kvGet(`op:revoked:${verified.payload.jti}`);
  return Response.json({ ok: true, revoked: Boolean(revoked) });
}
