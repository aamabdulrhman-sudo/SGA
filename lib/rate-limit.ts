import "server-only";
import type { NextRequest } from "next/server";

type Bucket = {
  count: number;
  resetAt: number;
};

const buckets = new Map<string, Bucket>();
let lastCleanup = Date.now();

function cleanup(now: number) {
  if (now - lastCleanup < 60_000 && buckets.size < 2000) return;
  lastCleanup = now;
  for (const [k, v] of buckets.entries()) {
    if (v.resetAt <= now) buckets.delete(k);
  }
}

export function getClientIp(req: NextRequest): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
};

/** Increment & check fixed-window rate limit for a key */
export function checkRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  cleanup(now);
  const current = buckets.get(key);
  if (!current || current.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: Math.max(0, limit - 1), retryAfterSec: Math.ceil(windowMs / 1000) };
  }
  current.count += 1;
  const retryAfterSec = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
  if (current.count > limit) {
    return { allowed: false, remaining: 0, retryAfterSec };
  }
  return { allowed: true, remaining: Math.max(0, limit - current.count), retryAfterSec };
}

/** Check without incrementing (useful to check lockout before checking credentials) */
export function peekRateLimit(key: string, limit: number): RateLimitResult {
  const now = Date.now();
  const current = buckets.get(key);
  if (!current || current.resetAt <= now) {
    return { allowed: true, remaining: limit, retryAfterSec: 0 };
  }
  const retryAfterSec = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
  if (current.count >= limit) {
    return { allowed: false, remaining: 0, retryAfterSec };
  }
  return { allowed: true, remaining: Math.max(0, limit - current.count), retryAfterSec };
}

/** Clear rate limit bucket (e.g., after a successful login or OTP verification) */
export function resetRateLimit(key: string) {
  buckets.delete(key);
}
