import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Megaphone, Send, X } from 'lucide-react';
import { apiCall } from './components/axiosInstance';
import { useFeedback, errorMessage } from './context/FeedbackContext';
import './supporterSection.scss';

const formatNumber = (n) => Number(n || 0).toLocaleString();

// ── Broadcast composer ───────────────────────────────────────
// One composer, one send path: the dashboard's Home and Fans tabs both open it.
// (The supporters section that used to live here is artistFans/FanCrowd.)
// ★ FIX (containment): the old section carried `animation: artist-rise ... both`, whose
//   final keyframe leaves a resolved `transform` on the section. A transformed
//   ancestor becomes the containing block for `position: fixed` descendants —
//   so this overlay was never viewport-fixed, it was a box trapped inside the
//   supporters card. Portaled to <body> so it can't happen.
export const BroadcastComposer = ({ supporterCount, onClose }) => {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const feedback = useFeedback();

  // ★ lock background scroll while open
  useEffect(() => {
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

  // ★ escape to close
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const send = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiCall({ method: 'post', url: '/v1/messages/broadcast', data: { body } });
      setResult(res.data);
      const sent = Number(res.data?.sent) || 0;
      feedback.success(`Message sent to ${sent.toLocaleString()} ${sent === 1 ? 'supporter' : 'supporters'}`);
    } catch (e) {
      const text = e?.response?.data?.error || 'Could not send the broadcast.';
      setError(text);
      feedback.error(errorMessage(e, text));
    } finally {
      setBusy(false);
    }
  };

  const shell = (
    <div className="scb" onMouseDown={onClose} role="presentation">
      <div
        className="scb__shell"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <button className="scb__close" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>

        <div className="scb__head">
          <div className="scb__icon"><Megaphone size={20} /></div>
          <h3>Message your supporters</h3>
          <p>
            Each of your {formatNumber(supporterCount)}{' '}
            {supporterCount === 1 ? 'supporter' : 'supporters'} gets this as a direct message
            they can reply to.
          </p>
        </div>

        {result ? (
          <div className="scb__done">
            <Send size={26} aria-hidden="true" />
            <p className="scb__done-title">
              Sent to {formatNumber(result.sent)} {result.sent === 1 ? 'supporter' : 'supporters'}
            </p>
            {result.skipped > 0 && (
              <p className="scb__done-sub">
                {formatNumber(result.skipped)} skipped (blocked or unavailable)
              </p>
            )}
            <button className="scb__btn scb__btn--primary" onClick={onClose}>Done</button>
          </div>
        ) : (
          <>
            <textarea
              className="scb__input"
              rows={4}
              maxLength={1000}
              placeholder="Share a new drop, a show, or just say thanks…"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            {error && <div className="scb__error">{error}</div>}
            <button
              className="scb__btn scb__btn--primary"
              onClick={send}
              disabled={!text.trim() || busy}
            >
              {busy ? 'Sending…' : 'Send to all supporters'}
            </button>
          </>
        )}
      </div>
    </div>
  );

  return createPortal(shell, document.body);
};
