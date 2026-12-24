// Draws a winner's share card on a canvas, from the card data
// GET /v1/awards/{id}/card returns. Used by the award page (/award/:id) and
// Admin → Announcements.
//
// Two shapes:
//   story  1080×1920 (9:16), for Instagram/TikTok stories. Everything sits
//          inside the middle, clear of the ~250px top and bottom strips the
//          apps cover with their own buttons.
//   post   1080×1350 (4:5), Instagram's portrait post.
//
// ★ Dec 2026, the record card: "Harlem picked me." over the award card itself
// (components/RecordCard): the winner's photo as the label of a record, or
// the record sliding out from behind the song's cover. The finish comes from
// the length of the race (utils/foil.js), the colours from the picture, and
// the wordmark follows the viewer's theme (the same seven as the app).
//
// Winners under 17 have no photo (the server leaves it out), so they get
// their first initial on a theme-coloured tile; so does anyone whose picture
// can't load. Pictures come from the media bucket, whose CORS rules allow the
// Unis sites, so they're fetched with crossOrigin and the card can be saved.
//
// AwardCardImageService.java draws the "post" shape on the server. If you
// change one, change the other.

import { buildUrl } from './buildUrl';
import { derivePalette } from '../hooks/useArtworkPalette';
import { awardName, awardPeriod, awardPlace } from './awardText';
import { FINISHES, finishForInterval } from './foil';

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
const rgba = (rgb, a = 1) => `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a})`;
const NIGHT = '#08090f';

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
      document.fonts.load(`italic 400 120px ${SERIF}`),
      document.fonts.load(`400 40px ${SANS}`),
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

const circle = (ctx, cx, cy, r) => {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
};

/** Evenly spaced colours along a line. */
const spread = (ctx, x0, y0, x1, y1, colors) => {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
  return g;
};

const glow = (ctx, cx, cy, r, color, clear) => {
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  g.addColorStop(0, color);
  g.addColorStop(1, clear);
  ctx.fillStyle = g;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
};

/** The picture's colours, the same two the live card reads; the theme's without one. */
const tintOf = (picture, accent) => {
  const fallback = {
    warm: rgba(accent), clear: rgba(accent, 0), dark: rgba(accent.map((c) => Math.round(c * 0.4))),
  };
  if (!picture) return fallback;
  try {
    const c = document.createElement('canvas');
    c.width = 24;
    c.height = 24;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(picture, 0, 0, 24, 24);
    const p = derivePalette(g.getImageData(0, 0, 24, 24).data);
    if (!p) return fallback;
    const [, h, s] = /hsl\((\d+), (\d+)%/.exec(p.glow);
    const sat = Math.min(60, Number(s));
    return { warm: `hsl(${h}, ${sat}%, 33%)`, clear: `hsla(${h}, ${sat}%, 33%, 0)`, dark: p.rest2 };
  } catch {
    return fallback; // the picture can't be read: theme colours
  }
};

/** The record: colour runs around it, grooves run along it, two streaks of light cross it. */
const drawDisc = (ctx, finish, cx, cy, r) => {
  ctx.save();
  circle(ctx, cx, cy, r);
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = r * 0.18;
  ctx.shadowOffsetY = r * 0.08;
  const around = (turn, stops) => {
    // Older browsers without a conic gradient get the colours corner to corner.
    if (typeof ctx.createConicGradient !== 'function') {
      const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
      stops.forEach(([at, c]) => g.addColorStop(at, c));
      return g;
    }
    const g = ctx.createConicGradient(((turn - 90) * Math.PI) / 180, cx, cy);
    stops.forEach(([at, c]) => g.addColorStop(at, c));
    return g;
  };
  ctx.fillStyle = around(finish.turn, finish.disc.map((c, i) => [i / (finish.disc.length - 1), c]));
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.clip();

  if (finish === FINISHES.black) {
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 26; i += 1) { // the same stars every time
      const a = (i * 137.5 * Math.PI) / 180;
      const d = r * (0.64 + ((i * 61) % 30) / 100);
      circle(ctx, cx + Math.cos(a) * d, cy + Math.sin(a) * d, r * (0.006 + (i % 4) * 0.0025));
      ctx.fill();
    }
  }
  const step = (r / 39) * 1.3;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.13)';
  ctx.lineWidth = step * 0.55;
  for (let d = r * 0.5; d < r; d += step) { circle(ctx, cx, cy, d); ctx.stroke(); }

  const w = 'rgba(255, 255, 255, 0)';
  if (typeof ctx.createConicGradient === 'function') {
    ctx.fillStyle = around(300, [[0, 'rgba(255, 255, 255, 0.6)'], [0.075, w], [0.425, w], [0.5, 'rgba(255, 255, 255, 0.55)'], [0.575, w], [0.925, w], [1, 'rgba(255, 255, 255, 0.6)']]);
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  const rim = ctx.createRadialGradient(cx, cy, r * 0.85, cx, cy, r);
  rim.addColorStop(0, 'rgba(0, 0, 0, 0)');
  rim.addColorStop(1, 'rgba(0, 0, 0, 0.28)');
  ctx.fillStyle = rim;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.restore();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = r * 0.013;
  circle(ctx, cx, cy, r);
  ctx.stroke();
};

