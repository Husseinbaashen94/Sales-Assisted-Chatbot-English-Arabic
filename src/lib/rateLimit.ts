/**
 * Fixed-window, in-memory rate limiter keyed by client IP. Good enough for a
 * single server; put a shared store (Redis etc.) behind this if you run
 * several instances.
 */
const WINDOW_MS = 60_000;
const hits = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(key: string, limit = Number(process.env.CHAT_RATE_LIMIT_PER_MIN ?? 20)): boolean {
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || entry.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + WINDOW_MS });
    if (hits.size > 10_000) {
      for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
    }
    return true;
  }
  entry.count++;
  return entry.count <= limit;
}
