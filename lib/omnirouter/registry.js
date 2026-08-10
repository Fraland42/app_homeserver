// Provider registry. Single source of truth for which providers exist, what
// models they expose, and which ones are reachable right now (key present + not
// allowlisted out).
//
// Adding a provider = import its adapter + add an entry to ADAPTERS. Models are
// declared statically because self-hosted users want predictable, reviewable
// catalogs — not "whatever the API returned today".

import { configuredProviders, getKey } from '../secrets.js';
import * as openai from './providers/openai.js';
import * as anthropic from './providers/anthropic.js';
import * as stability from './providers/stability.js';
import * as replicate from './providers/replicate.js';
import * as together from './providers/together.js';
import * as fal from './providers/fal.js';

const ADAPTERS = {
  openai: { module: openai, kind: 'text' },
  anthropic: { module: anthropic, kind: 'text' },
  stability: { module: stability, kind: 'image' },
  replicate: { module: replicate, kind: 'image' },
  together: { module: together, kind: 'image' },
  fal: { module: fal, kind: 'image' },
};

/**
 * Read OMNIROUTER_MODEL_ALLOWLIST. Comma-separated list like
 * "openai:gpt-4o,stability:sd3-large". Empty = all models allowed.
 */
function readAllowlist() {
  const raw = process.env.OMNIROUTER_MODEL_ALLOWLIST?.trim();
  if (!raw) return null;
  const out = new Set();
  for (const entry of raw.split(',')) {
    const [provider, ...rest] = entry.split(':');
    if (provider && rest.length) {
      out.add(`${provider.trim()}:${rest.join(':').trim()}`);
    }
  }
  return out;
}

const ALLOWLIST = readAllowlist();

function isAllowed(provider, modelId) {
  if (!ALLOWLIST) return true;
  return ALLOWLIST.has(`${provider}:${modelId}`);
}

/**
 * Return the adapter for a provider id, or undefined if unknown.
 * Callers (dispatchText/dispatchImage) decide what to do with a missing key.
 */
export function getAdapter(providerId) {
  const entry = ADAPTERS[providerId];
  if (!entry) return undefined;
  return {
    id: providerId,
    kind: entry.kind,
    ...entry.module,
  };
}

/**
 * Build the model catalog. A model appears only if:
 *   1. Its provider's API key is configured (lib/secrets.js).
 *   2. It is not excluded by OMNIROUTER_MODEL_ALLOWLIST.
 *
 * @returns {Array<{provider: string, kind: 'text'|'image', id: string, label: string}>}
 */
export function listModels() {
  const configured = new Set(configuredProviders());
  const out = [];
  for (const [providerId, entry] of Object.entries(ADAPTERS)) {
    if (!configured.has(providerId)) continue;
    for (const model of entry.module.models) {
      if (!isAllowed(providerId, model.id)) continue;
      out.push({
        provider: providerId,
        kind: entry.kind,
        id: model.id,
        label: model.label,
      });
    }
  }
  return out;
}

/** Convenience for routes that want the raw provider→key map without leaking it. */
export function providerHasKey(providerId) {
  return getKey(providerId) !== null;
}