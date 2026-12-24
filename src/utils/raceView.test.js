// The rules Home and the Feed share for what a race shows (utils/raceView.js).
import { describe, it, expect, vi, beforeEach } from 'vitest';

const fetchStandings = vi.fn();
vi.mock('./standings', () => ({ fetchStandings: (...a) => fetchStandings(...a) }));

import { fetchRace, raceView, fitName, nameSize, WIDEST_PLACE } from './raceView';
import { songLength, followersLine, playlistArts } from './musicFacts';

const e = (id, points) => ({ id, name: `Song ${id}`, points });
const live = (...entries) => ({ state: 'LIVE', entries });
const final = (...entries) => ({ state: 'PREVIOUS_FINAL', entries });

describe('raceView', () => {
  it('three or more with points: the top three, each with its share of every point', () => {
    const v = raceView(live(e('a', 60), e('b', 30), e('c', 10), e('d', 5)));
    expect(v.mode).toBe('race');
    expect(v.live).toBe(true);
    expect(v.entries.map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect(v.shares).toEqual([57, 29, 10]);
    expect(v.weights.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });

  it('two with points: just those two, never padded with songs that have none', () => {
    const v = raceView(live(e('a', 60), e('b', 40), e('c', 0)));
    expect(v.mode).toBe('race');
    expect(v.entries).toHaveLength(2);
    expect(v.shares).toEqual([60, 40]);
  });

  it('one with points: on its own, with no percentage', () => {
    const v = raceView(live(e('a', 60), e('b', 0), e('c', 0)));
    expect(v.mode).toBe('solo');
    expect(v.entries.map((x) => x.id)).toEqual(['a']);
    expect(v.shares).toBeNull();
  });

  it('no activity: the last finished race, even one decided by seniority alone', () => {
    const v = raceView(final(e('old', 0), e('older', 0), e('oldest', 0), e('d', 0)));
    expect(v.mode).toBe('race');
    expect(v.live).toBe(false);
    expect(v.entries.map((x) => x.id)).toEqual(['old', 'older', 'oldest']);
    expect(v.shares).toBeNull();
    expect(v.weights[0]).toBeGreaterThan(v.weights[1]);
    expect(v.weights[1]).toBeGreaterThan(v.weights[2]);
  });

  it('a finished race with one scorer still shows three, and no percentage', () => {
    const v = raceView(final(e('a', 9), e('b', 0), e('c', 0)));
    expect(v.mode).toBe('race');
    expect(v.entries).toHaveLength(3);
    expect(v.shares).toBeNull();
  });

  it('never puts a percentage on an entry without points', () => {
    expect(raceView(final(e('a', 9), e('b', 3), e('c', 0))).shares).toEqual([75, 25, null]);
  });

  it('never draws the winner smaller than the entry below it', () => {
    const { weights } = raceView(final(e('winner', 10), e('b', 40), e('c', 5)));
    expect(weights[0]).toBeGreaterThanOrEqual(weights[1]);
  });

  it('a place with a single song pairs it with its artist; no songs at all is "none"', () => {
    expect(raceView(final(e('a', 0))).mode).toBe('solo');
    expect(raceView(final()).mode).toBe('none');
    expect(raceView(null).mode).toBe('none');
  });
});

describe('fetchRace', () => {
  beforeEach(() => fetchStandings.mockReset());
  const uptown = { id: 'up', name: 'Uptown Harlem', key: 'uptown-harlem' };

  it('returns the place’s own race when it has one', async () => {
    fetchStandings.mockResolvedValueOnce(live(e('a', 1)));
    const board = await fetchRace({ type: 'song', place: uptown, limit: 3 });
    expect(board.place).toBe(uptown);
    expect(fetchStandings).toHaveBeenCalledTimes(1);
    expect(fetchStandings).toHaveBeenCalledWith({ type: 'song', jurisdictionId: 'up', genre: 'all', period: 'daily', limit: 3 });
  });

  it('a place with no songs shows Harlem’s race, and says whose it is', async () => {
    fetchStandings.mockResolvedValueOnce(final()).mockResolvedValueOnce(live(e('h', 4)));
    const board = await fetchRace({ type: 'song', place: uptown });
    expect(board.place).toBe(WIDEST_PLACE);
    expect(board.entries[0].id).toBe('h');
  });

  it('keeps the empty board when Harlem has nothing either, or can’t load', async () => {
    fetchStandings.mockResolvedValueOnce(final()).mockRejectedValueOnce(new Error('down'));
    const board = await fetchRace({ type: 'song', place: uptown });
    expect(board.place).toBe(uptown);
    expect(board.entries).toEqual([]);
  });
});

describe('name sizes', () => {
  it('shrinks for a long word and for a long name, inside its limits', () => {
    const room = { width: 200, max: 60, min: 14 };
    expect(fitName('Go', room)).toBe(60);
    expect(fitName('Supercalifragilistic', room)).toBeLessThan(fitName('Green Fire', room));
    expect(fitName('x'.repeat(300), room)).toBe(14);
  });

  it('counts capitals as wider', () => {
    expect(nameSize('GREEN').word).toBeGreaterThan(nameSize('green').word);
  });
});

describe('musicFacts', () => {
  it('reads song lengths in milliseconds, the way the server sends them', () => {
    expect(songLength(150000)).toBe('2:30');
    expect(songLength(3725000)).toBe('62:05');
    expect(songLength(195)).toBe('3:15');      // seconds, should one ever arrive
    expect(songLength(0)).toBe('');
    expect(songLength(null)).toBe('');
  });

  it('words followers, and says nothing for none', () => {
    expect(followersLine(1204)).toBe('1,204 followers');
    expect(followersLine(1)).toBe('1 follower');
    expect(followersLine(0)).toBe('');
  });

  it('uses a playlist’s own cover, else its songs’ (four make a mosaic)', () => {
    const four = ['https://x/1.jpg', 'https://x/2.jpg', 'https://x/3.jpg', 'https://x/4.jpg'];
    expect(playlistArts({ coverImageUrl: 'https://x/own.jpg', firstFourArtworks: four })).toEqual(['https://x/own.jpg']);
    expect(playlistArts({ firstFourArtworks: four })).toHaveLength(4);
    expect(playlistArts({ firstFourArtworks: four.slice(0, 3) })).toEqual(['https://x/1.jpg']);
    expect(playlistArts({})).toEqual([]);
  });
});
