// Browser-side client for presets and portal settings. Distinct from
// projects-client.js because presets and settings have different shapes and
// lifecycles.
//
// Migration: on first load, if localStorage has presets, push them up to the
// server and clear the local copy. From then on, the server is the source of
// truth and localStorage just remembers the last-loaded list for offline.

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

// --- presets -----------------------------------------------------------------

/**
 * List presets for a tool, newest first.
 *
 * @param {string} tool
 * @returns {Promise<Array<{id, name, tool, settings, created_at}>>}
 */
export async function listPresets(tool) {
  const { presets } = await request('GET', `/api/presets?tool=${encodeURIComponent(tool)}`);
  return presets;
}

export async function getPreset(id) {
  return request('GET', `/api/presets/${id}`);
}

export async function createPreset(name, tool, settings) {
  return request('POST', '/api/presets', { name, tool, settings });
}

export async function updatePreset(id, patch) {
  return request('PUT', `/api/presets/${id}`, patch);
}

export async function deletePreset(id) {
  return request('DELETE', `/api/presets/${id}`);
}

// --- portal settings ---------------------------------------------------------

/**
 * Fetch all portal settings. Returns a flat object. Missing keys are absent
 * (clients merge against defaults).
 */
export async function getSettings() {
  const { settings } = await request('GET', '/api/settings');
  return settings;
}

/**
 * Upsert one setting.
 */
export async function putSetting(key, value) {
  return request('PUT', '/api/settings', { key, value });
}

export async function deleteSetting(key) {
  return request('DELETE', `/api/settings/${encodeURIComponent(key)}`);
}

// --- localStorage migration --------------------------------------------------

/**
 * Push any localStorage presets up to the server. Called once on boot if
 * localStorage has entries. Idempotent: a marker key prevents repeat work.
 *
 * localStorage shape (from the existing standalone slogan generator):
 *   bulkSloganPresets = [{ name, settings }, ...]   (settings has graphicData, layout, etc.)
 *
 * Server shape (matches the route validation):
 *   { name, tool: 'slogan-generator', settings }
 *
 * Returns the number of presets migrated, or 0 if there were none or the
 * server already had a copy.
 */
export async function migrateLocalPresets() {
  const MIGRATED_KEY = 'exxy_presets_migrated';
  if (localStorage.getItem(MIGRATED_KEY) === 'done') return 0;

  const local = JSON.parse(localStorage.getItem('bulkSloganPresets') || '[]');
  if (!local.length) {
    localStorage.setItem(MIGRATED_KEY, 'done');
    return 0;
  }

  let count = 0;
  for (const entry of local) {
    try {
      await createPreset(entry.name, 'slogan-generator', entry.settings || {});
      count++;
    } catch (e) {
      // Skip duplicates or validation errors silently — migration is best-effort.
      console.warn('[exxy] preset migration skipped:', entry.name, e.message);
    }
  }

  // After successful migration, clear localStorage and remember we did it.
  localStorage.removeItem('bulkSloganPresets');
  localStorage.setItem(MIGRATED_KEY, 'done');
  return count;
}