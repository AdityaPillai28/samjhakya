# SamjhaKya — Progress log

Status against [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md). Last updated: 30 Nov 2026.

**Overall: Phases 1–4 software features complete and verified (`61 / 61` tests passing, clean production build, zero-key startup preserved).**

## Phase status

| Phase | Status | Commit / Notes |
|---|---|---|
| 1 — Core: scaffold, Docker, store + SSE, seed, rule grader + tests | ✅ Done | `14097d0` |
| 1 — Core: session engine, Web Speech provider, dashboard, report, family session | ✅ Done | `280bb96` |
| 2 — Day-3 call + red-flag 108 card, demo autopilot A/B/C, mic-denied / unsupported screens, AI grader | ✅ Done | `df237fd` |
| 3 — README, polish, accessibility | ✅ Done | `9018010` |
| 4 — Red-flag negation handling, nurse-authored per-patient plans + EHR import, Sarvam/Bhashini `SpeechProvider`, Twilio IVR backend, clinical validation concordance review & CSV export | ✅ Done | Working tree (ready to commit) |

## Feature checklist

### Submission requirements
- [x] Public repo with `docker-compose.yml` at root; `docker compose up --build` from a fresh clone
- [x] Served on port 3000; `/` shows the real app (redirects to `/nurse`)
- [x] Starts with no keys and no `.env`; badge "AI grader: key not set — using rule grader"
- [x] `.env.example` with placeholders; compose uses `environment:` defaults, no `env_file:`
- [x] Substantial original code, committed per phase
- [x] `package-lock.json` committed; Docker uses `npm ci`

### Core product
- [x] Express server: static app + SPA fallback, JSON API, SSE live updates, `db.json` on a named volume
- [x] Seed: Ramesh Kumar (Hindi, son Suresh), Manjunath Gowda (Kannada, Not started), Joseph D'Souza (English, All clear); Reset demo data
- [x] Nurse-authored per-patient plans: Add/Edit/Delete patients, Add/Edit/Reorder/Delete instructions, AI/rule key auto-drafting (`POST /api/instructions/suggest`), template reset
- [x] EHR import (`src/shared/ehrImport.ts`): HL7 FHIR R4 Bundle, structured JSON, CSV, and plain-text discharge summary parser + preview UI + 1-click samples
- [x] Session engine state machine: critical-first ordering, 3 wordings per item, re-explain from `simple_text`, max 2 retries, alert / needs-review, spoken summary
- [x] Every attempt recorded with transcript, verdict, missing elements and grader detail
- [x] Live patient status: Not started / In progress / All clear / ALERT
- [x] Web Speech provider: `hi-IN` / `kn-IN` / `en-IN`, interim results, 2 s silence timer, TTS rate 0.9, best voice per language, Kannada → Hindi voice fallback with on-screen note
- [x] Sarvam AI & Bhashini `SpeechProvider` (`src/speech/remoteSpeech.ts`, `server/speechProxy.ts`): 16 kHz mono WAV capture + RMS silence timer + `/api/speech/stt` & `/api/speech/tts`, with seamless fallback to Web Speech when keys are unset
- [x] Twilio Programmable Voice IVR (`server/ivr.ts`): `/api/ivr/call`, `/api/ivr/twiml`, `/api/ivr/gather`, `/api/ivr/status` reusing the same red-flag, out-of-plan, and two-layer grading pipeline; falls back to `/call/:id` simulator when Twilio env vars are unset

