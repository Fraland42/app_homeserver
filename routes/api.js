// /api/* routes. OmniRouter endpoints (text + image), model catalog, and the
// /api/status probe used by the portal index.

import { Router } from 'express';
import { configuredProviders } from '../lib/secrets.js';
import { listModels, providerHasKey } from '../lib/omnirouter/registry.js';
import { dispatchText, dispatchImage } from '../lib/omnirouter/index.js';
import { sweepStaging } from '../lib/omnirouter/staging.js';

export function registerApiRoutes(app) {
  const api = Router();

  /**
   * GET /api/status — public probe. No secrets leaked; only provider presence
   * (boolean) and the installed tools list.
   */
  api.get('/status', (_req, res) => {
    res.json({
      providers: configuredProviders(),
      tools: ['slogan-generator', 'mockup-generator'],
    });
  });

  /**
   * GET /api/omnirouter/models — full model catalog filtered by configured
   * keys + OMNIROUTER_MODEL_ALLOWLIST. Tools call this on load to populate
   * their model dropdowns.
   */
  api.get('/omnirouter/models', (_req, res) => {
    res.json({
      models: listModels(),
      providers: configuredProviders(),
    });
  });

  /**
   * POST /api/generate/text — chat completion via OpenAI or Anthropic.
   * Body: { provider, model, messages, temperature?, maxTokens? }
   * Res:  { text, usage, model }
   */
  api.post('/generate/text', async (req, res) => {
    const { provider, model, messages, temperature, maxTokens } = req.body || {};
    if (!provider || !model || !Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: 'provider, model, and non-empty messages are required' });
    }
    if (!providerHasKey(provider)) {
      return res.status(503).json({ error: `provider ${provider} has no API key configured` });
    }

    try {
      const result = await dispatchText({ provider, model, messages, temperature, maxTokens });
      res.json(result);
    } catch (err) {
      console.error('[omnirouter text]', err.message);
      res.status(502).json({ error: err.message });
    }
  });

  /**
   * POST /api/generate/image — image generation via Stability / Replicate /
   * Together / fal. Body: { provider, model, prompt, negativePrompt?, width?, height? }
   * Res:  { url, model }
   */
  api.post('/generate/image', async (req, res) => {
    const { provider, model, prompt, negativePrompt, width, height } = req.body || {};
    if (!provider || !model || !prompt) {
      return res.status(400).json({ error: 'provider, model, and prompt are required' });
    }
    if (!providerHasKey(provider)) {
      return res.status(503).json({ error: `provider ${provider} has no API key configured` });
    }

    try {
      const result = await dispatchImage({ provider, model, prompt, negativePrompt, width, height });
      res.json(result);
    } catch (err) {
      console.error('[omnirouter image]', err.message);
      res.status(502).json({ error: err.message });
    }
  });

  app.use('/api', api);

  // Sweep stale staged images on every route registration (i.e. once at boot).
  sweepStaging();
}