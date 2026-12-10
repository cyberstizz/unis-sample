// The remastered wordmark's drawing (utils/wordmarkArt.js).
import { describe, it, expect } from 'vitest';
import {
  CUTS, WORDMARK_THEMES, pickCut, themeKey, wordmarkSvg, wordmarkUrl, squareLogoUrl,
} from './wordmarkArt';

const THEMES = ['blue', 'orange', 'red', 'green', 'purple', 'yellow', 'dianna'];
const svgOf = (url) => decodeURIComponent(url.replace('data:image/svg+xml;charset=utf-8,', ''));

describe('wordmarkArt — cuts', () => {
  it('picks the 15px cut below 18px, the 20px cut below 28px, the full drawing above', () => {
    expect(pickCut(13)).toBe(15);
    expect(pickCut(15)).toBe(15);
    expect(pickCut(18)).toBe(20);
    expect(pickCut(20)).toBe(20);
    expect(pickCut(27)).toBe(20);
    expect(pickCut(28)).toBe('master');
    expect(pickCut(64)).toBe('master');
  });

  it('draws the small cuts on whole units, so they land on whole pixels', () => {
    expect(CUTS[20]).toMatchObject({ viewBox: '0 0 91 20', split: 10, sSplit: 4, stem: 4 });
    expect(CUTS[15]).toMatchObject({ viewBox: '0 0 69 15', split: 7, sSplit: 3, stem: 3 });
  });

  it('sizes the drawing from the letter height, keeping the shape', () => {
    expect(wordmarkSvg({ cut: 20, height: 20 })).toContain('width="91" height="20"');
    expect(wordmarkSvg({ cut: 15, height: 15 })).toContain('width="69" height="15"');
    expect(wordmarkSvg({ cut: 'master', height: 41 })).toContain('width="185.6" height="41"');
  });

  it('gives the full drawing its edge line and leaves it off the small cuts', () => {
    expect(wordmarkSvg({ cut: 'master' })).toContain('-bv');
    expect(wordmarkSvg({ cut: 'master', edge: false })).not.toContain('-bv');
    expect(wordmarkSvg({ cut: 20 })).not.toContain('-bv');
    expect(wordmarkSvg({ cut: 15 })).not.toContain('-bv');
  });

  it('prefixes every internal id, so two logos on one page never share one', () => {
    const svg = wordmarkSvg({ id: 'abc' });
    const ids = [...svg.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(0);
    ids.forEach((id) => expect(id.startsWith('abc-')).toBe(true));
  });
});

describe('wordmarkArt — themes', () => {
  it('has a palette for every app theme', () => {
    expect(Object.keys(WORDMARK_THEMES).sort()).toEqual([...THEMES].sort());
  });

  it('falls back to blue for an unknown theme', () => {
    expect(themeKey('puce')).toBe('blue');
    expect(themeKey(undefined)).toBe('blue');
    expect(wordmarkSvg({ theme: 'puce' })).toBe(wordmarkSvg({ theme: 'blue' }));
  });

  it.each(THEMES.filter((t) => t !== 'dianna'))('uses %s\'s own colours', (theme) => {
    const t = WORDMARK_THEMES[theme];
    const svg = wordmarkSvg({ theme });
    expect(svg).toContain(t.dot);
    expect(svg).toContain(t.s);
    expect(svg).toContain(t.stem);
  });

  it('shades gold in two tones, like metal', () => {
    const t = WORDMARK_THEMES.yellow;
    expect(t.stemTop).not.toBe(t.stem);
    expect(t.sMid).not.toBe(t.s);
  });

  it('fills dianna with the leopard print', () => {
    const svg = wordmarkSvg({ theme: 'dianna', id: 'd' });
    expect(svg).toContain('<pattern id="d-leo"');
    expect(svg).toContain('url(#d-leo)');
  });
});

describe('wordmarkArt — URLs', () => {
  it('builds an SVG data URL for each theme', () => {
    THEMES.forEach((t) => {
      expect(wordmarkUrl(t)).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
      expect(svgOf(wordmarkUrl(t))).toMatch(/^<svg /);
    });
  });

  it('keeps the old square logo\'s footprint, so <img>s sized for it still fit', () => {
    const svg = svgOf(squareLogoUrl('red'));
    expect(svg).toContain('width="1280" height="1280"');
    expect(svg).toContain('viewBox="-47.04 -369.13 1020.48 1020.48"');
    expect(svg).not.toContain('-bv'); // drawn small there, so no edge line
  });

  it('keeps the old splash files\' footprint for frame "splash"', () => {
    expect(svgOf(wordmarkUrl('green', { frame: 'splash' }))).toContain('width="931.2" height="207.2"');
  });

  it('builds each URL once', () => {
    expect(squareLogoUrl('purple')).toBe(squareLogoUrl('purple'));
    expect(wordmarkUrl('orange', { frame: 'splash' })).toBe(wordmarkUrl('orange', { frame: 'splash' }));
  });
});
