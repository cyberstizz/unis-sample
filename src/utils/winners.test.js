import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as axiosModule from '../components/axiosInstance';
import { GENRE_IDS, INTERVAL_IDS, JURISDICTION_IDS } from './idMappings';
import { periodLabel, normalizeAward, withStreaks, fetchWinners, fetchFinalTop, wordsFor } from './winners';

const NOW = new Date(2026, 11, 10, 12, 0, 0); // Thu Dec 10 2026
const J = JURISDICTION_IDS.harlem;

const award = (date, extra = {}) => ({
  awardId: `aw-${date}`, awardDate: date, targetType: 'song', votesCount: 4, totalPoints: 90,
  determinationMethod: 'VOTES', genre: { genreId: 'g-rap', name: 'Rap' },
  song: { songId: `s-${date}`, title: `Song ${date}`, artworkUrl: null, fileUrl: '/a.mp3', artist: { userId: 'u-1', username: 'Nova' } },
  ...extra,
});

let apiSpy;
const lastUrl = () => new URL(`https://x${apiSpy.mock.calls.at(-1)[0].url}`);

beforeEach(() => {
  apiSpy = vi.spyOn(axiosModule, 'apiCall');
});
afterEach(() => vi.restoreAllMocks());

describe('periodLabel', () => {
  it.each([
    ['daily', '2026-12-09', 'Dec 9'],
    ['weekly', '2026-12-06', 'Nov 30 – Dec 6'],
    ['weekly', '2026-11-22', 'Nov 16 – 22'],
    ['weekly', '2025-11-23', 'Nov 17 – 23, 2025'],
    ['monthly', '2026-11-30', 'November 2026'],
    ['quarterly', '2026-09-30', 'Q3 2026'],
    ['midterm', '2026-06-30', 'First half 2026'],
    ['annual', '2025-12-31', '2025'],
  ])('%s %s → %s', (period, date, label) => {
    expect(periodLabel(period, date, NOW)).toBe(label);
  });

  it('is empty for a missing date', () => {
    expect(periodLabel('weekly', null, NOW)).toBe('');
  });
});

describe('wordsFor', () => {
  it('names each period, falling back to weeks', () => {
    expect(wordsFor('monthly')).toMatchObject({ name: 'Month', nouns: 'months' });
    expect(wordsFor('nope').noun).toBe('week');
  });
});

describe('normalizeAward', () => {
  it('reads a song award', () => {
    expect(normalizeAward(award('2026-12-06'), 'weekly')).toMatchObject({
      id: 'aw-2026-12-06', type: 'song', targetId: 's-2026-12-06', name: 'Song 2026-12-06', artistName: 'Nova',
      artistId: 'u-1', votes: 4, points: 90, genreId: 'g-rap', quiet: false,
    });
  });

  it('reads an artist award and marks quiet periods', () => {
    const a = award('2026-12-06', { targetType: 'artist', song: null, user: { userId: 'u-9', username: 'Big Sav' }, determinationMethod: 'NO_ACTIVITY' });
    expect(normalizeAward(a, 'weekly')).toMatchObject({ type: 'artist', targetId: 'u-9', name: 'Big Sav', fileUrl: null, quiet: true });
  });

  it('drops awards whose song or artist is gone', () => {
    expect(normalizeAward(award('2026-12-06', { song: null }), 'weekly')).toBeNull();
    expect(normalizeAward(award('2026-12-06', { targetType: 'artist', song: null, user: null }), 'weekly')).toBeNull();
  });
});

describe('withStreaks', () => {
  it('tags the newest win of each run with its length', () => {
    const rows = ['a', 'a', 'b', 'c', 'c', 'c'].map((targetId) => ({ targetId }));
    expect(withStreaks(rows).map((r) => r.streak)).toEqual([2, 0, 0, 3, 0, 0]);
  });
});

