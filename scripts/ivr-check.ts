// npm run ivr:check — is everything ready for a real phone call on stage?
// Checks .env, the Twilio account (trial or paid, verified numbers), the caller number, and that
// Twilio can reach this server through PUBLIC_BASE_URL. Places no calls and changes nothing.
import '../server/env';

const ok = (m: string) => console.log(`  \x1b[32m✔\x1b[0m ${m}`);
const warn = (m: string) => console.log(`  \x1b[33m!\x1b[0m ${m}`);
const bad = (m: string) => {
  console.log(`  \x1b[31m✘\x1b[0m ${m}`);
  failures++;
};
let failures = 0;

const SID = (process.env.TWILIO_ACCOUNT_SID || '').trim();
const TOKEN = (process.env.TWILIO_AUTH_TOKEN || '').trim();
const FROM = (process.env.TWILIO_PHONE_NUMBER || '').trim();
const BASE = (process.env.PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '');
const mask = (n: string) => n.slice(0, 3) + '•'.repeat(Math.max(0, n.length - 5)) + n.slice(-2);

async function twilio<T>(path: string): Promise<{ status: number; body: T | null }> {
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(SID)}${path}`, {
    headers: { authorization: `Basic ${Buffer.from(`${SID}:${TOKEN}`).toString('base64')}` },
  });
  return { status: res.status, body: res.ok ? ((await res.json()) as T) : null };
}

async function main() {
  console.log('\nSamjhaKya: phone-call readiness\n');

  console.log('1. Settings');
  if (!SID || !TOKEN || !FROM) {
    bad('TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_PHONE_NUMBER must be set in .env');
    console.log('\n   Get them at https://console.twilio.com (Account info + a voice-capable number).\n');
    process.exit(1);
  }
  ok(`Twilio account ${SID.slice(0, 6)}…, calling from ${FROM}`);
  if (!/^\+\d{8,15}$/.test(FROM)) bad('TWILIO_PHONE_NUMBER must be E.164, e.g. +14155550123');
  if (!BASE) bad('PUBLIC_BASE_URL is empty: Twilio needs a public HTTPS URL (run `ngrok http 3000` and paste the https URL)');
  else if (!BASE.startsWith('https://')) bad(`PUBLIC_BASE_URL should be https:// (got ${BASE})`);
  else ok(`Public URL ${BASE}`);
  if (process.env.TWILIO_VALIDATE_SIGNATURE !== 'true') warn('TWILIO_VALIDATE_SIGNATURE is off: set it to true so only Twilio can drive the call webhooks');
  else ok('Webhook signatures are verified');

  console.log('\n2. Twilio account');
  const acct = await twilio<{ status: string; type: string; friendly_name: string }>('.json');
  if (acct.status === 401) bad('Twilio rejected the SID / auth token (HTTP 401)');
  else if (!acct.body) bad(`Could not read the account (HTTP ${acct.status})`);
  else {
    if (acct.body.status !== 'active') bad(`Account status is "${acct.body.status}"`);
    else ok(`Account is active (${acct.body.type})`);
    if (acct.body.type === 'Trial') {
      warn('TRIAL account: every call starts with a "trial account" message, and it can only call VERIFIED numbers.');
      warn('For a judge\'s phone on stage, upgrade the account (add a small balance) tonight.');
      const ids = await twilio<{ outgoing_caller_ids: { phone_number: string }[] }>('/OutgoingCallerIds.json?PageSize=50');
      const list = ids.body?.outgoing_caller_ids.map((c) => mask(c.phone_number)) ?? [];
      if (list.length) ok(`Verified numbers you can call: ${list.join(', ')}`);
      else warn('No verified numbers yet: add one under Phone Numbers → Verified Caller IDs');
    }
  }

  const nums = await twilio<{ incoming_phone_numbers: { phone_number: string; capabilities: { voice: boolean } }[] }>(
    `/IncomingPhoneNumbers.json?PhoneNumber=${encodeURIComponent(FROM)}`,
  );
  const mine = nums.body?.incoming_phone_numbers.find((n) => n.phone_number === FROM);
  if (!mine) bad(`${FROM} is not a number on this account`);
  else if (!mine.capabilities.voice) bad(`${FROM} cannot make voice calls`);
  else ok(`${FROM} belongs to this account and can make voice calls`);
  warn('Calling India? Make sure India is ticked under Voice → Settings → Geo permissions (the API can\'t check this).');

  console.log('\n3. Can Twilio reach this server?');
  if (BASE) {
    try {
      const res = await fetch(`${BASE}/api/health`, { headers: { 'ngrok-skip-browser-warning': '1' }, signal: AbortSignal.timeout(8000) });
      const h = (await res.json().catch(() => null)) as { ok?: boolean; ivrEnabled?: boolean; speechProvider?: string } | null;
      if (!res.ok || !h?.ok) bad(`${BASE}/api/health answered HTTP ${res.status}: is the server running and the tunnel up?`);
      else if (!h.ivrEnabled) bad('The server behind the tunnel has phone calls OFF: restart it after editing .env');
      else ok(`Server is reachable and phone calls are on (voice: ${h.speechProvider === 'webspeech' ? 'Twilio Google voices' : h.speechProvider})`);
    } catch (e) {
      bad(`Could not reach ${BASE}/api/health (${(e as Error).message}). Start the server and the tunnel.`);
    }
  }

  console.log(failures ? `\n\x1b[31m${failures} problem${failures === 1 ? '' : 's'} to fix.\x1b[0m\n` : '\n\x1b[32mReady. Open a patient → "Call a phone".\x1b[0m\n');
  process.exit(failures ? 1 : 0);
}

void main();
