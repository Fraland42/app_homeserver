// Server-side API key store. Stage 3's OmniRouter and any future AI call paths
// read keys exclusively through getKey(provider) — never via process.env directly
// — so Stage 7's auth can wrap this with per-user scoping without refactoring
// every call site.

const REQUIRED = ['SESSION_SECRET'];
const OPTIONAL = [
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'STABILITY_API_KEY',
  'REPLICATE_API_TOKEN',
  'TOGETHER_API_KEY',
  'FAL_KEY',
];

/**
 * Validate environment at boot. Required keys that are missing or still set to
 * the placeholder value in .env.example fail the process loud — silent defaults
 * are how API keys leak into git or ship empty to production.
 */
export function validateSecrets() {
  const missing = [];
  for (const key of REQUIRED) {
    if (!process.env[key] || process.env[key].startsWith('replace-me')) {
      missing.push(key);
    }
  }
  if (missing.length) {
    console.error(
      `[exxy] missing required env vars: ${missing.join(', ')}\n` +
      '       Copy .env.example to .env and fill them in.'
    );
    process.exit(1);
  }

  const present = OPTIONAL.filter(k => process.env[k]);
  console.log(`[exxy] secrets ok — ${present.length} AI provider key(s) loaded`);
}

/**
 * Return the API key for a provider, or null if not configured. Callers must
 * handle null — a missing key is not an error, it's a configuration choice.
 *
 * @param {'openai'|'anthropic'|'stability'} provider
 * @returns {string|null}
 */
export function getKey(provider) {
  const map = {
    openai: process.env.OPENAI_API_KEY,
    anthropic: process.env.ANTHROPIC_API_KEY,
    stability: process.env.STABILITY_API_KEY,
    replicate: process.env.REPLICATE_API_TOKEN,
    together: process.env.TOGETHER_API_KEY,
    fal: process.env.FAL_KEY,
  };
  const key = map[provider];
  return key && key.length > 0 ? key : null;
}

/**
 * List providers that actually have a key configured. The Stage 3 OmniRouter
 * UI uses this to only show models it can call.
 *
 * @returns {string[]}
 */
export function configuredProviders() {
  return Object.entries({
    openai: process.env.OPENAI_API_KEY,
    anthropic: process.env.ANTHROPIC_API_KEY,
    stability: process.env.STABILITY_API_KEY,
    replicate: process.env.REPLICATE_API_TOKEN,
    together: process.env.TOGETHER_API_KEY,
    fal: process.env.FAL_KEY,
  })
    .filter(([, v]) => v && v.length > 0)
    .map(([k]) => k);
}