describe('fetchWinners', () => {
  it('asks /past for the window and keeps one winner per period when no genre is picked', async () => {
    apiSpy.mockResolvedValue({ data: [
      award('2026-12-06'), award('2026-12-06', { awardId: 'second-genre' }),
      award('2026-11-29', { song: { songId: 's-x', title: 'Same', artist: { username: 'Nova' } } }),
    ] });
    const rows = await fetchWinners({ type: 'song', jurisdictionId: J, period: 'weekly', now: NOW });

    const url = lastUrl();
    expect(url.pathname).toBe('/v1/awards/past');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      type: 'song', startDate: '2025-12-11', endDate: '2026-12-10', jurisdictionId: J, intervalId: INTERVAL_IDS.weekly,
    });
    expect(rows.map((r) => r.id)).toEqual(['aw-2026-12-06', 'aw-2026-11-29']);
  });

  it('passes the genre when one is picked', async () => {
    apiSpy.mockResolvedValue({ data: [] });
    await fetchWinners({ type: 'artist', jurisdictionId: J, genre: 'rap', period: 'monthly', now: NOW });
    expect(lastUrl().searchParams.get('genreId')).toBe(GENRE_IDS.rap);
    expect(lastUrl().searchParams.get('intervalId')).toBe(INTERVAL_IDS.monthly);
  });

  it('starts at the period holding the chosen date', async () => {
    apiSpy.mockResolvedValue({ data: [] });
    await fetchWinners({ type: 'song', jurisdictionId: J, period: 'weekly', before: '2026-11-11', now: NOW });
    expect(lastUrl().searchParams.get('endDate')).toBe('2026-11-15');
  });

  it('never lists a period that has not closed', async () => {
    apiSpy.mockResolvedValue({ data: [award('2026-12-13'), award('2026-12-06')] });
    const rows = await fetchWinners({ type: 'song', jurisdictionId: J, period: 'weekly', now: NOW });
    expect(rows.map((r) => r.awardDate)).toEqual(['2026-12-06']);
  });
});

describe('fetchFinalTop', () => {
  const winner = { awardDate: '2026-11-29', type: 'song', genreId: 'g-rap' };

  it("asks period-leaderboard for a closed period's top 5", async () => {
    apiSpy.mockResolvedValue({ data: { leaderboard: [
      { rank: 1, targetId: 's-1', title: 'One', totalPoints: 400 },
      { rank: 2, targetId: 's-2', title: 'Two', weightedPoints: 120 },
    ] } });
    const rows = await fetchFinalTop({ winner, period: 'weekly', jurisdictionId: J, now: NOW });

    const url = lastUrl();
    expect(url.pathname).toBe('/v1/awards/period-leaderboard');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      type: 'song', startDate: '2026-11-23', endDate: '2026-11-29', jurisdictionId: J,
      genreId: 'g-rap', intervalId: INTERVAL_IDS.weekly, limit: '5',
    });
    expect(rows).toEqual([
      { rank: 1, id: 's-1', name: 'One', points: 400 },
      { rank: 2, id: 's-2', name: 'Two', points: 120 },
    ]);
  });

  it('asks for the overall race (no genre) when the award has none', async () => {
    apiSpy.mockResolvedValue({ data: { leaderboard: [{ rank: 1, targetId: 's-1', title: 'One', totalPoints: 400 }] } });
    const rows = await fetchFinalTop({ winner: { ...winner, genreId: null }, period: 'weekly', jurisdictionId: J, now: NOW });
    expect(lastUrl().searchParams.has('genreId')).toBe(false);
    expect(rows).toEqual([{ rank: 1, id: 's-1', name: 'One', points: 400 }]);
  });

  it('never asks about an open period', async () => {
    expect(await fetchFinalTop({ winner: { ...winner, awardDate: '2026-12-13' }, period: 'weekly', jurisdictionId: J, now: NOW })).toBeNull();
    expect(await fetchFinalTop({ winner: { ...winner, awardDate: '2026-12-13', genreId: null }, period: 'weekly', jurisdictionId: J, now: NOW })).toBeNull();
    expect(apiSpy).not.toHaveBeenCalled();
  });
});
