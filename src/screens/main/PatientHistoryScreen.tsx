import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { SharedStackParamList } from '../../navigation/types';
import { getPatientAppointments, parseApiError } from '../../services/api';
import type {
  Pagination,
  PatientHistoryAppointment,
  PatientHistoryFilter,
  PatientHistorySummary,
} from '../../services/types';
import { useFeatures } from '../../context/FeaturesContext';
import {
  Centered,
  EmptyState,
  ErrorBanner,
  Pill,
  Sheet,
} from '../../components/ui';
import BookingSheet from '../../components/booking/BookingSheet';
import PaymentSheet from '../../components/tokens/PaymentSheet';
import type { TokenRef } from '../../components/tokens/types';
import Svg, { Path } from 'react-native-svg';
import { colors, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import {
  cancelReasonLabel,
  capitalize,
  formatAge,
  formatShortDob,
  formatDateTime,
  formatMoney,
  formatTime12h,
  getPaymentStatus,
  isFreeFollowUp,
  linkId,
  paymentBadge,
  paymentMethodLabel,
  roleLabel,
} from '../../utils/format';
import type { Patient, PaymentInfo, TokenLink } from '../../services/types';
import { MAX_COLUMN_WIDTH } from '../../themes/layout';

type Props = NativeStackScreenProps<SharedStackParamList, 'PatientHistory'>;

const FILTERS: Array<{ value: PatientHistoryFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'past', label: 'Past' },
  { value: 'cancelled', label: 'Cancelled' },
];

const PAGE_SIZE = 20;
const userProfileImg = require('../../assets/images/user-profile.png');

// ─── Same rules as the web's PatientHistory ──────────────────────────────────
type StatusKey =
  | 'visited'
  | 'upcoming'
  | 'ongoing'
  | 'skipped'
  | 'missed'
  | 'cancelled'
  | 'moved';
const STATUS: Record<
  StatusKey,
  { label: string; bg: string; text: string; dot: string }
> = {
  visited: { label: 'Visited', bg: '#ECFDF3', text: '#027A48', dot: '#12B76A' },
  upcoming: {
    label: 'Upcoming',
    bg: '#EFF8FF',
    text: '#175CD3',
    dot: '#2E90FA',
  },
  ongoing: {
    label: 'In consultation',
    bg: '#F4F3FF',
    text: '#5925DC',
    dot: '#7A5AF8',
  },
  skipped: { label: 'Skipped', bg: '#FFFAEB', text: '#B54708', dot: '#F79009' },
  missed: { label: 'Missed', bg: '#FEF3F2', text: '#B42318', dot: '#F04438' },
  cancelled: {
    label: 'Cancelled',
    bg: '#F2F4F7',
    text: '#475467',
    dot: '#98A2B3',
  },
  moved: { label: 'Moved', bg: '#F2F4F7', text: '#475467', dot: '#98A2B3' },
};
const statusOf = (a: PatientHistoryAppointment): StatusKey =>
  a.tokenStatus === 'cancelled'
    ? linkId(a.movedTo)
      ? 'moved'
      : 'cancelled'
    : a.tokenStatus === 'done'
    ? 'visited'
    : a.tokenStatus === 'skipped'
    ? 'skipped'
    : a.missed
    ? 'missed'
    : a.tokenStatus === 'ongoing'
    ? 'ongoing'
    : 'upcoming';

const TONE: Record<string, string> = {
  paid: '#027A48',
  warn: '#B54708',
  credit: '#175CD3',
  muted: '#667085',
};
/** Short payment text for the collapsed row; null when there's nothing to say */
const payChip = (
  a: PatientHistoryAppointment,
  status: StatusKey,
): { text: string; tone: string } | null => {
  if (a.paymentStatus === undefined) return null;
  const pay = getPaymentStatus(a);
  if (pay === 'refunded')
    return {
      text: `Refunded ${
        a.paymentAmount != null ? formatMoney(a.paymentAmount) : ''
      }`.trim(),
      tone: 'muted',
    };
  if (pay === 'paid') {
    if (status === 'cancelled' || status === 'moved') {
      if (a.refundPending) return { text: 'Refund pending', tone: 'warn' };
      if ((a.creditRemaining ?? 0) > 0)
        return {
          text: `Credit ${formatMoney(a.creditRemaining)} open`,
          tone: 'credit',
        };
      return status === 'moved' ? null : { text: 'Kept', tone: 'muted' };
    }
    const amt = a.paymentAmount != null ? formatMoney(a.paymentAmount) : 'Paid';
    return {
      text: `${amt} · ${
        (a.paymentMethod as string) === 'credit'
          ? 'Carried'
          : paymentMethodLabel(a.paymentMethod)
      }`,
      tone: 'paid',
    };
  }
  if (status === 'cancelled' || status === 'moved' || status === 'missed')
    return null;
  if (isFreeFollowUp(a)) return { text: 'Free follow-up', tone: 'credit' };
  return { text: 'Unpaid', tone: 'warn' };
};

