// src/utils/googleTag.test.js
//
// The Google Ads tag must never load before a yes to advertising cookies.
// Loading first and asking later would break the cookie banner's promise and
// Google's own remarketing rules.
//
// Rules:
//   • no ID, or an ID that isn't AW-…, means no tag at all
//   • no choice yet, or a no, means no tag
//   • a yes (before or after start) loads gtag.js once, with the AW- ID
//   • a Global Privacy Control signal keeps it off even after "Allow all"
//   • a later no tells Google to stop using ad cookies
//   • the address sent to Google has no query string or #hash

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const ID = 'AW-123456789';

// Fresh copies of both modules for every test, so the "already loaded" state
// and the stored consent choice never leak from one test to the next.
async function freshModules() {
  vi.resetModules();
  const consent = await import('./consent');
  const tag = await import('./googleTag');
  return { consent, tag };
}

// Every listener a test starts is stopped afterwards, so a module copy from
// an earlier test can't react to a later test's consent change.
const stops = [];
function start(tag, id) {
  const stop = tag.startGoogleTag(id);
  stops.push(stop);
  return stop;
}

const tagScript = () => document.getElementById('unis-google-tag');
const calls = () => (window.dataLayer || []).map((entry) => Array.from(entry));
const callsNamed = (name) => calls().filter((c) => c[0] === name);

function setGpc(on) {
  Object.defineProperty(window.navigator, 'globalPrivacyControl', {
    value: on,
    configurable: true,
  });
}

beforeEach(() => {
  localStorage.clear();
  delete window.dataLayer;
  delete window.gtag;
  tagScript()?.remove();
  setGpc(false);
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  stops.splice(0).forEach((stop) => stop());
  tagScript()?.remove();
  delete window.navigator.globalPrivacyControl;
  window.history.replaceState({}, '', '/');
  vi.restoreAllMocks();
});

describe('startGoogleTag: nothing to start', () => {
  it('does nothing without an ID, even after a yes', async () => {
    const { consent, tag } = await freshModules();
    consent.saveConsent({ advertising: true });
    start(tag, '');
    expect(tagScript()).toBeNull();
    expect(window.dataLayer).toBeUndefined();
  });

  it('ignores an ID that is not AW-… and says so', async () => {
    const { consent, tag } = await freshModules();
    consent.saveConsent({ advertising: true });
    start(tag, 'G-ABC123');
    expect(tagScript()).toBeNull();
    expect(console.warn).toHaveBeenCalled();
  });
});

describe('startGoogleTag: waits for consent', () => {
  it('does not load before the visitor decides', async () => {
    const { tag } = await freshModules();
    start(tag, ID);
    expect(tagScript()).toBeNull();
    expect(window.dataLayer).toBeUndefined();
  });

  it('does not load after "Only essential"', async () => {
    const { consent, tag } = await freshModules();
    consent.saveConsent({ analytics: false, advertising: false });
    start(tag, ID);
    expect(tagScript()).toBeNull();
  });

  it('loads when advertising was already allowed', async () => {
    const { consent, tag } = await freshModules();
    consent.saveConsent({ advertising: true });
    start(tag, ID);
    expect(tagScript()).not.toBeNull();
    expect(tagScript().src).toBe(`https://www.googletagmanager.com/gtag/js?id=${ID}`);
    expect(callsNamed('config')[0][1]).toBe(ID);
  });

  it('loads on a later yes, without a reload, and only once', async () => {
    const { consent, tag } = await freshModules();
    start(tag, ID);
    expect(tagScript()).toBeNull();
    consent.saveConsent({ advertising: true });
    expect(tagScript()).not.toBeNull();
    consent.saveConsent({ advertising: true, analytics: true });
    expect(document.querySelectorAll('#unis-google-tag')).toHaveLength(1);
    expect(callsNamed('config')).toHaveLength(1);
  });

  it('stops listening once stopped', async () => {
    const { consent, tag } = await freshModules();
    const stop = start(tag, ID);
    stop();
    consent.saveConsent({ advertising: true });
    expect(tagScript()).toBeNull();
  });
});

describe('startGoogleTag: privacy signals', () => {
  it('stays off under Global Privacy Control, even after "Allow all"', async () => {
    setGpc(true);
    const { consent, tag } = await freshModules();
    consent.saveConsent({ analytics: true, advertising: true });
    start(tag, ID);
    expect(tagScript()).toBeNull();
  });

  it('tells Google to stop using ad cookies after a later no, and back on after a yes', async () => {
    const { consent, tag } = await freshModules();
    consent.saveConsent({ advertising: true });
    start(tag, ID);
    consent.saveConsent({ advertising: false });
    const off = callsNamed('consent').find((c) => c[1] === 'update');
    expect(off[2]).toMatchObject({ ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
    consent.saveConsent({ advertising: true });
    const updates = callsNamed('consent').filter((c) => c[1] === 'update');
    expect(updates.at(-1)[2]).toMatchObject({ ad_storage: 'granted' });
  });
});

describe('the address sent to Google', () => {
  it('drops the query string and #hash', async () => {
    window.history.replaceState({}, '', '/join/HARLEM?email=someone%40example.com#top');
    const { consent, tag } = await freshModules();
    consent.saveConsent({ advertising: true });
    start(tag, ID);
    const page = callsNamed('config')[0][2];
    expect(page.page_location).toBe(`${window.location.origin}/join/HARLEM`);
    expect(JSON.stringify(calls())).not.toContain('example.com');
  });

  it.each([
    ['https://unismusic.com/verify-email?token=abc', 'https://unismusic.com/verify-email'],
    ['https://unismusic.com/', 'https://unismusic.com/'],
    ['', ''],
    ['not a url', ''],
  ])('cleanAddress(%p) → %p', async (input, expected) => {
    const { tag } = await freshModules();
    expect(tag.cleanAddress(input)).toBe(expected);
  });
});
