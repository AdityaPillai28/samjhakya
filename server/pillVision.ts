// "Show me the pill": reads the printed text on a medicine strip photo with a vision model
// (any OpenAI-compatible endpoint that accepts image_url content), and keeps the cropped
// photos as evidence for the nurse. The model only READS; src/shared/pillMatch.ts decides.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { aiEnabled, llm } from './aiGrader';
import type { StripReading } from '../src/shared/pillMatch';

export const VISION_MODEL = process.env.LLM_VISION_MODEL || 'meta-llama/llama-4-scout-17b-16e-instruct';
export const visionEnabled = aiEnabled;
const TIMEOUT_MS = 9000;
const RETENTION_DAYS = Math.max(1, Number(process.env.PILL_IMAGE_RETENTION_DAYS) || 30);

const PROMPT = `You read medicine packaging for a hospital pharmacist.
The photo shows (or should show) a medicine strip, blister pack or box held up to a phone camera, often in India.
Copy the printed text you can actually read. Do NOT guess a name you cannot read, and do NOT judge whether it is the right medicine.
Return ONLY JSON, no prose:
{"printed_text":"<all legible printed text, in reading order>","drug_names":["<generic or brand names printed on it>"],"strength":"<e.g. 75 mg, or empty>","is_medicine_pack":true|false}`;

export function parseVisionReply(raw: string): StripReading | null {
  const body = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '');
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const obj = JSON.parse(body.slice(start, end + 1));
    const names = Array.isArray(obj.drug_names) ? obj.drug_names.map((n: unknown) => String(n).slice(0, 80)).slice(0, 6) : [];
    const text = [String(obj.printed_text ?? ''), String(obj.strength ?? '')].join(' ').slice(0, 1000).trim();
    if (obj.is_medicine_pack === false && !names.length) return { text: '', drug_names: [] };
    return { text, drug_names: names };
  } catch {
    return null;
  }
}

/** null = the reader was unavailable (no key, timeout, HTTP error): the caller falls back to on-device OCR text. */
export async function readStrip(jpegDataUrl: string): Promise<StripReading | null> {
  if (!visionEnabled) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const started = Date.now();
  try {
    const res = await fetch(`${llm.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${llm.apiKey}` },
      body: JSON.stringify({
        model: VISION_MODEL,
        temperature: 0,
        max_tokens: 300,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: PROMPT },
              { type: 'image_url', image_url: { url: jpegDataUrl } },
            ],
          },
        ],
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      console.warn(`[pill] vision HTTP ${res.status} — falling back to on-device OCR`);
      return null;
    }
    const json: any = await res.json();
    const reading = parseVisionReply(String(json?.choices?.[0]?.message?.content ?? ''));
    console.log(`[pill] read in ${Date.now() - started}ms: ${reading ? JSON.stringify(reading.drug_names) : 'unparseable'}`);
    return reading;
  } catch (e) {
    const msg = (e as Error).name === 'AbortError' ? `timeout after ${TIMEOUT_MS}ms` : (e as Error).message;
    console.warn(`[pill] vision unavailable (${msg}) — falling back to on-device OCR`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ---------- evidence photos ----------

const REF_RE = /^[0-9a-f-]{36}$/;
export const isImageRef = (ref: string) => REF_RE.test(ref);

export function pillDir(dataDir: string) {
  return path.join(dataDir, 'pill');
}

/** Saves the (already cropped, client-downscaled) JPEG; returns its reference. */
export function savePillImage(dataDir: string, jpeg: Buffer): string | undefined {
  try {
    const dir = pillDir(dataDir);
    fs.mkdirSync(dir, { recursive: true });
    const ref = randomUUID();
    fs.writeFileSync(path.join(dir, `${ref}.jpg`), jpeg);
    return ref;
  } catch (e) {
    console.warn('[pill] could not save photo:', (e as Error).message);
    return undefined;
  }
}

export function pillImagePath(dataDir: string, ref: string): string | null {
  if (!isImageRef(ref)) return null;
  const p = path.join(pillDir(dataDir), `${ref}.jpg`);
  return fs.existsSync(p) ? p : null;
}

/** Deletes strip photos older than PILL_IMAGE_RETENTION_DAYS. */
export function prunePillImages(dataDir: string, now = Date.now()): number {
  const dir = pillDir(dataDir);
  if (!fs.existsSync(dir)) return 0;
  let n = 0;
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    try {
      if (now - fs.statSync(p).mtimeMs > RETENTION_DAYS * 86_400_000) {
        fs.unlinkSync(p);
        n++;
      }
    } catch {
      /* ignore */
    }
  }
  if (n) console.log(`[pill] removed ${n} strip photo(s) older than ${RETENTION_DAYS} days`);
  return n;
}

export const MAX_IMAGE_BYTES = 1_500_000;

/** Accepts only a base64 JPEG/PNG/WebP data URL under the size limit. */
export function decodeImageDataUrl(dataUrl: string): Buffer | null {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return null;
  const buf = Buffer.from(m[2], 'base64');
  return buf.length > 0 && buf.length <= MAX_IMAGE_BYTES ? buf : null;
}
