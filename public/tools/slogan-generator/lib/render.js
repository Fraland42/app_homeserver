// SVG rendering for the bulk slogan generator.
// Pure functions — no DOM, no globals. Works in browser and Node.
//
// Canvas: 4500 × 5400 (300 DPI POD standard). All sizing is in absolute pixels
// of that canvas; thumbnails in the host page CSS-scale the same SVG.

export const W = 4500;
export const H = 5400;

/**
 * Strip characters that would break SVG text. We keep quotes converted so the
 * resulting markup is still readable when pasted into an editor.
 */
export function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Turn "Raised on sweet tea and Jesus" into "raised-on-sweet-tea-and-jesus".
 * Used as the PNG filename.
 */
export function slug(s) {
  return String(s)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .slice(0, 100) || 'design';
}

/** Apply the user's text-transform choice (None / UPPERCASE / lowercase). */
export function transformText(s, t) {
  if (t === 'UPPERCASE') return String(s).toUpperCase();
  if (t === 'lowercase') return String(s).toLowerCase();
  return String(s);
}

/**
 * Greedy word-wrap into lines no longer than `max` characters. Good enough
 * for short slogans; longer copy should use the line-by-line `\n` form.
 */
export function wrapText(s, max) {
  const words = String(s).split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (test.length > max) {
      if (line) lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function fontFamily(f) {
  return `'${f}', sans-serif`;
}

const HEAVY_FONTS = new Set(['Bebas Neue', 'Anton', 'Archivo Black', 'Bungee']);

/**
 * Build an SVG path d-string for the chosen text effect. The path is what the
 * text follows when rendered with <textPath>.
 */
export function curvePath(effect, intensity, cx, cy, rx, ry) {
  const d = Math.max(0, Math.min(100, intensity)) / 100;
  switch (effect) {
    case 'Arch Up':
      return `M ${cx - rx} ${cy} Q ${cx} ${cy - ry * (0.15 + 0.95 * d)} ${cx + rx} ${cy}`;
    case 'Arch Down':
      return `M ${cx - rx} ${cy} Q ${cx} ${cy + ry * (0.15 + 0.95 * d)} ${cx + rx} ${cy}`;
    case 'Wave':
      return `M ${cx - rx} ${cy} C ${cx - rx * 0.55} ${cy - ry * d} ${cx - rx * 0.2} ${cy + ry * d} ${cx} ${cy} S ${cx + rx * 0.55} ${cy - ry * d} ${cx + rx} ${cy}`;
    default:
      return `M ${cx - rx} ${cy} L ${cx + rx} ${cy}`;
  }
}

/**
 * Render a single block of text as inline SVG markup.
 *
 * @param {string} text          — the raw string (will be transformed + escaped)
 * @param {object} opt
 * @param {string} opt.font
 * @param {string} opt.color
 * @param {number} opt.size      — % of W (so 11 means font-size = W*0.11)
 * @param {number} opt.letter    — letter-spacing px; multiplied by 8 inside
 * @param {string} opt.transform — 'None' | 'UPPERCASE' | 'lowercase'
 * @param {string} opt.effect    — 'Straight' | 'Arch Up' | 'Arch Down' | 'Circle' | 'Wave'
 * @param {number} opt.curve     — 0–100
 * @param {number} opt.x
 * @param {number} opt.y
 * @param {number} opt.rx
 * @param {number} opt.ry
 * @param {string} [opt.id]
 * @param {boolean} [opt.isSub]
 */
export function textSvg(text, opt) {
  const size = W * (opt.size / 100);
  const color = opt.color;
  const ls = opt.letter;
  const transformed = transformText(text, opt.transform);
  const weight = HEAVY_FONTS.has(opt.font) ? 700 : 400;
  const s = esc(transformed);
  const ff = fontFamily(opt.font);
  const lsPx = ls * 8;

  if (opt.effect === 'Straight') {
    const lines = wrapText(s, opt.isSub ? 28 : 34);
    const lineH = size * 1.05;
    const tspans = lines
      .map((l, i) => `<tspan x="${opt.x}" dy="${i ? lineH : -((lines.length - 1) * lineH) / 2}">${l}</tspan>`)
      .join('');
    return `<text x="${opt.x}" y="${opt.y}" text-anchor="middle" fill="${color}" font-family="${ff}" font-size="${size}" font-weight="${weight}" letter-spacing="${lsPx}" dominant-baseline="middle">${tspans}</text>`;
  }

  const id = opt.id || `p${Math.random().toString(36).slice(2)}`;

  if (opt.effect === 'Circle') {
    const r = Math.min(W, H) * 0.365;
    return `<defs><path id="${id}" d="M ${W / 2} ${H / 2 - r} a ${r} ${r} 0 1 1 0 ${2 * r} a ${r} ${r} 0 1 1 0 ${-2 * r}"/></defs><text fill="${color}" font-family="${ff}" font-size="${size}" font-weight="${weight}" letter-spacing="${lsPx}"><textPath href="#${id}" startOffset="25%" text-anchor="middle">${s}</textPath></text>`;
  }

  const d = curvePath(opt.effect, opt.curve, W / 2, opt.y, opt.rx, opt.ry);
  return `<defs><path id="${id}" d="${d}" fill="none"/></defs><text fill="${color}" font-family="${ff}" font-size="${size}" font-weight="${weight}" letter-spacing="${lsPx}"><textPath href="#${id}" startOffset="50%" text-anchor="middle">${s}</textPath></text>`;
}

/**
 * Build a full 4500×5400 SVG for one slogan + the user's settings.
 *
 * @param {string} slogan
 * @param {object} st             — see settings shape used elsewhere in the app
 * @param {string} [st.graphicData] — data: URL of the uploaded/AI graphic
 * @param {number} st.graphicSize
 * @param {number} st.graphicY
 * @param {'left'|'center'|'right'} st.align
 * @param {string} st.subtext
 * @param {'Above Graphic'|'Below Graphic'} st.position
 * @param {string} st.layout
 * @param {string} st.font
 * @param {string} st.color
 * @param {number} st.fontSize
 * @param {number} st.letter
 * @param {string} st.transform
 * @param {string} st.effect
 * @param {number} st.curve
 * @param {string} st.subFont
 * @param {string} st.subColor
 * @param {number} st.subSize
 * @param {number} st.subLetter
 * @param {string} st.subTransform
 * @param {string} st.subEffect
 * @param {number} st.subCurve
 * @returns {string}               — complete <svg> markup
 */
export function buildSvg(slogan, st) {
  const sub = (st.subtext || '').trim();
  const gSize = W * (st.graphicSize / 100);
  const gy = H * (st.graphicY / 100);
  const gx = st.align === 'left'
    ? gSize * 0.62
    : st.align === 'right'
      ? W - gSize * 0.62
      : W / 2;

  let mainY = st.position === 'Above Graphic' ? H * 0.25 : H * 0.78;
  let graphicY = st.position === 'Above Graphic' ? H * 0.57 : H * 0.37;
  if (st.layout === 'Circle Badge') {
    mainY = H * 0.5;
    graphicY = H * 0.5;
  }

  const mainOpt = {
    font: st.font,
    color: st.color,
    size: st.fontSize,
    letter: st.letter,
    transform: st.transform,
    effect: st.effect,
    curve: st.curve,
    x: W / 2,
    y: mainY,
    rx: W * 0.38,
    ry: H * 0.13,
  };
  const subOpt = {
    font: st.subFont,
    color: st.subColor,
    size: st.subSize,
    letter: st.subLetter,
    transform: st.subTransform,
    effect: st.subEffect,
    curve: st.subCurve,
    x: W / 2,
    y: H * 0.86,
    rx: W * 0.34,
    ry: H * 0.08,
    isSub: true,
  };
  if (st.layout === 'Circle Badge') {
    mainOpt.effect = 'Circle';
    mainOpt.y = H * 0.5;
    subOpt.effect = 'Straight';
  }

  const imageTag = st.graphicData
    ? `<image href="${st.graphicData}" x="${gx - gSize / 2}" y="${graphicY - gSize / 2}" width="${gSize}" height="${gSize}" preserveAspectRatio="xMidYMid meet"/>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${imageTag}${textSvg(slogan, mainOpt)}${sub ? textSvg(sub, subOpt) : ''}</svg>`;
}