// src/admin/ReportsTab.test.jsx
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import ReportsTab from './ReportsTab';
import { apiCall } from '../components/axiosInstance';

const { feedback, auth, navigate } = vi.hoisted(() => ({
  feedback: { success: vi.fn(), error: vi.fn() },
  auth: { user: { adminRole: 'admin' } },
  navigate: vi.fn(),
}));
vi.mock('../context/FeedbackContext', () => ({ useFeedback: () => feedback, errorMessage: (_e, fallback) => fallback }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../components/axiosInstance', () => ({ apiCall: vi.fn() }));
vi.mock('react-router-dom', async (real) => ({ ...(await real()), useNavigate: () => navigate }));

const report = {
  reportId: 'r-1', reason: 'Harassment or bullying', status: 'open', createdAt: '2026-12-28T15:00:00Z',
  reporterName: 'Maya', reportedUserId: 'u-9', reportedName: 'Tony Fadd', reportedDeleted: false, totalAgainst: 2,
  messages: [{ body: 'you better answer me', createdAt: '2026-12-28T14:59:00Z' }],
};
const page = (content, openCount = content.length, handledCount = 0) => ({ data: { content, openCount, handledCount } });
const show = () => render(<MemoryRouter><ReportsTab /></MemoryRouter>);

beforeEach(() => {
  vi.clearAllMocks();
  auth.user = { adminRole: 'admin' };
});

describe('ReportsTab', () => {
  it('shows who was reported, by whom, why, and their messages', async () => {
    apiCall.mockResolvedValue(page([report]));
    show();
    const card = await screen.findByRole('article', { name: 'Report about Tony Fadd' });
    expect(card).toHaveTextContent('Harassment or bullying');
    expect(card).toHaveTextContent('Reported by Maya');
    expect(card).toHaveTextContent('2 reports about this person in total');
    expect(card).toHaveTextContent('you better answer me');
  });

  it('marks a report handled with the note, then reloads', async () => {
    const user = userEvent.setup();
    apiCall.mockResolvedValueOnce(page([report])).mockResolvedValueOnce({}).mockResolvedValue(page([], 0, 1));
    show();
    await user.type(await screen.findByLabelText('Note for the report about Tony Fadd'), 'Suspended 7 days');
    await user.click(screen.getByRole('button', { name: 'Mark handled' }));
    expect(apiCall).toHaveBeenCalledWith({ method: 'patch', url: '/v1/admin/reports/r-1', data: { status: 'handled', note: 'Suspended 7 days' } });
    expect(await screen.findByText('No open reports.')).toBeInTheDocument();
    expect(feedback.success).toHaveBeenCalledWith('Report marked handled');
  });

  it('opens the account for admins, and hides that from moderators', async () => {
    const user = userEvent.setup();
    apiCall.mockResolvedValue(page([report]));
    const { unmount } = show();
    await user.click(await screen.findByRole('button', { name: 'Open account' }));
    expect(navigate).toHaveBeenCalledWith('/admin/users/u-9');
    unmount();
    auth.user = { adminRole: 'moderator' };
    show();
    await screen.findByRole('article');
    expect(screen.queryByRole('button', { name: 'Open account' })).not.toBeInTheDocument();
  });

  it('switches to handled reports, which can be reopened', async () => {
    const user = userEvent.setup();
    apiCall.mockResolvedValue(page([{ ...report, status: 'handled', handledBy: 'Charles', note: 'Warned' }], 0, 1));
    show();
    await user.click(screen.getByRole('button', { name: /^Handled/ }));
    await waitFor(() => expect(apiCall.mock.calls.at(-1)[0].url).toContain('status=handled'));
    expect(await screen.findByRole('button', { name: 'Reopen' })).toBeInTheDocument();
  });

  it('says so and offers another try when reports don’t load', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    apiCall.mockRejectedValueOnce(new Error('down')).mockResolvedValue(page([]));
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No open reports.')).toBeInTheDocument();
    spy.mockRestore();
  });
});
