// Mockup composer — places a transparent design onto a garment silhouette
// and returns a complete 4500×5400 SVG ready for html2canvas export.
//
// Chest position is garment-specific. Tee designs sit slightly higher than
// hoodie designs because the hoodie's kangaroo pocket claims the lower torso.

import { W, H, resolveTemplate, teeBody, hoodieBody } from './garments.js';

/**
 * Chest rectangle for each garment, expressed as [x, y, w, h] of the design
 * placement area. The transparent PNG is fitted to this rectangle while
 * preserving its aspect ratio.
 */
const CHEST = {
  tee:    { x: W * 0.32, y: H * 0.22, w: W * 0.36, h: H * 0.40 },
  hoodie: { x: W * 0.32, y: H * 0.28, w: W * 0.36, h: H * 0.36 },
};

/**
 * Compose a mockup SVG.
 *
 * @param {object} req
 * @param {string} req.designUrl  — data: URL or /tmp path of the transparent design
 * @param {'tee'|'hoodie'} req.garment
 * @param {string} req.color      — hex color for the garment body
 * @param {number} req.scale      — 0.5–1.5, multiplier on the chest rectangle
 * @param {number} req.dy         — -200..200, vertical nudge (px in canvas coords)
 * @param {string} [req.pngHoodie] — optional override PNG path for hoodie
 * @returns {string}              — complete <svg> markup
 */
export function buildMockupSvg(req) {
  const garment = req.garment === 'hoodie' ? 'hoodie' : 'tee';
  const chest = CHEST[garment];

  // Scale the chest rectangle around its center, then nudge vertically.
  const cx = chest.x + chest.w / 2;
  const cy = chest.y + chest.h / 2 + (req.dy || 0);
  const w = chest.w * (req.scale || 1);
  const h = chest.h * (req.scale || 1);
  const x = cx - w / 2;
  const y = cy - h / 2;

  const color = req.color || '#111111';
  const designHref = req.designUrl || '';

  // Garment SVG: inline style sets the garment color and shade on the root.
  const garmentStyle = `--garment:${color};--garment-shade:rgba(0,0,0,0.25)`;

  let garmentMarkup;
  const tpl = resolveTemplate(garment);
  if (tpl.kind === 'png-overlay' && garment === 'hoodie') {
    // User has dropped a hoodie PNG into public/templates/. If req.pngHoodie
    // is set (from the loader's existence check), use it; otherwise we fall
    // through to the procedural silhouette so the tool never fails to render.
    const png = req.pngHoodie || null;
    if (png) {
      garmentMarkup = `<image href="${png}" x="${W * 0.15}" y="${H * 0.10}" width="${W * 0.70}" height="${H * 0.78}" preserveAspectRatio="xMidYMid meet"/>`;
    } else {
      garmentMarkup = hoodieBody();
    }
  } else {
    garmentMarkup = garment === 'hoodie' ? hoodieBody() : teeBody();
  }

  // Design overlay — the user's transparent PNG composited at the chest.
  const design = designHref
    ? `<image href="${designHref}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet"/>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <g style="${garmentStyle}">${garmentMarkup}</g>
    ${design}
  </svg>`;
}

/**
 * Slug for mockup filenames: e.g. "tee-black-design-raised-on-sweet-tea".
 *
 * @param {{ garment: string, color: string, designSlug: string }} parts
 * @returns {string}
 */
export function mockupSlug(parts) {
  const colorName = (parts.color || '').replace('#', '').toLowerCase().slice(0, 6) || 'custom';
  return `${parts.garment}-${colorName}-${parts.designSlug}`.slice(0, 100);
}