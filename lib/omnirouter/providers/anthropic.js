// Anthropic Messages API adapter. System prompt is passed separately from the
// messages array per Anthropic's API shape.

import { getKey } from '../../secrets.js';

const ENDPOINT = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_VERSION = '2023-06-01';

export const models = [
  { id: 'claude-opus-4-5',       label: 'Claude Opus 4.5' },
  { id: 'claude-sonnet-4-5',     label: 'Claude Sonnet 4.5' },
  { id: 'claude-haiku-4-5',      label: 'Claude Haiku 4.5' },
];

/**
 * @param {{
 *   model: string,
 *   messages: Array<{role: string, content: string}>,
 *   temperature?: number,
 *   maxTokens?: number,
 * }} req
 * @returns {Promise<{text: string, usage: object, model: string}>}
 */
export async function generate(req) {
  const apiKey = getKey('anthropic');
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY not configured');

  // Split system messages out — Anthropic takes them as a top-level field.
  const systemParts = [];
  const convo = [];
  for (const m of req.messages) {
    if (m.role === 'system') systemParts.push(m.content);
    else convo.push({ role: m.role, content: m.content });
  }

  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': ANTHROPIC_VERSION,
    },
    body: JSON.stringify({
      model: req.model,
      system: systemParts.join('\n\n') || undefined,
      messages: convo,
      max_tokens: req.maxTokens ?? 1024,
      temperature: req.temperature ?? 0.7,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`anthropic ${res.status}: ${errText.slice(0, 300)}`);
  }

  const data = await res.json();
  const text = (data.content || [])
    .filter(b => b.type === 'text')
    .map(b => b.text)
    .join('');

  return {
    text,
    usage: data.usage ?? {},
    model: data.model ?? req.model,
  };
}