// "Follow-up for which visit?" — lists a patient's recent seen visits that still
// have a follow-up open (free / reduced period, expired, or one already due).
// Same rules as the web FollowUpVisitPicker.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useAppContext } from '../../context/AppContext';
import { getFollowUpQuote, getFollowUpSettings, getPatientAppointments } from '../../services/api';
import type { FollowUpQuote, FollowUpSettings, PatientHistoryAppointment, TokenLink } from '../../services/types';
import { colors, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import { formatMoney, linkId, parseISODate, todayISO } from '../../utils/format';
import { addDaysISO } from '../../utils/unconfirmed';
import { InfoBanner } from '../ui';

/** "Tue 01 Dec" */
export const fuDay = (ymd: string) =>
  parseISODate(ymd)?.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' }) ?? ymd;
/** "01 Dec" */
export const fuShort = (ymd: string) =>
  parseISODate(ymd)?.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) ?? ymd;

export type DueFollowUp = { id: string; appointmentDate: string; tokenStatus: string; tokenNumber?: number };

/** A follow-up of this visit already booked for today or later (not yet seen) */
export const dueFollowUp = (v: PatientHistoryAppointment): DueFollowUp | null => {
  for (const f of v.followUps ?? []) {
    if (typeof f === 'string') continue;
    const l = f as TokenLink;
    const id = linkId(l);
    if (
      id &&
      l.appointmentDate &&
      (l.tokenStatus === 'pending' || l.tokenStatus === 'ongoing') &&
      l.appointmentDate >= todayISO()
    ) {
      return { id, appointmentDate: l.appointmentDate, tokenStatus: l.tokenStatus, tokenNumber: l.tokenNumber };
    }
  }
  return null;
};

const MAX_VISITS = 5;
const MAX_CHECKED = 10;

type Badge = { tone: 'free' | 'expired'; text: string };

const visitBadge = (q: FollowUpQuote | undefined | null): Badge | null => {
  if (!q) return null;
  if (q.ruleApplies && q.lastFreeDate)
    return { tone: 'free', text: `${q.fee === 0 ? 'Free' : 'Reduced fee'} till ${fuShort(q.lastFreeDate)}` };
  if (q.whyNot === 'too_late' && q.lastFreeDate) return { tone: 'expired', text: `Expired ${fuShort(q.lastFreeDate)}` };
  return null;
};

// The clinic's follow-up rules are read once and the badge is worked out here, the
// same way the server does. A visit we can't work out falls back to a quote call.
let settingsCache: { clinicId: string; at: number; p: Promise<FollowUpSettings | null> } | null = null;
const loadSettings = (clinicId: string) => {
  if (!settingsCache || settingsCache.clinicId !== clinicId || Date.now() - settingsCache.at > 5 * 60_000) {
    settingsCache = {
      clinicId,
      at: Date.now(),
      p: getFollowUpSettings()
        .then(r => (r.success ? r.data : null))
        .catch(() => null),
    };
  }
  return settingsCache.p;
};

type Loaded = { seen: PatientHistoryAppointment[]; badges: Record<string, Badge> };
const listCache = new Map<string, { at: number; data: Loaded }>();

/** Call after booking or moving a follow-up */
export const clearFollowUpVisitCache = () => listCache.clear();

const localBadge = (
  v: PatientHistoryAppointment,
  all: PatientHistoryAppointment[],
  s: FollowUpSettings,
): Badge | null | undefined => {
  const doctorId = v.doctor?.id;
  const rule = (doctorId && s.doctors[doctorId]) || s.default;
  if (!rule.enabled) return null;
  const root = v.followUpOf ? all.find(a => a.id === v.followUpRootId) : v;
  if (!root) return undefined;
  const used = all.filter(a => a.followUpRootId === root.id && a.tokenStatus !== 'cancelled').length;
  if (rule.maxPerVisit != null && used >= rule.maxPerVisit) return null;
  const lastFree = addDaysISO(root.appointmentDate.slice(0, 10), rule.validDays);
  return lastFree >= todayISO()
    ? { tone: 'free', text: `${rule.feeType === 'free' ? 'Free' : 'Reduced fee'} till ${fuShort(lastFree)}` }
    : { tone: 'expired', text: `Expired ${fuShort(lastFree)}` };
};

