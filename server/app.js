/**
 * QORVEX AI — application assembly.
 *
 * One Node process serves the JSON API and the built single-page client.
 */
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { config, capabilities } from './config.js';
import { createAuth } from './middleware/auth.js';
import { securityHeaders, originGuard, rateLimit } from './security.js';
import { errorHandler } from './lib/http.js';
import { authRoutes } from './routes/auth.js';
import { chatRoutes } from './routes/chat.js';
import { workspaceRoutes } from './routes/workspace.js';
import { researchRoutes } from './routes/research.js';
import { financeRoutes } from './routes/finance.js';
import { omniaRoutes } from './routes/omnia.js';
import { systemRoutes } from './routes/system.js';

export function createApp({ store, clientDir = path.resolve(process.cwd(), 'client/dist') }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const auth = createAuth({ store });

  app.use(securityHeaders);
  app.use(originGuard);
  app.use(express.json({ limit: '12mb' }));
  app.use(auth.attachUser);

  const api = express.Router();
  api.use(rateLimit({ windowMs: 60 * 1000, max: 600, bucket: 'api' }));
  api.use('/auth', authRoutes({ store, auth }));
  api.use(chatRoutes({ store, auth }));
  api.use(workspaceRoutes({ store, auth }));
  api.use(researchRoutes({ store, auth }));
  api.use(financeRoutes({ store, auth }));
  api.use('/omnia', omniaRoutes({ store, auth }));
  api.use(systemRoutes({ store, auth }));

  api.use((_req, res) => res.status(404).json({ error: 'not_found', message: 'Unknown API endpoint.' }));

  app.use('/api', api);

  // Static client (built by Vite) with an SPA fallback for client routes.
  if (fs.existsSync(clientDir)) {
    app.use(express.static(clientDir, { index: false, maxAge: '1h', etag: true }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (req.path.startsWith('/api/')) return next();
      if (!req.accepts('html')) return next();
      return res.sendFile(path.join(clientDir, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res
        .status(200)
        .type('html')
        .send(
          `<!doctype html><html><head><meta charset="utf-8"><title>QORVEX AI</title></head><body style="font-family:system-ui;background:#05070f;color:#e6ecff;padding:40px"><h1>QORVEX AI</h1><p>The API is running, but the client bundle has not been built yet. Run <code>npm run build</code>.</p><p>Capabilities: <code>${JSON.stringify(capabilities())}</code></p></body></html>`,
        );
    });
  }

  app.use(errorHandler);
  return app;
}

export { config };
