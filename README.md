# SamjhaKya — "samjha kya?" (did you understand?)

**Before a heart patient goes home, the family member who will give the medicines explains the plan back *out loud* — in Hindi, Kannada, English or a mix — and SamjhaKya checks every answer against the doctor's plan, re-explains by voice, and alerts the nurse when a critical instruction still isn't understood.**

Built for the Scaler × Wispr Flow hackathon (Round 1). Voice is the product: the family screens never offer typing, tap-to-answer, yes/no or multiple choice.

📋 **[Implementation plan](docs/IMPLEMENTATION_PLAN.md)** · ✅ **[Progress log & verification results](docs/PROGRESS.md)** · 🆕 **[Updates, 7 Dec 2026](docs/UPDATES_2026-12-07.md)**

## The problem

- After a heart attack, the person who actually manages the pills at home is usually a family caregiver — who gets a rushed, English, paper discharge summary.
- Misunderstandings are silent and dangerous: *"give the blood thinner until the chest pain stops"* means stopping clopidogrel after a stent — a classic cause of re-infarction.
- Nurses have no time to run a proper teach-back for every family, in every language, and no record of who understood what.

## Quick start

```bash
git clone https://github.com/AdityaPillai28/samjhakya.git && cd samjhakya && docker compose up --build
```

Open **http://localhost:3000 in Chrome** → the nurse dashboard.

**No API keys needed** — the deterministic rule grader always works. To also enable the AI grader, copy `.env.example` to `.env` and set `LLM_API_KEY`, then `docker compose up --build` again. The top-right badge shows `AI grader on` or `AI grader: key not set — using rule grader`.

### Getting a free AI key (optional)

- **Groq** (default in `.env.example`): sign in at <https://console.groq.com/keys>, create a key, keep `LLM_BASE_URL=https://api.groq.com/openai/v1` and `LLM_MODEL=llama-3.3-70b-versatile`.
- **Gemini**: key from <https://aistudio.google.com/apikey>, set `LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/` and `LLM_MODEL` to a current Flash model ID from AI Studio.

Any OpenAI-compatible `/chat/completions` endpoint works. On start the server calls `GET {LLM_BASE_URL}/models` once and logs a warning if `LLM_MODEL` isn't listed.

### Local development (without Docker)

```bash
npm ci
npm run dev        # Express API on :3000 + Vite on :5173 (proxied)
npm test           # Vitest: rule grader, AI-reply parsing, session engine, demo scenarios, grader eval gate
npm run eval       # grader report on the gold set (tuning + held-out), with every failure explained
npm run eval:ai    # same, live against the AI grader (needs LLM_API_KEY)
npm run build && npm start   # production build served on :3000
```

### Free-tier cloud deployment (HTTPS out of the box for Chrome mic)

All major free tiers provide automatic HTTPS (required for Chrome microphone access on phones & desktops) and require **zero API keys** to boot:

- **Render (Free Web Service via [render.yaml](render.yaml)):**
  - Connect your GitHub repo on Render as a Blueprint (or Web Service: Build `npm ci --include=dev && npm run build`, Start `npm start`, Health check `/api/health`).
  - Uses `DATA_DIR=/tmp/samjhakya-data`; on free-tier sleep/redeploy the store automatically re-seeds the 8 sample patients.
- **Koyeb / Railway / Fly.io / Hugging Face Spaces (Docker):**
  - Deploy straight from `Dockerfile` — the server binds `0.0.0.0:$PORT` automatically and the Docker `HEALTHCHECK` probes `http://127.0.0.1:${PORT:-3000}/api/health`.
  - Optionally add `LLM_API_KEY`, `SARVAM_API_KEY`, or `TWILIO_*` in the host's Environment Variables panel.

## Demo (works without a microphone)

The family screens hide a **Nurse** button (PIN `1234`, set with `NURSE_PIN`). Its menu has **Demo scenario A / B / C**: scripted transcripts are fed into the *same* engine — same grading, same speech, same alerts — and shown as the live transcript with a "Demo mode" label. It is not a typing box and families never see it.

