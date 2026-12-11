import React from 'react';
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { LeaderboardsRedirect, MilestonesRedirect, WinnersArchiveRedirect } from './chartsRedirects';
import { placeKey } from './utils/winners';

let location;
const Probe = () => { location = useLocation(); return null; };

const go = (path) => {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/leaderboards" element={<LeaderboardsRedirect />} />
        <Route path="/milestones" element={<MilestonesRedirect />} />
        <Route path="/jurisdiction/:jurisdiction/winners" element={<WinnersArchiveRedirect />} />
        <Route path="/charts" element={<Probe />} />
      </Routes>
    </MemoryRouter>,
  );
  return `${location.pathname}${location.search}`;
};

describe('chartsRedirects', () => {
  it('turns place names into Charts place keys', () => {
    expect(placeKey('Downtown Harlem')).toBe('downtown-harlem');
    expect(placeKey(' harlem ')).toBe('harlem');
    expect(placeKey('Compton')).toBeNull();
  });

  it('sends Leaderboards to Live and Milestones to Winners', () => {
    expect(go('/leaderboards')).toBe('/charts');
    expect(go('/milestones')).toBe('/charts?tab=winners');
  });

  it('carries the old archive place, period and category over', () => {
    expect(go('/jurisdiction/Downtown%20Harlem/winners?interval=quarter&category=artist'))
      .toBe('/charts?tab=winners&place=downtown-harlem&period=quarterly&type=artist');
  });

  it('drops what Charts would not understand', () => {
    expect(go('/jurisdiction/Compton/winners?interval=hour&category=album')).toBe('/charts?tab=winners');
  });
});
