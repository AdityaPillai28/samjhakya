// SamjhaKya server entry point.
import { createApp } from './app';
import { aiEnabled, checkModelOnStartup } from './aiGrader';
import { ivrEnabled } from './ivr';
import { activeSpeechProvider } from './speechProxy';
import { Store } from './store';

const PORT = Number(process.env.PORT || 3000);
const store = new Store();
const { app } = createApp(store);

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(
    `SamjhaKya running on http://localhost:${PORT}  (AI grader: ${aiEnabled ? 'on' : 'off — rule grader only'}, speech: ${activeSpeechProvider()}, ivr: ${ivrEnabled ? 'twilio' : 'simulated'})`,
  );
  void checkModelOnStartup();
});

function shutdown(signal: string) {
  console.log(`[server] ${signal} received — flushing store and closing`);
  store.flush();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
