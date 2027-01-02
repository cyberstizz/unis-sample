// src/utils/ballot.test.js — the Vote tab's ballot helpers.
import { describe, it, expect } from 'vitest';
import { PERIODS, periodOf, normalizeBallot, reopensLabel, formatLeft } from './ballot';

describe('PERIODS', () => {
  it('has the six award periods, Half year included', () => {
    expect(PERIODS.map((p) => p.key)).toEqual(['daily', 'weekly', 'monthly', 'quarterly', 'midterm', 'annual']);
    expect(periodOf('midterm').race).toBe('Half-Year');
    expect(periodOf('nope').key).toBe('daily');
  });
});

describe('normalizeBallot', () => {
  it('keys rows by period and keeps each vote’s type, target, genre, name and artwork', () => {
    const out = normalizeBallot([
      { interval: 'Weekly', periodEnd: '2026-12-13', votes: [{ targetType: 'Artist', targetId: 'a', genreId: 'g', nomineeName: 'Lenox Kid', nomineeArtworkUrl: 'https://cdn.test/lenox.jpg' }] },
      { interval: 'Daily', periodEnd: '2026-12-10', votes: [] },
    ]);
    expect(out.weekly).toEqual({ periodEnd: '2026-12-13', votes: [{ targetType: 'artist', targetId: 'a', genreId: 'g', nomineeName: 'Lenox Kid', nomineeArtwork: 'https://cdn.test/lenox.jpg' }] });
    expect(out.daily.votes).toEqual([]);
  });

  it('leaves the artwork empty when the server sends none', () => {
    const out = normalizeBallot([
      { interval: 'Daily', periodEnd: '2026-12-10', votes: [{ targetType: 'Song', targetId: 's', genreId: null, nomineeName: 'Late' }] },
    ]);
    expect(out.daily.votes[0].nomineeArtwork).toBeNull();
  });

  it('treats anything that is not a list as an empty ballot', () => {
    expect(normalizeBallot(null)).toEqual({});
    expect(normalizeBallot({})).toEqual({});
  });
});

describe('reopensLabel', () => {
  const now = new Date(2026, 11, 10, 15, 0); // Thu Dec 10 2026, 3 PM

  it('a day reopens at midnight', () => {
    expect(reopensLabel('daily', '2026-12-10', now)).toBe('at midnight');
  });

  it('a week reopens on the next weekday', () => {
    expect(reopensLabel('weekly', '2026-12-13', now)).toBe('on Monday');
  });

  it('further out it gives the date', () => {
    expect(reopensLabel('annual', '2026-12-31', now)).toBe('on Jan 1');
  });

  it('falls back when the period end is missing', () => {
    expect(reopensLabel('monthly', null, now)).toBe('when this period ends');
  });
});

describe('formatLeft', () => {
  it('reads hours and minutes, days and hours, or minutes', () => {
    expect(formatLeft((5 * 60 + 27) * 60000)).toBe('5h 27m');
    expect(formatLeft((3 * 1440 + 4 * 60) * 60000)).toBe('3d 4h');
    expect(formatLeft(12 * 60000)).toBe('12m');
    expect(formatLeft(-5)).toBe('0m');
  });
});
