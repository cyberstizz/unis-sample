// src/utils/statsCard.js
//
// The share picture for Your stats and Rewind: a 1080×1920 story-size card
// drawn on a canvas in the browser (no server work). Phones open the share
// sheet with the picture; computers download it.
//
// What's on it: the title, the dates, top 3 artists, top song, listening
// time (or plays) and the local share. Never usernames of fans, votes or
// anything about other people.

const W = 1080;
const H = 1920;

const themeColor = () => {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue('--unis-primary').trim();
    return v || '#163387';
  } catch {
    return '#163387';
  }
};

const loadImage = (src) => new Promise((resolve) => {
  if (!src) { resolve(null); return; }
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => resolve(img);
  img.onerror = () => resolve(null);
  img.src = src;
});

const fit = (ctx, text, maxWidth) => {
  let t = String(text || '');
  if (ctx.measureText(t).width <= maxWidth) return t;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
  return `${t}…`;
};

/**
 * card = {
 *   title:    'My last 4 weeks' | 'My 2027 so far' | 'Rewind 2027'
 *   dates:    'Nov 5 – Dec 2'
 *   artists:  ['novareign', 'Dee Vance', 'Marcus Lenox']
 *   song:     'Neon Afterglow'
 *   bigStat:  { value: '14 h', label: 'listened' }
 *   localStat:{ value: '78%', label: 'Harlem artists' } | null
 *   logoSrc:  the themed logo (optional)
 * }
 * Returns a PNG Blob.
 */
export async function drawStatsCard(card) {
  try { await document.fonts?.load?.('800 64px Inter'); } catch { /* fallback font is fine */ }
  try { await document.fonts?.load?.('italic 64px "Instrument Serif"'); } catch { /* same */ }

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const primary = themeColor();

  const bg = ctx.createLinearGradient(0, 0, W * 0.45, H);
  bg.addColorStop(0, primary);
  bg.addColorStop(0.62, '#0b0f1c');
  bg.addColorStop(1, '#07090f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const left = 84;
  const max = W - left * 2;
  let y = 110;

  const logo = await loadImage(card.logoSrc);
  if (logo) {
    const h = 72;
    const w = Math.min(320, (logo.width / logo.height) * h);
    ctx.drawImage(logo, left, y, w, h);
  }
  y += 190;

  ctx.fillStyle = '#ffffff';
  ctx.font = 'italic 150px "Instrument Serif", Georgia, serif';
  const words = String(card.title || '').split(' ');
  // Two lines when long: "My last" / "4 weeks"
  const half = Math.ceil(words.length / 2);
  const lines = words.length > 2 ? [words.slice(0, half).join(' '), words.slice(half).join(' ')] : [card.title];
  lines.forEach((line) => { ctx.fillText(fit(ctx, line, max), left, y); y += 150; });

  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.font = '500 40px Inter, Arial, sans-serif';
  ctx.fillText(fit(ctx, card.dates, max), left, y);
  y += 130;

  const label = (text) => {
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.font = '700 34px Inter, Arial, sans-serif';
    ctx.fillText(text, left, y);
    y += 70;
  };

  if (card.artists?.length) {
    label('TOP ARTISTS');
    ctx.fillStyle = '#ffffff';
    card.artists.slice(0, 3).forEach((name, i) => {
      ctx.font = 'italic 64px "Instrument Serif", Georgia, serif';
      ctx.fillText(String(i + 1), left, y);
      ctx.font = '800 58px Inter, Arial, sans-serif';
      ctx.fillText(fit(ctx, name, max - 80), left + 80, y);
      y += 86;
    });
    y += 50;
  }

  if (card.song) {
    label('TOP SONG');
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 58px Inter, Arial, sans-serif';
    ctx.fillText(fit(ctx, card.song, max), left, y);
    y += 140;
  }

  const stats = [card.bigStat, card.localStat].filter(Boolean);
  stats.forEach((s, i) => {
    const x = left + i * 440;
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 92px Inter, Arial, sans-serif';
    ctx.fillText(fit(ctx, s.value, 400), x, y);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '500 36px Inter, Arial, sans-serif';
    ctx.fillText(fit(ctx, s.label, 400), x, y + 58);
  });

  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '600 38px Inter, Arial, sans-serif';
  ctx.fillText('unismusic.com', left, H - 90);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The card could not be drawn.'))), 'image/png');
  });
}

/**
 * Share the card: the share sheet when the device can share pictures,
 * otherwise a download. Returns 'shared' | 'downloaded' | 'cancelled'.
 */
export async function shareStatsCard(card, fileName = 'unis-stats.png') {
  const blob = await drawStatsCard(card);
  const file = new File([blob], fileName, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: card.title });
      return 'shared';
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelled';
      // fall through to the download
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}
