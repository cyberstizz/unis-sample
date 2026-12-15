import { describe, it, expect } from 'vitest';
import { nameOf, handleUnder, artistNameProblem } from './displayName';

describe('displayName', () => {
  it('shows the artist name, else the username', () => {
    expect(nameOf({ username: 'midnightavenue', displayName: 'Midnight Avenue' })).toBe('Midnight Avenue');
    expect(nameOf({ username: 'midnightavenue', displayName: '  ' })).toBe('midnightavenue');
    expect(nameOf({ username: 'midnightavenue' })).toBe('midnightavenue');
    expect(nameOf(null, 'Unknown')).toBe('Unknown');
  });

  it('puts the @handle under a different artist name only', () => {
    expect(handleUnder({ username: 'midnightavenue', displayName: 'Midnight Avenue' })).toBe('@midnightavenue');
    expect(handleUnder({ username: 'midnightavenue' })).toBe('');
  });

  it('checks artist names like the server', () => {
    expect(artistNameProblem('')).toBe('');
    expect(artistNameProblem('Midnight Avenue')).toBe('');
    expect(artistNameProblem('Señor D & The Crew!')).toBe('');
    expect(artistNameProblem('A')).toMatch(/2 to 40/);
    expect(artistNameProblem('x'.repeat(41))).toMatch(/2 to 40/);
    expect(artistNameProblem('<script>')).toMatch(/letters, numbers/);
    expect(artistNameProblem('...')).toMatch(/letters, numbers/);
  });
});
