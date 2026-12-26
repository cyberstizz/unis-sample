// src/WaitlistLanding.test.jsx
// The waitlist page at /waitlist: the map, the card about the picked place, the
// closest areas, and the two rules (1,000 to open, no count under 100).
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

vi.mock('./components/axiosInstance', () => ({ apiCall: vi.fn() }));
// The map's drawing and flights aren't tested here; the row of names under it
// does the same job.
vi.mock('./map/UnisMap', () => ({ default: () => null }));

import { apiCall } from './components/axiosInstance';
import WaitlistLanding from './WaitlistLanding';

const place = (id, name, extra = {}) => ({ jurisdictionId: id, name, hasChildren: false, ...extra });
const CHILDREN = {
  ny: [place('bk', 'Brooklyn', { hasChildren: true }), place('mn', 'Manhattan', { hasChildren: true })],
  bk: [place('bs', 'Bed-Stuy'), place('as', 'Bay Ridge')],
  mn: [place('hl', 'Harlem')],
};
let areas;

beforeEach(() => {
  vi.clearAllMocks();
  areas = { total: null, counts: {}, best: {}, states: {}, closest: [] };
  apiCall.mockImplementation(async ({ url }) => {
    if (url === '/v1/jurisdictions/open') {
      return { data: [{ ...place('hl', 'Harlem'), chain: [place('un', 'Unis'), place('ny', 'New York'), place('mn', 'Manhattan'), place('hl', 'Harlem')] }] };
    }
    if (url === '/v1/waitlist/areas') return { data: areas };
    if (url.startsWith('/v1/jurisdictions/byName/')) return { data: [place('ny', 'New York')] };
    if (url === '/v1/waitlist/zip/11216') {
      return { data: { zipCode: '11216', stateCode: 'NY', stateName: 'New York', name: 'Bed-Stuy', open: false, chain: [place('ny', 'New York'), place('bk', 'Brooklyn'), place('bs', 'Bed-Stuy')] } };
    }
    const kids = url.match(/^\/v1\/jurisdictions\/(\w+)\/children\/detailed$/);
    if (kids) return { data: CHILDREN[kids[1]] || [] };
    throw new Error(`unexpected ${url}`);
  });
});

const renderPage = (route = '/waitlist') => {
  render(<MemoryRouter initialEntries={[route]}><WaitlistLanding /></MemoryRouter>);
  return userEvent.setup();
};
const card = () => within(screen.getByRole('region', { name: 'Selected place' }));

describe('WaitlistLanding', () => {
  it('a ZIP finds the area and joins for it, code and ZIP carried along', async () => {
    const user = renderPage('/waitlist?ref=maya1');
    await user.type(screen.getByLabelText('Your ZIP code'), '11216');
    expect(await card().findByRole('heading', { name: 'Bed-Stuy' })).toBeInTheDocument();
    expect(card().getByRole('link', { name: 'Join for Bed-Stuy' }))
      .toHaveAttribute('href', '/waitlist/join?ref=MAYA1&zip=11216');
  });

  it('says "Under 100" until an area gets there, and gives the number after', async () => {
    const user = renderPage();
    await user.type(screen.getByLabelText('Your ZIP code'), '11216');
    expect(await card().findByText('Under 100')).toBeInTheDocument();
    expect(card().getByText('Bed-Stuy can open at 1,000 people.')).toBeInTheDocument();
  });

  it('shows the count and what is left once it is public', async () => {
    areas = { ...areas, counts: { bs: 142 }, best: { bs: 142 }, closest: [{ jurisdictionId: 'bs', name: 'Bed-Stuy', inside: 'Brooklyn', count: 142 }] };
    const user = renderPage();
    await user.type(screen.getByLabelText('Your ZIP code'), '11216');
    expect(await card().findByText('142')).toBeInTheDocument();
    expect(card().getByText('858 more people and Bed-Stuy can open.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Closest to opening' })).toBeInTheDocument();
  });

  it('walks down the map by name, and an open place goes to the resident sign-up', async () => {
    const user = renderPage();
    const names = within(screen.getByRole('group', { name: 'Places on the map' }));
    await user.click(await names.findByRole('button', { name: 'New York' }));
    await user.click(await names.findByRole('button', { name: 'Manhattan' }));
    await user.click(await names.findByRole('button', { name: 'Harlem' }));
    expect(await card().findByRole('heading', { name: 'Harlem is open' })).toBeInTheDocument();
    expect(card().getByRole('link', { name: 'Sign up as a resident' })).toHaveAttribute('href', '/login?signup=1');
  });

  it('explains how an area opens while none has passed 100, with no old numbers', () => {
    renderPage();
    expect(screen.getByRole('heading', { name: 'How an area opens' })).toBeInTheDocument();
    expect(screen.queryByText(/\b(250|500)\b/)).not.toBeInTheDocument();
  });

  it('tells artists they upload when their area opens', () => {
    renderPage();
    expect(screen.getByText(/upload your songs when your area opens, so there’s nothing to upload today/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Join as an artist' })).toHaveAttribute('href', '/waitlist/join?type=artist');
  });
});
