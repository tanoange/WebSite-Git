import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Autenticazione server-side: token firmati (HMAC-SHA256), con scadenza, identità e revoca.
// Nessun token statico: ogni sessione ha un jti revocabile e una scadenza breve.

export const OPERATOR_ROLE = "operator";
export const OPERATOR_TTL_SECONDS = 30 * 60;
// Tolleranza massima per un `iat` nel futuro (differenza di orologio tra emittente e verificatore).
const CLOCK_SKEW_SECONDS = 300;

export type OperatorSessionPayload = {
  sub: string;
  role: string;
  jti: string;
  iat: number;
  exp: number;
};

function b64url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function fromB64url(input: string): Buffer {
  return Buffer.from(input.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

// Chiave dedicata alle sessioni operatore: nessun fallback su segreti admin o credenziali Redis.
export function operatorSecret(): string | null {
  const secret = process.env.OPERATOR_SESSION_SECRET;
  return secret && secret.length > 0 ? secret : null;
}

function hmac(data: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(data).digest();
}

export function issueOperatorSession(
  sub: string,
  secret: string,
  now = Date.now(),
  ttlSeconds = OPERATOR_TTL_SECONDS,
): { token: string; payload: OperatorSessionPayload } {
  const iat = Math.floor(now / 1000);
  const payload: OperatorSessionPayload = {
    sub,
    role: OPERATOR_ROLE,
    jti: randomBytes(12).toString("hex"),
    iat,
    exp: iat + ttlSeconds,
  };
  const body = b64url(JSON.stringify(payload));
  const signature = b64url(hmac(body, secret));
  return { token: `${body}.${signature}`, payload };
}

export type VerifiedOperator =
  | { ok: true; payload: OperatorSessionPayload }
  | { ok: false; code: 401 | 403; error: string };

export function verifyOperatorToken(
  token: string | null,
  secret: string | null,
  now = Date.now(),
): VerifiedOperator {
  if (!token) return { ok: false, code: 401, error: "Autenticazione operatore richiesta." };
  if (!secret) return { ok: false, code: 403, error: "Autenticazione operatore non configurata." };
  const parts = token.split(".");
  if (parts.length !== 2) return { ok: false, code: 403, error: "Credenziale non valida." };
  const [body, signature] = parts;
  if (!body || !signature) return { ok: false, code: 403, error: "Credenziale non valida." };
  const expected = hmac(body, secret);
  const provided = fromB64url(signature);
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return { ok: false, code: 403, error: "Credenziale non valida." };
  }
  let payload: OperatorSessionPayload;
  try {
    payload = JSON.parse(fromB64url(body).toString("utf8")) as OperatorSessionPayload;
  } catch {
    return { ok: false, code: 403, error: "Credenziale non valida." };
  }
  if (
    !payload ||
    typeof payload.sub !== "string" ||
    !payload.sub ||
    payload.role !== OPERATOR_ROLE ||
    typeof payload.jti !== "string" ||
    typeof payload.exp !== "number" ||
    typeof payload.iat !== "number" ||
    !Number.isFinite(payload.iat) ||
    payload.iat * 1000 > now + CLOCK_SKEW_SECONDS * 1000
  ) {
    return { ok: false, code: 403, error: "Credenziale non valida." };
  }
  if (payload.exp * 1000 <= now) {
    return { ok: false, code: 401, error: "Credenziale scaduta." };
  }
  return { ok: true, payload };
}

export function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

export function constantTimeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  if (left.length !== right.length) {
    // Confronto fittizio per non esporre la differenza di lunghezza.
    timingSafeEqual(left, left);
    return false;
  }
  return timingSafeEqual(left, right);
}
