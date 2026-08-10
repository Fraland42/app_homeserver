// Together AI — Flux and SDXL at competitive prices. Returns base64 image
// data inline, which is friendlier for a one-shot sync call than Replicate's
// polling model.

import { getKey } from '../../secrets.js';

const ENDPOINT = 'https://api.together.xyz/v1/images/generations';

export const models = [
  { id: 'black-forest-labs/FLUX.1-schnell-Free',  label: 'Flux Schnell Free' },
  { id: 'black-forest-labs/FLUX.1-schnell',       label: 'Flux Schnell' },
  { id: 'black-forest-labs/FLUX.1-dev',           label: 'Flux Dev' },
  { id: 'stabilityai/stable-diffusion-xl-base-1.0', label: 'SDXL Base 1.0' },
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
  const apiKey = getKey('together');
  if (!apiKey) throw new Error('TOGETHER_API_KEY not configured');

  const body = {
    model: req.model,
    prompt: req.prompt,
    width: req.width ?? 1024,
    height: req.height ?? 1024,
    steps: 4,
    response_format: 'b64_json',
  };
  if (req.negativePrompt) body.negative_prompt = req.negativePrompt;

  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const t = await res.text();
    throw new Error(`together ${res.status}: ${t.slice(0, 300)}`);
  }

  const data = await res.json();
  const b64 = data.data?.[0]?.b64_json;
  if (!b64) throw new Error('together: empty b64 response');
  return {
    buffer: Buffer.from(b64, 'base64'),
    mime: 'image/png',
  };
}