// Nurse authentication: the PIN is exchanged for a short-lived HMAC-signed bearer token.
// Family screens never need it; every nurse-only (write / PHI-changing) route does.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export const DEFAULT_PIN = '1234';
export const DEFAULT_DOCTOR_PIN = '4321';
const FAMILY_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // one nursing shift
const MAX_FAILURES = 8;
const FAILURE_WINDOW_MS = 5 * 60 * 1000;

export class NurseAuth {
  private secret: Buffer;
  private failures = new Map<string, { count: number; first: number }>();

  constructor(
    private pin: string = process.env.NURSE_PIN || DEFAULT_PIN,
    secret: string | undefined = process.env.SESSION_SECRET,
    /** Without its own PIN, signing works only on a practice server (default nurse PIN). Otherwise it is off. */
    private doctorPin: string | undefined = process.env.DOCTOR_PIN || (pin === DEFAULT_PIN ? DEFAULT_DOCTOR_PIN : undefined),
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

  get canSign() {
    return !!this.doctorPin && this.doctorPin !== this.pin;
  }

  /** `who` keeps the doctor's wrong tries apart from the nurse's. */
  checkDoctorPin(pin: string, who: string): boolean {
    return this.canSign && this.compare(pin, this.doctorPin!, who);
  }

  checkPin(pin: string, ip: string, now = Date.now()): boolean {
    return this.compare(pin, this.pin, ip, now);
  }

  private compare(pin: string, expected: string, ip: string, now = Date.now()): boolean {
    const a = Buffer.from(pin);
    const b = Buffer.from(expected);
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

  /** The private link for one family: opens that patient's screens and nothing else. */
  issueFamily(patientId: string, now = Date.now()): string {
    const payload = `f.${Buffer.from(patientId).toString('base64url')}.${now + FAMILY_TTL_MS}`;
    return `${payload}.${this.sign(payload)}`;
  }

  /** Patient ids this browser holds a valid link for (a phone can hold a few, comma separated). */
  familyIds(req: Request): Set<string> {
    const out = new Set<string>();
    for (const t of String(req.get('x-family-link') ?? req.query.family ?? '').split(',').slice(0, 5)) {
      const [kind, id, exp, sig] = t.split('.');
      if (kind !== 'f' || !sig || !(Number(exp) > Date.now())) continue;
      const want = Buffer.from(this.sign(`f.${id}.${exp}`));
      const got = Buffer.from(sig);
      if (want.length === got.length && timingSafeEqual(want, got)) out.add(Buffer.from(id, 'base64url').toString());
    }
    return out;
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
