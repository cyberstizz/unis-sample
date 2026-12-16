// src/utils/consent.test.js
//
// CONSENT_VERSION 2 (Dec 2026): advertising now also covers Unis's own ads on
// YouTube for past visitors. A choice saved under version 1 must no longer
// count, so the cookie banner asks again with the new wording.

import { describe, it, expect, beforeEach } from 'vitest';
import { CONSENT_VERSION, parseConsent, hasConsent, saveConsent } from './consent';

const stored = (v, advertising) =>
  JSON.stringify({ v, analytics: true, advertising, decidedAt: new Date().toISOString() });

beforeEach(() => {
  localStorage.clear();
});

describe('consent version 2', () => {
  it('is version 2', () => {
    expect(CONSENT_VERSION).toBe(2);
  });

  it('treats a yes saved under version 1 as no choice, so the banner asks again', () => {
    expect(parseConsent(stored(1, true))).toBeNull();
    localStorage.setItem('unis-consent', stored(1, true));
    expect(hasConsent('advertising')).toBe(false);
  });

  it('keeps a choice made under version 2', () => {
    expect(parseConsent(stored(2, true))).toMatchObject({ v: 2, advertising: true });
    saveConsent({ advertising: true });
    expect(hasConsent('advertising')).toBe(true);
  });
});
