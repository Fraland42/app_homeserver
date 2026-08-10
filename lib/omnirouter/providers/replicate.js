// Replicate — hosts SDXL, Flux, and dozens of community models. Async by
// design: POST creates a prediction, we poll until it succeeds, then fetch
// the output URL.

import { getKey } from '../../secrets.js';

const ENDPOINT = 'https://api.replicate.com/v1/predictions';

export const models = [
  { id: 'black-forest-labs/flux-schnell',         label: 'Flux Schnell (fast)' },
  { id: 'black-forest-labs/flux-dev',              label: 'Flux Dev' },
  { id: 'stability-ai/sdxl',                       label: 'SDXL' },
  { id: 'bytedance/sdxl-lightning-4step',          label: 'SDXL Lightning 4-step' },
];

const POLL_INTERVAL_MS = 1500;
const POLL_TIMEOUT_MS  = 120_000;

/**
 * @param {{
 *   model: string,           // full slug like 'black-forest-labs/flux-schnell'
 *   prompt: string,
 *   negativePrompt?: string,
 *   width?: number,
 *   height?: number,
 * }} req
 * @returns {Promise<{buffer: Buffer, mime: string}>}
 */
export async function generate(req) {
  const apiKey = getKey('replicate');
  if (!apiKey) throw new Error('REPLICATE_API_TOKEN not configured');

  // Replicate expects versioned model identifiers for most models, but accepts
  // the canonical slug for the latest version. We use the slug form.
  const [owner, name] = req.model.split('/');
  const modelIdentifier = `${owner}/${name}`;

  const input = {
    prompt: req.prompt,
    width: req.width ?? 1024,
    height: req.height ?? 1024,
  };
  if (req.negativePrompt) input.negative_prompt = req.negativePrompt;

  const create = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Token ${apiKey}`,
      'Content-Type': 'application/json',
      Prefer: 'wait',
    },
    body: JSON.stringify({ model: modelIdentifier, input }),
  });

  if (!create.ok) {
    const t = await create.text();
    throw new Error(`replicate create ${create.status}: ${t.slice(0, 300)}`);
  }

  let prediction = await create.json();

  // Prefer: wait gives us the result inline if it's fast enough. Otherwise poll.
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  while (prediction.status !== 'succeeded' && prediction.status !== 'failed') {
    if (Date.now() > deadline) throw new Error('replicate: polling timeout');
    await new Promise(r => setTimeout(r, POLL_INTERVAL_MS));
    const poll = await fetch(prediction.urls.get, {
      headers: { Authorization: `Token ${apiKey}` },
    });
    if (!poll.ok) throw new Error(`replicate poll ${poll.status}`);
    prediction = await poll.json();
  }

  if (prediction.status === 'failed') {
    throw new Error(`replicate failed: ${prediction.error || 'unknown error'}`);
  }

  const outputUrl = Array.isArray(prediction.output)
    ? prediction.output[0]
    : prediction.output;
  if (!outputUrl) throw new Error('replicate: empty output');

  const imgRes = await fetch(outputUrl);
  if (!imgRes.ok) throw new Error(`replicate output fetch ${imgRes.status}`);
  const ab = await imgRes.arrayBuffer();
  const mime = imgRes.headers.get('content-type') || 'image/png';
  return { buffer: Buffer.from(ab), mime };
}