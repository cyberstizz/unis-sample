// src/artistMoney/moneyUtils.js
// Money and month helpers for the dashboard's Earnings tab (Dec 2026 craft
// pass, Drop 5). The earnings endpoints send dollars; sales come in cents.

export const num = (v) => {
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};

// "$31.42". Early on a share can be a fraction of a cent, so those keep four
// decimals instead of reading $0.00 (same as the Earnings page).
export const money = (v) => {
  const n = num(v);
  if (n > 0 && n < 0.0001) return 'under $0.0001';
  if (n > 0 && n < 0.01) return `$${n.toFixed(4)}`;
  const text = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return n < 0 ? `−$${text}` : `$${text}`;
};
// "$50" for a round minimum.
export const shortMoney = (v) => money(v).replace(/\.00$/, '');

const day = (d, opts) => d.toLocaleDateString('en-US', opts);

// "2026-11" → "November", or "November 2025" once it isn't this year's.
export const monthName = (ym, style = 'long') => {
  const [y, m] = String(ym || '').split('-').map(Number);
  if (!y || !m) return '';
  const d = new Date(y, m - 1, 1);
  if (style === 'letter') return day(d, { month: 'narrow' });
  return day(d, { month: 'long', ...(y === new Date().getFullYear() ? {} : { year: 'numeric' }) });
};

// The month after "2026-12": "January".
export const monthAfter = (ym) => {
  const [y, m] = String(ym || '').split('-').map(Number);
  return y && m ? day(new Date(y, m, 1), { month: 'long' }) : 'the next month';
};

// Stripe pays banks on the 1st: "January 1".
export const nextPayday = () => {
  const d = new Date();
  return day(new Date(d.getFullYear(), d.getMonth() + 1, 1), { month: 'long', day: 'numeric' });
};

export const longDate = (value) => {
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? `${value}T12:00:00` : value || '');
  return Number.isNaN(d.getTime()) ? '' : day(d, { month: 'long', day: 'numeric', year: 'numeric' });
};

export const payoutState = (status) => {
  const s = String(status || '').toLowerCase();
  if (['paid', 'completed', 'succeeded'].includes(s)) return 'sent';
  if (['failed', 'canceled', 'cancelled', 'returned'].includes(s)) return 'failed';
  return 'waiting';
};

// Only https stripe.com links from our server are followed.
export const isStripeUrl = (raw) => {
  try {
    const u = new URL(String(raw || ''));
    return u.protocol === 'https:' && (u.hostname === 'stripe.com' || u.hostname.endsWith('.stripe.com'));
  } catch {
    return false;
  }
};

// Four ribbon colours from one: the featured song's cover glow, or the theme
// when there's no cover. Same hue family relationships every time, so the
// four stay easy to tell apart on any cover.
const hueOf = (colour) => {
  const h = /^hsl\(\s*(-?[\d.]+)/.exec(String(colour));
  if (h) return Number(h[1]);
  if (!Array.isArray(colour)) return 222;
  const [r, g, b] = colour.map((x) => x / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (!d) return 222;
  const x = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return x * 60;
};
export const ribbonColours = (source) => {
  const h = hueOf(source);
  const at = (turn, s, l) => `hsl(${Math.round((h + turn + 360) % 360)}, ${s}%, ${l}%)`;
  return { supporters: at(0, 90, 69), plus: at(48, 88, 74), invites: at(-105, 90, 80), sales: at(188, 45, 68) };
};
