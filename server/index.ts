// SamjhaKya server entry point.
import './env'; // must stay first: loads .env before other modules read their keys
import { createApp } from './app';
import { aiEnabled, checkModelOnStartup } from './aiGrader';
import { ivrEnabled } from './ivr';
import { activeSpeechProvider } from './speechProxy';
import { Store } from './store';
import { NurseAuth } from './auth';
import { prunePillImages } from './pillVision';

const PORT = Number(process.env.PORT || 3000);
const store = new Store();
const auth = new NurseAuth();
const { app } = createApp(store, { auth });
if (auth.usingDefaultPin) {
  console.warn('[auth] WARNING: NURSE_PIN is the default "1234". Set NURSE_PIN (and SESSION_SECRET) before using this with real patients.');
}

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(
    `SamjhaKya running on http://localhost:${PORT}  (AI grader: ${aiEnabled ? 'on' : 'off — rule grader only'}, speech: ${activeSpeechProvider()}, ivr: ${ivrEnabled ? 'twilio' : 'simulated'})`,
  );
  void checkModelOnStartup();
});

prunePillImages(store.dir);
setInterval(() => prunePillImages(store.dir), 6 * 60 * 60 * 1000).unref();

function shutdown(signal: string) {
  console.log(`[server] ${signal} received — flushing store and closing`);
  store.flush();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
