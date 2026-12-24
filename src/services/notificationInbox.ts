// The server has no notifications list API yet, so the app keeps its own inbox:
// every push it receives (foreground or background) is saved on the phone.
// Replace with the server list once that API exists.
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AppNotification } from './types';

const KEY = 'aptly.notificationInbox';
const MAX = 100;

type Listener = (list: AppNotification[]) => void;
const listeners = new Set<Listener>();

export const loadInbox = async (): Promise<AppNotification[]> => {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as AppNotification[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

const save = async (list: AppNotification[]) => {
  const trimmed = list.slice(0, MAX);
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(trimmed));
  } catch {
    // storage full or unavailable: the list just isn't kept
  }
  listeners.forEach(l => l(trimmed));
  return trimmed;
};

/** Saves one received push. Safe to call from the background handler. */
export const addToInbox = async (msg: {
  messageId?: string;
  sentTime?: number;
  notification?: { title?: string; body?: string };
  data?: Record<string, unknown>;
}) => {
  const data = Object.fromEntries(
    Object.entries(msg.data ?? {}).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]),
  );
  const title = msg.notification?.title ?? data.title ?? '';
  const body = msg.notification?.body ?? data.body ?? '';
  if (!title && !body) return;
  const id = msg.messageId ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const list = await loadInbox();
  if (list.some(n => n.id === id)) return; // same push delivered twice
  await save([
    {
      id,
      type: data.type ?? 'GENERAL',
      title,
      body,
      createdAt: new Date(msg.sentTime ?? Date.now()).toISOString(),
      read: false,
      data,
    },
    ...list,
  ]);
};

export const markAllInboxRead = async () => save((await loadInbox()).map(n => ({ ...n, read: true })));
export const markInboxRead = async (id: string) =>
  save((await loadInbox()).map(n => (n.id === id ? { ...n, read: true } : n)));
export const clearInbox = async () => save([]);

export const subscribeInbox = (l: Listener) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
