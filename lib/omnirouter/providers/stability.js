// Stability AI — Stable Image Core / SD3 family.
//
// REST v2beta endpoint. Returns image bytes directly; we return { buffer, mime }
// to staging.js.

import { getKey } from '../../secrets.js';

const ENDPOINT = 'https://api.stability.ai/v2beta/stable-image/generate/core';

export const models = [
  { id: 'core',          label: 'Stable Image Core (fast)' },
  { id: 'ultra',         label: 'Stable Image Ultra' },
  { id: 'sd3.5-large',   label: 'SD3.5 Large' },
];

/**
 * @param {{
 *   model: string,
 *   prompt: string,
 *   negativePrompt?: string,
 *   width?: number,
 *   height?: number,
 * }} req
 * @returns {Promise<{buffer: Buffer, mime: string}>}
 */
export async function generate(req) {
  const apiKey = getKey('stability');
  if (!apiKey) throw new Error('STABILITY_API_KEY not configured');

  // 'core' is the cheap fast model; the others route through the SD3 endpoint.
  const isCore = req.model === 'core';
  const url = isCore
    ? 'https://api.stability.ai/v2beta/stable-image/generate/core'
    : `https://api.stability.ai/v2beta/stable-image/generate/${req.model}`;

  const form = new FormData();
  form.append('prompt', req.prompt);
  form.append('output_format', 'png');
  if (req.negativePrompt) form.append('negative_prompt', req.negativePrompt);
  if (req.width)  form.append('width',  String(req.width));
  if (req.height) form.append('height', String(req.height));
  if (!isCore) {
    form.append('mode', 'text-to-image');
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: 'image/*',
    },
    body: form,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`stability ${res.status}: ${errText.slice(0, 300)}`);
  }

  const ab = await res.arrayBuffer();
  return { buffer: Buffer.from(ab), mime: 'image/png' };
}