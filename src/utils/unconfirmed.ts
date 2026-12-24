import type {
  UnconfirmedBooking,
  UnconfirmedCallResult,
  UnconfirmedCancelReason,
} from '../services/types';
import { formatTime12h, parseISODate, toISODate, todayISO } from './format';

export const UNCONFIRMED_NOTE_MAX = 200;

/** Server error codes for unconfirmed bookings. Decide on the code, never on the message text. */
export type UnconfirmedErrorCode =
  | 'FEATURE_DISABLED' | 'FORBIDDEN' | 'NOT_FOUND' | 'PATIENT_NOT_FOUND' | 'VALIDATION'
  | 'NO_SESSION' | 'DOCTOR_ON_LEAVE' | 'PAST_DATE' | 'OUTSIDE_BOOKING_WINDOW'
  | 'DUPLICATE_UNCONFIRMED' | 'ALREADY_HAS_TOKEN' | 'SESSION_FULL' | 'ALREADY_CONFIRMED'
  | 'NOT_OPEN' | 'EXPIRED' | 'CHANGED' | 'SERVER_ERROR';

export interface UnconfirmedError {
  status?: number;
  code?: UnconfirmedErrorCode;
  message: string;
  tokenNumber?: number;
  appointment?: { id: string; tokenNumber: number };
}

type RawError = {
  response?: {
    status?: number;
    data?: {
      code?: UnconfirmedErrorCode;
      message?: string;
      tokenNumber?: number;
      appointment?: { id: string; tokenNumber: number };
      errors?: { field?: string; message: string }[];
    };
  };
};

export const parseUnconfirmedError = (err: unknown): UnconfirmedError => {
  const r = (err as RawError)?.response;
  const d = r?.data;
  if (!r) return { message: 'Could not reach the server. Check your connection and try again.' };
  const message =
    d?.message ||
    (d?.errors?.length ? d.errors.map(e => e.message).join('. ') : '') ||
    (r.status === 404 ? 'This booking could not be found.' : 'Something went wrong. Please try again.');
  return { status: r.status, code: d?.code, message, tokenNumber: d?.tokenNumber, appointment: d?.appointment };
};

/** After these, what's on screen is stale: refresh the list */
export const shouldRefreshAfter = (code?: UnconfirmedErrorCode) =>
  code === 'NOT_FOUND' || code === 'ALREADY_CONFIRMED' || code === 'NOT_OPEN' || code === 'EXPIRED' || code === 'CHANGED';

export const CALL_RESULT_LABELS: Record<UnconfirmedCallResult, string> = {
  no_answer: 'No answer',
  will_call_back: 'Will call back',
  not_coming: 'Not coming',
};

export const CANCEL_REASON_LABELS: Record<UnconfirmedCancelReason, string> = {
  not_coming: 'Not coming',
  booked_elsewhere: 'Booked elsewhere',
  wrong_entry: 'Wrong entry',
  other: 'Other',
};

export const sessionLabel = (b: Pick<UnconfirmedBooking, 'schedule'>) =>
  `${formatTime12h(b.schedule.startTime)} – ${formatTime12h(b.schedule.stopTime)}`;

export const addDaysISO = (ymd: string, n: number) => {
  const d = parseISODate(ymd) ?? new Date();
  d.setDate(d.getDate() + n);
  return toISODate(d);
};

/** "Today", "Tomorrow" or "Mon, 15 Dec" */
export const dayLabel = (ymd: string) => {
  const today = todayISO();
  if (ymd === today) return 'Today';
  if (ymd === addDaysISO(today, 1)) return 'Tomorrow';
  const d = parseISODate(ymd);
  return d ? d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : ymd;
};

export const timeAgo = (iso: string) => {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};
