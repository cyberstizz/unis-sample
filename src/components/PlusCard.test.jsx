// The Unis Plus card (components/AdSlot.jsx), on every page with an ad space.
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { userId: 'u1' }, isGuest: false, theme: 'blue' }) }));
vi.mock('./adSlot.scss', () => ({}));

import { PlusCard } from './AdSlot';

const show = (props) => render(<MemoryRouter><PlusCard priceCents={499} artist={null} {...props} /></MemoryRouter>);
const nova = { userId: 'a1', name: 'Nova Reign', photoUrl: 'https://cdn.test/nova.jpg' };

describe('Unis Plus card', () => {
  it('with a supported artist: their photo, their name, and where the money goes', () => {
    const { container } = show({ artist: nova });
    expect(screen.getByRole('link', { name: 'Get Unis Plus and back Nova Reign' })).toHaveAttribute('href', '/plus');
    expect(container.querySelector('.plus-card__art img')).toHaveAttribute('src', nova.photoUrl);
    expect(container.querySelector('.plus-card__title')).toHaveTextContent('Back Nova Reign every month.');
    expect(screen.getByText('No ads, and half of your $4.99 a month goes straight to them.')).toBeInTheDocument();
  });

  it('a missing or broken photo becomes their initial', () => {
    const { container, unmount } = show({ artist: { ...nova, photoUrl: null } });
    expect(container.querySelector('.plus-card__initial')).toHaveTextContent('N');
    unmount();
    const again = show({ artist: nova });
    fireEvent.error(again.container.querySelector('.plus-card__art img'));
    expect(again.container.querySelector('.plus-card__initial')).toHaveTextContent('N');
  });

  it('without one: the record, and what Plus does', () => {
    const { container } = show();
    expect(screen.getByRole('link', { name: 'Get Unis Plus' })).toHaveAttribute('href', '/plus');
    expect(container.querySelector('.plus-card__record')).not.toBeNull();
    expect(container.querySelector('.plus-card__title')).toHaveTextContent('No ads. Your money backs the artists you play.');
  });

  it('uses the server’s price', () => {
    show({ priceCents: 599 });
    expect(screen.getByText(/^\$5\.99 a month\./)).toBeInTheDocument();
  });
});
