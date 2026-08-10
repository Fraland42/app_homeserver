// Garment templates for the mockup generator.
//
// Two template kinds:
//   - 'tee'     — fully procedural SVG silhouette. Always available.
//   - 'hoodie'  — PNG fallback path under public/templates/hoodie/, with a
//                 procedural silhouette as a default so the tool works out of
//                 the box even without user-supplied artwork.
//
// Canvas: 4500 × 5400 (matches slogan generator). Garment is drawn centered,
// fills ~85% of the canvas width, leaves room for shadow/floor at the bottom.
//
// Colors: templates use a `garment` CSS variable the consumer fills in. This
// keeps the SVG simple and lets the host page swap colors via inline style.

export const W = 4500;
export const H = 5400;

/**
 * Resolve a hoodie template. Returns { kind, body } where body is the SVG
 * inner markup (no <svg> wrapper — composer wraps it). kind is either
 * 'procedural' or 'png-overlay'. The composer decides how to use it.
 *
 * For tee, always 'procedural'. For hoodie, prefers a PNG user has dropped
 * into public/templates/hoodie/front.png — falls back to procedural.
 *
 * @param {'tee'|'hoodie'} garment
 * @returns {{ kind: 'procedural'|'png-overlay', body: string }}
 */
export function resolveTemplate(garment) {
  if (garment === 'tee') return { kind: 'procedural', body: teeBody() };
  if (garment === 'hoodie') {
    // PNG overlay path — the composer wraps this in an <image> element.
    // If the user hasn't placed a hoodie PNG, the composer falls back to
    // procedural via hoodieBody().
    return { kind: 'png-overlay', body: '/templates/hoodie/front.png' };
  }
  return { kind: 'procedural', body: teeBody() };
}

/**
 * Procedural tee silhouette. Built from a single body path plus sleeves and a
 * crew neckline. Designed to look flat-lay at the standard Etsy/Gelato
 * product-photo angle — straight-on, no rotation.
 *
 * Returns inner SVG markup. Fill is `var(--garment, #111)`.
 */
export function teeBody() {
  const cx = W / 2;
  const top = 700;
  const bottom = H - 600;
  const shoulderY = top + 220;
  const chestY = top + 900;
  const waistY = top + 2200;

  // Body outline (left shoulder down to hem, across, up right shoulder, across neckline).
  // Combined into a single path so currentColor fills cleanly.
  const body = `
    <path d="
      M ${cx - 1100} ${shoulderY}
      C ${cx - 1500} ${shoulderY + 100}, ${cx - 1700} ${shoulderY + 250}, ${cx - 1750} ${shoulderY + 450}
      L ${cx - 1500} ${waistY + 800}
      C ${cx - 1500} ${waistY + 1000}, ${cx - 1100} ${bottom}, ${cx} ${bottom}
      C ${cx + 1100} ${bottom}, ${cx + 1500} ${waistY + 1000}, ${cx + 1500} ${waistY + 800}
      L ${cx + 1750} ${shoulderY + 450}
      C ${cx + 1700} ${shoulderY + 250}, ${cx + 1500} ${shoulderY + 100}, ${cx + 1100} ${shoulderY}
      L ${cx + 700} ${shoulderY + 30}
      C ${cx + 400} ${shoulderY - 200}, ${cx - 400} ${shoulderY - 200}, ${cx - 700} ${shoulderY + 30}
      Z
    " fill="var(--garment, #111)" />
  `;

  // Crew neckline — a slightly darker stroke to suggest the rib collar.
  const neckline = `
    <path d="
      M ${cx - 700} ${shoulderY + 30}
      C ${cx - 400} ${shoulderY - 200}, ${cx + 400} ${shoulderY - 200}, ${cx + 700} ${shoulderY + 30}
    " fill="none" stroke="var(--garment-shade, rgba(0,0,0,0.25))" stroke-width="30" stroke-linecap="round"/>
  `;

  // Sleeve seams — two diagonal lines that imply sleeve/body construction.
  const seams = `
    <path d="M ${cx - 1750} ${shoulderY + 450} L ${cx - 1100} ${shoulderY + 850}"
          fill="none" stroke="var(--garment-shade, rgba(0,0,0,0.18))" stroke-width="22" stroke-linecap="round"/>
    <path d="M ${cx + 1750} ${shoulderY + 450} L ${cx + 1100} ${shoulderY + 850}"
          fill="none" stroke="var(--garment-shade, rgba(0,0,0,0.18))" stroke-width="22" stroke-linecap="round"/>
  `;

  // Subtle shadow under the hem for product-photo realism.
  const shadow = `
    <ellipse cx="${cx}" cy="${bottom + 120}" rx="1400" ry="80" fill="rgba(0,0,0,0.18)"/>
  `;

  return body + neckline + seams + shadow;
}

