# Stage runbook — the night before the finale (12 → 13 Dec)

Three things win the room: **a judge's phone rings in Hindi**, **real numbers from real families**, and **one unbroken voice-to-voice take**. The code for all three is in place; this is what the team does tonight.

| What | Where in the app |
|---|---|
| Call any phone (family, or a judge on stage), teach-back or follow-up | Patient chart → **Call a phone** |
| The call, live on the projector: what was asked, what they said, the grade | Patient chart and worklist (appears by itself) |
| Phone-call readiness check | `npm run ivr:check` |
| Real participants, blind labelling, results slide | Sidebar → **Field study** (`/field`) |
| Judges scan a QR code and try it on their own phone | Sidebar → **Jury mode** (`/jury`; phones open `/j`) |

---

## 1. Make a real phone call work (≈ 1 hour)

1. **Twilio account.** At console.twilio.com, **upgrade it** (add a small balance). Trial accounts can only call numbers you verified, and every call starts with a "trial account" message: fatal for "Sir, can I have your number?"
2. **A number to call from.** Buy any voice-capable number (a US number is fine and instant; Indian numbers need paperwork). The judge's phone will show a +1 number, so **say "it's an international number, please pick up" before it rings**.
3. **Allow India.** Voice → Settings → **Geo permissions** → tick India.
4. **A public HTTPS URL** for Twilio to reach your laptop. Easiest, with no account and no interstitial page:
   ```bash
   brew install cloudflared
   cloudflared tunnel --url http://localhost:3000     # prints https://<random>.trycloudflare.com
   ```
   (ngrok also works: `ngrok http 3000`. Its free plan shows a warning page to *browsers*, which matters for jury mode.)
   The URL changes every time the tunnel restarts: update `.env` and restart the server each time.
5. **`.env`** (copy `.env.example`). `npm run dev` / `npm start` now read it too, not just Docker:
   ```
   TWILIO_ACCOUNT_SID=AC…
   TWILIO_AUTH_TOKEN=…
   TWILIO_PHONE_NUMBER=+1…
   PUBLIC_BASE_URL=https://<random>.trycloudflare.com
   TWILIO_VALIDATE_SIGNATURE=true
   LLM_API_KEY=…          # optional: AI grader on top of the rule grader
   SARVAM_API_KEY=…       # optional: Bulbul voice on the call instead of Google Wavenet
   ```
6. `npm run build && npm start`, then **`npm run ivr:check`**. Fix everything red.
7. **Call your own phone.** Open Ramesh Kumar → **Call a phone** → your number → *Teach-back* → tick consent → **Call now**. Answer *"jab tak chest pain hai"*, hear the re-explanation, watch the chart's live call card and the alert. Then do a *Follow-up* call and say *"papa ki saans phool rahi hai"* → "108".

What the projector shows during a call: *Dialling → Ringing → Answered*, every question the app asks, every answer in the family's words, the grade with what was missing, "nurse alerted". The number is masked (`+91 ••••••••10`).

> At the bedside (teach-back), *"chest pain"* in an answer is a misunderstanding to correct. Only the follow-up call treats symptoms as an emergency. Pick **Follow-up** for the 108 moment.

8. **Let a judge call *us*.** In the Twilio console, open your number → Voice → "A call comes in" → Webhook, `POST`, `https://<your tunnel>/api/ivr/inbound`. An unknown caller reaches the sample patient Ramesh (change with `LINE_DEMO_PATIENT`). Say the dentist sentence and watch the case appear. Calling a US number from India is charged as an international call, so test from your own phone first.

## 2. Field study: real families tonight (≈ 2–3 hours, the biggest lever)

1. Sidebar → **Field study** → add each person (name or initials, phone, language). 8–12 people; include 2–3 over 50; mix Hindi, Kannada, English and code-mixed.
2. Get spoken consent first: "a student prototype with a sample plan, not medical advice; only the words are kept."
3. Run each check **by phone** (button on their row; this doubles as call rehearsal) or **in person** (real mic, a normal noisy room).
4. **Label blind.** The right-hand panel shows one answer at a time. Pick *Understood / Partly / Wrong* as a cardiac nurse would, **before** the app's grade is revealed. One labeller per answer; never change a label after the reveal.
5. Press **Show as slide** for the "Tested with real families" slide: agreement %, Cohen's κ, dangerous misunderstandings caught, dangerous answers wrongly passed, median check length. **Export CSV** for the appendix.
6. Ask one person for a 10-second voice note about the experience (with permission). Play it on stage.

If a language does badly, say so and say what you'd fix. Juries trust honesty.

## 3. Jury mode (optional; only after 1 and 2 work)

- It needs a public HTTPS address (phone microphones need HTTPS). Open **`/jury` from the tunnel URL**, not localhost, and the QR code will point there.
- **Open jury mode** (it closes itself after 45 minutes). A judge scans, types a name, taps a language and does the blood-thinner teach-back. The board fills live; a chime plays on every misunderstanding caught.
- Jury sessions stay out of the worklist and Outcomes. **Clear** removes them.
- Risk: venue Wi-Fi and phone browsers. iPhone Safari speech recognition is unreliable; Android Chrome works best. Keep it a bonus, never the main act.

## 3b. The dentist story on the projector

Open **`/story`**, enter the ward PIN once, press F11. **Space** = next (or skip the voice), **R** = start again. Everything is real: the case, the grading, the voice.
At step 3, click the box and dictate the doctor's answer with Wispr Flow, then press Enter. Leaving it empty uses the sample answer. **The answer must keep the tablet going**: if it says "stop", the app hands the case to a person, by design.
To show the family's side on a real phone instead, open `/home/ramesh` on it and answer from `/nurse`.

## 4. The 3-minute take (rehearse it 10 times, with crowd noise playing)

| Time | On screen | Who / what |
|---|---|---|
| 0:00 | Stat slide | "1 in 4 Indians with a stent stops the blood thinner early." |
| 0:20 | Import EHR → **Dictate** | Nurse speaks the orders; the plan appears. Voice on the nurse's side too. |
| 0:40 | Chart → **Call a phone** | "Sir, may I have your number?" Teach-back, consent ticked aloud, call. |
| 0:50 | Live call card | Judge's phone rings in Hindi. Coach: *"jab tak dard hai, tab tak"* → re-explained → right answer → understood. |
| 1:40 | Worklist on a second phone | Alert or "all clear" lands with a chime. |
| 2:00 | Comprehension card | Memory model: which instruction is slipping, and which day it gets re-checked. |
| 2:20 | Field study slide | The real numbers. Voice-note quote. |
| 2:50 | Close | "Discharge isn't when the patient leaves. It's when the family understands." |

## 5. If something breaks on stage

| Failure | Do this, without apologising |
|---|---|
| Call doesn't connect | "Network's shy. Here's the same call from last night" → play the recording. Then the browser call: chart → **Simulate day-3 call**. |
| Venue Wi-Fi dies | Phone hotspot. The tunnel and Twilio only need outbound internet. |
| Mic fails in the browser | Family screen → **Nurse** (PIN) → Demo scenario A / B / C (same engine). |
| Tunnel URL changed | Update `PUBLIC_BASE_URL`, restart, `npm run ivr:check`. Two minutes: do it before you go on. |

## 6. Kit, checked the night before

Laptop and charger · phone hotspot · wired earphones with mic · a second phone showing the worklist · `.env` tested with `npm run ivr:check` · **a screen recording of tonight's best real call** · the field-study slide exported as an image · Edge installed for the Swara Hindi voice in browser sessions.