const pad2 = (n?: number) => String(n ?? '').padStart(2, '0');
const istDate = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00+05:30`);
const fmt = (d: string, o: Intl.DateTimeFormatOptions) =>
  istDate(d).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata', ...o });
const monthLabel = (d: string) =>
  fmt(d, { month: 'long', year: 'numeric' }).toUpperCase();
const shortDate = (d?: string) =>
  d ? fmt(d, { day: 'numeric', month: 'short' }) : '';
const who = (name?: string | null, role?: string | null) =>
  [name, role === 'patient' ? 'Patient, online' : roleLabel(role)]
    .filter(Boolean)
    .join(', ');
const linkText = (l?: TokenLink | string | null) => {
  if (!l || typeof l === 'string') return '';
  return [
    l.tokenNumber != null ? `Token ${pad2(l.tokenNumber)}` : '',
    shortDate(l.appointmentDate),
    l.doctor?.name ?? '',
  ]
    .filter(Boolean)
    .join(' · ');
};

/** Payment events, newest last, from the fields the server sends */
const paymentLog = (a: PaymentInfo) => {
  const out: Array<{ title: string; by: string; tone: string }> = [];
  const at = (iso?: string | null) => (iso ? formatDateTime(iso) : '');
  if (a.paidAt || getPaymentStatus(a) !== 'unpaid') {
    if (getPaymentStatus(a) === 'paid' || a.paidAt)
      out.push({
        title: `Paid ${
          a.paymentAmount != null ? formatMoney(a.paymentAmount) : ''
        }${a.paymentMethod ? ` · ${paymentMethodLabel(a.paymentMethod)}` : ''}`,
        by: [a.paidBy?.name, at(a.paidAt)].filter(Boolean).join(' · '),
        tone: '#12B76A',
      });
  }
  if (a.creditFrom && a.creditAmount)
    out.push({
      title: `Used credit ${formatMoney(a.creditAmount)}`,
      by: '',
      tone: '#2E90FA',
    });
  if (a.paymentEditedAt)
    out.push({
      title: 'Payment changed',
      by: [a.paymentEditedBy?.name, at(a.paymentEditedAt)]
        .filter(Boolean)
        .join(' · '),
      tone: '#98A2B3',
    });
  if (a.paymentKeptAt)
    out.push({
      title: a.paymentKeptReason
        ? `Kept · ${a.paymentKeptReason}`
        : 'Payment kept',
      by: [a.paymentKeptBy?.name, at(a.paymentKeptAt)]
        .filter(Boolean)
        .join(' · '),
      tone: '#98A2B3',
    });
  if (a.refundPending)
    out.push({ title: 'Refund pending', by: '', tone: '#F79009' });
  if (a.refundedAt)
    out.push({
      title: `Refunded${
        a.refundMethod ? ` · ${paymentMethodLabel(a.refundMethod)}` : ''
      }`,
      by: [a.refundedBy?.name, at(a.refundedAt)].filter(Boolean).join(' · '),
      tone: '#98A2B3',
    });
  return out;
};

type Row =
  | { kind: 'month'; key: string; label: string }
  | { kind: 'visit'; key: string; a: PatientHistoryAppointment };

const PatientHistoryScreen: React.FC<Props> = ({ route, navigation }) => {
  const { patientId, patientName, patientPhone, patient } = route.params;
  const { isOn, canMarkPayments } = useFeatures();
  const paymentsOn = isOn('payments');
  const followUpsOn = isOn('followUps') && isOn('booking');
  // One visit open at a time, like the web
  const [openId, setOpenId] = useState<string | null>(null);
  const [followUpOf, setFollowUpOf] = useState<string | null>(null);
  const [payFor, setPayFor] = useState<TokenRef | null>(null);

  const [filter, setFilter] = useState<PatientHistoryFilter>('all');
  const [doctorId, setDoctorId] = useState('');
  const [doctorSheet, setDoctorSheet] = useState(false);
  const [summary, setSummary] = useState<PatientHistorySummary | null>(null);
  const [items, setItems] = useState<PatientHistoryAppointment[]>([]);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef(0);

  useLayoutEffect(() => {
    navigation.setOptions({ title: 'Patient Details' });
  }, [navigation, patientName]);

  const load = useCallback(
    async (page: number, mode: 'initial' | 'refresh' | 'more') => {
      const id = ++requestId.current;
      if (mode === 'initial') setLoading(true);
      if (mode === 'refresh') setRefreshing(true);
      if (mode === 'more') setLoadingMore(true);
      setError('');
      try {
        const res = await getPatientAppointments(patientId, {
          filter,
          doctorId: doctorId || undefined,
          page,
          limit: PAGE_SIZE,
        });
        if (id !== requestId.current) return;
        // summary is the same for every filter and page.
        setSummary(res.data.summary);
        setItems(prev =>
          page === 1
            ? res.data.appointments
            : [...prev, ...res.data.appointments],
        );
        setPagination(res.data.pagination);
      } catch (err) {
        if (id !== requestId.current) return;
        setError(parseApiError(err).message);
      } finally {
        if (id === requestId.current) {
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
        }
      }
    },
    [patientId, filter, doctorId],
  );

  useEffect(() => {
    setItems([]);
    load(1, 'initial');
  }, [load]);

  const loadMore = () => {
    if (!pagination?.hasNextPage || loadingMore || loading) return;
    load(pagination.currentPage + 1, 'more');
  };

  const lastDoctor =
    summary?.lastVisitDoctor && typeof summary.lastVisitDoctor === 'object'
      ? summary.lastVisitDoctor.name
      : (summary?.lastVisitDoctor as string | null);
  const next = summary?.nextAppointment;
  const counts: Record<PatientHistoryFilter, number> | null = summary && {
    all: summary.totalCount,
    upcoming: summary.upcomingCount,
    past: summary.visitCount + summary.skippedCount + summary.missedCount,
    cancelled: summary.cancelledCount,
  };
  const neverBooked = !!summary && summary.totalCount === 0;
  const showFlags =
    paymentsOn &&
    !!summary &&
    ((isOn('payments.credits') && summary.openCreditTotal > 0) ||
      summary.unpaidCount > 0);
  const doctors = summary?.doctors ?? [];
  const age = formatAge(patient?.dateOfBirth);
  const facts = [
    { label: 'Phone Number', value: patientPhone || '—' },
    { label: 'Gender', value: capitalize(patient?.gender) || '—' },
    { label: 'Date of Birth', value: formatShortDob(patient?.dateOfBirth) },
    { label: 'Age', value: age || '—' },
  ];
  const stats = summary
    ? [
        { label: 'Visits', value: String(summary.visitCount) },
        {
          label: 'Last visit',
          value: summary.lastVisitDate ? shortDate(summary.lastVisitDate) : '—',
          sub: summary.lastVisitDate ? lastDoctor ?? undefined : undefined,
          muted: !summary.lastVisitDate,
        },
        {
          label: 'Next',
          value: next?.appointmentDate
            ? `${shortDate(next.appointmentDate)}${
                next.tokenNumber != null ? ` · #${pad2(next.tokenNumber)}` : ''
              }`
            : 'None',
          sub: next?.doctorName ?? next?.doctor?.name,
          muted: !next?.appointmentDate,
        },
        ...(paymentsOn
          ? [{ label: 'Paid', value: formatMoney(summary.totalPaid) }]
          : []),
      ]
    : [];
  const active = !patient?.deletedAt;
  const heroTone = active ? STATUS.visited : STATUS.cancelled;

  // Same layout as the web's Patient Details panel
  const renderHeader = () => (
    <View style={styles.headerWrap}>
      <ErrorBanner message={error} />

      {/* Who */}
      <View style={styles.hero}>
        <View style={styles.heroTop}>
          <Image source={userProfileImg} style={styles.heroAvatar} />
          <View style={styles.flex1}>
            <View style={styles.heroNameRow}>
              <Text
                allowFontScaling={false}
                style={styles.heroName}
                numberOfLines={1}
              >
                {patientName ?? 'Patient'}
              </Text>
              <View style={[styles.status, { backgroundColor: heroTone.bg }]}>
                <View
                  style={[styles.statusDot, { backgroundColor: heroTone.dot }]}
                />
                <Text
                  allowFontScaling={false}
                  style={[styles.statusText, { color: heroTone.text }]}
                >
                  {active ? 'Active' : 'Inactive'}
                </Text>
              </View>
            </View>
            {!!patient?.referenceId && (
              <Text allowFontScaling={false} style={styles.heroId}>
                {patient.referenceId}
              </Text>
            )}
          </View>
        </View>
        <View style={styles.heroFacts}>
          {facts.map((f, i) => (
            <View
              key={f.label}
              style={[
                styles.heroFact,
                i % 2 === 1 && styles.heroFactRight,
                i > 1 && styles.heroFactLower,
              ]}
            >
              <Text allowFontScaling={false} style={styles.factLabel}>
                {f.label}
              </Text>
              <Text
                allowFontScaling={false}
                style={styles.factValue}
                numberOfLines={1}
              >
                {f.value}
              </Text>
            </View>
          ))}
        </View>
      </View>

      <Text allowFontScaling={false} style={styles.sectionTitle}>
        Appointments
      </Text>

      {/* Summary */}
      {summary && !neverBooked && (
        <View style={styles.statsBox}>
          {stats.map((st, i) => (
            <View
              key={st.label}
              style={[styles.statCell, i > 0 && styles.statCellSep]}
            >
              <Text allowFontScaling={false} style={styles.factLabel}>
                {st.label}
              </Text>
              <Text
                allowFontScaling={false}
                style={[styles.statValue, st.muted && styles.statMuted]}
                numberOfLines={1}
              >
                {st.value}
              </Text>
              {!!st.sub && (
                <Text
                  allowFontScaling={false}
                  style={styles.statSub}
                  numberOfLines={1}
                >
                  {st.sub}
                </Text>
              )}
            </View>
          ))}
        </View>
      )}

      {/* Payment flags (left) and doctor filter (right) */}
      {!neverBooked && (showFlags || doctors.length > 1) && (
        <View style={styles.topRow}>
          <View style={styles.flags}>
            {showFlags && (
              <>
                {isOn('payments.credits') && summary.openCreditTotal > 0 && (
                  <Pill
                    label={`${formatMoney(
                      summary.openCreditTotal,
                    )} credit open`}
                    bg="#EFF8FF"
                    text="#175CD3"
                  />
                )}
                {summary.unpaidCount > 0 && (
                  <Pill
                    label={`${summary.unpaidCount} visit${
                      summary.unpaidCount === 1 ? '' : 's'
                    } unpaid`}
                    bg="#FFFAEB"
                    text="#B54708"
                  />
                )}
              </>
            )}
          </View>
          {doctors.length > 1 && (
            <TouchableOpacity
              style={[
                styles.filterTab,
                styles.doctorChip,
                !!doctorId && styles.doctorChipOn,
              ]}
              onPress={() => setDoctorSheet(true)}
              activeOpacity={0.75}
            >
              <Text
                allowFontScaling={false}
                style={[
                  styles.filterText,
                  !!doctorId && styles.doctorChipTextOn,
                ]}
                numberOfLines={1}
              >
                {doctors.find(d => d.id === doctorId)?.name ?? 'All doctors'}
              </Text>
              <Svg
                width={SIZE(12)}
                height={SIZE(12)}
                viewBox="0 0 24 24"
                fill="none"
              >
                <Path
                  d="m6 9 6 6 6-6"
                  stroke={doctorId ? colors.primary : colors.textSecondary}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Filters: four equal chips, always fit */}
      {!neverBooked && (
        <>
          <View style={styles.filters}>
            {FILTERS.map(f => {
              const on = f.value === filter;
              return (
                <TouchableOpacity
                  key={f.value}
                  style={[
                    styles.filterTab,
                    styles.filterTabEq,
                    on && styles.filterTabActive,
                  ]}
                  onPress={() => setFilter(f.value)}
                  activeOpacity={0.75}
                >
                  <Text
                    allowFontScaling={false}
                    style={[styles.filterText, on && styles.filterTextActive]}
                  >
                    {f.label}
                    {counts && (
                      <Text
                        style={[
                          styles.filterCount,
                          on && styles.filterTextActive,
                        ]}
                      >
                        {' '}
                        {counts[f.value]}
                      </Text>
                    )}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </>
      )}
    </View>
  );

  // Month headers between visits
  const rows: Row[] = [];
  let lastMonth = '';
  for (const a of items) {
    const m = monthLabel(a.appointmentDate);
    if (m !== lastMonth) {
      rows.push({ kind: 'month', key: `m-${m}`, label: m });
      lastMonth = m;
    }
    rows.push({ kind: 'visit', key: a.id, a });
  }

  const applyPayment = (id: string, pay: PaymentInfo) =>
    setItems(cur => cur.map(x => (x.id === id ? { ...x, ...pay } : x)));

  const renderItem = ({ item }: { item: Row }) => {
    if (item.kind === 'month')
      return (
        <Text allowFontScaling={false} style={styles.month}>
          {item.label}
        </Text>
      );
    const a = item.a;
    return (
      <VisitRow
        a={a}
        open={openId === a.id}
        paymentsOn={paymentsOn}
        canBookFollowUp={followUpsOn && !!patientPhone}
        canEditPayment={canMarkPayments}
        onToggle={() => setOpenId(id => (id === a.id ? null : a.id))}
        onFollowUp={() => setFollowUpOf(a.id)}
        onPayment={() =>
          setPayFor({
            ...a,
            patient: {
              id: patientId,
              name: patientName ?? 'Patient',
              phoneNumber: patientPhone,
            },
            doctorId: a.doctor?.id,
            doctorName: a.doctor?.name,
          })
        }
      />
    );
  };

  if (loading && !summary) return <Centered />;

  return (
    <>
      <FlatList
        style={styles.screen}
        data={rows}
        keyExtractor={r => r.key}
        renderItem={renderItem}
        ListHeaderComponent={renderHeader()}
        contentContainerStyle={styles.content}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={colors.primary} style={styles.footer} />
          ) : (
            <EmptyState
              title="No visits here"
              subtitle="Nothing matches this filter."
            />
          )
        }
        ListFooterComponent={
          loadingMore ? (
            <ActivityIndicator color={colors.primary} style={styles.footer} />
          ) : undefined
        }
        onEndReached={loadMore}
        onEndReachedThreshold={0.3}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => load(1, 'refresh')}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      />
      <BookingSheet
        visible={!!followUpOf}
        followUpOf={followUpOf ?? undefined}
        initialPatient={
          patientPhone
            ? ({
                id: patientId,
                name: patientName ?? '',
                phoneNumber: patientPhone,
              } as Patient)
            : null
        }
        onClose={() => setFollowUpOf(null)}
        onCreated={() => load(1, 'refresh')}
      />
      <Sheet
        visible={doctorSheet}
        title="Doctor"
        onClose={() => setDoctorSheet(false)}
      >
        {[
          { id: '', name: 'All doctors', count: summary?.totalCount ?? 0 },
          ...(summary?.doctors ?? []),
        ].map(d => {
          const on = d.id === doctorId;
          return (
            <TouchableOpacity
              key={d.id || 'all'}
              style={[styles.docOption, on && styles.docOptionOn]}
              onPress={() => {
                setDoctorId(d.id);
                setDoctorSheet(false);
              }}
            >
              <Text
                allowFontScaling={false}
                style={[styles.docOptionText, on && styles.doctorChipTextOn]}
              >
                {d.name}
              </Text>
              <Text allowFontScaling={false} style={styles.filterCount}>
                {d.count}
              </Text>
            </TouchableOpacity>
          );
        })}
      </Sheet>
      <PaymentSheet
        token={payFor}
        visible={!!payFor}
        onClose={() => setPayFor(null)}
        onUpdated={p => {
          if (payFor) applyPayment(payFor.id, p);
          setPayFor(t => (t ? { ...t, ...p } : t));
        }}
      />
    </>
  );
};

// ─── One visit: tap to expand ────────────────────────────────────────────────
const VisitRow: React.FC<{
  a: PatientHistoryAppointment;
  open: boolean;
  paymentsOn: boolean;
  canBookFollowUp: boolean;
  canEditPayment: boolean;
  onToggle: () => void;
  onFollowUp: () => void;
  onPayment: () => void;
}> = ({
  a,
  open,
  paymentsOn,
  canBookFollowUp,
  canEditPayment,
  onToggle,
  onFollowUp,
  onPayment,
}) => {
  const status = statusOf(a);
  const st = STATUS[status];
  const chip = paymentsOn ? payChip(a, status) : null;
  const token = pad2(a.tokenNumber);
  const session =
    a.schedule?.startTime && a.schedule?.stopTime
      ? `${formatTime12h(a.schedule.startTime)} – ${formatTime12h(
          a.schedule.stopTime,
        )}`
      : '';
  const specialty = a.doctor?.specialties?.[0]?.name;
  const isFollowUp = !!linkId(a.followUpOf);
  const hasFollowUps = (a.followUps ?? []).some(
    f => typeof f === 'string' || f.tokenStatus !== 'cancelled',
  );
  const moved = !!(linkId(a.movedTo) || linkId(a.movedFrom));
  const booked = who(a.creator?.name, a.creatorRole);
  const cancelledBy = who(a.canceller?.name, a.cancellerRole);
  const log = paymentLog(a);
  const badge = paymentBadge(a);
  const faded = status === 'cancelled' || status === 'moved';

  const details: Array<{ label: string; value: React.ReactNode }> = [
    { label: 'Appointment ID', value: a.referenceId || '—' },
    {
      label: 'Date',
      value: fmt(a.appointmentDate, {
        weekday: 'long',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }),
    },
  ];
  if (session) details.push({ label: 'Session', value: session });
  if (a.createdAt)
    details.push({
      label: 'Booked',
      value: (
        <>
          {formatDateTime(a.createdAt)}
          {!!booked && <Text style={styles.muted}> · {booked}</Text>}
        </>
      ),
    });
  if (linkText(a.movedFrom))
    details.push({ label: 'Moved from', value: linkText(a.movedFrom) });
  if (linkText(a.movedTo))
    details.push({ label: 'Moved to', value: linkText(a.movedTo) });
  if (faded)
    details.push({
      label: status === 'moved' ? 'Moved' : 'Cancelled',
      value: (
        <>
          {a.cancelledAt ? formatDateTime(a.cancelledAt) : '—'}
          {!!cancelledBy && <Text style={styles.muted}> · {cancelledBy}</Text>}
          {a.cancelReason ? (
            <Text style={styles.muted}>
              {'\n'}
              {cancelReasonLabel(a.cancelReason)}
            </Text>
          ) : null}
        </>
      ),
    });
  if (status === 'missed')
    details.push({
      label: 'Note',
      value: <Text style={styles.muted}>Booked but not seen that day</Text>,
    });
  if (isFollowUp)
    details.push({
      label: 'Follow-up of',
      value: (
        <>
          {linkText(a.followUpOf) || 'An earlier visit'}
          {a.followUpNote ? (
            <Text style={styles.muted}>
              {'\n'}Note: {a.followUpNote}
            </Text>
          ) : null}
        </>
      ),
    });
  if ((a.followUps ?? []).length)
    details.push({
      label: 'Follow-ups',
      value: (a.followUps ?? [])
        .map(f =>
          typeof f === 'string'
            ? 'Follow-up'
            : `${linkText(f)}${
                f.tokenStatus === 'cancelled' ? ' (cancelled)' : ''
              }`,
        )
        .join('\n'),
    });

  return (
    <View style={[styles.visit, open && styles.visitOpen]}>
      <TouchableOpacity
        style={styles.visitMain}
        onPress={onToggle}
        activeOpacity={0.7}
      >
        <View style={styles.dateBox}>
          <Text allowFontScaling={false} style={styles.dateDay}>
            {fmt(a.appointmentDate, { day: '2-digit' })}
          </Text>
          <Text allowFontScaling={false} style={styles.dateWd}>
            {fmt(a.appointmentDate, { weekday: 'short' })}
          </Text>
        </View>
        <View style={styles.visitInfo}>
          <Text allowFontScaling={false} style={styles.doc} numberOfLines={1}>
            {a.doctor?.name ?? 'Doctor'}
            {!!specialty && <Text style={styles.spec}> · {specialty}</Text>}
          </Text>
          <Text
            allowFontScaling={false}
            style={styles.visitMeta}
            numberOfLines={1}
          >
            Token {token}
            {session ? ` · ${session}` : ''}
          </Text>
          <View style={styles.visitTags}>
            <View style={[styles.status, { backgroundColor: st.bg }]}>
              <View style={[styles.statusDot, { backgroundColor: st.dot }]} />
              <Text
                allowFontScaling={false}
                style={[styles.statusText, { color: st.text }]}
              >
                {st.label}
              </Text>
            </View>
            {!!chip && (
              <Text
                allowFontScaling={false}
                style={[styles.payChip, { color: TONE[chip.tone] }]}
              >
                {chip.text}
              </Text>
            )}
            {(isFollowUp || hasFollowUps) && (
              <Pill label="Follow-up" bg="#F4F3FF" text="#5925DC" />
            )}
            {moved && <Pill label="Moved" bg="#F2F4F7" text="#475467" />}
          </View>
        </View>
        <Svg
          width={SIZE(18)}
          height={SIZE(18)}
          viewBox="0 0 24 24"
          fill="none"
          style={open ? styles.caretOpen : undefined}
        >
          <Path
            d="m6 9 6 6 6-6"
            stroke={colors.textMuted}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </TouchableOpacity>

      {open && (
        <View style={styles.detail}>
          {details.map(d => (
            <View key={d.label} style={styles.dlRow}>
              <Text allowFontScaling={false} style={styles.dt}>
                {d.label}
              </Text>
              <Text allowFontScaling={false} style={styles.dd}>
                {d.value}
              </Text>
            </View>
          ))}

          {canBookFollowUp &&
            (a.tokenStatus === 'done' || a.tokenStatus === 'ongoing') && (
              <TouchableOpacity
                style={styles.fuBtn}
                onPress={onFollowUp}
                activeOpacity={0.7}
              >
                <Text allowFontScaling={false} style={styles.fuBtnText}>
                  + Book follow-up
                </Text>
              </TouchableOpacity>
            )}

          {paymentsOn && a.paymentStatus !== undefined && (
            <View style={styles.paySection}>
              <View style={styles.payHead}>
                <Text allowFontScaling={false} style={styles.payTitle}>
                  Payment
                </Text>
                <TouchableOpacity
                  style={[styles.payPill, { backgroundColor: badge.bg }]}
                  onPress={onPayment}
                  disabled={!canEditPayment}
                  activeOpacity={0.7}
                >
                  <Text
                    allowFontScaling={false}
                    style={[styles.payPillText, { color: badge.text }]}
                  >
                    {badge.label}
                    {getPaymentStatus(a) === 'paid' && a.paymentAmount != null
                      ? ` · ${formatMoney(a.paymentAmount)}`
                      : ''}
                  </Text>
                  {canEditPayment && (
                    <Svg
                      width={SIZE(14)}
                      height={SIZE(14)}
                      viewBox="0 0 24 24"
                      fill="none"
                    >
                      <Path
                        d="M4 20h4L18.5 9.5a2.1 2.1 0 00-3-3L5 17v3z"
                        stroke={badge.text}
                        strokeWidth={1.8}
                        strokeLinejoin="round"
                      />
                      <Path
                        d="M13.5 6.5l3 3"
                        stroke={badge.text}
                        strokeWidth={1.8}
                      />
                    </Svg>
                  )}
                </TouchableOpacity>
              </View>
              {log.length > 0 && (
                <View style={styles.log}>
                  {log.map((e, i) => (
                    <View key={i} style={styles.logRow}>
                      <View
                        style={[styles.logDot, { backgroundColor: e.tone }]}
                      />
                      <View style={styles.flex1}>
                        <Text allowFontScaling={false} style={styles.logTitle}>
                          {e.title}
                        </Text>
                        {!!e.by && (
                          <Text allowFontScaling={false} style={styles.logBy}>
                            {e.by}
                          </Text>
                        )}
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.pageBg },
  content: {
    width: '100%',
    maxWidth: MAX_COLUMN_WIDTH,
    alignSelf: 'center',
    padding: SIZE(16),
    paddingBottom: SIZE(40),
  },
  headerWrap: { gap: SIZE(10), marginBottom: SIZE(10) },
  hero: {
    backgroundColor: '#DDE7FD',
    borderRadius: SIZE(14),
    padding: SIZE(10),
    gap: SIZE(10),
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: SIZE(12) },
  heroAvatar: { width: SIZE(44), height: SIZE(44), borderRadius: SIZE(22) },
  heroNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(8),
    flexWrap: 'wrap',
  },
  heroName: {
    fontSize: SIZE(16),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  heroId: {
    fontSize: SIZE(12),
    fontFamily: fonts.medium,
    color: colors.textSecondary,
    marginTop: SIZE(2),
  },
  heroFacts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: colors.white,
    borderRadius: SIZE(10),
    paddingHorizontal: SIZE(12),
  },
  heroFact: { width: '50%', paddingVertical: SIZE(7), paddingRight: SIZE(8) },
  heroFactRight: {
    paddingLeft: SIZE(12),
    borderLeftWidth: 1,
    borderLeftColor: '#EAECF0',
  },
  heroFactLower: { borderTopWidth: 1, borderTopColor: '#EAECF0' },
  factLabel: {
    fontSize: SIZE(11),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
  },
  factValue: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
    marginTop: SIZE(2),
  },
  sectionTitle: {
    fontSize: SIZE(15),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    marginTop: SIZE(2),
  },
  statsBox: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#EAECF0',
    borderRadius: SIZE(12),
    paddingVertical: SIZE(10),
  },
  statCell: { flex: 1, paddingHorizontal: SIZE(10) },
  statCellSep: { borderLeftWidth: 1, borderLeftColor: '#EAECF0' },
  doctorChip: { maxWidth: SIZE(170) },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: SIZE(8) },
  filterTabEq: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: SIZE(4),
  },
  doctorChipOn: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  doctorChipTextOn: { color: colors.primary, fontFamily: fonts.semiBold },
  docOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: SIZE(12),
    paddingHorizontal: SIZE(12),
    borderRadius: SIZE(10),
  },
  docOptionOn: { backgroundColor: colors.primaryLight },
  docOptionText: {
    fontSize: SIZE(14),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
  },
  statMuted: { color: colors.textSecondary },
  statSub: {
    fontSize: SIZE(11),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(1),
  },
  flags: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: SIZE(6) },
  filterCount: { fontFamily: fonts.regular, color: colors.textMuted },
  stat: { flex: 1, alignItems: 'center' },
  statValue: {
    fontSize: SIZE(14),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
    marginTop: SIZE(3),
  },
  filters: { flexDirection: 'row', gap: SIZE(6) },
  filterTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(4),
    paddingVertical: SIZE(5),
    paddingHorizontal: SIZE(11),
    borderRadius: 999,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterTabActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterText: {
    fontSize: SIZE(12),
    fontFamily: fonts.medium,
    color: colors.textSecondary,
  },
  filterTextActive: { color: colors.white, fontFamily: fonts.semiBold },
  footer: { marginVertical: SIZE(20) },
  month: {
    fontSize: SIZE(12),
    fontFamily: fonts.semiBold,
    color: colors.textMuted,
    letterSpacing: 0.6,
    marginTop: SIZE(8),
    marginBottom: SIZE(8),
  },
  visit: {
    backgroundColor: colors.white,
    borderRadius: SIZE(14),
    borderWidth: 1,
    borderColor: '#EAECF0',
    marginBottom: SIZE(10),
    overflow: 'hidden',
  },
  visitOpen: { borderColor: '#B2CCFF' },
  visitMain: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SIZE(12),
    padding: SIZE(12),
  },
  dateBox: {
    width: SIZE(46),
    paddingVertical: SIZE(6),
    borderRadius: SIZE(10),
    backgroundColor: '#F2F4F7',
    alignItems: 'center',
  },
  dateDay: {
    fontSize: SIZE(18),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  dateWd: {
    fontSize: SIZE(11),
    fontFamily: fonts.medium,
    color: colors.textSecondary,
  },
  visitInfo: { flex: 1 },
  doc: {
    fontSize: SIZE(15),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  spec: { fontFamily: fonts.regular, color: colors.textSecondary },
  visitMeta: {
    fontSize: SIZE(12),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(2),
  },
  visitTags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SIZE(6),
    marginTop: SIZE(8),
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(5),
    paddingHorizontal: SIZE(8),
    paddingVertical: SIZE(3),
    borderRadius: 999,
  },
  statusDot: { width: SIZE(6), height: SIZE(6), borderRadius: SIZE(3) },
  statusText: { fontSize: SIZE(11), fontFamily: fonts.semiBold },
  payChip: { fontSize: SIZE(12), fontFamily: fonts.semiBold },
  caretOpen: { transform: [{ rotate: '180deg' }] },
  detail: {
    borderTopWidth: 1,
    borderTopColor: '#EAECF0',
    paddingHorizontal: SIZE(14),
    paddingTop: SIZE(10),
    paddingBottom: SIZE(14),
  },
  dlRow: { flexDirection: 'row', paddingVertical: SIZE(6), gap: SIZE(12) },
  dt: {
    width: SIZE(104),
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
  },
  dd: {
    flex: 1,
    fontSize: SIZE(13),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
  },
  muted: { fontFamily: fonts.regular, color: colors.textSecondary },
  fuBtn: {
    alignSelf: 'flex-start',
    marginTop: SIZE(8),
    paddingVertical: SIZE(8),
    paddingHorizontal: SIZE(14),
    borderRadius: SIZE(10),
    borderWidth: 1,
    borderColor: colors.primary,
  },
  fuBtnText: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.primary,
  },
  paySection: {
    marginTop: SIZE(14),
    paddingTop: SIZE(12),
    borderTopWidth: 1,
    borderTopColor: '#EAECF0',
    borderStyle: 'dashed',
    gap: SIZE(10),
  },
  payHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  payTitle: {
    fontSize: SIZE(14),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  payPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(6),
    paddingHorizontal: SIZE(10),
    paddingVertical: SIZE(5),
    borderRadius: 999,
  },
  payPillText: { fontSize: SIZE(12), fontFamily: fonts.semiBold },
  log: {
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#EAECF0',
    borderRadius: SIZE(12),
    padding: SIZE(12),
    gap: SIZE(10),
  },
  logRow: { flexDirection: 'row', gap: SIZE(10) },
  logDot: {
    width: SIZE(8),
    height: SIZE(8),
    borderRadius: SIZE(4),
    marginTop: SIZE(5),
  },
  flex1: { flex: 1 },
  logTitle: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  logBy: {
    fontSize: SIZE(12),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(2),
  },
});

export default PatientHistoryScreen;
