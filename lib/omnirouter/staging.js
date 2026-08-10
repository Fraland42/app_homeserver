// Stages generated image bytes under public/tmp/ and returns a fetchable URL.
// Files are named with a content hash so the same prompt re-uses the same
// stage. Cleanup runs on boot — anything older than 24h is removed.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import crypto from 'node:crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STAGE_DIR = path.resolve(__dirname, '..', '..', 'public', 'tmp');

fs.mkdirSync(STAGE_DIR, { recursive: true });

const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MIME_EXT = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

/**
 * Write an image buffer to the staging dir. Returns the public URL.
 *
 * @param {Buffer} buffer
 * @param {string} mime
 * @param {{provider: string, model: string, prompt: string}} meta
 * @returns {{url: string, filename: string}}
 */
export async function stageImage(buffer, mime, meta) {
  const ext = MIME_EXT[mime] || 'bin';
  const hash = crypto
    .createHash('sha256')
    .update(buffer)
    .update(meta.prompt)
    .update(meta.model)
    .digest('hex')
    .slice(0, 16);
  const filename = `${meta.provider}-${hash}.${ext}`;
  const fullPath = path.join(STAGE_DIR, filename);

  // Same prompt + same model + same bytes → same file. Cheap dedupe.
  if (!fs.existsSync(fullPath)) {
    fs.writeFileSync(fullPath, buffer);
  }

  return { url: `/tmp/${filename}`, filename };
}

/** Sweep the staging dir. Called from server boot. */
export function sweepStaging() {
  if (!fs.existsSync(STAGE_DIR)) return;
  const now = Date.now();
  let removed = 0;
  for (const entry of fs.readdirSync(STAGE_DIR)) {
    const p = path.join(STAGE_DIR, entry);
    try {
      const stat = fs.statSync(p);
      if (now - stat.mtimeMs > MAX_AGE_MS) {
        fs.unlinkSync(p);
        removed++;
      }
    } catch { /* ignore — file raced out */ }
  }
  if (removed) console.log(`[exxy] swept ${removed} stale staged image(s)`);
}