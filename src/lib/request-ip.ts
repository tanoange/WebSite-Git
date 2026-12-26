// Risoluzione dell'IP client per le chiavi di rate limit: header proxy attendibile, poi fallback.
export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 80);
  }
  const real = request.headers.get("x-real-ip");
  return real ? real.slice(0, 80) : "local";
}
