# The family's side: hand-off

| Screen | Link | For |
|---|---|---|
| Savitri's phone | `/home/ramesh` | One question, one button. One tap, then it runs by voice |
| Doctor card | `/card/<token>` (QR inside `/home`) | Any dentist or doctor. No login |
| Family page | `/circle/ramesh` | The son in another city: what was solved, and one thing to do |

## On stage
- **Loud hall:** hold the name "SamjhaKya" for one second, or open `/home/ramesh?sim=1`. A strip appears with scripted sentences, labelled simulated. The app's answers, grading and voice stay real.
- **Start again:** `POST /api/patients/ramesh/clear` and `POST /api/care/ramesh/clear`, both with the nurse token. Daivik's "R" key in `/story` should call both.
- **Phones need HTTPS for the microphone.** Use the live site or the tunnel, not a LAN address.
- The browser only lets sound play after a tap. Tap the microphone once before the answer arrives.
- The Hindi letters button (अ आ / Abc) switches the whole screen between Devanagari and Roman, and remembers it.

## For Daivik
- Components: `import { MedicineCabinet, RunsOutSoon, EmergencyCardQr, FamilyCircle } from '../features/care'`. Each takes `patientId`.
- `EmergencyCardQr` shows a signed-in nurse the extra controls: edit the card's facts, switch it off, issue a new code. It belongs on the patient page.
- Cases from the cabinet and the card carry `facts.source` (`medicine cabinet` or `outside doctor`). `facts.finding` explains a strip problem in one sentence for the pharmacist.
- When the cardiologist answers a case that came from the card, the dentist sees the answer on the card within five seconds.

## What to know
- **No family login yet.** Anyone who knows a patient's link can open their `/home` and `/circle` pages, including the QR code. The QR token itself can't be guessed. Real use needs a private link per family.
- Strip photos are read by the vision model when the server has a key, else on the phone (Tesseract, which downloads once). Code makes every decision.
- The cabinet has only been tried with sample strips drawn on screen. **Try real strips before the demo.**
