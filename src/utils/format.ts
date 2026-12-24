import type {
  CancelReason,
  PaymentInfo,
  PaymentMethod,
  TokenLink,
  TokenStatus,
} from '../services/types';

// ─── Dates ────────────────────────────────────────────────────────────────────
export const toISODate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;

export const todayISO = () => toISODate(new Date());

export const isISODate = (s: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return (
    dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d
  );
};

/** Parses 'YYYY-MM-DD' (or an ISO timestamp) as a local calendar date. */
export const parseISODate = (s?: string | null): Date | null => {
  if (!s) return null;
  const day = s.slice(0, 10);
  if (!isISODate(day)) {
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  }
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const formatDisplayDate = (s?: string | null) => {
  const d = parseISODate(s);
  if (!d) return s || '—';
  return d.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

export const formatTime12h = (t?: string | null) => {
  if (!t) return '—';
  const [h, m] = t.slice(0, 5).split(':').map(Number);
  if (isNaN(h) || isNaN(m)) return t;
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
};

export const formatMoney = (n?: number | null) =>
  n == null ? '—' : `₹${Number(n).toLocaleString('en-IN')}`;

// ─── Age (years.months, same as the web) ─────────────────────────────────────
// "0.8" means 8 months, "3.2" means 3 years 2 months, "45" means 45 years.

/** Returns the date of birth for an age string, or null if it isn't valid. */
export const dobFromAgeInput = (input: string): string | null => {
  const s = input.trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s)) return null;
  const [yStr, mStr] = s.split('.');
  const years = parseInt(yStr, 10);
  const months = mStr ? parseInt(mStr, 10) : 0;
  if (years > 130 || months > 11 || (years === 0 && months === 0)) return null;
  const d = new Date();
  d.setFullYear(d.getFullYear() - years);
  d.setMonth(d.getMonth() - months);
  return toISODate(d);
};

const ageParts = (dob?: string | null) => {
  const d = parseISODate(dob);
  if (!d) return null;
  const now = new Date();
  let months =
    (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth());
  if (now.getDate() < d.getDate()) months--;
  if (months < 0) return null;
  return { years: Math.floor(months / 12), months: months % 12 };
};

/** Age in the years.months form the input accepts. */
export const ageInputFromDob = (dob?: string | null) => {
  const p = ageParts(dob);
  if (!p) return '';
  return p.months ? `${p.years}.${p.months}` : `${p.years}`;
};

/** "8 months" for babies under one, otherwise "34 yrs". */
export const formatAge = (dob?: string | null) => {
  const p = ageParts(dob);
  if (!p) return '';
  if (p.years === 0) return `${p.months} ${p.months === 1 ? 'month' : 'months'}`;
  return `${p.years} yrs`;
};

export const capitalize = (s?: string | null) =>
  s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : '';

// ─── Token status ─────────────────────────────────────────────────────────────
export const ALLOWED_TRANSITIONS: Record<TokenStatus, TokenStatus[]> = {
  pending: ['ongoing', 'skipped', 'cancelled'],
  ongoing: ['done', 'skipped', 'cancelled'],
  skipped: ['pending', 'ongoing', 'cancelled'],
  done: [],
  cancelled: [],
};

export const canMoveTo = (from: string, to: TokenStatus) =>
  (ALLOWED_TRANSITIONS[from as TokenStatus] ?? []).includes(to);

export const CANCEL_REASONS: Array<{ value: CancelReason; label: string }> = [
  { value: 'patient_request', label: 'Patient request' },
  { value: 'doctor_leave', label: 'Doctor on leave' },
  { value: 'session_cancelled', label: 'Session cancelled' },
  { value: 'schedule_changed', label: 'Schedule changed' },
  { value: 'doctor_removed', label: 'Doctor removed' },
  { value: 'clinic_other', label: 'Other (clinic)' },
];

export const cancelReasonLabel = (r?: string | null) =>
  CANCEL_REASONS.find(c => c.value === r)?.label ?? '';

// ─── Payments ─────────────────────────────────────────────────────────────────
export const PAYMENT_METHODS: Array<{ value: PaymentMethod; label: string }> = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'card', label: 'Card' },
];

export const paymentMethodLabel = (m?: string | null) =>
  PAYMENT_METHODS.find(p => p.value === m)?.label ?? capitalize(m);

/** Missing payment fields mean the token is unpaid. */
export const getPaymentStatus = (p: PaymentInfo) => p.paymentStatus ?? 'unpaid';

export const isFreeFollowUp = (p: PaymentInfo) => p.followUpFee === 0;

export const paymentBadge = (
  p: PaymentInfo,
): { label: string; bg: string; text: string } => {
  const status = getPaymentStatus(p);
  if (p.refundPending)
    return { label: 'Refund due', bg: '#FFFAEB', text: '#B54708' };
  if (status === 'paid')
    return {
      label: p.paymentMethod ? `Paid · ${paymentMethodLabel(p.paymentMethod)}` : 'Paid',
      bg: '#ECFDF3',
      text: '#027A48',
    };
  if (status === 'refunded')
    return { label: 'Refunded', bg: '#F2F4F7', text: '#475467' };
  if (isFreeFollowUp(p))
    return { label: 'Free follow-up', bg: '#EFF8FF', text: '#175CD3' };
  return { label: 'Unpaid', bg: '#FEF3F2', text: '#B42318' };
};

// ─── Token links ──────────────────────────────────────────────────────────────
export const linkId = (l?: TokenLink | string | null) =>
  !l ? undefined : typeof l === 'string' ? l : l.id ?? l.appointmentId;

/** "16 Dec 2026, 7:14 PM" in local time */
export const formatDateTime = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}, ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
};

export const roleLabel = (r?: string | null) =>
  r === 'medical-center-manager' ? 'Manager' : r === 'staff-member' ? 'Staff' : r === 'doctor' ? 'Doctor' : '';

/** Drops doctors disabled at this clinic (they can't take bookings), and lists each doctor once */
export const bookableDoctors = <T extends { status?: string; id?: string }>(list: T[]): T[] =>
  list.filter((d, i) => d.status !== 'inactive' && (d.id == null || list.findIndex(x => x.id === d.id) === i));

// ─── Consultation fee edit (switch payments.editFee) ─────────────────────────
export const FEE_MAX = 100000;
export const FEE_REASON_MAX = 100;

/** Whole rupees from 0 to FEE_MAX, or null */
export const parseFee = (v: string): number | null => {
  const t = v.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n <= FEE_MAX ? n : null;
};

export const isFeeChanged = (p?: PaymentInfo | null) => p?.feeReason === 'override';

/** "Dr. Javed" for "Javed" or "Dr. Javed" (some names are saved with the title) */
export const drName = (name?: string | null, fallback = 'General Physician') => {
  const n = (name ?? '').trim();
  if (!n) return fallback;
  return /^dr\.?\s/i.test(n) ? n : `Dr. ${n}`;
};

/** "Jan 01, 1998" like the web's patient table; "—" when missing */
export const formatShortDob = (d?: string | null) => {
  const day = parseISODate(d ? d.slice(0, 10) : null);
  return day
    ? day.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' })
    : '—';
};
