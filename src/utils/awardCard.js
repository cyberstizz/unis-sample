// Draws a winner's share card on a canvas, from the card data
// GET /v1/awards/{id}/card returns. Used by the award page (/award/:id) and
// Admin → Announcements.
//
// Two shapes:
//   story  1080×1920 (9:16), for Instagram/TikTok stories. Everything sits
//          inside the middle, clear of the ~250px top and bottom strips the
//          apps cover with their own buttons.
//   post   1080×1350 (4:5), Instagram's portrait post.
// The colours follow the viewer's theme (the same seven as the app), with
// that theme's wordmark.
//
// The picture: a song's cover art, or the artist's photo in a ring. Winners
// under 17 have no photo (the server leaves it out), so they get their first
// initial on a theme-coloured tile; so does anyone whose picture can't load.
// Pictures come from the media bucket, whose CORS rules allow the Unis sites,
// so they're fetched with crossOrigin and the card can still be saved.
//
// ★ Foil (Dec 2026): the picture wears its award's foil, frozen at its best
// angle (the same four as the live card, utils/foil.js): Chrome (Day),
// Prism (Week), Gold (Month, Quarter, Half-Year), Cosmos (Year). A foil
// edge, and a badge with the foil's name and the award's number (№ 048).

import { buildUrl } from './buildUrl';
import { FOIL_TIERS, tierForInterval } from './foil';

export const CARD_W = 1080;
export const CARD_H = 1350;
export const STORY_H = 1920;

const THEMES = {
  blue: '#163387',
  orange: '#C44B0A',
  red: '#B51C24',
  green: '#0F7A3E',
  purple: '#4A1A8C',
  yellow: '#C49A0A',
  dianna: '#5d4703',
};

const SERIF = "'Instrument Serif', Georgia, serif";
const SANS = "Inter, Arial, sans-serif";