/** The card, `w` wide. e = 1% of its width, the unit the live card uses. */
const drawRecordCard = (ctx, { card, isSong, finish, picture, mark, tint, accent, onAccent }, x, y, w) => {
  const e = w / 100;
  const h = 142 * e;
  const cx = x + w / 2;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
  ctx.shadowBlur = 12 * e;
  ctx.shadowOffsetY = 4 * e;
  roundRect(ctx, x, y, w, h, 7 * e);
  ctx.fillStyle = spread(ctx, x, y, x + w, y + h, finish.edge);
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundRect(ctx, x + 1.05 * e, y + 1.05 * e, w - 2.1 * e, h - 2.1 * e, 6 * e);
  ctx.clip();
  const bg = ctx.createLinearGradient(0, y, 0, y + h);
  bg.addColorStop(0, tint.dark);
  bg.addColorStop(0.82, NIGHT);
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);
  glow(ctx, cx, y + 54 * e, 66 * e, tint.warm, tint.clear);

  // Grooves pressed into the card, around the record.
  ctx.lineWidth = 0.8 * e;
  for (let r = 38; r < 80; r += 2.2) {
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.075 * (r < 46 ? 1 : 1 - (r - 46) / 34)).toFixed(3)})`;
    circle(ctx, cx, y + 55 * e, r * e);
    ctx.stroke();
  }
  const shade = ctx.createLinearGradient(0, y + 6 * e, 0, y + 22 * e);
  shade.addColorStop(0, 'rgba(8, 9, 15, 1)');
  shade.addColorStop(1, 'rgba(8, 9, 15, 0)');
  ctx.fillStyle = shade;
  ctx.fillRect(x, y, w, 22 * e);

  // The logo.
  const markW = 32 * e;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  if (mark) {
    const markH = (markW * mark.naturalHeight) / mark.naturalWidth;
    ctx.drawImage(mark, cx - markW / 2, y + 8.6 * e - markH / 2, markW, markH);
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${8 * e}px ${SANS}`;
    ctx.fillText('UNIS', cx, y + 11.5 * e);
  }

  // The record, then the photo as its label or the cover in front of it.
  const discY = y + (isSong ? 51 : 56) * e;
  drawDisc(ctx, finish, cx, discY, (isSong ? 36.5 : 39) * e);
  const side = (isSong ? 62 : 47) * e;
  const px = cx - side / 2;
  const py = isSong ? y + 34 * e : discY - side / 2;
  const shape = () => (isSong ? roundRect(ctx, px, py, side, side, 2.6 * e) : circle(ctx, cx, discY, side / 2));
  if (!isSong) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    circle(ctx, cx, discY, side / 2 + 1.9 * e);
    ctx.fill();
    ctx.fillStyle = '#0a0b12';
    circle(ctx, cx, discY, side / 2 + 1.4 * e);
    ctx.fill();
  }
  ctx.save();
  if (isSong) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = 6 * e;
    ctx.shadowOffsetY = 2 * e;
  }
  ctx.fillStyle = rgba(accent);
  shape();
  ctx.fill();
  ctx.shadowColor = 'transparent';
  if (picture) {
    ctx.clip();
    drawCover(ctx, picture, px, py, side, side);
  } else {
    ctx.fillStyle = onAccent;
    ctx.font = `400 ${side * 0.56}px ${SERIF}`;
    ctx.fillText(String((isSong ? card.songTitle : card.username) || '?').trim().charAt(0).toUpperCase() || '?', cx, py + side / 2 + side * 0.19);
  }
  ctx.restore();
  if (isSong) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 0.3 * e;
    shape();
    ctx.stroke();
  }

  // A soft sheen across the card.
  const sheen = ctx.createLinearGradient(x, y + 20 * e, x + w, y + 66 * e);
  sheen.addColorStop(0.3, 'rgba(255, 255, 255, 0)');
  sheen.addColorStop(0.46, 'rgba(255, 255, 255, 0.1)');
  sheen.addColorStop(0.6, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(x, y, w, h);

  // The words.
  const room = w - 10 * e;
  const fit = (text, font, max, min) => {
    let size = max;
    ctx.font = font(size);
    while (size > min && ctx.measureText(text).width > room) { size -= 0.3 * e; ctx.font = font(size); }
    return size;
  };
  const award = awardName(card.targetType, card.interval);
  const base = y + 113.5 * e;
  const size = fit(award, (n) => `italic 400 ${n}px ${SERIF}`, 11.6 * e, 7 * e);
  const half = ctx.measureText(award).width / 2;
  ctx.fillStyle = finish.metal
    ? spread(ctx, 0, base - size * 0.75, 0, base + size * 0.2, finish.ink)
    : spread(ctx, cx - half, 0, cx + half, 0, finish.ink);
  ctx.fillText(award, cx, base);

  const name = String((isSong ? card.songTitle : card.username) || '');
  fit(name, (n) => `800 ${n}px ${SANS}`, 7.2 * e, 4.8 * e);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(wrap(ctx, name, room, 1)[0] || '', cx, y + 123.5 * e);

  const line = [isSong ? card.username : null, awardPlace(card.jurisdiction, card.genre), awardPeriod(card.interval, card.awardDate, { year: true })]
    .filter(Boolean).join(', ');
  ctx.font = `400 ${4.6 * e}px ${SANS}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.84)';
  ctx.fillText(wrap(ctx, line, room, 1)[0] || '', cx, y + 131 * e);
  ctx.restore();
};

/**
 * Draws the share picture for `card` onto `canvas`.
 * options: host (shown at the foot), theme (one of the seven; default blue),
 *          format ('story' | 'post'; default post), mine (the winner is the
 *          one sharing it: "Harlem picked me.").
 */
export async function drawAwardCard(canvas, card, { host = window.location.host, theme = 'blue', format = 'post', mine = false } = {}) {
  const safeTheme = THEMES[theme] ? theme : 'blue';
  const story = format === 'story';
  const W = CARD_W;
  const H = story ? STORY_H : CARD_H;

  const isSong = card.targetType === 'song';
  const finish = FINISHES[finishForInterval(card.interval)];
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
  const onAccent = safeTheme === 'yellow' ? '#111318' : '#ffffff';
  const tint = tintOf(picture, accent);

  // The picture's own colours, deepening into the night.
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, tint.dark);
  bg.addColorStop(0.9, NIGHT);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  glow(ctx, W / 2, H * 0.45, W * 0.78, tint.warm, tint.clear);

  // "Harlem picked me." Stories keep clear of the top and bottom 250px.
  const place = card.jurisdiction || 'The neighborhood';
  const who = isSong ? (mine ? 'my song' : 'this song') : (mine ? 'me' : card.username);
  let headline = `${place} picked ${who}.`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  const setSize = (n) => { ctx.font = `italic 400 ${n}px ${SERIF}`; };
  let size = story ? 120 : 104;
  setSize(size);
  while (size > 60 && ctx.measureText(headline).width > W - 140) { size -= 4; setSize(size); }
  if (ctx.measureText(headline).width > W - 140) {
    headline = `${place} picked this artist.`; // a very long name: it's on the card anyway
    setSize(92);
  }
  ctx.fillText(wrap(ctx, headline, W - 140, 1)[0], W / 2, story ? 370 : 152);

  const cardW = story ? 780 : 660;
  drawRecordCard(ctx, { card, isSong, finish, picture, mark, tint, accent, onAccent }, (W - cardW) / 2, story ? 440 : 212, cardW);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = `700 ${story ? 44 : 38}px ${SANS}`;
  ctx.fillText(host, W / 2, story ? H - 260 : H - 78);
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
