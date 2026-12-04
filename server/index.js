/**
 * QORVEX AI — server bootstrap.
 */
import { createApp } from './app.js';
import { config, capabilities } from './config.js';
import { createStore } from './store.js';

const store = createStore({ dataDir: config.dataDir });
const app = createApp({ store });

const server = app.listen(config.port, config.host, () => {
  const caps = capabilities();
  // eslint-disable-next-line no-console
  console.log(`[qorvex] ${config.appName} v${config.version} listening on http://${config.host}:${config.port}`);
  // eslint-disable-next-line no-console
  console.log(
    `[qorvex] providers — llm: ${caps.llm.configured ? caps.llm.provider : 'not configured'}, search: ${
      caps.search.configured ? caps.search.provider : 'not configured'
    }, market: ${caps.market.configured ? caps.market.provider : 'not configured'}`,
  );
  if (config.sessionSecretGenerated) {
    // eslint-disable-next-line no-console
    console.warn('[qorvex] SESSION_SECRET is not set; sessions will be invalidated on restart. Set it in production.');
  }
});

function shutdown(signal) {
  // eslint-disable-next-line no-console
  console.log(`[qorvex] ${signal} received, flushing state`);
  try {
    store.flush();
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('[qorvex] flush failed', error.message);
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
