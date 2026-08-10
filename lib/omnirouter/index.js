// OmniRouter — unified AI provider dispatcher.
//
// Public surface:
//   dispatchText({ provider, model, messages, ...opts })   -> { text, usage, model }
//   dispatchImage({ provider, model, prompt, ...opts })    -> { url, model }
//   listModels()                                          -> ModelCatalog
//
// Adapters live in ./providers/. Adding a new provider = adding a file there
// and registering it in ./registry.js. No other file changes.

import { listModels as registryList, getAdapter } from './registry.js';
import { stageImage } from './staging.js';

/**
 * Dispatch a text/chat completion to the named provider.
 *
 * @param {{
 *   provider: 'openai'|'anthropic',
 *   model: string,
 *   messages: Array<{role: 'system'|'user'|'assistant', content: string}>,
 *   temperature?: number,
 *   maxTokens?: number,
 * }} req
 * @returns {Promise<{text: string, usage: object, model: string}>}
 */
export async function dispatchText(req) {
  const adapter = getAdapter(req.provider);
  if (!adapter) throw new Error(`unknown provider: ${req.provider}`);
  if (adapter.kind !== 'text') {
    throw new Error(`provider ${req.provider} does not support text generation`);
  }
  return adapter.generate(req);
}

/**
 * Dispatch an image generation to the named provider.
 *
 * @param {{
 *   provider: 'stability'|'replicate'|'together'|'fal',
 *   model: string,
 *   prompt: string,
 *   negativePrompt?: string,
 *   width?: number,
 *   height?: number,
 * }} req
 * @returns {Promise<{url: string, model: string}>}
 */
export async function dispatchImage(req) {
  const adapter = getAdapter(req.provider);
  if (!adapter) throw new Error(`unknown provider: ${req.provider}`);
  if (adapter.kind !== 'image') {
    throw new Error(`provider ${req.provider} does not support image generation`);
  }

  const { buffer, mime } = await adapter.generate(req);
  const staged = await stageImage(buffer, mime, {
    provider: req.provider,
    model: req.model,
    prompt: req.prompt,
  });
  return { url: staged.url, model: req.model };
}

/**
 * Return the catalog of models the server can actually call right now —
 * filtered by configured API keys and the optional OMNIROUTER_MODEL_ALLOWLIST.
 *
 * @returns {Array<{provider: string, kind: 'text'|'image', id: string, label: string}>}
 */
export function listModels() {
  return registryList();
}