/**
 * Procedural hoodie silhouette. Used as the default when the user hasn't
 * placed a PNG at /templates/hoodie/front.png. Includes hood, drawstrings,
 * kangaroo pocket, and rib cuffs/hem.
 */
export function hoodieBody() {
  const cx = W / 2;
  const top = 700;
  const bottom = H - 600;
  const shoulderY = top + 350;
  const waistY = top + 2200;

  // Hood — drapes from the neckline up and over.
  const hood = `
    <path d="
      M ${cx - 850} ${shoulderY - 50}
      C ${cx - 1100} ${top - 200}, ${cx + 1100} ${top - 200}, ${cx + 850} ${shoulderY - 50}
      C ${cx + 700} ${top + 150}, ${cx - 700} ${top + 150}, ${cx - 850} ${shoulderY - 50}
      Z
    " fill="var(--garment, #111)"/>
    <path d="
      M ${cx - 600} ${shoulderY + 100}
      C ${cx - 600} ${top + 50}, ${cx + 600} ${top + 50}, ${cx + 600} ${shoulderY + 100}
    " fill="none" stroke="var(--garment-shade, rgba(0,0,0,0.35))" stroke-width="30" stroke-linecap="round"/>
  `;

  // Body — wider sleeves than tee, slightly boxier cut.
  const body = `
    <path d="
      M ${cx - 1100} ${shoulderY}
      C ${cx - 1500} ${shoulderY + 100}, ${cx - 1700} ${shoulderY + 250}, ${cx - 1750} ${shoulderY + 450}
      L ${cx - 1500} ${waistY + 800}
      C ${cx - 1500} ${waistY + 1000}, ${cx - 1100} ${bottom}, ${cx} ${bottom}
      C ${cx + 1100} ${bottom}, ${cx + 1500} ${waistY + 1000}, ${cx + 1500} ${waistY + 800}
      L ${cx + 1750} ${shoulderY + 450}
      C ${cx + 1700} ${shoulderY + 250}, ${cx + 1500} ${shoulderY + 100}, ${cx + 1100} ${shoulderY}
      L ${cx + 850} ${shoulderY - 50}
      C ${cx + 700} ${shoulderY + 50}, ${cx - 700} ${shoulderY + 50}, ${cx - 850} ${shoulderY - 50}
      Z
    " fill="var(--garment, #111)"/>
  `;

  // Kangaroo pocket — horizontal trapezoid across the lower torso.
  const pocket = `
    <path d="
      M ${cx - 950} ${waistY - 100}
      L ${cx + 950} ${waistY - 100}
      L ${cx + 850} ${waistY + 550}
      L ${cx - 850} ${waistY + 550}
      Z
    " fill="none" stroke="var(--garment-shade, rgba(0,0,0,0.22))" stroke-width="28" stroke-linejoin="round"/>
  `;

  // Drawstrings — two thin lines hanging from the hood opening.
  const drawstrings = `
    <line x1="${cx - 200}" y1="${top + 100}" x2="${cx - 220}" y2="${shoulderY + 700}"
          stroke="var(--garment-shade, rgba(0,0,0,0.5))" stroke-width="22" stroke-linecap="round"/>
    <line x1="${cx + 200}" y1="${top + 100}" x2="${cx + 220}" y2="${shoulderY + 700}"
          stroke="var(--garment-shade, rgba(0,0,0,0.5))" stroke-width="22" stroke-linecap="round"/>
    <circle cx="${cx - 220}" cy="${shoulderY + 720}" r="40" fill="var(--garment-shade, rgba(0,0,0,0.5))"/>
    <circle cx="${cx + 220}" cy="${shoulderY + 720}" r="40" fill="var(--garment-shade, rgba(0,0,0,0.5))"/>
  `;

  // Sleeve seams + hem ribbing.
  const seams = `
    <path d="M ${cx - 1750} ${shoulderY + 450} L ${cx - 1100} ${shoulderY + 850}"
          fill="none" stroke="var(--garment-shade, rgba(0,0,0,0.18))" stroke-width="22" stroke-linecap="round"/>
    <path d="M ${cx + 1750} ${shoulderY + 450} L ${cx + 1100} ${shoulderY + 850}"
          fill="none" stroke="var(--garment-shade, rgba(0,0,0,0.18))" stroke-width="22" stroke-linecap="round"/>
    <path d="M ${cx - 1100} ${bottom - 80} Q ${cx} ${bottom + 20}, ${cx + 1100} ${bottom - 80}"
          fill="none" stroke="var(--garment-shade, rgba(0,0,0,0.22))" stroke-width="34" stroke-linecap="round"/>
  `;

  // Shadow under hem.
  const shadow = `
    <ellipse cx="${cx}" cy="${bottom + 120}" rx="1400" ry="80" fill="rgba(0,0,0,0.18)"/>
  `;

  return hood + body + pocket + drawstrings + seams + shadow;
}