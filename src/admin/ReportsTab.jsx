// =============================================================================
// ReportsTab.jsx — admin → Moderation → Reports.
//
// One card per report: who was reported, by whom, why, and the last few
// messages they sent the person who reported them. Open reports show the
// longest wait first. "Mark handled" closes one (with an optional note);
// "Reopen" brings it back.
//
//   GET   /v1/admin/reports?status=open|handled&page=
//   PATCH /v1/admin/reports/{id}   { status, note }
// =============================================================================

import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiCall } from '../components/axiosInstance';
import { useAuth } from '../context/AuthContext';
import { useFeedback, errorMessage } from '../context/FeedbackContext';

const PAGE = 20;
const when = (iso) => (iso ? new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '');

export default function ReportsTab() {
  const navigate = useNavigate();
  const feedback = useFeedback();
  const { user } = useAuth();
  // A member's admin page needs the admin role; moderators can't open it.
  const canOpenAccount = user?.adminRole === 'admin' || user?.adminRole === 'super_admin';
  const [status, setStatus] = useState('open');
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [notes, setNotes] = useState({});
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const res = await apiCall({ method: 'get', url: `/v1/admin/reports?status=${status}&page=${page}&size=${PAGE}`, useCache: false });
      setData(res.data);
    } catch (err) {
      console.error('[Reports] load failed:', err);
      setFailed(true);
    }
  }, [status, page]);

  useEffect(() => { setData(null); load(); }, [load]);

  const show = (next) => { setStatus(next); setPage(0); };

  const change = async (report, next) => {
    setBusy(report.reportId);
    try {
      await apiCall({
        method: 'patch',
        url: `/v1/admin/reports/${report.reportId}`,
        data: { status: next, note: notes[report.reportId] || '' },
      });
      feedback.success(next === 'handled' ? 'Report marked handled' : 'Report reopened');
      if (page > 0 && data?.content?.length === 1) setPage(page - 1);
      else await load();
    } catch (err) {
      console.error('[Reports] update failed:', err);
      feedback.error(errorMessage(err, "Couldn't update that report. Try again."));
    } finally {
      setBusy(null);
    }
  };

  const total = status === 'open' ? data?.openCount : data?.handledCount;
  const reports = data?.content || [];

  return (
    <section className="reports" aria-label="Member reports">
      <div className="reports__filter" role="group" aria-label="Show">
        {[['open', 'Open'], ['handled', 'Handled']].map(([key, label]) => (
          <button key={key} type="button" aria-pressed={status === key} onClick={() => show(key)}>
            {label}{data ? ` (${key === 'open' ? data.openCount : data.handledCount})` : ''}
          </button>
        ))}
      </div>

      {failed && (
        <p className="reports__quiet" role="alert">
          Reports didn&rsquo;t load. <button type="button" className="reports__btn" onClick={load}>Try again</button>
        </p>
      )}
      {!failed && !data && <p className="reports__quiet">Loading...</p>}
      {!failed && data && reports.length === 0 && (
        <p className="reports__quiet">{status === 'open' ? 'No open reports.' : 'Nothing handled yet.'}</p>
      )}

      {!failed && reports.map((r) => (
        <article key={r.reportId} className="reports__card" aria-label={`Report about ${r.reportedName}`}>
          <h2>
            {r.reportedName}{r.reportedDeleted ? ' (deleted account)' : ''}
            <span>{r.reason || 'No reason given'}</span>
          </h2>
          <p className="reports__meta">
            Reported by {r.reporterName}, {when(r.createdAt)}
            {r.totalAgainst > 1 && <strong> · {r.totalAgainst} reports about this person in total</strong>}
          </p>

          {r.messages?.length > 0 ? (
            <ul className="reports__messages" aria-label={`Last messages from ${r.reportedName}`}>
              {r.messages.map((m, i) => (
                <li key={`${m.createdAt}-${i}`}>{m.body}<time dateTime={m.createdAt}>{when(m.createdAt)}</time></li>
              ))}
            </ul>
          ) : <p className="reports__quiet">They hadn&rsquo;t sent this person any text messages.</p>}

          {r.status === 'handled' && (
            <p className="reports__meta">
              Handled{r.handledBy ? ` by ${r.handledBy}` : ''}, {when(r.handledAt)}{r.note ? `: ${r.note}` : ''}
            </p>
          )}

          <div className="reports__actions">
            {r.status === 'open' && (
              <input
                type="text"
                maxLength={500}
                placeholder="What did you do? (optional)"
                aria-label={`Note for the report about ${r.reportedName}`}
                value={notes[r.reportId] || ''}
                onChange={(e) => setNotes((n) => ({ ...n, [r.reportId]: e.target.value }))}
              />
            )}
            {canOpenAccount && !r.reportedDeleted && (
              <button type="button" className="reports__btn" onClick={() => navigate(`/admin/users/${r.reportedUserId}`)}>
                Open account
              </button>
            )}
            <button
              type="button"
              className="reports__btn reports__btn--main"
              disabled={busy === r.reportId}
              onClick={() => change(r, r.status === 'open' ? 'handled' : 'open')}
            >
              {r.status === 'open' ? 'Mark handled' : 'Reopen'}
            </button>
          </div>
        </article>
      ))}

      {data && total > PAGE && (
        <div className="reports__pages">
          <button type="button" className="reports__btn" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {page + 1} of {Math.ceil(total / PAGE)}</span>
          <button type="button" className="reports__btn" disabled={(page + 1) * PAGE >= total} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </section>
  );
}
