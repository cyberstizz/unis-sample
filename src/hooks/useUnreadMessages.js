// src/hooks/useUnreadMessages.js
// ─────────────────────────────────────────────────────────────
// One unread count for Messages, shared by the header's Messages button and
// the sidebar's Messages link (Dec 2026 header redesign).
//
//   count = unread chats + unseen release alerts (both live in Messages).
//   Message requests never add to it.
//
// The numbers are fetched once for the whole app, not once per component:
// the first component that asks starts the listeners, the last one to go
// stops them. They refresh when a chat is read or sent
// ('unis:messages-updated'), when alerts change (ALERTS_CHANGED) and when
// the window gets focus again.
// ─────────────────────────────────────────────────────────────
import { useEffect, useSyncExternalStore } from 'react';
import { apiCall } from '../components/axiosInstance';
import { ALERTS_CHANGED } from '../utils/releaseAlerts';

let chats = 0;
let alerts = 0;
let users = 0;
let active = false;
const subscribers = new Set();

const total = () => chats + alerts;
const emit = () => subscribers.forEach((fn) => fn());

async function loadChats() {
  try {
    const res = await apiCall({ url: '/v1/conversations/summary', useCache: false });
    if (!active) return;
    chats = Number(res.data?.unread) || 0;
    emit();
  } catch (err) {
    console.error('[Inbox] message count failed (badge hidden):', err?.message || err);
  }
}

async function loadAlerts() {
  try {
    const res = await apiCall({ url: '/v1/release-alerts/summary', useCache: false });
    if (!active) return;
    alerts = Number(res.data?.unseen) || 0;
    emit();
  } catch (err) {
    console.error('[Inbox] release alert count failed (not counted):', err?.message || err);
  }
}

const loadAll = () => { loadChats(); loadAlerts(); };

function start() {
  active = true;
  loadAll();
  window.addEventListener('unis:messages-updated', loadChats);
  window.addEventListener(ALERTS_CHANGED, loadAlerts);
  window.addEventListener('focus', loadAll);
}

function stop() {
  active = false;
  chats = 0;
  alerts = 0;
  window.removeEventListener('unis:messages-updated', loadChats);
  window.removeEventListener(ALERTS_CHANGED, loadAlerts);
  window.removeEventListener('focus', loadAll);
  emit();
}

const subscribe = (fn) => {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
};

/** Unread Messages count for a signed-in member; always 0 otherwise. */
export default function useUnreadMessages(signedIn) {
  useEffect(() => {
    if (!signedIn) return undefined;
    users += 1;
    if (users === 1) start();
    return () => {
      users -= 1;
      if (users === 0) stop();
    };
  }, [signedIn]);

  const count = useSyncExternalStore(subscribe, total, () => 0);
  return signedIn ? count : 0;
}

/** Tests only: forget everything between tests. */
export function __resetUnreadMessages() {
  if (active) stop();
  users = 0;
}
