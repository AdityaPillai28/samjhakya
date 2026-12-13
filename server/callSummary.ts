// The SMS the family gets when a phone call ends: what they understood, the one or two things to
// remember (the plan's own simple_text, word for word), and when to call 108.
import type { Instruction, Lang, Verdict } from '../src/shared/types';

const TWILIO_SID = (process.env.TWILIO_ACCOUNT_SID || '').trim();
const TWILIO_TOKEN = (process.env.TWILIO_AUTH_TOKEN || '').trim();
/** sms (default) or whatsapp. Trial accounts can only send Twilio's own SMS templates, but the free
 *  WhatsApp Sandbox takes any text once the phone has joined it. */
const CHANNEL = process.env.TWILIO_SUMMARY_CHANNEL === 'whatsapp' ? 'whatsapp' : 'sms';
const SMS_FROM =
  CHANNEL === 'whatsapp'
    ? (process.env.TWILIO_WHATSAPP_FROM || '+14155238886').trim() // Twilio's WhatsApp Sandbox number
    : (process.env.TWILIO_SMS_FROM || process.env.TWILIO_PHONE_NUMBER || '').trim();
export const summaryChannel = CHANNEL;

export const smsSummaryEnabled = !!TWILIO_SID && !!TWILIO_TOKEN && !!SMS_FROM && process.env.TWILIO_SMS_SUMMARY === 'true';

const T: Record<string, Record<Lang, string>> = {
  header: {
    hi: 'SamjhaKya: {name} ke liye aaj ki call ka saar.',
    en: 'SamjhaKya: summary of today\'s call about {name}.',
    kn: 'SamjhaKya: {name} ಅವರ ಇಂದಿನ ಕರೆಯ ಸಾರಾಂಶ.',
  },
  allClear: {
    hi: 'Aapne sabhi {n} baatein sahi samjhin. Bahut accha!',
    en: 'You understood all {n} points. Well done!',
    kn: 'ನೀವು ಎಲ್ಲಾ {n} ವಿಷಯಗಳನ್ನು ಸರಿಯಾಗಿ ಅರ್ಥಮಾಡಿಕೊಂಡಿದ್ದೀರಿ.',
  },
  some: {
    hi: '{n} mein se {u} baatein sahi. Yeh yaad rakhiye:',
    en: '{u} of {n} points right. Please remember:',
    kn: '{n} ರಲ್ಲಿ {u} ಸರಿ. ಇದನ್ನು ನೆನಪಿಡಿ:',
  },
  danger: {
    hi: 'Seene mein dard, saans phoolna ya behoshi ho to turant 108 par call karein.',
    en: 'Chest pain, breathlessness or fainting: call 108 at once.',
    kn: 'ಎದೆ ನೋವು, ಉಸಿರಾಟದ ತೊಂದರೆ ಅಥವಾ ಮೂರ್ಛೆ ಬಂದರೆ ತಕ್ಷಣ 108 ಗೆ ಕರೆ ಮಾಡಿ.',
  },
  redFlag: {
    hi: 'SamjhaKya: Abhi turant 108 par call karein. Hospital ko khabar kar di gayi hai.',
    en: 'SamjhaKya: Call 108 right now. The hospital has been told.',
    kn: 'SamjhaKya: ಈಗಲೇ 108 ಗೆ ಕರೆ ಮಾಡಿ. ಆಸ್ಪತ್ರೆಗೆ ತಿಳಿಸಲಾಗಿದೆ.',
  },
};

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));

/** At most two things to remember, so the message stays short enough to be read. */
export function buildCallSummary(input: {
  lang: Lang;
  patientName: string;
  redFlag: boolean;
  results: { item: Instruction; verdict: Verdict }[];
}): string | null {
  const { lang } = input;
  if (input.redFlag) return T.redFlag[lang];
  if (!input.results.length) return null;
  const n = input.results.length;
  const missed = input.results.filter((r) => r.verdict !== 'understood');
  const lines = [fill(T.header[lang], { name: input.patientName })];
  if (!missed.length) lines.push(fill(T.allClear[lang], { n }));
  else {
    lines.push(fill(T.some[lang], { u: n - missed.length, n }));
    for (const r of missed.slice(0, 2)) lines.push(`- ${r.item.simple_text[lang]}`);
  }
  lines.push(T.danger[lang]);
  return lines.join('\n');
}

/** Sends one SMS through Twilio. Returns null when sent, otherwise a reason in plain words. */
export async function sendTwilioSms(to: string, body: string): Promise<string | null> {
  const auth = Buffer.from(`${TWILIO_SID}:${TWILIO_TOKEN}`).toString('base64');
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(TWILIO_SID)}/Messages.json`, {
      method: 'POST',
      headers: { authorization: `Basic ${auth}`, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(
        CHANNEL === 'whatsapp' ? { From: `whatsapp:${SMS_FROM}`, To: `whatsapp:${to}`, Body: body } : { From: SMS_FROM, To: to, Body: body },
      ).toString(),
    });
    if (res.ok) return null;
    const text = await res.text().catch(() => '');
    let reason = '';
    try {
      const j = JSON.parse(text);
      reason = j.message ? ` ${j.code ?? ''}: ${j.message}` : '';
    } catch {}
    return `Twilio HTTP ${res.status}${reason}${smsHint(text)}`;
  } catch (e) {
    return (e as Error).message;
  }
}

function smsHint(body: string): string {
  if (/572006|predefined SMS templates/i.test(body))
    return ' (trial account: set TWILIO_SUMMARY_CHANNEL=whatsapp and join the WhatsApp Sandbox, or upgrade)';
  if (/63015|63016|sandbox/i.test(body)) return ' (this phone has not joined the WhatsApp Sandbox yet: send the join code first)';
  if (/21408|permission to send/i.test(body)) return ': turn on India under Messaging → Settings → Geo permissions';
  if (/21608|unverified/i.test(body)) return ': trial accounts can only text verified numbers';
  if (/21606|not a valid.*message-capable|21212/i.test(body)) return ': the Twilio number cannot send SMS (set TWILIO_SMS_FROM)';
  return '';
}