### Grading, safety & clinical validation
- [x] Rule grader with Roman + Devanagari + Kannada phrases and number word forms
- [x] Danger phrases force "wrong"
- [x] AI grader (OpenAI-compatible, plain `fetch`, temp 0, `LLM_TIMEOUT_MS` timeout (default 3.5 s), `response_format: json_object`, code-fence stripping)
- [x] **Grader upgrade, phase 2:** labelled gold set (341 tuning + 120 held-out cases, 5 language forms, ASR-noise augmentation) with `npm run eval` / `npm run eval:ai` reports (accuracy, Cohen's κ, critical false passes, false-fail rate, per-language/tag/instruction slices) and a CI gate in `src/shared/eval/gate.test.ts`; rule/AI disagreement flagged for nurse review (Report badge, dashboard count, CSV column); optional self-consistency sampling (`LLM_SAMPLES`)
- [x] **Grader upgrade, phase 3:** targeted follow-up questions for a missing element (graded together with the previous answer; approved wordings in `FOLLOWUPS`, kept across nurse edits); one free re-listen when speech-recognition confidence is low
- [x] **Grader upgrade, phase 1:** per-element AI judgement with transcript-quoted evidence verified in code, few-shot prompt (HI/Devanagari/KN, includes a self-stop danger), phonetic matching for ASR drift (`src/shared/phonetic.ts`), key-element negation with double-negative guard, self-stop danger on critical items, top-3 ASR alternatives checked for danger phrases
- [x] Invalid JSON / confidence < 0.7 → wrong; AI unavailable → rule verdict (logged)
- [x] Final verdict = stricter of rule and AI
- [x] Startup check of `LLM_MODEL` against `GET /models`
- [x] Day-3 red-flag keyword check before grading with clause-level negation handling (ignores explicit denials while escalating affirmed, mixed, uncertain, or double-negative symptoms); off at the bedside
- [x] Out-of-plan questions → "Yeh main nurse ko bata deta hoon", logged to report
- [x] Clinical validation review tools (`src/shared/validation.ts`): per-attempt nurse concordance (`Agree` / override + clinical note), critical false-pass counter, CSV audit export, and 20-case multilingual benchmark test

### Screens
- [x] `/nurse` — ALERT pinned first, colour + icon + word, chime + toast, empty state, AI & speech badges, Add patient, Import EHR, Ward audit CSV export
- [x] `/patient/:id` — Plan (nurse CRUD + reorder) and Report tabs, Mark resolved, out-of-plan questions, nurse concordance review, Real IVR call trigger
- [x] `/session/:id` — full screen, 28 px question, 120 px mic with 5 states, "Phir se suniye", "3 of 6", live transcript, no nav bar, exit only via PIN
- [x] `/call/:id` — phone-call styling, timer, answer / hang up, full-screen 108 card
- [x] `/mic-denied` and `/unsupported`
- [x] Footer "Sample data for demonstration, not medical advice." on every screen

### Demo autopilot (behind Nurse PIN, labelled "Demo mode")
- [x] A — Correction
- [x] B — Escalation
- [x] C — Day-3 red flag

## Finale additions (Dec 2026, see `docs/FINALE_PLAYBOOK.md`)

- [x] Memory model (half-life regression) drives which instructions each follow-up call re-checks (`src/shared/memory.ts`), wired into the browser call and Twilio IVR
- [x] Patient chart: discharge readiness verdict + predicted recall day 1/3/7/21 + follow-up schedule (`ComprehensionCard`)
- [x] Nurse voice dictation in Import EHR (`DictateButton`, `src/shared/dictation.ts`)
- [x] Natural Indian voice: Devanagari twins for all spoken Hindi, Indian neural voice preference, Twilio Wavenet voices
- [x] `npm test` passes on a fresh clone
- [x] Family voice line `/line/:id`: ask anything, answered only from approved content; nurse answers once and it is reused
- [x] Dose-time voice reminders with yes/no in hi/kn/en, 7-day adherence grid, missed critical dose → call-back
- [x] Live readmission risk (LACE + voice signals), risk-sorted worklist, 30-day care-journey timeline, `/outcomes` page, voice consent gate (DPDP Act 2023) enforced server-side; `docs/SYSTEM_DESIGN.md`
- [x] Escalation ladder: family 108 → ward → on-call doctor → ASHA; auto-escalation if not acknowledged in 10 min; ward call-back queue

## Verification results

| Check | Result |
|---|---|
| `npm ci` + `npm run build` (`tsc --noEmit`, Vite, esbuild) | ✅ Clean pass (`dist/` 258.16 kB JS, `dist-server/index.mjs` 124.3 kb) |
| `npm test` (Vitest) | ✅ 147 / 147 passing across 17 suites, with no prior build (adds `memory`, `dictation`, `hindiSpeech`, `careFeatures`, `platform`) |
| `npm run eval` (rule grader) | ✅ Tuning 341 cases 99.7% (κ 0.995), held-out 120 cases 87.5% (κ 0.805); 0 critical false passes on both |
| Express SPA + zero-key API routes (`/`, `/nurse`, `/patient/ramesh`, `/session/ramesh`, `/call/ramesh`, `/api/health`) | ✅ All 200; `/api/health` returns `{ ok: true, aiGrader: "off", speechProvider: "webspeech", ivrEnabled: false }` |
| Fresh clone (no `.env`) → `docker compose up --build -d` (Round 1 verification) | ✅ Container healthy on commit `9018010` (`docker` CLI not installed in current host environment) |
| `.env` not tracked | ✅ `.env` does not exist and is gitignored |
| Code size | ~7,440 lines across `src/` + `server/` |

## Remaining external / real-world verification (requires keys, hardware, or clinical study)

- [ ] Live Chrome UI verification with remote debugging (`DevToolsActivePort` not active in current host Chrome session) and real microphone audio
- [ ] Live external API tests with user-supplied credentials (`LLM_API_KEY` for Groq/Gemini, `SARVAM_API_KEY` or `BHASHINI_*` for Indian-language speech, `TWILIO_*` + `PUBLIC_BASE_URL` for PSTN phone calls)
- [ ] Physical device verification for Kannada speech recognition
- [ ] Prospective hospital/IRB clinical validation study comparing automated teach-back grading against nurse judgement (tooling ready in Report tab + CSV export)

## Known limitations

- Without `TWILIO_*` credentials, day-3 calls run via the in-browser simulator (`/call/:id`); Twilio webhook flow is verified via unit/API tests.
- Without `SARVAM_API_KEY` or `BHASHINI_*`, speech runs via browser Web Speech API (`hi-IN`/`kn-IN` recognition requires internet in Chrome; mic requires `localhost` or HTTPS).
- Automated teach-back grading is not yet validated in a live clinical trial. Sample data, not medical advice.
