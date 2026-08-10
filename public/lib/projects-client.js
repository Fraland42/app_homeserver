// Browser-side project library client. Used by all tools to save, load, and
// list projects from the server. Each tool passes its own payload shape —
// the server is opaque to what the payload contains, only that it's JSON.
//
// Scratch auto-save: every call to saveScratch() upserts a project named
// 'last-session-<tool>'. Tools call this on Generate and on significant
// control changes (debounced). On load, tools first try the scratch project
// to restore "where you were", then offer a list of named projects.

const SCRATCH_PREFIX = 'last-session-';

async function request(method, url, body) {
  const init = { method, headers: {} };
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const res = await fetch(url, init);
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
  if (!res.ok) {
    throw new Error(data.error || `${method} ${url} → HTTP ${res.status}`);
  }
  return data;
}

/**
 * List projects for a tool, newest first. Pass { scratch: true } to get only
 * the auto-save scratch project.
 *
 * @param {string} tool
 * @param {{scratch?: boolean}} [opts]
 * @returns {Promise<Array<{id, name, tool, payload, created_at, updated_at}>>}
 */
export async function listProjects(tool, opts = {}) {
  const params = new URLSearchParams({ tool });
  if (opts.scratch) params.set('scratch', '1');
  const { projects } = await request('GET', `/api/projects?${params}`);
  return projects;
}

/**
 * Fetch a single project by id.
 *
 * @param {number} id
 * @returns {Promise<object>}
 */
export async function getProject(id) {
  return request('GET', `/api/projects/${id}`);
}

/**
 * Save the current state as a new project. Returns the created project.
 *
 * @param {string} name
 * @param {string} tool
 * @param {object} payload
 * @returns {Promise<object>}
 */
export async function createProject(name, tool, payload) {
  return request('POST', '/api/projects', { name, tool, payload });
}

/**
 * Replace an existing project's name and/or payload.
 *
 * @param {number} id
 * @param {{name?: string, payload?: object}} patch
 * @returns {Promise<object>}
 */
export async function updateProject(id, patch) {
  return request('PUT', `/api/projects/${id}`, patch);
}

/**
 * Delete a project + its asset directory on the server.
 *
 * @param {number} id
 * @returns {Promise<{ok: true, id: number}>}
 */
export async function deleteProject(id) {
  return request('DELETE', `/api/projects/${id}`);
}

/**
 * Upload a graphic for a project. Accepts the data: URL the tools already
 * hold in memory. Updates the payload's assetPath server-side.
 *
 * @param {number} id
 * @param {string} dataUrl
 * @returns {Promise<{ok: true, assetPath: string}>}
 */
export async function uploadAsset(id, dataUrl) {
  return request('POST', `/api/projects/${id}/asset`, { dataUrl });
}

/**
 * Save the current state as the tool's scratch auto-save project. Creates
 * the scratch on first call, updates in place thereafter. Returns the
 * scratch project (with id so the caller can upload its asset).
 *
 * @param {string} tool
 * @param {object} payload
 * @returns {Promise<object>}
 */
export async function saveScratch(tool, payload) {
  const name = `${SCRATCH_PREFIX}${tool}`;
  const existing = await listProjects(tool, { scratch: true });
  if (existing.length > 0) {
    return updateProject(existing[0].id, { payload });
  }
  return createProject(name, tool, payload);
}

/**
 * Restore from the scratch auto-save if one exists. Returns the payload, or
 * null if no scratch project was found.
 *
 * @param {string} tool
 * @returns {Promise<object|null>}
 */
export async function loadScratch(tool) {
  const existing = await listProjects(tool, { scratch: true });
  return existing[0]?.payload || null;
}