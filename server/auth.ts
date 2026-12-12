// Nurse authentication: the PIN is exchanged for a short-lived HMAC-signed bearer token.
// Family screens never need it; every nurse-only (write / PHI-changing) route does.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export const DEFAULT_PIN = '1234';
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // one nursing shift
const MAX_FAILURES = 8;
const FAILURE_WINDOW_MS = 5 * 60 * 1000;

export class NurseAuth {
  private secret: Buffer;
  private failures = new Map<string, { count: number; first: number }>();

  constructor(
    private pin: string = process.env.NURSE_PIN || DEFAULT_PIN,
    secret: string | undefined = process.env.SESSION_SECRET,
  ) {
    // Without SESSION_SECRET tokens are signed with a per-process key: they stop working after a restart.
    this.secret = secret ? Buffer.from(secret) : randomBytes(32);
  }

  get usingDefaultPin() {
    return this.pin === DEFAULT_PIN;
  }

  private sign(payload: string) {
    return createHmac('sha256', this.secret).update(payload).digest('base64url');
  }

  issue(now = Date.now()): string {
    const payload = `n.${now + TOKEN_TTL_MS}`;
    return `${payload}.${this.sign(payload)}`;
  }

  verify(token: string, now = Date.now()): boolean {
    const parts = token.split('.');
    if (parts.length !== 3 || parts[0] !== 'n') return false;
    const exp = Number(parts[1]);
    if (!Number.isFinite(exp) || exp < now) return false;
    const expected = Buffer.from(this.sign(`${parts[0]}.${parts[1]}`));
    const given = Buffer.from(parts[2]);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  /** Too many wrong PINs from one address in a short window → locked out for the rest of it. */
  isLockedOut(ip: string, now = Date.now()) {
    const f = this.failures.get(ip);
    if (!f) return false;
    if (now - f.first > FAILURE_WINDOW_MS) {
      this.failures.delete(ip);
      return false;
    }
    return f.count >= MAX_FAILURES;
  }

  checkPin(pin: string, ip: string, now = Date.now()): boolean {
    const a = Buffer.from(pin);
    const b = Buffer.from(this.pin);
    const ok = a.length === b.length && timingSafeEqual(a, b);
    if (ok) {
      this.failures.delete(ip);
      return true;
    }
    const f = this.failures.get(ip);
    if (!f || now - f.first > FAILURE_WINDOW_MS) this.failures.set(ip, { count: 1, first: now });
    else f.count++;
    return false;
  }

  /** Is this request from a signed-in nurse? `allowQuery` is only for EventSource, which cannot send headers. */
  isNurse(req: Request, opts: { allowQuery?: boolean } = {}): boolean {
    const header = String(req.get('authorization') ?? '');
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : opts.allowQuery ? String(req.query.token ?? '') : '';
    return !!token && this.verify(token);
  }

  /** Express middleware for nurse-only routes. */
  require = (req: Request, res: Response, next: NextFunction) => {
    const header = String(req.get('authorization') ?? '');
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (token && this.verify(token)) return next();
    res.status(401).json({ error: 'nurse sign-in required' });
  };
}
