// OpenAI chat adapter. Uses the Responses API — current as of Node 24's fetch.

import { getKey } from '../../secrets.js';

const ENDPOINT = 'https://api.openai.com/v1/chat/completions';

export const models = [
  { id: 'gpt-4o',          label: 'GPT-4o' },
  { id: 'gpt-4o-mini',     label: 'GPT-4o mini' },
  { id: 'gpt-4.1',         label: 'GPT-4.1' },
  { id: 'gpt-4.1-mini',    label: 'GPT-4.1 mini' },
  { id: 'o3-mini',         label: 'o3-mini (reasoning)' },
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
  const apiKey = getKey('openai');
  if (!apiKey) throw new Error('OPENAI_API_KEY not configured');

  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: req.model,
      messages: req.messages,
      temperature: req.temperature ?? 0.7,
      max_tokens: req.maxTokens ?? 1024,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`openai ${res.status}: ${errText.slice(0, 300)}`);
  }

  const data = await res.json();
  return {
    text: data.choices?.[0]?.message?.content ?? '',
    usage: data.usage ?? {},
    model: data.model ?? req.model,
  };
}