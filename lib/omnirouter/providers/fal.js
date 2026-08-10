// fal.ai — fastest hosted inference for Flux and SDXL. The proxy-style API
// accepts a model slug, accepts the prompt and dimensions, and returns a
// direct image URL (no polling needed).

import { getKey } from '../../secrets.js';

const ENDPOINT = 'https://fal.run';

export const models = [
  { id: 'fal-ai/flux/schnell',     label: 'Flux Schnell (fal)' },
  { id: 'fal-ai/flux/dev',         label: 'Flux Dev (fal)' },
  { id: 'fal-ai/stable-diffusion-v3-medium', label: 'SD3 Medium (fal)' },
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
  const apiKey = getKey('fal');
  if (!apiKey) throw new Error('FAL_KEY not configured');

  const url = `${ENDPOINT}/${req.model}`;
  const body = {
    prompt: req.prompt,
    image_size: `${req.width ?? 1024}x${req.height ?? 1024}`,
    num_images: 1,
  };
  if (req.negativePrompt) body.negative_prompt = req.negativePrompt;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Key ${apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const t = await res.text();
    throw new Error(`fal ${res.status}: ${t.slice(0, 300)}`);
  }

  // fal returns either { images: [{ url }] } or { image: { url } } depending
  // on the model. Handle both shapes.
  const data = await res.json();
  const out = data.images?.[0]?.url || data.image?.url;
  if (!out) throw new Error('fal: no image URL in response');

  const img = await fetch(out);
  if (!img.ok) throw new Error(`fal output fetch ${img.status}`);
  const ab = await img.arrayBuffer();
  return {
    buffer: Buffer.from(ab),
    mime: img.headers.get('content-type') || 'image/png',
  };
}