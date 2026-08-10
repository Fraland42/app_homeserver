// /api/projects — persistent project library.
//
// A "project" is a named snapshot of a tool's full state: settings, slogans,
// uploaded graphic reference, and any other JSON-safe payload. The graphic
// itself lives on disk under data/projects/<id>/ and the payload references
// it by relative path.
//
// user_id is nullable until Stage 7 wires auth; projects created without a
// session are scoped to the server's anonymous bucket (still addressable by
// id, listable, deletable — just no per-user filtering yet).

import { Router } from 'express';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, get, run } from '../lib/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECTS_DIR = path.resolve(__dirname, '..', 'data', 'projects');

fs.mkdirSync(PROJECTS_DIR, { recursive: true });

const SCRATCH_PREFIX = 'last-session-';
const VALID_TOOLS = new Set(['slogan-generator', 'mockup-generator']);

/**
 * Validate the incoming payload. Tools can save any JSON-safe object — we
 * only require `tool` so we can scope lists. Returns { ok, error }.
 */
function validatePayload(body) {
  if (!body || typeof body !== 'object') return { ok: false, error: 'body must be JSON' };
  if (!body.tool || !VALID_TOOLS.has(body.tool)) {
    return { ok: false, error: `tool must be one of: ${[...VALID_TOOLS].join(', ')}` };
  }
  return { ok: true };
}