const visitSub = (v: PatientHistoryAppointment) => {
  const kind = v.followUpOf ? 'Follow-up' : 'New consultation';
  if (v.tokenStatus === 'ongoing') return `${kind} · in consultation now`;
  const pay =
    v.paymentStatus === 'paid'
      ? `paid ${formatMoney(v.paymentAmount)}`
      : v.followUpFee === 0
      ? 'free'
      : v.paymentStatus === 'unpaid'
      ? 'unpaid'
      : '';
  return pay ? `${kind} · ${pay}` : kind;
};

interface Props {
  patientId: string;
  patientName: string;
  selectedId: string | null;
  onSelect: (visit: PatientHistoryAppointment | null) => void;
  onNewConsultation: () => void;
  /** Visit picked up front (e.g. the token the desk booked it from) */
  preferId?: string;
}

const FollowUpVisitPicker: React.FC<Props> = ({
  patientId,
  patientName,
  selectedId,
  onSelect,
  onNewConsultation,
  preferId,
}) => {
  const { activeContext } = useAppContext();
  const clinicId = activeContext?.medicalCenter?.id ?? '';
  const [visits, setVisits] = useState<PatientHistoryAppointment[] | null>(null);
  const [error, setError] = useState('');
  const [badges, setBadges] = useState<Record<string, Badge>>({});
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let stale = false;
    const show = ({ seen, badges: b }: Loaded) => {
      const list = seen.filter(v => v.id === preferId || dueFollowUp(v) || b[v.id]).slice(0, MAX_VISITS);
      setBadges(b);
      setVisits(list);
      setExpanded(false);
      onSelect(list.find(v => v.id === preferId) ?? null);
    };
    const key = `${clinicId}:${patientId}`;
    const hit = listCache.get(key);
    if (hit && Date.now() - hit.at < 30_000) {
      setError('');
      show(hit.data);
      return;
    }
    setVisits(null);
    setError('');
    setBadges({});
    Promise.all([getPatientAppointments(patientId, { filter: 'all', limit: 20 }), loadSettings(clinicId)])
      .then(async ([r, settings]) => {
        if (stale || !r.success) return;
        const all = r.data.appointments;
        const seen = all.filter(a => a.tokenStatus === 'done' || a.tokenStatus === 'ongoing').slice(0, MAX_CHECKED);
        const b: Record<string, Badge> = {};
        const ask: PatientHistoryAppointment[] = [];
        seen.forEach(v => {
          const local = settings ? localBadge(v, all, settings) : undefined;
          if (local === undefined) ask.push(v);
          else if (local) b[v.id] = local;
        });
        const today = todayISO();
        const got = await Promise.all(
          ask.map(v =>
            getFollowUpQuote(v.id, today)
              .then(q => (q.success ? q.data : null))
              .catch(() => null),
          ),
        );
        if (stale) return;
        ask.forEach((v, i) => {
          const badge = visitBadge(got[i]);
          if (badge) b[v.id] = badge;
        });
        const data = { seen, badges: b };
        listCache.set(key, { at: Date.now(), data });
        show(data);
      })
      .catch(() => {
        if (stale) return;
        setVisits([]);
        setError("Couldn't load this patient's visits. Check your connection.");
        onSelect(null);
      });
    return () => {
      stale = true;
    };
  }, [patientId, clinicId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (visits === null)
    return (
      <View style={st.row}>
        <ActivityIndicator size="small" color={colors.primary} />
        <Text allowFontScaling={false} style={st.muted}>
          Loading visits…
        </Text>
      </View>
    );
  if (error) return <InfoBanner tone="warning" message={error} />;
  if (visits.length === 0)
    return (
      <View style={st.gap}>
        <InfoBanner
          tone="warning"
          message={`${patientName} has no earlier visit open for a follow-up (none seen yet, or each one's follow-up is used).`}
        />
        <TouchableOpacity onPress={onNewConsultation}>
          <Text allowFontScaling={false} style={st.link}>
            Book a new consultation instead
          </Text>
        </TouchableOpacity>
      </View>
    );

  const picked = visits.find(v => v.id === selectedId) ?? null;
  const shown = picked && !expanded ? [picked] : visits;

  return (
    <View style={st.gap}>
      {!picked && (
        <Text allowFontScaling={false} style={st.muted}>
          Pick the visit this follow-up is for.
        </Text>
      )}
      {shown.map(v => {
        const badge = badges[v.id];
        const due = dueFollowUp(v);
        const on = selectedId === v.id;
        return (
          <TouchableOpacity
            key={v.id}
            style={[st.visit, on && st.visitOn]}
            onPress={() => {
              setExpanded(false);
              onSelect(v);
            }}
            activeOpacity={0.8}
          >
            <View style={st.token}>
              <Text allowFontScaling={false} style={st.tokenText}>
                {String(v.tokenNumber).padStart(2, '0')}
              </Text>
            </View>
            <View style={st.flex}>
              <Text allowFontScaling={false} style={st.title} numberOfLines={1}>
                {fuDay(v.appointmentDate.slice(0, 10))} · {v.doctor?.name ?? 'Doctor'}
              </Text>
              <Text allowFontScaling={false} style={st.muted} numberOfLines={1}>
                {visitSub(v)}
              </Text>
              <View style={st.badges}>
                {badge && (
                  <Text
                    allowFontScaling={false}
                    style={[st.badge, badge.tone === 'free' ? st.badgeFree : st.badgeExpired]}
                  >
                    {badge.text}
                  </Text>
                )}
                {due && (
                  <Text allowFontScaling={false} style={[st.badge, st.badgeDue]}>
                    {due.tokenStatus === 'ongoing' ? 'In queue now' : `Due ${fuShort(due.appointmentDate)}`}
                  </Text>
                )}
              </View>
            </View>
          </TouchableOpacity>
        );
      })}
      {picked && !expanded && visits.length > 1 && (
        <TouchableOpacity onPress={() => setExpanded(true)}>
          <Text allowFontScaling={false} style={st.link}>
            Change visit ({visits.length - 1} more)
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const st = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: SIZE(8) },
  row: { flexDirection: 'row', alignItems: 'center', gap: SIZE(8) },
  muted: { fontSize: SIZE(12), fontFamily: fonts.regular, color: colors.textSecondary },
  link: { fontSize: SIZE(13), fontFamily: fonts.semiBold, color: colors.primary },
  visit: {
    flexDirection: 'row',
    gap: SIZE(10),
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: SIZE(10),
    padding: SIZE(10),
  },
  visitOn: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  token: {
    width: SIZE(34),
    height: SIZE(34),
    borderRadius: SIZE(8),
    backgroundColor: '#F2F4F7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tokenText: { fontSize: SIZE(13), fontFamily: fonts.bold, color: colors.textPrimary },
  title: { fontSize: SIZE(13), fontFamily: fonts.semiBold, color: colors.textPrimary },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: SIZE(6), marginTop: SIZE(4) },
  badge: {
    fontSize: SIZE(10),
    fontFamily: fonts.bold,
    paddingHorizontal: SIZE(6),
    paddingVertical: SIZE(2),
    borderRadius: 999,
    overflow: 'hidden',
  },
  badgeFree: { backgroundColor: '#ECFDF3', color: '#027A48' },
  badgeExpired: { backgroundColor: '#F2F4F7', color: '#475467' },
  badgeDue: { backgroundColor: '#EFF8FF', color: '#175CD3' },
});

export default FollowUpVisitPicker;
