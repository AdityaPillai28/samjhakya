# SamjhaKya — Progress log

Status against [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md). Last updated: 30 Nov 2026.

**Overall: Phases 1–3 complete and verified. Submission-ready.**

## Phase status

| Phase | Status | Commit |
|---|---|---|
| 1 — Core: scaffold, Docker, store + SSE, seed, rule grader + tests | ✅ Done | `14097d0` |
| 1 — Core: session engine, Web Speech provider, dashboard, report, family session | ✅ Done | `280bb96` |
| 2 — Day-3 call + red-flag 108 card, demo autopilot A/B/C, mic-denied / unsupported screens, AI grader | ✅ Done | `df237fd` |
| 3 — README, polish, accessibility | ✅ Done | `9018010` |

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
- [x] Session engine state machine: critical-first ordering, 3 wordings per item, re-explain from `simple_text`, max 2 retries, alert / needs-review, spoken summary
- [x] Every attempt recorded with transcript, verdict, missing elements and grader detail
- [x] Live patient status: Not started / In progress / All clear / ALERT
- [x] Web Speech provider: `hi-IN` / `kn-IN` / `en-IN`, interim results, 2 s silence timer, TTS rate 0.9, best voice per language, Kannada → Hindi voice fallback with on-screen note
- [x] `SpeechProvider` interface ready for Sarvam / Bhashini

### Grading & safety
- [x] Rule grader with Roman + Devanagari + Kannada phrases and number word forms
- [x] Danger phrases force "wrong"
- [x] AI grader (OpenAI-compatible, plain `fetch`, temp 0, 2.5 s timeout, `response_format: json_object`, code-fence stripping)
- [x] Invalid JSON / confidence < 0.7 → wrong; AI unavailable → rule verdict (logged)
- [x] Final verdict = stricter of rule and AI
- [x] Startup check of `LLM_MODEL` against `GET /models`
- [x] Day-3 red-flag keyword check before grading; off at the bedside
- [x] Out-of-plan questions → "Yeh main nurse ko bata deta hoon", logged to report

### Screens
- [x] `/nurse` — ALERT pinned first, colour + icon + word, chime + toast, empty state, AI badge
- [x] `/patient/:id` — Plan and Report tabs, Mark resolved, out-of-plan questions
- [x] `/session/:id` — full screen, 28 px question, 120 px mic with 5 states, "Phir se suniye", "3 of 6", live transcript, PIN-gated exit
- [x] `/call/:id` — phone-call styling, timer, answer / hang up, full-screen 108 card
- [x] `/mic-denied` and `/unsupported`
- [x] Footer "Sample data for demonstration, not medical advice." on every screen

### Demo autopilot (behind Nurse PIN, labelled "Demo mode")
- [x] A — Correction
- [x] B — Escalation
- [x] C — Day-3 red flag

## Verification results

| Check | Result |
|---|---|
| Fresh clone (no `.env`) → `docker compose up --build -d` | ✅ Container healthy |
| `/`, `/nurse`, `/patient/ramesh`, `/session/ramesh`, `/call/ramesh` | ✅ All 200, serve the SamjhaKya app |
| `GET /api/health` with no `.env` | ✅ `{"ok":true,"aiGrader":"off"}` |
| `npm test` | ✅ 43 / 43 passing (rule grader, Devanagari / Kannada / English cases, red flags, merge, AI parsing, engine, scenarios A/B/C) |
| `git ls-files \| grep '^\.env$'` | ✅ Empty — `.env` never committed |
| Scenario B in the browser | ✅ 3 wrong attempts → ALERT on dashboard |
| Scenario C in the browser (fresh-clone container) | ✅ Red-flag → 108 screen → nurse alerted |
| AI grader with unreachable endpoint | ✅ Timed out at 2.5 s, logged, rule verdict used |
| Code size | ~3,450 lines in `src/` + `server/` |

## Not yet verified

- [ ] Live microphone session in Chrome (the build environment's browser has no mic; the demo autopilot covers the same engine path)
- [ ] AI grader with a real Groq / Gemini key
- [ ] Kannada recognition on a real device

## Known limitations

- Day-3 red-flag check is keyword-based and over-triages on purpose: any mention of a danger word (even "saans theek hai") ends the call.
- Day-3 calls are simulated in the browser, not real IVR.
- Chrome's `hi-IN` / `kn-IN` recognition needs internet; the mic needs localhost or HTTPS.
- Automated teach-back grading is not clinically validated. Sample data, not medical advice.