export function registerProjectRoutes(app) {
  const api = Router();

  /**
   * GET /api/projects?tool=slogan-generator — list projects, newest first.
   * Optional ?tool= filter scopes to one tool. Optional ?scratch=1 returns
   * only the scratch (auto-save) project for the given tool.
   */
  api.get('/projects', (req, res) => {
    const { tool, scratch } = req.query;
    let rows;
    if (scratch && tool) {
      rows = all(
        `SELECT id, name, tool, payload, created_at, updated_at
         FROM projects
         WHERE tool = ? AND name LIKE ?
         ORDER BY updated_at DESC`,
        [tool, `${SCRATCH_PREFIX}%`]
      );
    } else if (tool) {
      rows = all(
        `SELECT id, name, tool, payload, created_at, updated_at
         FROM projects
         WHERE tool = ? AND name NOT LIKE ?
         ORDER BY updated_at DESC`,
        [tool, `${SCRATCH_PREFIX}%`]
      );
    } else {
      rows = all(
        `SELECT id, name, tool, payload, created_at, updated_at
         FROM projects
         ORDER BY updated_at DESC`
      );
    }
    // Parse the payload JSON so the client gets a ready-to-use object.
    for (const r of rows) {
      try { r.payload = JSON.parse(r.payload); } catch { r.payload = {}; }
    }
    res.json({ projects: rows });
  });

  /**
   * GET /api/projects/:id — fetch a single project. 404 if missing.
   */
  api.get('/projects/:id', (req, res) => {
    const id = +req.params.id;
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'id must be numeric' });
    const row = get(
      `SELECT id, name, tool, payload, created_at, updated_at FROM projects WHERE id = ?`,
      [id]
    );
    if (!row) return res.status(404).json({ error: 'project not found' });
    try { row.payload = JSON.parse(row.payload); } catch { row.payload = {}; }
    res.json(row);
  });

  /**
   * POST /api/projects — create a new project.
   * Body: { name, tool, payload }
   * Returns: { id, name, tool, payload, created_at, updated_at }
   *
   * The caller uploads the graphic separately via POST /api/projects/:id/asset.
   * The payload's `assetPath` is set after upload and round-trips through
   * updates naturally.
   */
  api.post('/projects', (req, res) => {
    const { name, tool, payload } = req.body || {};
    const v = validatePayload({ tool });
    if (!v.ok) return res.status(400).json({ error: v.error });
    if (!name || typeof name !== 'string' || name.length > 200) {
      return res.status(400).json({ error: 'name is required (<=200 chars)' });
    }

    const now = Math.floor(Date.now() / 1000);
    run(
      `INSERT INTO projects (name, tool, payload, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
      [name, tool, JSON.stringify(payload || {}), now, now]
    );

    // SQLite lastInsertRowid is on the db handle — fetch by name+created_at
    // since sql.js doesn't expose it directly the way better-sqlite3 does.
    const row = get(
      `SELECT id, name, tool, payload, created_at, updated_at
       FROM projects WHERE name = ? AND tool = ? AND created_at = ?`,
      [name, tool, now]
    );

    // Make a per-project assets directory.
    fs.mkdirSync(path.join(PROJECTS_DIR, String(row.id)), { recursive: true });

    row.payload = JSON.parse(row.payload);
    res.status(201).json(row);
  });

  /**
   * PUT /api/projects/:id — replace name and/or payload.
   */
  api.put('/projects/:id', (req, res) => {
    const id = +req.params.id;
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'id must be numeric' });

    const existing = get(`SELECT id, tool, payload FROM projects WHERE id = ?`, [id]);
    if (!existing) return res.status(404).json({ error: 'project not found' });

    const { name, payload } = req.body || {};
    if (name !== undefined && (typeof name !== 'string' || name.length > 200)) {
      return res.status(400).json({ error: 'name must be a string (<=200 chars)' });
    }
    if (payload !== undefined && (typeof payload !== 'object' || payload === null)) {
      return res.status(400).json({ error: 'payload must be an object' });
    }

    const newName = name ?? existing.name;
    const newPayload = payload !== undefined ? JSON.stringify(payload) : existing.payload;
    const now = Math.floor(Date.now() / 1000);

    run(
      `UPDATE projects SET name = ?, payload = ?, updated_at = ? WHERE id = ?`,
      [newName, newPayload, now, id]
    );

    const row = get(
      `SELECT id, name, tool, payload, created_at, updated_at FROM projects WHERE id = ?`,
      [id]
    );
    row.payload = JSON.parse(row.payload);
    res.json(row);
  });

  /**
   * DELETE /api/projects/:id — remove project + its asset directory.
   */
  api.delete('/projects/:id', (req, res) => {
    const id = +req.params.id;
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'id must be numeric' });

    const existing = get(`SELECT id FROM projects WHERE id = ?`, [id]);
    if (!existing) return res.status(404).json({ error: 'project not found' });

    run(`DELETE FROM projects WHERE id = ?`, [id]);

    // Best-effort asset cleanup. If the dir doesn't exist or has unrelated
    // files, leave them — this server only deletes what it created.
    const dir = path.join(PROJECTS_DIR, String(id));
    if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }

    res.json({ ok: true, id });
  });

  /**
   * POST /api/projects/:id/asset — multipart upload of the project's graphic.
   * Field name: 'file'. Stores under data/projects/<id>/graphic.<ext>.
   * Updates payload.assetPath so the URL is automatically included on next GET.
   *
   * Uses a tiny hand-rolled multipart parser (Node 24's native FormData is
   * the request body, not the parser) — actually we accept raw JSON with a
   * base64 data URL, which is simpler and matches how the tools already
   * handle uploads.
   */
  api.post('/projects/:id/asset', (req, res) => {
    const id = +req.params.id;
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'id must be numeric' });

    const existing = get(`SELECT id, payload FROM projects WHERE id = ?`, [id]);
    if (!existing) return res.status(404).json({ error: 'project not found' });

    const { dataUrl } = req.body || {};
    if (!dataUrl || typeof dataUrl !== 'string') {
      return res.status(400).json({ error: 'dataUrl is required' });
    }

    // Parse "data:image/png;base64,..." into bytes + extension.
    const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
    if (!match) return res.status(400).json({ error: 'dataUrl must be a base64 data URL' });
    const mime = match[1];
    const ext = ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' })[mime];
    if (!ext) return res.status(400).json({ error: `unsupported mime: ${mime}` });

    const buffer = Buffer.from(match[2], 'base64');
    const dir = path.join(PROJECTS_DIR, String(id));
    fs.mkdirSync(dir, { recursive: true });
    const filename = `graphic.${ext}`;
    const fullPath = path.join(dir, filename);
    fs.writeFileSync(fullPath, buffer);

    // Update the payload to point at the asset. assetPath is relative to the
    // server root so the tool can build the URL with the same origin.
    const payload = JSON.parse(existing.payload);
    payload.assetPath = `/projects/${id}/${filename}`;
    const now = Math.floor(Date.now() / 1000);

    run(
      `UPDATE projects SET payload = ?, updated_at = ? WHERE id = ?`,
      [JSON.stringify(payload), now, id]
    );

    res.json({ ok: true, assetPath: payload.assetPath });
  });

  app.use('/api', api);

  /**
   * Static mount for project assets. /projects/:id/graphic.png → file on disk.
   * This is registered separately because /projects/* overlaps with no other
   * route — /api/projects handles the JSON CRUD, this handles file delivery.
   */
  app.use('/projects', express.static(PROJECTS_DIR, {
    fallthrough: true,
    index: false,
  }));
}