| | Scenario | What happens |
|---|---|---|
| **A** | Correction | Ramesh's son says *"Jab tak chest pain hai, tab tak"* → **wrong** (danger phrase) → the app re-explains by voice → *"Roz nashte ke baad, ek saal, doctor bole tabhi band"* → **understood after 1 retry**; the rest of the plan is answered, spoken summary, patient goes **All clear**. |
| **B** | Escalation | Three wrong answers on the blood thinner → red **ALERT** card + chime + toast on the nurse dashboard within ~2 s (via SSE). |
| **C** | Home red flag (day-3) | Day-3 call: *"Papa ki saans phool rahi hai"* → call stops, *"Abhi 108 par call kijiye"*, full-screen red 108 card, nurse alerted. |

Steps: open `/nurse` in one tab (or a phone) → open **Ramesh Kumar** → **Start family check** → tap **Nurse** (top-right) → PIN `1234` → pick a scenario. Watch the dashboard tab update live. **Reset demo data** on the dashboard restores the seed.

With a real mic: **Start family check** → tap the big mic → answer each question out loud. The app listens until ~2 s of silence (or tap the mic to finish early). **Phir se suniye** replays the question.

## Screens

- `/nurse` — today's discharges, ALERT pinned first; status = colour + icon + word (Not started ○, In progress ◐, All clear ✓, ALERT ⚠); live via Server-Sent Events, chime + toast on new alerts; empty state; AI & speech badges; **+ Add patient**; **⬇ Import EHR** (HL7 FHIR R4 Bundle, JSON, CSV, or plain text); ward audit CSV export; Reset demo data.
- `/patient/:id` — **Plan** (critical items flagged red, spoken re-explanation, question wordings, grading keys, plus **nurse-authored custom plans** with Add / Edit / Reorder / Delete & AI/rule auto-drafting) and **Report** (per instruction: verdict, exact transcript of every attempt, attempt count, discharge vs day-3, alerts with *Mark resolved*, questions asked outside the plan, **nurse concordance review** & CSV export, plus **Real IVR call** trigger alongside simulated call).
- `/session/:id` — full-screen family mode: 28 px question, 120 px mic with 5 states (idle, listening — pulsing ring, thinking — "Samajh raha hoon…", speaking — waveform, error — "Phir se boliye"), "3 of 6" progress, live transcript, no nav bar, exit only via PIN.
- `/call/:id` — simulated day-3 phone call (caller, timer, answer/hang-up), same engine with home questions.
- `/mic-denied` and `/unsupported` — how to allow the mic in Chrome / use Chrome.

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser (Chrome) — React + Vite"]
    UI["Nurse dashboard / Patient report"]
    FM["Family session & day-3 call"]
    ENG["SessionEngine<br/>(pure TS state machine)"]
    SP["SpeechProvider<br/>Web Speech API (hi-IN / kn-IN / en-IN)<br/>or Demo autopilot"]
    FM --> ENG
    ENG <--> SP
  end
  subgraph Server["Single container — Express :3000"]
    API["/api/* JSON"]
    SSE["/api/events (SSE)"]
    G["Grader: rule (always) + AI (optional)<br/>final = stricter"]
    DB[("db.json<br/>named volume")]
    STATIC["dist/ + SPA fallback"]
  end
  LLM["OpenAI-compatible LLM<br/>(Groq / Gemini) — key server-side"]
  ENG -- "POST /api/grade" --> G
  G -. "2.5 s timeout" .-> LLM
  ENG -- "attempts, alerts" --> API --> DB
  DB --> SSE --> UI
```

Session flow (`src/shared/engine.ts`):

```
ASK -> LISTEN -> GRADE -> understood: CONFIRM ("Bilkul sahi") -> NEXT
                       partly/wrong: REEXPLAIN (simple_text) -> ASK with a DIFFERENT wording (max 2 retries)
                       partly & the missing element has an approved follow-up question:
                           REEXPLAIN -> ask ONLY about that element -> grade previous + new answer together
                       critical & still wrong after 2 retries: ALERT -> NEXT
                       non-critical & still wrong after 2 retries: needs review -> NEXT
