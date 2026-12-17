// src/utils/shareCode.js
//
// Unis Codes: the scannable code on every share sheet and poster.
//
// A standard QR code (any phone camera reads it; Spotify-style codes only
// scan inside their own app), made in the browser with the `qrcode` package
// that's already installed. The code holds the same link Share already
// makes: the page's address plus the sharer's ?ref= when signed in, so
// anyone who joins from a flyer counts as their referral.
//
// Scanning rules (from the design research):
//   • error correction M and a quiet border of 4 squares
//   • dark code on white; the theme colour when it's dark enough (≥ 4:1 on
//     white), otherwise near-black (the yellow theme)
//   • printed codes at least 2 cm across
//
// Also here: openShareSheet() to open the one shared sheet from anywhere,
// and drawShareCard() for the "Save picture" story image.

import QRCode from 'qrcode';

export const QUIET = 4;
const NEAR_BLACK = '#0b0d14';

// ── The code ────────────────────────────────────────────────────────────────

/** { size, d } — an SVG path of the dark squares, in square units. */
export function qrPath(text) {
  const qr = QRCode.create(String(text), { errorCorrectionLevel: 'M' });
  const { size, data } = qr.modules;
  let d = '';
  for (let y = 0; y < size; y += 1) {
    let x = 0;
    while (x < size) {
      if (data[y * size + x]) {
        const start = x;
        while (x < size && data[y * size + x]) x += 1;
        d += `M${start} ${y}h${x - start}v1h-${x - start}z`;
      } else {
        x += 1;
      }
    }
  }
  return { size, d };
}

const channel = (v) => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) return 0;
  const n = parseInt(m[1], 16);
  return 0.2126 * channel(n >> 16) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
};

/**
 * The theme colour, read from #root: that's where AuthContext puts
 * [data-theme]. (Reading <html> always gave the default blue.)
 */
export const themeColor = () => {
  try {
    const el = document.getElementById('root') || document.documentElement;
    const v = getComputedStyle(el).getPropertyValue('--unis-primary').trim();
    return /^#[0-9a-f]{6}$/i.test(v) ? v : '#163387';
  } catch {
    return '#163387';
  }
};

/** Code colour: the theme when it reads at 4:1 or better on white, else near-black. */
export const codeInk = (hex = themeColor()) => {
  const contrast = 1.05 / (luminance(hex) + 0.05);
  return contrast >= 4.5 ? hex : NEAR_BLACK;
};

// ── The one share sheet, opened from anywhere ───────────────────────────────
//
// openShareSheet({
//   kind:      'song' | 'artist' | 'playlist' | 'release'
//   id:        the page id
//   title:     'Neon Afterglow'
//   subtitle:  'novareign · Harlem'
//   artUrl:    built image address, or null
//   round:     true for an artist photo
//   canPoster: true on an artist's own song or page
//   blocked:   'This playlist is private…' to show a message instead of a code
// })
// <ShareSheetHost /> (mounted once in App) listens and draws it.

const listeners = new Set();

export function openShareSheet(payload) {
  listeners.forEach((fn) => fn(payload));
}

export function onShareSheet(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// ── "Save picture": a 1080×1920 story card ──────────────────────────────────

const loadImage = (src) => new Promise((resolve) => {
  if (!src) { resolve(null); return; }
  const img = new Image();
  img.crossOrigin = 'anonymous'; // without the image server's OK, it's skipped, not tainted
  img.onload = () => resolve(img);
  img.onerror = () => resolve(null);
  img.src = src;
});

const fit = (ctx, text, max) => {
  let t = String(text || '');
  if (ctx.measureText(t).width <= max) return t;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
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

/** card = { url, title, subtitle, artUrl, round }. Returns a PNG Blob. */
export async function drawShareCard(card) {
  try { await document.fonts?.load?.('800 64px Inter'); } catch { /* fallback font is fine */ }

  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const primary = themeColor();

  const bg = ctx.createLinearGradient(0, 0, W * 0.4, H);
  bg.addColorStop(0, primary);
  bg.addColorStop(0.7, '#0b0f1c');
  bg.addColorStop(1, '#07090f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Art
  const art = await loadImage(card.artUrl);
  const A = 640;
  const ax = (W - A) / 2;
  const ay = 170;
  ctx.save();
  if (card.round) {
    ctx.beginPath();
    ctx.arc(W / 2, ay + A / 2, A / 2, 0, Math.PI * 2);
  } else {
    roundRect(ctx, ax, ay, A, A, 36);
  }
  ctx.clip();
  if (art) {
    const s = Math.max(A / art.width, A / art.height);
    ctx.drawImage(art, ax + (A - art.width * s) / 2, ay + (A - art.height * s) / 2, art.width * s, art.height * s);
  } else {
    const g = ctx.createLinearGradient(ax, ay, ax + A, ay + A);
    g.addColorStop(0, 'rgba(255,255,255,0.35)');
    g.addColorStop(1, primary);
    ctx.fillStyle = g;
    ctx.fillRect(ax, ay, A, A);
  }
  ctx.restore();

  // Words
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 66px Inter, Arial, sans-serif';
  ctx.fillText(fit(ctx, card.title, W - 140), W / 2, ay + A + 110);
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.font = '500 40px Inter, Arial, sans-serif';
  ctx.fillText(fit(ctx, card.subtitle, W - 140), W / 2, ay + A + 170);

  // The code on white, with its quiet border
  const { size, data } = QRCode.create(String(card.url), { errorCorrectionLevel: 'M' }).modules;
  const box = 420;
  const unit = Math.floor(box / (size + QUIET * 2));
  const inner = unit * (size + QUIET * 2);
  const bx = (W - inner) / 2;
  const by = ay + A + 230;
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, bx - 10, by - 10, inner + 20, inner + 20, 28);
  ctx.fill();
  ctx.fillStyle = codeInk(primary);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (data[y * size + x]) ctx.fillRect(bx + (x + QUIET) * unit, by + (y + QUIET) * unit, unit, unit);
    }
  }

  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.font = '600 36px Inter, Arial, sans-serif';
  ctx.fillText('Scan to listen · unismusic.com', W / 2, H - 90);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture could not be made.'))), 'image/png');
  });
}

/** A file-safe name: 'Neon Afterglow' → 'neon-afterglow' */
export const slug = (text) => String(text || 'unis').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'unis';