const hex = (h) => {
  const n = parseInt(h.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const toward = (rgb, target, k) => rgb.map((c, i) => Math.round(c + (target[i] - c) * k));
const rgba = (rgb, a = 1) => `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a})`;

const images = new Map();
const loadImage = (src, cors = false) => {
  if (!src) return Promise.resolve(null);
  const key = `${cors ? 'c' : 'n'}:${src}`;
  if (!images.has(key)) {
    images.set(key, new Promise((resolve) => {
      const img = new Image();
      if (cors) img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    }));
  }
  return images.get(key);
};

// A bucket image the browser already holds from a plain <img> may come back
// without its CORS headers; a query string gives the canvas its own copy.
const corsUrl = (url) => (url ? `${url}${url.includes('?') ? '&' : '?'}card=1` : null);

// The remastered wordmark (utils/wordmarkArt.js, frame 'splash'), one SVG per
// theme in public/brand/splash/ (regenerated Dec 2026; the old PNGs are gone).
const wordmarkFor = (theme) => `/brand/splash/wordmark-${theme}.svg`;

const loadFonts = async () => {
  try {
    if (!document.fonts?.load) return;
    await Promise.all([
      document.fonts.load(`400 120px ${SERIF}`),
      document.fonts.load(`600 40px ${SANS}`),
      document.fonts.load(`700 40px ${SANS}`),
      document.fonts.load(`800 40px ${SANS}`),
    ]);
  } catch {
    // Fallback fonts are fine.
  }
};

/** Splits text into lines that fit maxWidth at the current font, at most maxLines (the last one ellipsized). */
const wrap = (ctx, text, maxWidth, maxLines) => {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth || !line) {
      line = next;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
  kept[maxLines - 1] = `${last}…`;
  return kept;
};

const roundRect = (ctx, x, y, w, h, r) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

/** Draws an image to fill a box (cropping the overflow), like object-fit: cover. */
const drawCover = (ctx, img, x, y, w, h) => {
  const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / s;
  const sh = h / s;
  ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
};

// ─── Foil, frozen at its best angle ─────────────────────────────────────
const RAINBOW = ['#fb6f7e', '#f9c25c', '#5ef08a', '#5fd2fb', '#b27cf6'];

const FOIL_EDGE = {
  chrome: ['#f4f7fb', '#9aa6b8', '#ffffff', '#7d889b', '#e8edf5'],
  gold: ['#fff1c2', '#d6a23a', '#fff6d6', '#a8741c', '#f3d27a'],
  prism: RAINBOW,
  cosmos: [...RAINBOW, '#9fe7ff'],
};

/** A gradient across the picture at the CSS card's 115°, its band at (bx, by). */
const sweep = (ctx, x, y, size, length, stops, band = { x: 0.32, y: 0.3 }) => {
  const dir = [Math.sin((115 * Math.PI) / 180), -Math.cos((115 * Math.PI) / 180)];
  const cx = x + size * band.x;
  const cy = y + size * band.y;
  const x0 = cx - dir[0] * length * 0.49;
  const y0 = cy - dir[1] * length * 0.49;
  const g = ctx.createLinearGradient(x0, y0, x0 + dir[0] * length, y0 + dir[1] * length);
  stops.forEach(([at, color]) => g.addColorStop(at, color));
  return g;
};

/** Shine over the picture, clipped to its shape (call inside the clip). */
const drawShine = (ctx, tier, x, y, size) => {
  ctx.save();
  if (tier === 'chrome' || tier === 'gold') {
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = tier === 'gold' ? 0.95 : 0.9;
    ctx.fillStyle = tier === 'gold'
      ? sweep(ctx, x, y, size, size * 1.6, [[0, 'rgba(0,0,0,0)'], [0.26, 'rgba(0,0,0,0)'], [0.42, '#fff1c2'], [0.5, '#d6a23a'], [0.56, '#fff6d6'], [0.72, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0)']])
      : sweep(ctx, x, y, size, size * 1.6, [[0, 'rgba(0,0,0,0)'], [0.32, 'rgba(0,0,0,0)'], [0.46, 'rgba(255,255,255,0.8)'], [0.52, 'rgba(190,205,230,0.55)'], [0.66, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0)']]);
    ctx.fillRect(x, y, size, size);
  } else {
    // Prism and Cosmos: rainbow bands that look like they slide.
    ctx.globalCompositeOperation = 'color-dodge';
    ctx.globalAlpha = tier === 'cosmos' ? 0.42 : 0.38;
    const stops = [];
    const bands = 3;
    for (let i = 0; i <= bands * RAINBOW.length; i += 1) {
      stops.push([i / (bands * RAINBOW.length), RAINBOW[i % RAINBOW.length]]);
    }
    ctx.fillStyle = sweep(ctx, x, y, size, size * 1.5, stops);
    ctx.fillRect(x, y, size, size);
    if (tier === 'cosmos') {
      // Stars, the same every time (a fixed scatter, not random).
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      for (let i = 0; i < 90; i += 1) {
        const sx = x + ((i * 97.3) % 100) / 100 * size;
        const sy = y + ((i * 61.7 + (i % 7) * 13) % 100) / 100 * size;
        const r = 1.4 + (i % 5) * 0.55;
        ctx.fillStyle = `rgba(255, 255, 255, ${0.45 + (i % 4) * 0.14})`;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // Soft glare opposite the light.
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = 0.7;
  const gx = x + size * 0.7;
  const gy = y + size * 0.65;
  const glare = ctx.createRadialGradient(gx, gy, 0, gx, gy, size * 0.9);
  glare.addColorStop(0, 'rgba(255,255,255,0.55)');
  glare.addColorStop(0.2, 'rgba(255,255,255,0.12)');
  glare.addColorStop(0.46, 'rgba(255,255,255,0)');
  ctx.fillStyle = glare;
  ctx.fillRect(x, y, size, size);
  ctx.restore();
};

/** The foil edge around the picture's shape. */
const drawEdge = (ctx, tier, shapePath, x, y, size) => {
  const colors = FOIL_EDGE[tier] || FOIL_EDGE.chrome;
  ctx.save();
  ctx.lineWidth = 7;
  ctx.strokeStyle = sweep(ctx, x, y, size, size * 1.4,
    colors.map((c, i) => [i / (colors.length - 1), c]));
  shapePath();
  ctx.stroke();
  ctx.restore();
};

/** The badge under the picture: ◆ Prism · № 048 */
const drawBadge = (ctx, tier, edition, cx, cy, scale = 1) => {
  const info = FOIL_TIERS[tier] || FOIL_TIERS.chrome;
  const text = edition ? `${info.name}  ·  № ${String(edition).padStart(3, '0')}` : info.name;
  ctx.save();
  ctx.font = `700 ${Math.round(30 * scale)}px ${SANS}`;
  const gem = 22 * scale;
  const padX = 26 * scale;
  const w = ctx.measureText(text).width + gem + 12 * scale + padX * 2;
  const h = 58 * scale;
  roundRect(ctx, cx - w / 2, cy - h / 2, w, h, h / 2);
  ctx.fillStyle = 'rgba(7, 9, 15, 0.86)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.stroke();
  // Gem
  const gx = cx - w / 2 + padX;
  const gy = cy;
  ctx.strokeStyle = info.ink;
  ctx.lineWidth = 2.6 * scale;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(gx + gem * 0.25, gy - gem * 0.4);
  ctx.lineTo(gx + gem * 0.75, gy - gem * 0.4);
  ctx.lineTo(gx + gem, gy - gem * 0.1);
  ctx.lineTo(gx + gem / 2, gy + gem * 0.48);
  ctx.lineTo(gx, gy - gem * 0.1);
  ctx.closePath();
  ctx.moveTo(gx, gy - gem * 0.1);
  ctx.lineTo(gx + gem, gy - gem * 0.1);
  ctx.stroke();
  ctx.fillStyle = info.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, gx + gem + 12 * scale, cy + 1);
  ctx.restore();
};

/**
 * Draws the card for `card` onto `canvas`.
 * options: host (shown at the foot), theme (one of the seven; default blue),
 *          format ('story' | 'post'; default post).
 */
export async function drawAwardCard(canvas, card, { host = window.location.host, theme = 'blue', format = 'post' } = {}) {
  const safeTheme = THEMES[theme] ? theme : 'blue';
  const story = format === 'story';
  const W = CARD_W;
  const H = story ? STORY_H : CARD_H;

  const isSong = card.targetType === 'song';
  const tier = tierForInterval(card.interval);
  const pictureUrl = buildUrl(isSong ? card.artworkUrl : card.photoUrl) || null;
  await loadFonts();
  const [mark, picture] = await Promise.all([
    loadImage(wordmarkFor(safeTheme)),
    loadImage(corsUrl(pictureUrl), true),
  ]);

  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const accent = hex(THEMES[safeTheme]);
  const black = [7, 8, 12];
  const white = [255, 255, 255];
  const onAccent = safeTheme === 'yellow' ? '#111318' : '#ffffff';

  // Night sky that deepens into the theme colour, with a glow behind the picture.
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, rgba(black));
  bg.addColorStop(1, rgba(toward(black, accent, 0.5)));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const gy = H * (story ? 0.4 : 0.36);
  const glow = ctx.createRadialGradient(W / 2, gy, 30, W / 2, gy, W * 0.75);
  glow.addColorStop(0, rgba(toward(accent, white, 0.2), 0.55));
  glow.addColorStop(1, rgba(accent, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Equalizer bars along the foot, the Unis skyline.
  ctx.fillStyle = rgba(toward(accent, white, 0.15), 0.26);
  const bars = 36;
  const barW = W / bars;
  for (let i = 0; i < bars; i += 1) {
    const h = 40 + ((Math.sin(i * 1.7) + 1) / 2) * 120 + ((i * 37) % 50);
    ctx.fillRect(i * barW + 3, H - h, barW - 6, h);
  }

  // The safe area everything sits in.
  const top = story ? 250 : 84;
  const bottom = story ? H - 250 : H - 70;
  const pad = 96;
  const inner = W - pad * 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  // Wordmark, top centre.
  const markW = story ? 300 : 250;
  const markH = mark ? (markW * mark.naturalHeight) / mark.naturalWidth : 56;
  if (mark) {
    ctx.drawImage(mark, (W - markW) / 2, top, markW, markH);
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 52px ${SANS}`;
    ctx.fillText('UNIS', W / 2, top + 52);
  }

  // Where to hear it, bottom centre.
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 34px ${SANS}`;
  ctx.fillText(host, W / 2, bottom);

  // ── The middle block, measured first so it can be centred ──
  const kind = isSong ? 'Song' : 'Artist';
  const award = `${kind} of the ${card.unit || 'Day'}`.toUpperCase();
  const name = isSong ? `“${card.songTitle || ''}”` : String(card.username || '');
  const meta = [card.jurisdiction, card.genre, card.periodLabel].filter(Boolean).join(' · ');
  const decided = `Decided by ${card.jurisdiction || 'the neighborhood'}’s votes, plays and likes`;

  const pic = story ? 560 : 400;
  let size = story ? 120 : 96;
  let nameLines = [];
  for (; size >= 54; size -= 4) {
    ctx.font = `400 ${size}px ${SERIF}`;
    nameLines = wrap(ctx, name, inner, 99);
    if (nameLines.length <= 2) break;
  }
  ctx.font = `400 ${size}px ${SERIF}`;
  nameLines = wrap(ctx, name, inner, 2);
  const lineH = size * 1.02;

  const gap = story ? 44 : 30;
  const blocks = [
    { h: 34, draw: (y) => {
      ctx.fillStyle = rgba(toward(accent, white, 0.62));
      ctx.font = `800 ${story ? 34 : 30}px ${SANS}`;
      if ('letterSpacing' in ctx) ctx.letterSpacing = '6px';
      ctx.fillText(award, W / 2, y + 30);
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    } },
    { h: pic + 30, draw: (y) => {
      const x = (W - pic) / 2;
      // ★ Foil: the shape the picture fills, for the shine, edge and badge.
      const shape = () => {
        if (isSong) roundRect(ctx, x, y, pic, pic, 34);
        else { ctx.beginPath(); ctx.arc(W / 2, y + pic / 2, pic / 2 - 4, 0, Math.PI * 2); }
      };
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
      ctx.shadowBlur = 50;
      ctx.shadowOffsetY = 20;
      if (isSong && picture) {
        roundRect(ctx, x, y, pic, pic, 34);
        ctx.fillStyle = '#000';
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.clip();
        drawCover(ctx, picture, x, y, pic, pic);
      } else if (!isSong && picture) {
        ctx.beginPath();
        ctx.arc(W / 2, y + pic / 2, pic / 2 + 10, 0, Math.PI * 2);
        ctx.fillStyle = rgba(accent);
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.beginPath();
        ctx.arc(W / 2, y + pic / 2, pic / 2 - 4, 0, Math.PI * 2);
        ctx.clip();
        drawCover(ctx, picture, x, y, pic, pic);
      } else {
        // No picture: the first initial on a theme tile (square for a song,
        // round for an artist).
        if (isSong) roundRect(ctx, x, y, pic, pic, 34);
        else { ctx.beginPath(); ctx.arc(W / 2, y + pic / 2, pic / 2, 0, Math.PI * 2); }
        ctx.fillStyle = rgba(accent);
        ctx.fill();
        ctx.shadowColor = 'transparent';
        const letter = String(isSong ? card.songTitle : card.username || '?').trim().charAt(0).toUpperCase() || '?';
        ctx.fillStyle = onAccent;
        ctx.font = `400 ${Math.round(pic * 0.56)}px ${SERIF}`;
        ctx.fillText(letter, W / 2, y + pic / 2 + pic * 0.19);
      }
      ctx.restore();

      // ★ Foil over the picture, then its edge and badge.
      ctx.save();
      shape();
      ctx.clip();
      drawShine(ctx, tier, x, y, pic);
      ctx.restore();
      drawEdge(ctx, tier, shape, x, y, pic);
      drawBadge(ctx, tier, card.edition, W / 2, y + pic, story ? 1.1 : 1);
    } },
    { h: nameLines.length * lineH, draw: (y) => {
      ctx.fillStyle = '#ffffff';
      ctx.font = `400 ${size}px ${SERIF}`;
      nameLines.forEach((line, i) => ctx.fillText(line, W / 2, y + size * 0.82 + i * lineH));
    } },
  ];
  if (isSong) {
    blocks.push({ h: 48, draw: (y) => {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.font = `600 ${story ? 46 : 40}px ${SANS}`;
      ctx.fillText(wrap(ctx, `by ${card.username}`, inner, 1)[0], W / 2, y + 40);
    } });
  }
  blocks.push({ h: story ? 84 : 76, draw: (y) => {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.74)';
    ctx.font = `600 ${story ? 32 : 30}px ${SANS}`;
    ctx.fillText(wrap(ctx, meta, inner, 1)[0] || '', W / 2, y + 30);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.56)';
    ctx.font = `400 ${story ? 28 : 26}px ${SANS}`;
    ctx.fillText(wrap(ctx, decided, inner, 1)[0], W / 2, y + (story ? 76 : 68));
  } });

  // Fit: shrink the gaps (never the picture) if the block runs long.
  const areaTop = top + markH + (story ? 60 : 40);
  const areaBottom = bottom - (story ? 80 : 60);
  const total = blocks.reduce((s, b) => s + b.h, 0);
  const room = areaBottom - areaTop;
  const g = Math.max(12, Math.min(gap, (room - total) / (blocks.length - 1)));
  let y = areaTop + Math.max(0, (room - total - g * (blocks.length - 1)) / 2);
  for (const b of blocks) {
    b.draw(y);
    y += b.h + g;
  }

  ctx.textAlign = 'left';
  return canvas;
}

/** A PNG Blob of the card. */
export function cardBlob(canvas) {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
}

/** A file name like unis-uptown-harlem-rap-artist-of-the-day-rapking-story.png */
export function cardFileName(card, format) {
  const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const suffix = format === 'story' ? '-story' : '';
  return `unis-${slug(card.title)}-${slug(card.username)}${suffix}.png`.replace(/-+/g, '-');
}
