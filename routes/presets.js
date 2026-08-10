// /api/presets — server-backed design presets.
//
// A "preset" is a named bundle of tool settings (font, color, effect, etc.)
// plus the uploaded graphic as base64. Smaller than a project — no slogans
// list, no per-slot state. Think of it as "my vintage-athletic style" that
// you apply to new batches.
//
// Single global namespace — no user scoping yet (Stage 7b will add it). The
// user_id column stays NULL for now so the schema doesn't change later.
//
// Migrations: existing localStorage presets auto-upload on first list call
// from the client (see public/lib/portal-client.js → migrateLocalPresets).

import { Router } from 'express';
import { all, get, run } from '../lib/db.js';

const VALID_TOOLS = new Set(['slogan-generator', 'mockup-generator']);

/**
 * Validate a preset payload. Anything JSON-safe is allowed under `settings`
 * — the server doesn't care about the shape, only the tool.
 */
function validate(body) {
  if (!body || typeof body !== 'object') return { ok: false, error: 'body must be JSON' };
  if (!body.tool || !VALID_TOOLS.has(body.tool)) {
    return { ok: false, error: `tool must be one of: ${[...VALID_TOOLS].join(', ')}` };
  }
  if (!body.name || typeof body.name !== 'string' || body.name.length > 200) {
    return { ok: false, error: 'name is required (<=200 chars)' };
  }
  if (body.settings !== undefined && (typeof body.settings !== 'object' || body.settings === null)) {
    return { ok: false, error: 'settings must be an object' };
  }
  return { ok: true };
}

export function registerPresetRoutes(app) {
  const api = Router();

  /**
   * GET /api/presets?tool=slogan-generator — list presets, newest first.
   * Optional tool filter. Used by the tools' preset chip lists.
   */
  api.get('/presets', (req, res) => {
    const { tool } = req.query;
    const rows = tool
      ? all(`SELECT id, name, tool, settings, created_at FROM presets WHERE tool = ? ORDER BY created_at DESC`, [tool])
      : all(`SELECT id, name, tool, settings, created_at FROM presets ORDER BY created_at DESC`);
    for (const r of rows) {
      try { r.settings = JSON.parse(r.settings); } catch { r.settings = {}; }
    }
    res.json({ presets: rows });
  });

  /**
   * GET /api/presets/:id — fetch one.
   */
  api.get('/presets/:id', (req, res) => {
    const id = +req.params.id;
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'id must be numeric' });
    const row = get(`SELECT id, name, tool, settings, created_at FROM presets WHERE id = ?`, [id]);
    if (!row) return res.status(404).json({ error: 'preset not found' });
    try { row.settings = JSON.parse(row.settings); } catch { row.settings = {}; }
    res.json(row);
  });

  /**
   * POST /api/presets — create. Body: { name, tool, settings }.
   * Returns the created preset with its server-assigned id.
   */
  api.post('/presets', (req, res) => {
    const v = validate(req.body);
    if (!v.ok) return res.status(400).json({ error: v.error });
    const { name, tool, settings } = req.body;
    const now = Math.floor(Date.now() / 1000);
    run(
      `INSERT INTO presets (name, tool, settings, created_at) VALUES (?, ?, ?, ?)`,
      [name, tool, JSON.stringify(settings || {}), now]
    );
    // Lookup by the unique name+tool+created_at tuple — sql.js doesn't expose
    // lastInsertRowid the way better-sqlite3 does.
    const row = get(
      `SELECT id, name, tool, settings, created_at FROM presets WHERE name = ? AND tool = ? AND created_at = ?`,
      [name, tool, now]
    );
    row.settings = JSON.parse(row.settings);
    res.status(201).json(row);
  });

  /**
   * PUT /api/presets/:id — replace name and/or settings.
   */
  api.put('/presets/:id', (req, res) => {
    const id = +req.params.id;
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'id must be numeric' });
    const existing = get(`SELECT id, name, settings FROM presets WHERE id = ?`, [id]);
    if (!existing) return res.status(404).json({ error: 'preset not found' });

    const { name, settings } = req.body || {};
    if (name !== undefined && (typeof name !== 'string' || name.length > 200)) {
      return res.status(400).json({ error: 'name must be a string (<=200 chars)' });
    }
    if (settings !== undefined && (typeof settings !== 'object' || settings === null)) {
      return res.status(400).json({ error: 'settings must be an object' });
    }

    const newName = name ?? existing.name;
    const newSettings = settings !== undefined ? JSON.stringify(settings) : existing.settings;
    run(`UPDATE presets SET name = ?, settings = ? WHERE id = ?`, [newName, newSettings, id]);

    const row = get(`SELECT id, name, tool, settings, created_at FROM presets WHERE id = ?`, [id]);
    row.settings = JSON.parse(row.settings);
    res.json(row);
  });

  /**
   * DELETE /api/presets/:id — remove. No asset cleanup needed — preset
   * settings bundle the graphic inline as base64.
   */
  api.delete('/presets/:id', (req, res) => {
    const id = +req.params.id;
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'id must be numeric' });
    const existing = get(`SELECT id FROM presets WHERE id = ?`, [id]);
    if (!existing) return res.status(404).json({ error: 'preset not found' });
    run(`DELETE FROM presets WHERE id = ?`, [id]);
    res.json({ ok: true, id });
  });

  app.use('/api', api);
}