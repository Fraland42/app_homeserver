// /api/settings — portal-wide key/value settings.
//
// Single namespace, no per-user scoping yet. Used for defaults that should
// persist across devices and tool loads:
//   - default_text_model        : 'openai:gpt-4o-mini'
//   - default_image_model       : 'stability:core'
//   - default_mockup_garment    : 'tee'
//   - default_mockup_color      : '#111111'
//   - default_mockup_scale      : 100
//
// GET returns all settings as a flat object. PUT upserts a single key/value.

import { Router } from 'express';
import { all, get, run } from '../lib/db.js';

const MAX_KEY_LEN = 100;
const MAX_VALUE_LEN = 10_000; // generous — settings are JSON

function isValidKey(k) {
  return typeof k === 'string' && k.length > 0 && k.length <= MAX_KEY_LEN && /^[a-z0-9_]+$/i.test(k);
}

export function registerSettingsRoutes(app) {
  const api = Router();

  /**
   * GET /api/settings — return all settings as a flat object. Missing keys
   * simply aren't in the response; clients merge against defaults.
   */
  api.get('/settings', (_req, res) => {
    const rows = all(`SELECT key, value, updated_at FROM settings ORDER BY key`);
    const out = {};
    for (const r of rows) {
      try { out[r.key] = JSON.parse(r.value); } catch { out[r.key] = null; }
    }
    res.json({ settings: out });
  });

  /**
   * PUT /api/settings — upsert a single key/value. Body: { key, value }.
   * Returns the new state of that single key.
   */
  api.put('/settings', (req, res) => {
    const { key, value } = req.body || {};
    if (!isValidKey(key)) {
      return res.status(400).json({ error: `key must match /^[a-z0-9_]+$/i and be 1-${MAX_KEY_LEN} chars` });
    }
    const serialized = JSON.stringify(value);
    if (serialized.length > MAX_VALUE_LEN) {
      return res.status(400).json({ error: `value too large (>${MAX_VALUE_LEN} chars)` });
    }

    const now = Math.floor(Date.now() / 1000);
    const existing = get(`SELECT key FROM settings WHERE key = ?`, [key]);
    if (existing) {
      run(`UPDATE settings SET value = ?, updated_at = ? WHERE key = ?`, [serialized, now, key]);
    } else {
      run(`INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)`, [key, serialized, now]);
    }
    res.json({ key, value });
  });

  /**
   * DELETE /api/settings/:key — remove a setting. Useful for resetting a
   * default back to its hardcoded value.
   */
  api.delete('/settings/:key', (req, res) => {
    const key = req.params.key;
    if (!isValidKey(key)) return res.status(400).json({ error: 'invalid key' });
    run(`DELETE FROM settings WHERE key = ?`, [key]);
    res.json({ ok: true, key });
  });

  app.use('/api', api);
}