all done -> spoken SUMMARY (only simple_text) -> END
```

If Chrome reports low recognition confidence (< 0.5) and the answer is not understood and has no danger phrase, the family hears *"Maaf kijiye, theek se sunai nahi diya. Phir se boliye"* once per item, without using an attempt.

Items are asked **critical first**, then by position.

## Safety rules (enforced in code, not left to the AI)

1. **Rule grader always runs** (`src/shared/ruleGrader.ts`). Each instruction has `key_elements` and `danger_phrases` in Roman, **Devanagari** (Chrome's `hi-IN` output) and **Kannada script** (`kn-IN` output), with digit and word forms of numbers. Text is normalised (NFC, lowercase, punctuation/danda stripped, native digits → ASCII, nukta and chandrabindu unified). Speech-recognition spelling drift is matched phonetically (`src/shared/phonetic.ts`: *nashte/naste/nasthe*, *daktar/doctor*, Devanagari ↔ Roman), but short words never match fuzzily. A key element right next to a negator (*"nashte ke baad nahi"*, *"not after breakfast"*) does not count, while correct double negatives (*"jab tak doctor nahi bolte, band nahi karenge"*) do. On critical items, planning to stop a medicine on their own (*"khud band kar denge"*) is a danger phrase unless forbidden in the same clause. Chrome's top-3 recognition alternatives are graded too: a danger phrase in **any** of them → wrong; *understood* comes only from the top transcript. All elements → understood; some → partly; none, any danger phrase, or empty → wrong.
2. **AI grader is optional and can only make things stricter.** Final verdict = stricter of rule and AI (wrong > partly > understood). The AI judges **each key element** (correct / missing / contradicted) and must quote the transcript as evidence; the verdict is computed in code from those judgements, and a "correct" claim whose quote is not in the transcript counts as missing. The prompt carries four few-shot examples (code-mixed, noisy Devanagari, a self-stop danger, Kannada). Invalid JSON or confidence < 0.7 → wrong. No key / network error / timeout (`LLM_TIMEOUT_MS`, default 3.5 s) → rule verdict alone (logged). A critical item is never marked understood on a guess.
3. **The app never generates medical content.** Every re-explanation and the final summary are built only from the doctor-approved `simple_text`.
4. **Day-3 red-flag check runs before any grading/AI call** (chest pain, saans/सांस, behosh/बेहोश, pasina/पसीना, soojan/सूजन, ಎದೆ ನೋವು …) with **clause-level negation handling**: explicit denials like *"Nahi, saans bilkul theek hai, koi soojan nahi hai"* or *"No chest pain, no swelling"* proceed normally, while any affirmed, mixed, uncertain, or persistent double-negative mention (*"saans phoolna band nahi ho raha"*) immediately stops the call, says "Abhi 108 par call kijiye", shows a full-screen 108 card, and alerts the nurse. It is **off at the bedside**, so an answer like "jab tak chest pain hai" is graded, not escalated.
5. **Escalation:** a critical item still not understood after 2 retries raises an alert on the nurse dashboard.
5a. **Grader disagreement is surfaced, not hidden:** when the rule grader and the AI disagree about "understood", the stricter verdict is still used, the attempt is marked **⚠ Graders disagree — please review** on the Report, counted on the dashboard, and exported in the audit CSV (`graders_disagree`). With `LLM_SAMPLES` > 1 each answer is graded several times; the strictest sample wins and confidence becomes the agreement rate.
6. **Questions outside the plan** (question word + no key element) → "Yeh main nurse ko bata deta hoon", logged to the report, then the item is asked again. The second time, it is graded normally.
7. API keys stay on the server; the browser only calls `/api/grade`, `/api/speech/*`, and `/api/ivr/*`.

## Optional cloud speech & real IVR (zero-key safe)

All optional integrations live in `.env.example` and fall back cleanly when unset:
- **Sarvam AI / Bhashini speech (`SARVAM_API_KEY` or `BHASHINI_*`):** `RemoteSpeechProvider` captures 16 kHz mono WAV with a 2 s silence timer and sends audio/text through `/api/speech/stt` and `/api/speech/tts` with automatic fallback to `WebSpeechProvider`.
- **Twilio Programmable Voice IVR (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`, `PUBLIC_BASE_URL`):** `server/ivr.ts` exposes `/api/ivr/call`, `/api/ivr/twiml`, `/api/ivr/gather`, and `/api/ivr/status` so Day-3 calls can run over real PSTN phone calls using the exact same red-flag, out-of-plan, and two-layer grading logic.

## Decisions I made (no one to ask during the build)

- One container: multi-stage Dockerfile builds Vite, bundles the server with esbuild, runs Express on `node:20-alpine`. Data lives in `/app/data/db.json` on a named volume; seeded on first boot and via Reset.
- SSE sends the whole (small) state on every change: simple, and good enough for a ward.
- The first silent answer on an item gets a free "Phir se boliye" re-listen; after that, an empty answer counts as wrong.
- If no Kannada TTS voice is installed (Web Speech mode), questions are *spoken in Hindi* (with an on-screen note) while recognition stays `kn-IN`, so Kannada answers are still graded. When Sarvam or Bhashini is enabled, native Kannada TTS is used directly.
- Seeded demo patients reuse the post-MI template, while nurses can add custom patients, edit/reorder/delete per-patient instructions, or import discharge summaries from HL7 FHIR R4 Bundles, JSON, CSV, or plain text.
- `SpeechProvider` is an interface; Web Speech, Sarvam AI, and Bhashini share the same `SessionEngine` and UI without changes to family screens.
- The day-3 call re-checks the top discharge instruction and asks "Aaj kaunsi goliyan di?" and "Saans phoolna ya pairon mein soojan?".

## Browser & microphone notes

- Use **Chrome on desktop or Android**. Firefox/Safari lack Indian-language speech recognition in Web Speech mode (→ `/unsupported`).
- The mic needs a **secure context**: `http://localhost` or HTTPS. Opening the app via a LAN IP over plain http (e.g. `http://192.168.1.5:3000` on a phone) blocks the mic. Use HTTPS (e.g. a tunnel) or Chrome's "insecure origins treated as secure" flag for phone testing.
- Chrome's `hi-IN`/`kn-IN` recognition runs on Google's servers, so it needs internet.

## Grader evaluation

`src/shared/eval/` holds a labelled teach-back set — what a cardiac nurse would judge each answer to be — across Roman Hindi, Devanagari, Kannada, English and code-mixed speech, with label-preserving speech-recognition noise (fillers, no punctuation, *naste/daktar/sal/roj*-style spellings). `npm test` fails if any critical instruction is passed when it should not be, or if accuracy drops below the ratchet.

| Set | Cases | Accuracy | Cohen's κ | Critical false passes |
|---|---|---|---|---|
| Tuning (grader fixes were made against it) | 341 | 99.7% | 0.995 | 0 |
| **Held-out** (written after tuning, never tuned on) | 120 | **87.5%** | 0.805 | 0 |

The held-out number is the honest one. Its main gap: dangerous plans phrased in ways no keyword list anticipates (*"pankha chala denge, theek ho jayega"*) are graded *partly* — the family is re-asked, but the danger is not named. Catching those is the AI grader's job; measure it with `npm run eval:ai`. Both sets were written by the developers, not taken from real wards: they are a regression gate, not clinical validation.

## Limitations

- Live external API calls (Groq/Gemini LLM, Sarvam/Bhashini speech, Twilio PSTN IVR) require API credentials in `.env` and are not activated without keys.
- Automated teach-back grading is **not yet clinically validated in a live hospital trial**; nurse concordance review and CSV audit export tools are built into the Report view to support clinical evaluation.
- Single ward, no auth beyond the nurse PIN.
- **Sample data for demonstration, not medical advice.**

## Project layout

```
server/            Express app, JSON store + SSE, AI grader, Sarvam/Bhashini speech proxy, Twilio IVR
src/shared/        types, ruleGrader (incl. red-flag negation), planBuilder, ehrImport, validation, engine, seed, tests
src/speech/        SpeechProvider interface, Web Speech, RemoteSpeech (Sarvam/Bhashini) + WAV encoder, demo autopilot
src/pages/         nurse dashboard, patient page, family session, day-3 call, info screens
src/components/    mic button, nurse PIN menu, patient/plan/EHR modals, shared UI
```
