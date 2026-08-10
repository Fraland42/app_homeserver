// EXXY portal entry point. Wires Express, the SQLite layer, the secrets loader,
// and serves the slogan generator (Stage 2) as the first installed tool.

import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

import { initDb } from './lib/db.js';
import { validateSecrets } from './lib/secrets.js';
import { registerApiRoutes } from './routes/api.js';
import { registerToolRoutes } from './routes/tools.js';
import { registerProjectRoutes } from './routes/projects.js';
import { registerPresetRoutes } from './routes/presets.js';
import { registerSettingsRoutes } from './routes/settings.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Boot the data layer first so a broken SQLite file fails the process before
// we start listening — better than 500s on the first request.
initDb();
validateSecrets();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.disable('x-powered-by');
app.use(express.json({ limit: '10mb' }));

// Static assets (CSS, images, fonts added in later stages) live at the root.
app.use(express.static(path.join(__dirname, 'public')));

// Shared library modules — exposed at /lib/* for the tools to import.
// Anything under application/lib/ becomes browser-fetchable.
app.use('/lib', express.static(path.join(__dirname, 'lib')));

// /api/* — JSON endpoints (Stage 3 OmniRouter, Stage 6 projects, Stage 7 settings).
registerApiRoutes(app);
registerProjectRoutes(app);
registerPresetRoutes(app);
registerSettingsRoutes(app);

// /tools/* — each installed tool is a self-contained subdirectory under public/tools.
registerToolRoutes(app);

// Healthcheck — used by the Stage 8 systemd unit and Docker container.
app.get('/healthz', (_req, res) => {
  res.json({ status: 'ok', uptime: process.uptime() });
});

// Portal index — links to installed tools. Kept thin; later stages can swap
// this for a real landing page without touching the tool routing.
app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`[exxy] portal listening on http://localhost:${PORT}`);
});