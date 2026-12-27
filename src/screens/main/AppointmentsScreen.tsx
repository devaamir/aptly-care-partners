import React, {
  useEffect,
  useState,
  useCallback,
  useMemo,
  useRef,
} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  FlatList,
  RefreshControl,
  TextInput,
  Image,
  ScrollView,
  Modal,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NavigationProp } from '@react-navigation/native';
import { useAppContext } from '../../context/AppContext';
import { useFeatures } from '../../context/FeaturesContext';
import BookingSheet from '../../components/booking/BookingSheet';
import TokenActionsSheet from '../../components/tokens/TokenActionsSheet';
import type { TokenRef } from '../../components/tokens/types';
import { DateField, Pill, StatusBarFill } from '../../components/ui';
import { AppHeader } from '../../components/AppHeader';
import UnconfirmedActionsSheet, {
  bookingFromRow,
} from '../../components/unconfirmed/UnconfirmedActionsSheet';
import type { SharedStackParamList } from '../../navigation/types';
import {
  cancelReasonLabel,
  drName,
  formatAge,
  linkId,
  paymentBadge,
} from '../../utils/format';
import { getAppointments } from '../../services/api';
import type {
  Appointment,
  AppointmentFilters,
  PaymentStatus,
  UnconfirmedBooking,
} from '../../services/types';
import {
  CALL_RESULT_LABELS,
  parseUnconfirmedError,
} from '../../utils/unconfirmed';
import Badge, { tokenStatusVariant } from '../../components/Badge';
import { colors, radius, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import {
  AppointmentsTableHeader,
  AppointmentsTableRow,
} from '../../components/appointments/AppointmentsTable';
import { useLayout } from '../../themes/layout';
import {
  SearchIcon,
  CalendarIcon,
  ClockBlueIcon,
  AppointmentIcon,
  AddIconWhite,
  ArrowDownIcon,
  TickIcon,
} from '../../assets/icons';

const userProfileImg = require('../../assets/images/user-profile.png');

// Same choices as the web's Date select (no "all dates")
type DateFilterType =
  | 'Today'
  | 'Tomorrow'
  | 'This Week'
  | 'Date'
  | 'Date Range';

type UnconfStatus = 'open' | 'confirmed' | 'cancelled' | 'expired';
const UNCONF_STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'open', label: 'Waiting' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'expired', label: "Didn't confirm" },
  { value: 'open,confirmed,cancelled,expired', label: 'All statuses' },
];
const ALL_UNCONF = 'open,confirmed,cancelled,expired';

const STATUS_OPTIONS = [
  { label: 'All Statuses', value: '' },
  { label: 'Pending', value: 'pending' },
  { label: 'Ongoing', value: 'ongoing' },
  { label: 'Done', value: 'done' },
  { label: 'Cancelled', value: 'cancelled' },
  { label: 'Skipped', value: 'skipped' },
];

type PaymentFilter =
  | PaymentStatus
  | 'refundPending'
  | 'openCredit'
  | 'moved'
  | '';
const PAYMENT_FILTERS: Array<{ value: PaymentFilter; label: string }> = [
  { value: '', label: 'All payments' },
  { value: 'unpaid', label: 'Unpaid' },
  { value: 'paid', label: 'Paid' },
  { value: 'refunded', label: 'Refunded' },
  { value: 'refundPending', label: 'To refund' },
  { value: 'openCredit', label: 'Open credit' },
];

const UNCONF_STATUS_LABEL: Record<string, string> = {
  open: 'Not confirmed',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
  expired: 'Expired',
};

// Phone-like input loses spaces, dashes and +91 (phones are stored as digits)
const normalizeSearch = (q: string) => {
  const t = q.trim();
  if (/^[+\d\s-]+$/.test(t))
    return t
      .replace(/^\+?91(?=\d{10}$)/, '')
      .replace(/[\s-]/g, '')
      .replace(/^\+/, '');
  return t;
};

const to12h = (t?: string) => {
  if (!t) return '—';
  const [h, m] = t.slice(0, 5).split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${ampm}`;
};

const formatDate = (dateStr?: string) => {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
};

const formatShortDate = (dateStr?: string) => {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch {
    return dateStr;
  }
};

const getTodayStr = () => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getTomorrowStr = () => {
  const d = new Date(Date.now() + 86400000);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getWeekEndStr = () => {
  const d = new Date(Date.now() + 6 * 86400000);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const PAGE_SIZE = 20;

const getDateParams = (
  filter: DateFilterType,
  rangeStart: string,
  rangeEnd: string,
): { startDate?: string; endDate?: string } => {
  switch (filter) {
    case 'Today':
      return { startDate: getTodayStr(), endDate: getTodayStr() };
    case 'Tomorrow':
      return { startDate: getTomorrowStr(), endDate: getTomorrowStr() };
    case 'This Week':
      return { startDate: getTodayStr(), endDate: getWeekEndStr() };
    case 'Date':
      return rangeStart ? { startDate: rangeStart, endDate: rangeStart } : {};
    case 'Date Range':
      return rangeStart && rangeEnd
        ? { startDate: rangeStart, endDate: rangeEnd }
        : {};
    default:
      return {};
  }
};

const getPatientSubtitle = (patient?: Appointment['patient']) => {
  if (!patient) return 'Patient';
  const parts: string[] = [];
  if (patient.gender) {
    parts.push(
      patient.gender.charAt(0).toUpperCase() +
        patient.gender.slice(1).toLowerCase(),
    );
  }
  const age = formatAge(patient.dateOfBirth);
  if (age) parts.push(age);
  if (patient.phoneNumber) {
    parts.push(patient.phoneNumber);
  }
  return parts.length > 0 ? parts.join(' • ') : 'No additional info';
};

const toTokenRef = (a: Appointment): TokenRef => ({
  ...a,
  patient: a.patient,
  doctorId: a.doctor?.id,
  doctorName: a.doctor?.name,
});

// Dropdown filter button (like the web's selects): light blue when not the default
const DropPill: React.FC<{
  label: string;
  active: boolean;
  icon?: boolean;
  onPress: () => void;
}> = ({ label, active, icon, onPress }) => (
  <TouchableOpacity
    style={[styles.dropPill, active && styles.dropPillActive]}
    onPress={onPress}
    activeOpacity={0.7}
  >
    {icon && (
      <CalendarIcon
        width={SIZE(13)}
        height={SIZE(13)}
        stroke={active ? colors.primary : colors.textSecondary}
      />
    )}
    <Text
      allowFontScaling={false}
      style={[styles.dropPillText, active && styles.dropPillTextActive]}
      numberOfLines={1}
    >
      {label}
    </Text>
    <ArrowDownIcon
      width={SIZE(10)}
      height={SIZE(10)}
      stroke={active ? colors.primary : colors.textSecondary}
    />
  </TouchableOpacity>
);

const AppointmentsScreen: React.FC = () => {
  const { activeDoctor } = useAppContext();
  const { isOn, reload: reloadFeatures } = useFeatures();
  // Tablets: a table like the web (all columns in landscape, fewer in portrait)
  const { isWide, isXWide } = useLayout();
  const tableDensity = isXWide ? 'full' : 'compact';
  const navigation = useNavigation<NavigationProp<SharedStackParamList>>();
  const paymentsOn = isOn('payments');
  const unconfirmedOn = isOn('booking.unconfirmed');
  const refundsOn = isOn('payments.refunds');
  const creditsOn = isOn('payments.credits');
  const paymentFilters = PAYMENT_FILTERS.filter(
    f =>
      !(
        (f.value === 'refunded' || f.value === 'refundPending') &&
        !refundsOn
      ) && !(f.value === 'openCredit' && !creditsOn),
  );
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('');
  const [listType, setListType] = useState<'all' | 'unconfirmed'>('all');
  // Not confirmed list: which statuses (web default: waiting only)
  const [unconfStatus, setUnconfStatus] = useState('open');
  // Which dropdown list is open
  const [picker, setPicker] = useState<
    null | 'date' | 'list' | 'unconf' | 'payment'
  >(null);
  const [unconfCount, setUnconfCount] = useState(0);
  const [unconfRow, setUnconfRow] = useState<UnconfirmedBooking | null>(null);
  const [unconfFree, setUnconfFree] = useState<number | null>(null);
  const bookingOn = isOn('booking');
  const [menuToken, setMenuToken] = useState<TokenRef | null>(null);

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [filtered, setFiltered] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  // FlatList fires onEndReached on its own whenever the content is shorter
  // than the screen (e.g. "Today" shows 1 card), which made it fetch page
  // after page with no scrolling. Only auto-paginate after a real scroll.
  const userScrolledRef = useRef(false);
  const listHeightRef = useRef(0);
  const [expandedCardId, setExpandedCardId] = useState<string | null>(null);

  // Filters: Date Filter (Today, Tomorrow, This Week, Date Range, All)
  const [dateFilter, setDateFilter] = useState<DateFilterType>('Today');
  const [rangeStart, setRangeStart] = useState<string>('');
  const [rangeEnd, setRangeEnd] = useState<string>('');
  const [showRangeModal, setShowRangeModal] = useState(false);
  // The date modal picks one day ('Date') or a range ('Date Range')
  const [rangeMode, setRangeMode] = useState<'Date' | 'Date Range'>(
    'Date Range',
  );
  const [customStartInput, setCustomStartInput] = useState('');
  const [customEndInput, setCustomEndInput] = useState('');

  // Secondary Filter: Status
  const [statusFilter, setStatusFilter] = useState('');
  const [showStatusModal, setShowStatusModal] = useState(false);

  // Search (runs on the server, 2+ characters, after typing stops)
  const [search, setSearch] = useState('');
  const [serverSearch, setServerSearch] = useState('');
  useEffect(() => {
    const t = setTimeout(() => {
      const q = normalizeSearch(search);
      setServerSearch(q.length >= 2 ? q : '');
    }, 400);
    return () => clearTimeout(t);
  }, [search]);

  // Booking sheet
  const [showBookingModal, setShowBookingModal] = useState(false);

  // Date params for the selected tab. Kept in a ref so fetchAppointments
  // always uses the current tab without being re-created.
  const dateParams = useMemo<AppointmentFilters>(
    () => ({
      ...getDateParams(dateFilter, rangeStart, rangeEnd),
      ...(paymentsOn && paymentFilter === 'refundPending'
        ? { refundPending: true }
        : paymentsOn && paymentFilter === 'openCredit'
        ? { openCredit: true }
        : paymentsOn && paymentFilter && paymentFilter !== 'moved'
        ? { paymentStatus: paymentFilter as PaymentStatus }
        : {}),
      ...(serverSearch ? { search: serverSearch } : {}),
      ...(unconfirmedOn
        ? {
            type: listType,
            ...(listType === 'unconfirmed'
              ? {
                  unconfirmedStatus: unconfStatus.split(
                    ',',
                  ) as UnconfStatus[] as AppointmentFilters['unconfirmedStatus'],
                }
              : {}),
          }
        : {}),
    }),
    [
      dateFilter,
      rangeStart,
      rangeEnd,
      paymentsOn,
      paymentFilter,
      serverSearch,
      unconfirmedOn,
      listType,
      unconfStatus,
    ],
  );
  const dateParamsRef = useRef(dateParams);
  dateParamsRef.current = dateParams;
  // Ignores responses from a tab the user has already left.
  const requestIdRef = useRef(0);

  const fetchAppointments = useCallback(
    async (pg = 1, refresh = false) => {
      if (pg > 1) {
        // Guard against onEndReached firing several times for the same page
        if (loadingMoreRef.current) return;
        loadingMoreRef.current = true;
        setLoadingMore(true);
      } else if (refresh) setRefreshing(true);
      else setLoading(true);

      const requestId = ++requestIdRef.current;

      try {
        const res = await getAppointments(pg, PAGE_SIZE, dateParamsRef.current);
        if (requestId !== requestIdRef.current) return; // tab changed meanwhile
        if (res.success) {
          const newItems = res.data ?? [];
          setUnconfCount(res.counts?.unconfirmedOpen ?? 0);
          setAppointments(prev =>
            pg === 1 ? newItems : [...prev, ...newItems],
          );
          // Stop when the page is short or the server says it was the last one
          setHasMore(
            newItems.length >= PAGE_SIZE && !!res.pagination?.hasNextPage,
          );
          setPage(pg);
        }
      } catch (err) {
        // The switch was turned off since the features were loaded
        if (
          requestId === requestIdRef.current &&
          parseUnconfirmedError(err).code === 'FEATURE_DISABLED'
        ) {
          reloadFeatures();
          setListType('all');
        }
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
          loadingMoreRef.current = false;
          setLoadingMore(false);
        }
      }
    },
    [reloadFeatures],
  );

  // A filter the clinic no longer has: go back to all
  useEffect(() => {
    if (
      paymentFilter &&
      (!paymentsOn || !paymentFilters.some(f => f.value === paymentFilter))
    )
      setPaymentFilter('');
    if (!unconfirmedOn && listType !== 'all') setListType('all');
  }, [paymentsOn, paymentFilters.length, unconfirmedOn]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load page 1 whenever the date tab / range changes
  useEffect(() => {
    userScrolledRef.current = false;
    setAppointments([]);
    setHasMore(false);
    fetchAppointments(1);
  }, [dateParams, fetchAppointments]);

  const refreshAll = useCallback(() => {
    fetchAppointments(1, true);
  }, [fetchAppointments]);

  // Filter Appointments by Date, Status & Search
  useEffect(() => {
    // Date filtering is done by the server (startDate / endDate).
    // Status and search still run on the loaded pages until the API
    // supports them.
    let list = appointments.filter(a => {
      // Status filtering
      if (
        statusFilter &&
        a.tokenStatus?.toLowerCase() !== statusFilter.toLowerCase()
      ) {
        return false;
      }

      return true;
    });

    // Order: First one on top (date ascending, session time ascending, tokenNumber ascending #1, #2, #3...)
    list.sort((a, b) => {
      const dateA = a.appointmentDate ? a.appointmentDate.split('T')[0] : '';
      const dateB = b.appointmentDate ? b.appointmentDate.split('T')[0] : '';
      if (dateA !== dateB) {
        return dateA.localeCompare(dateB);
      }

      const timeA = a.schedule?.startTime || '';
      const timeB = b.schedule?.startTime || '';
      if (timeA !== timeB) {
        return timeA.localeCompare(timeB);
      }

      const tokenA = a.tokenNumber ?? 0;
      const tokenB = b.tokenNumber ?? 0;
      if (tokenA !== tokenB) {
        return tokenA - tokenB;
      }

      const createdA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const createdB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return createdA - createdB;
    });

    setFiltered(list);
  }, [appointments, statusFilter]);

  // Date dropdown: Today / Tomorrow / This Week switch straight away;
  // "Pick a date" and "Pick a date range" open the calendar (as on the web)
  const handleSelectDateTab = (tabId: DateFilterType) => {
    if (tabId === 'Date' || tabId === 'Date Range') {
      openDatePicker(tabId);
    } else {
      setDateFilter(tabId);
    }
  };

  const openDatePicker = (mode: 'Date' | 'Date Range') => {
    setRangeMode(mode);
    const same = dateFilter === mode;
    setCustomStartInput((same && rangeStart) || getTodayStr());
    setCustomEndInput(
      mode === 'Date' ? '' : (same && rangeEnd) || getWeekEndStr(),
    );
    setShowRangeModal(true);
  };

  // Apply from the date modal
  const handleApplyRange = () => {
    const start = customStartInput.trim();
    const end = rangeMode === 'Date' ? start : customEndInput.trim();
    if (!start || !end) return;
    setRangeStart(start);
    setRangeEnd(end);
    setDateFilter(rangeMode);
    setShowRangeModal(false);
  };

  // Preset Date Ranges
  const handlePresetRange = (days: number) => {
    const start = getTodayStr();
    const d = new Date(Date.now() + (days - 1) * 86400000);
    const end = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
      2,
      '0',
    )}-${String(d.getDate()).padStart(2, '0')}`;
    setCustomStartInput(start);
    setCustomEndInput(end);
    setRangeStart(start);
    setRangeEnd(end);
    setDateFilter('Date Range');
    setShowRangeModal(false);
  };

  const renderUnconfirmed = (item: Appointment) => {
    const u = item.unconfirmed!;
    const open = u.status === 'open';
    return (
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.8}
        disabled={!open}
        onPress={() => {
          const b = bookingFromRow(item);
          if (!b) return;
          // Doctor logins get rows without the doctor: it's them
          if (!b.doctor.id && activeDoctor)
            b.doctor = { id: activeDoctor.id, name: activeDoctor.name };
          setUnconfFree(u.freeTokens);
          setUnconfRow(b);
        }}
      >
        <View style={styles.cardHeader}>
          <View style={styles.avatarWrap}>
            <Image source={userProfileImg} style={styles.patientAvatar} />
          </View>
          <View style={styles.patientMetaCol}>
            <Text
              allowFontScaling={false}
              style={styles.patientName}
              numberOfLines={1}
            >
              {item.patient?.name || 'Unnamed Patient'}
            </Text>
            <Text
              allowFontScaling={false}
              style={styles.cancelReasonText}
              numberOfLines={2}
            >
              {formatDate(item.appointmentDate)} ·{' '}
              {to12h(item.schedule?.startTime)} · {item.doctor?.name ?? ''}
              {'\n'}+91 {item.patient?.phoneNumber}
              {u.callAttempts
                ? ` · ${u.callAttempts} call${u.callAttempts > 1 ? 's' : ''}${
                    u.lastCallResult
                      ? ` (${CALL_RESULT_LABELS[u.lastCallResult]})`
                      : ''
                  }`
                : ''}
            </Text>
            {u.note ? (
              <Text
                allowFontScaling={false}
                style={styles.cancelReasonText}
                numberOfLines={1}
              >
                Note: {u.note}
              </Text>
            ) : null}
            <View style={styles.tagRow}>
              <Pill
                label={
                  u.status === 'confirmed' && u.appointment
                    ? `Confirmed · token ${u.appointment.tokenNumber}`
                    : UNCONF_STATUS_LABEL[u.status] ?? u.status
                }
                {...(open
                  ? { bg: '#FFF4E5', text: '#B54708' }
                  : u.status === 'confirmed'
                  ? { bg: '#ECFDF3', text: '#027A48' }
                  : { bg: '#F2F4F7', text: '#475467' })}
              />
              {open && u.sessionUnavailable ? (
                <Pill
                  label={
                    u.reason === 'leave' ? 'Doctor on leave' : 'Session removed'
                  }
                  bg="#FEF3F2"
                  text="#B42318"
                />
              ) : null}
              {open && u.freeTokens === 0 ? (
                <Pill label="Session full" bg="#FEF3F2" text="#B42318" />
              ) : null}
            </View>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const renderItem = ({ item }: { item: Appointment }) => {
    if (item.kind === 'unconfirmed' && item.unconfirmed)
      return renderUnconfirmed(item);
    const isExpanded = expandedCardId === item.id;
    const payBadge = paymentsOn ? paymentBadge(item) : null;
    const isFollowUp = !!linkId(item.followUpOf);
    const hasFollowUps = (item.followUps?.length ?? 0) > 0;
    const movedTo = !!linkId(item.movedTo);
    const movedFrom = !!linkId(item.movedFrom);
    const showTags =
      !!payBadge || isFollowUp || hasFollowUps || movedTo || movedFrom;

    return (
      <TouchableOpacity
        style={[styles.card, isExpanded && styles.cardExpanded]}
        activeOpacity={0.8}
        onPress={() =>
          setExpandedCardId(prev => (prev === item.id ? null : item.id))
        }
      >
        {/* Card Header (Basic Details: Token #, Name, Doctor, Date) */}
        <View style={styles.cardHeader}>
          <View style={styles.avatarWrap}>
            <Image source={userProfileImg} style={styles.patientAvatar} />
            <View style={styles.tokenBadge}>
              <Text allowFontScaling={false} style={styles.tokenBadgeText}>
                #{item.tokenNumber}
              </Text>
            </View>
          </View>

          <View style={styles.patientMetaCol}>
            <View style={styles.patientNameRow}>
              <Text
                allowFontScaling={false}
                style={styles.patientName}
                numberOfLines={1}
              >
                {item.patient?.name || 'Unnamed Patient'}
              </Text>
            </View>
            <View style={styles.basicMetaRow}>
              <Text
                allowFontScaling={false}
                style={styles.basicDoctorText}
                numberOfLines={1}
              >
                {drName(item.doctor?.name)}
              </Text>
              <View style={styles.metaDot} />
              <View style={styles.basicDateRow}>
                <CalendarIcon
                  width={SIZE(11)}
                  height={SIZE(11)}
                  stroke={colors.textMuted}
                />
                <Text allowFontScaling={false} style={styles.basicDateText}>
                  {formatDate(item.appointmentDate)}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.headerRightCol}>
            <Badge
              label={item.tokenStatus}
              variant={tokenStatusVariant(item.tokenStatus)}
            />
            <View
              style={[
                styles.chevronWrap,
                { transform: [{ rotate: isExpanded ? '180deg' : '0deg' }] },
              ]}
            >
              <ArrowDownIcon
                width={SIZE(12)}
                height={SIZE(12)}
                stroke={colors.textMuted}
              />
            </View>
          </View>
        </View>

        {showTags && (
          <View style={styles.tagRow}>
            {payBadge && <Pill {...payBadge} />}
            {isFollowUp && (
              <Pill label="Follow-up" bg="#F4F3FF" text="#5925DC" />
            )}
            {hasFollowUps && (
              <Pill label="Has follow-up" bg="#F4F3FF" text="#5925DC" />
            )}
            {movedFrom && (
              <Pill label="Rescheduled" bg="#EFF8FF" text="#175CD3" />
            )}
            {movedTo && <Pill label="Moved" bg="#F2F4F7" text="#475467" />}
          </View>
        )}

        {/* Expanded Details: only shown when card is expanded */}
        {isExpanded && (
          <View style={styles.expandedContent}>
            <View style={styles.infoBox}>
              {/* Patient Additional Info */}
              <View style={styles.expandedRow}>
                <Text allowFontScaling={false} style={styles.infoLabel}>
                  Patient Details
                </Text>
                <Text
                  allowFontScaling={false}
                  style={styles.expandedPatientText}
                >
                  {getPatientSubtitle(item.patient)}
                </Text>
              </View>

              <View style={styles.infoDivider} />

              {/* Doctor Row with Specialty */}
              <View style={styles.doctorRow}>
                <Text allowFontScaling={false} style={styles.infoLabel}>
                  Doctor
                </Text>
                <Text
                  allowFontScaling={false}
                  style={styles.doctorValue}
                  numberOfLines={1}
                >
                  {drName(item.doctor?.name)}
                  {item.doctor?.specialties?.[0]?.name ? (
                    <Text allowFontScaling={false} style={styles.specialtyTag}>
                      {' '}
                      • {item.doctor.specialties[0].name}
                    </Text>
                  ) : null}
                </Text>
              </View>

              <View style={styles.infoDivider} />

              {/* Schedule / Time Row */}
              <View style={styles.metaRow}>
                <View style={styles.metaItem}>
                  <ClockBlueIcon
                    width={SIZE(13)}
                    height={SIZE(13)}
                    stroke={colors.textSecondary}
                  />
                  <Text allowFontScaling={false} style={styles.metaText}>
                    {to12h(item.schedule?.startTime)} -{' '}
                    {to12h(item.schedule?.stopTime)}
                  </Text>
                </View>

                {item.referenceId ? (
                  <>
                    <View style={styles.metaDot} />
                    <Text allowFontScaling={false} style={styles.refText}>
                      Ref #{item.referenceId}
                    </Text>
                  </>
                ) : null}
              </View>
            </View>

            {item.tokenStatus === 'cancelled' && item.cancelReason ? (
              <Text allowFontScaling={false} style={styles.cancelReasonText}>
                Cancelled: {cancelReasonLabel(item.cancelReason)}
              </Text>
            ) : null}

            {/* Actions: status, payment, reschedule, follow-up, edit, history */}
            <View style={styles.actionsRow}>
              <TouchableOpacity
                style={[styles.actionBtn, styles.actionManage]}
                onPress={() => setMenuToken(toTokenRef(item))}
                activeOpacity={0.7}
              >
                <Text allowFontScaling={false} style={styles.actionManageText}>
                  Manage token
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </TouchableOpacity>
    );
  };

  const renderTableRow = ({
    item,
    index,
  }: {
    item: Appointment;
    index: number;
  }) =>
    item.kind === 'unconfirmed' && item.unconfirmed ? (
      <View style={styles.tableUnconfirmed}>{renderUnconfirmed(item)}</View>
    ) : (
      <AppointmentsTableRow
        item={item}
        density={tableDensity}
        paymentsOn={paymentsOn}
        session={`${to12h(item.schedule?.startTime)} - ${to12h(
          item.schedule?.stopTime,
        )}`}
        date={formatDate(item.appointmentDate)}
        last={index === filtered.length - 1}
        onManage={() => setMenuToken(toTokenRef(item))}
      />
    );

  // Dropdown labels and options (same wording as the web)
  const dateLabel = (f: DateFilterType) =>
    f === 'Date'
      ? dateFilter === 'Date' && rangeStart
        ? `Date: ${formatShortDate(rangeStart)}`
        : 'Pick a date…'
      : f === 'Date Range'
      ? dateFilter === 'Date Range' && rangeStart && rangeEnd
        ? `${formatShortDate(rangeStart)} – ${formatShortDate(rangeEnd)}`
        : 'Pick a date range…'
      : f;
  const showingUnconf = unconfirmedOn && listType === 'unconfirmed';
  const canApplyDate =
    !!customStartInput && (rangeMode === 'Date' || !!customEndInput);
  const listOptions = [
    { value: 'all', label: 'All bookings' },
    {
      value: 'unconfirmed',
      label: `Not confirmed${unconfCount ? ` (${unconfCount})` : ''}`,
    },
  ];
  const pickerOptions: Array<{ value: string; label: string }> =
    picker === 'date'
      ? (['Today', 'Tomorrow', 'This Week', 'Date', 'Date Range'] as const).map(
          f => ({ value: f, label: dateLabel(f) }),
        )
      : picker === 'list'
      ? listOptions
      : picker === 'unconf'
      ? UNCONF_STATUS_OPTIONS
      : picker === 'payment'
      ? paymentFilters.map(f => ({ value: f.value, label: f.label }))
      : [];
  const pickerValue =
    picker === 'date'
      ? dateFilter
      : picker === 'list'
      ? listType
      : picker === 'unconf'
      ? unconfStatus
      : paymentFilter;
  const pickerTitle =
    picker === 'date'
      ? 'Date'
      : picker === 'list'
      ? 'Bookings'
      : picker === 'unconf'
      ? 'Not confirmed status'
      : 'Payment';
  const choose = (value: string) => {
    const which = picker;
    setPicker(null);
    if (which === 'date') handleSelectDateTab(value as DateFilterType);
    else if (which === 'list') {
      setListType(value as 'all' | 'unconfirmed');
      setPaymentFilter('');
    } else if (which === 'unconf') setUnconfStatus(value);
    else if (which === 'payment') setPaymentFilter(value as PaymentFilter);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBarFill />
      {/* Flat White Header Bar */}
      <AppHeader title="Appointments" inset={false} border={false} />

      {/* Search Bar + Status Filter Pill */}
      <View style={styles.searchContainer}>
        <View style={styles.searchRow}>
          <View style={styles.searchBox}>
            <SearchIcon
              width={SIZE(16)}
              height={SIZE(16)}
              stroke={colors.textMuted}
            />
            <TextInput
              allowFontScaling={false}
              style={styles.searchInput}
              value={search}
              onChangeText={setSearch}
              placeholder="Search patient, doctor, token..."
              placeholderTextColor={colors.placeholder}
              autoCorrect={false}
            />
            {search.length > 0 && (
              <TouchableOpacity
                onPress={() => setSearch('')}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text allowFontScaling={false} style={styles.clearSearchText}>
                  ✕
                </Text>
              </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity
            style={[
              styles.statusFilterBtn,
              !!statusFilter && styles.statusFilterBtnActive,
            ]}
            onPress={() => setShowStatusModal(true)}
            activeOpacity={0.7}
          >
            <Text
              allowFontScaling={false}
              style={[
                styles.statusFilterBtnText,
                !!statusFilter && styles.statusFilterBtnTextActive,
              ]}
            >
              {statusFilter
                ? statusFilter.charAt(0).toUpperCase() + statusFilter.slice(1)
                : 'Status'}
            </Text>
            <ArrowDownIcon
              width={SIZE(12)}
              height={SIZE(12)}
              stroke={statusFilter ? colors.primary : colors.textSecondary}
            />
          </TouchableOpacity>
        </View>
      </View>

      {/* Filters: dropdowns like the web (date, booking type, status / payment) */}
      <View style={styles.filterTabsContainer}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterScrollContent}
        >
          <DropPill
            icon
            label={dateLabel(dateFilter)}
            active={dateFilter !== 'Today'}
            onPress={() => setPicker('date')}
          />
          {(dateFilter === 'Date' || dateFilter === 'Date Range') && (
            <TouchableOpacity
              style={styles.dropIconBtn}
              onPress={() => openDatePicker(dateFilter)}
              accessibilityLabel={
                dateFilter === 'Date' ? 'Change date' : 'Change date range'
              }
            >
              <CalendarIcon
                width={SIZE(15)}
                height={SIZE(15)}
                stroke={colors.textSecondary}
              />
            </TouchableOpacity>
          )}
          {unconfirmedOn && (
            <DropPill
              label={
                listOptions.find(o => o.value === listType)?.label ??
                'All bookings'
              }
              active={listType !== 'all'}
              onPress={() => setPicker('list')}
            />
          )}
          {showingUnconf && (
            <DropPill
              label={
                UNCONF_STATUS_OPTIONS.find(o => o.value === unconfStatus)
                  ?.label ?? 'All statuses'
              }
              active={unconfStatus !== ALL_UNCONF}
              onPress={() => setPicker('unconf')}
            />
          )}
          {paymentsOn && !showingUnconf && (
            <DropPill
              label={
                paymentFilters.find(f => f.value === paymentFilter)?.label ??
                'All payments'
              }
              active={!!paymentFilter}
              onPress={() => setPicker('payment')}
            />
          )}
        </ScrollView>
      </View>

      {/* Appointment Cards List */}
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text allowFontScaling={false} style={styles.loadingText}>
            Loading appointments...
          </Text>
        </View>
      ) : filtered.length === 0 ? (
        <View style={styles.centered}>
          <View style={styles.emptyIconCircle}>
            <AppointmentIcon
              width={SIZE(28)}
              height={SIZE(28)}
              stroke={colors.textMuted}
            />
          </View>
          <Text allowFontScaling={false} style={styles.emptyTitle}>
            No appointments found
          </Text>
          <Text allowFontScaling={false} style={styles.emptySubtitle}>
            {search || statusFilter || paymentFilter || dateFilter !== 'Today'
              ? 'Try adjusting your date selection, search query, or status filter.'
              : 'There are no appointments registered for today.'}
          </Text>
          {(search ||
            statusFilter ||
            paymentFilter ||
            dateFilter !== 'Today') && (
            <TouchableOpacity
              style={styles.resetButton}
              onPress={() => {
                setSearch('');
                setStatusFilter('');
                setPaymentFilter('');
                setDateFilter('Today');
                setRangeStart('');
                setRangeEnd('');
              }}
              activeOpacity={0.7}
            >
              <Text allowFontScaling={false} style={styles.resetButtonText}>
                Reset to Today
              </Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <FlatList
          // Phones: expandable cards. Tablets: a table with a sticky header.
          key={isWide ? 'table' : 'cards'}
          data={filtered}
          extraData={isWide ? tableDensity : expandedCardId}
          keyExtractor={item => item.id}
          renderItem={isWide ? renderTableRow : renderItem}
          ListHeaderComponent={
            isWide ? (
              <AppointmentsTableHeader
                density={tableDensity}
                paymentsOn={paymentsOn}
              />
            ) : undefined
          }
          stickyHeaderIndices={isWide ? [0] : undefined}
          contentContainerStyle={
            isWide ? styles.tableContainer : styles.listContainer
          }
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refreshAll}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          onScrollBeginDrag={() => {
            userScrolledRef.current = true;
          }}
          onEndReached={() => {
            if (
              userScrolledRef.current &&
              hasMore &&
              !loading &&
              !loadingMore
            ) {
              fetchAppointments(page + 1);
            }
          }}
          onEndReachedThreshold={0.3}
          // Only a spinner while the next page loads; nothing at the end
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.listFooter}>
                <ActivityIndicator size="small" color={colors.primary} />
              </View>
            ) : undefined
          }
          // A short (filtered) list can't be scrolled to its end, so load the
          // next page straight away while the content doesn't fill the screen
          onLayout={e => {
            listHeightRef.current = e.nativeEvent.layout.height;
          }}
          onContentSizeChange={(_, h) => {
            if (
              h < listHeightRef.current &&
              hasMore &&
              !loading &&
              !loadingMore
            )
              fetchAppointments(page + 1);
          }}
        />
      )}

      {/* Date Range Selection Modal */}
      <Modal
        visible={showRangeModal}
        animationType="fade"
        transparent
        onRequestClose={() => setShowRangeModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.rangeDialogBox, styles.rangeDialogLimit]}>
            <ScrollView
              contentContainerStyle={styles.rangeDialogContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.dialogHeader}>
                <View>
                  <Text allowFontScaling={false} style={styles.dialogTitle}>
                    {rangeMode === 'Date' ? 'Select Date' : 'Select Date Range'}
                  </Text>
                  <Text allowFontScaling={false} style={styles.dialogSubtitle}>
                    {rangeMode === 'Date'
                      ? 'Show appointments on one day'
                      : 'Filter appointments across days'}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => setShowRangeModal(false)}
                  style={styles.dialogCloseBtn}
                >
                  <Text allowFontScaling={false} style={styles.dialogCloseText}>
                    ✕
                  </Text>
                </TouchableOpacity>
              </View>

              {rangeMode === 'Date Range' && (
                <>
                  {/* Quick Presets */}
                  <Text allowFontScaling={false} style={styles.presetLabel}>
                    Quick Presets
                  </Text>
                  <View style={styles.presetsRow}>
                    <TouchableOpacity
                      style={styles.presetChip}
                      onPress={() => handlePresetRange(7)}
                    >
                      <Text
                        allowFontScaling={false}
                        style={styles.presetChipText}
                      >
                        Next 7 Days
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.presetChip}
                      onPress={() => handlePresetRange(14)}
                    >
                      <Text
                        allowFontScaling={false}
                        style={styles.presetChipText}
                      >
                        Next 14 Days
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.presetChip}
                      onPress={() => handlePresetRange(30)}
                    >
                      <Text
                        allowFontScaling={false}
                        style={styles.presetChipText}
                      >
                        Next 30 Days
                      </Text>
                    </TouchableOpacity>
                  </View>
                </>
              )}

              {/* Date pickers (calendar opens under each field) */}
              <View style={styles.customDateInputsCol}>
                <DateField
                  label={rangeMode === 'Date' ? 'Date' : 'From date'}
                  value={customStartInput}
                  onChange={v => {
                    setCustomStartInput(v);
                    // Keep the range the right way round
                    if (customEndInput && v > customEndInput)
                      setCustomEndInput(v);
                  }}
                />
                {rangeMode === 'Date Range' && (
                  <DateField
                    label="To date"
                    value={customEndInput}
                    onChange={setCustomEndInput}
                    minDate={customStartInput || undefined}
                  />
                )}
              </View>

              <View style={styles.dialogButtonsRow}>
                <TouchableOpacity
                  style={styles.dialogCancelBtn}
                  onPress={() => setShowRangeModal(false)}
                >
                  <Text
                    allowFontScaling={false}
                    style={styles.dialogCancelText}
                  >
                    Cancel
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.dialogApplyBtn,
                    !canApplyDate && styles.dialogApplyBtnDisabled,
                  ]}
                  onPress={handleApplyRange}
                  disabled={!canApplyDate}
                >
                  {/* key: re-measure when the label changes (Android cuts it off otherwise) */}
                  <Text
                    key={rangeMode}
                    allowFontScaling={false}
                    style={styles.dialogApplyText}
                    numberOfLines={1}
                  >
                    {rangeMode === 'Date' ? 'Apply' : 'Apply Range'}
                  </Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Status Selection Modal */}
      <Modal
        visible={showStatusModal}
        animationType="fade"
        transparent
        onRequestClose={() => setShowStatusModal(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowStatusModal(false)}
        >
          <View style={styles.statusDialogBox}>
            <Text allowFontScaling={false} style={styles.dialogTitle}>
              Filter by Status
            </Text>
            <View style={styles.statusOptionsList}>
              {STATUS_OPTIONS.map(opt => {
                const isSelected = statusFilter === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    style={[
                      styles.statusOptionRow,
                      isSelected && styles.statusOptionRowActive,
                    ]}
                    onPress={() => {
                      setStatusFilter(opt.value);
                      setShowStatusModal(false);
                    }}
                  >
                    <Text
                      style={[
                        styles.statusOptionLabel,
                        isSelected && styles.statusOptionLabelActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                    {isSelected && (
                      <TickIcon
                        width={SIZE(14)}
                        height={SIZE(14)}
                        color={colors.primary}
                      />
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Filter dropdown list (date, bookings, status, payment) */}
      <Modal
        visible={picker !== null}
        animationType="fade"
        transparent
        onRequestClose={() => setPicker(null)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setPicker(null)}
        >
          <View style={styles.statusDialogBox}>
            <Text allowFontScaling={false} style={styles.dialogTitle}>
              {pickerTitle}
            </Text>
            <View style={styles.statusOptionsList}>
              {pickerOptions.map(opt => {
                const isSelected = pickerValue === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    style={[
                      styles.statusOptionRow,
                      isSelected && styles.statusOptionRowActive,
                    ]}
                    onPress={() => choose(opt.value)}
                  >
                    <Text
                      style={[
                        styles.statusOptionLabel,
                        isSelected && styles.statusOptionLabelActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                    {isSelected && (
                      <TickIcon
                        width={SIZE(14)}
                        height={SIZE(14)}
                        color={colors.primary}
                      />
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      <BookingSheet
        visible={showBookingModal}
        onClose={() => setShowBookingModal(false)}
        onCreated={refreshAll}
        onUnconfirmedSaved={refreshAll}
      />

      <UnconfirmedActionsSheet
        booking={unconfRow}
        freeTokens={unconfFree}
        onClose={() => setUnconfRow(null)}
        onChanged={msg => {
          setUnconfRow(null);
          Alert.alert('Done', msg);
          refreshAll();
        }}
        onConfirmed={appt => {
          setUnconfRow(null);
          Alert.alert(
            'Token given',
            `Token ${String(appt.tokenNumber).padStart(2, '0')} given to ${
              appt.patient?.name ?? 'the patient'
            }.`,
          );
          refreshAll();
        }}
        onStale={msg => {
          setUnconfRow(null);
          Alert.alert('Booking changed', msg);
          refreshAll();
        }}
      />

      <TokenActionsSheet
        token={menuToken}
        onClose={() => setMenuToken(null)}
        onChanged={refreshAll}
        onPatched={(id, patch) =>
          setAppointments(prev =>
            prev.map(a =>
              a.id === id ? ({ ...a, ...patch } as Appointment) : a,
            ),
          )
        }
        onOpenHistory={(patientId, patientName, patientPhone, patient) =>
          navigation.navigate('PatientHistory', {
            patientId,
            patientName,
            patientPhone,
            patient,
          })
        }
      />

      {/* Floating Action Button */}
      {bookingOn && (
        <TouchableOpacity
          style={styles.fab}
          onPress={() => setShowBookingModal(true)}
          activeOpacity={0.85}
        >
          <AddIconWhite width={SIZE(24)} height={SIZE(24)} />
        </TouchableOpacity>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SIZE(6),
    marginTop: SIZE(10),
  },
  cancelReasonText: {
    fontSize: SIZE(12),
    fontFamily: fonts.medium,
    color: colors.textSecondary,
    marginTop: SIZE(8),
  },
  actionManage: {
    backgroundColor: colors.primaryLight,
  },
  actionManageText: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.primary,
  },
  safe: {
    flex: 1,
    backgroundColor: colors.pageBg,
  },
  // Header Bar
  fab: {
    position: 'absolute',
    bottom: SIZE(28),
    right: SIZE(20),
    width: SIZE(56),
    height: SIZE(56),
    borderRadius: SIZE(28),
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 6,
    elevation: 8,
  },
  headerSubtitle: {
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(4),
  },
  // Search
  searchContainer: {
    backgroundColor: colors.white,
    paddingHorizontal: SIZE(16),
    paddingTop: SIZE(10),
    paddingBottom: SIZE(8),
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(8),
  },
  dropPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(6),
    paddingVertical: SIZE(7),
    paddingHorizontal: SIZE(12),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: '#EAECF0',
    backgroundColor: colors.inputBg,
  },
  dropPillActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  dropPillText: {
    fontSize: SIZE(12),
    fontFamily: fonts.medium,
    color: colors.textSecondary,
  },
  dropPillTextActive: {
    color: colors.primary,
    fontFamily: fonts.semiBold,
  },
  dropIconBtn: {
    width: SIZE(32),
    height: SIZE(32),
    borderRadius: SIZE(16),
    borderWidth: 1,
    borderColor: '#EAECF0',
    backgroundColor: colors.inputBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.inputBg,
    borderRadius: SIZE(10),
    paddingHorizontal: SIZE(12),
    height: SIZE(42),
    borderWidth: 1,
    borderColor: '#EAECF0',
    gap: SIZE(8),
  },
  searchInput: {
    flex: 1,
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
    color: colors.textPrimary,
    paddingVertical: 0,
  },
  clearSearchText: {
    fontSize: SIZE(13),
    color: colors.textMuted,
    fontFamily: fonts.bold,
    padding: SIZE(2),
  },
  statusFilterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    height: SIZE(42),
    paddingHorizontal: SIZE(12),
    borderRadius: SIZE(10),
    borderWidth: 1,
    borderColor: '#EAECF0',
    backgroundColor: colors.inputBg,
    gap: SIZE(6),
  },
  statusFilterBtnActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  statusFilterBtnText: {
    fontSize: SIZE(12),
    fontFamily: fonts.medium,
    color: colors.textSecondary,
  },
  statusFilterBtnTextActive: {
    color: colors.primary,
    fontFamily: fonts.bold,
  },
  // Date Filter Tabs
  filterTabsContainer: {
    backgroundColor: colors.white,
    paddingTop: SIZE(6),
    paddingBottom: SIZE(10),
    borderBottomWidth: 1,
    borderBottomColor: '#EAECF0',
  },
  filterScrollContent: {
    paddingHorizontal: SIZE(16),
    gap: SIZE(8),
  },
  // List
  listContainer: {
    padding: SIZE(16),
    // Room under the last card so the + button never covers it
    paddingBottom: SIZE(100),
    gap: SIZE(12),
  },
  // Appointment Card
  card: {
    backgroundColor: colors.white,
    borderRadius: SIZE(14),
    borderWidth: 1,
    borderColor: '#EAECF0',
    padding: SIZE(14),
  },
  cardExpanded: {
    borderColor: colors.primary,
  },
  tableContainer: { padding: SIZE(16), paddingBottom: SIZE(100) },
  tableUnconfirmed: { marginVertical: SIZE(6) },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(12),
  },
  avatarWrap: {
    position: 'relative',
  },
  patientAvatar: {
    width: SIZE(44),
    height: SIZE(44),
    borderRadius: SIZE(22),
    borderWidth: 1,
    borderColor: '#EAECF0',
  },
  tokenBadge: {
    position: 'absolute',
    bottom: -SIZE(4),
    right: -SIZE(4),
    backgroundColor: '#1E293B',
    borderRadius: SIZE(6),
    paddingHorizontal: SIZE(4),
    paddingVertical: SIZE(1),
    borderWidth: 1,
    borderColor: colors.white,
  },
  tokenBadgeText: {
    fontSize: SIZE(9),
    fontFamily: fonts.bold,
    color: colors.white,
  },
  patientMetaCol: {
    flex: 1,
    justifyContent: 'center',
  },
  patientNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(6),
  },
  patientName: {
    fontSize: SIZE(15),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  patientDetails: {
    fontSize: SIZE(12),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(2),
  },
  basicMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(6),
    marginTop: SIZE(4),
    flexWrap: 'wrap',
  },
  basicDoctorText: {
    fontSize: SIZE(12),
    fontFamily: fonts.medium,
    color: colors.textSecondary,
    maxWidth: SIZE(130),
  },
  basicDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(4),
  },
  basicDateText: {
    fontSize: SIZE(11),
    fontFamily: fonts.medium,
    color: colors.textMuted,
  },
  headerRightCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(6),
  },
  chevronWrap: {
    width: SIZE(18),
    height: SIZE(18),
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandedContent: {
    marginTop: SIZE(4),
  },
  expandedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  expandedPatientText: {
    fontSize: SIZE(12),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
  },
  // Info Box
  infoBox: {
    marginTop: SIZE(12),
    backgroundColor: colors.pageBg,
    borderRadius: SIZE(10),
    borderWidth: 1,
    borderColor: '#EAECF0',
    padding: SIZE(10),
    gap: SIZE(8),
  },
  doctorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  infoLabel: {
    fontSize: SIZE(11),
    fontFamily: fonts.medium,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  doctorValue: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  specialtyTag: {
    fontSize: SIZE(12),
    fontFamily: fonts.regular,
    color: colors.primary,
  },
  infoDivider: {
    height: 1,
    backgroundColor: '#EAECF0',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SIZE(6),
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(4),
  },
  metaText: {
    fontSize: SIZE(12),
    fontFamily: fonts.medium,
    color: colors.textSecondary,
  },
  metaDot: {
    width: SIZE(3),
    height: SIZE(3),
    borderRadius: SIZE(2),
    backgroundColor: colors.textMuted,
  },
  refText: {
    fontSize: SIZE(11),
    fontFamily: fonts.medium,
    color: colors.textMuted,
  },
  // Action Buttons
  actionsRow: {
    flexDirection: 'row',
    gap: SIZE(8),
    marginTop: SIZE(12),
    paddingTop: SIZE(10),
    borderTopWidth: 1,
    borderTopColor: '#F1F4F9',
  },
  actionBtn: {
    flex: 1,
    paddingVertical: SIZE(9),
    borderRadius: SIZE(8),
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  actionOngoing: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  actionOngoingText: {
    fontSize: SIZE(12),
    fontFamily: fonts.bold,
    color: colors.primary,
  },
  actionCancel: {
    backgroundColor: '#FFF5F5',
    borderColor: '#FECACA',
  },
  actionCancelText: {
    fontSize: SIZE(12),
    fontFamily: fonts.bold,
    color: colors.danger,
  },
  actionDone: {
    backgroundColor: colors.success,
    borderColor: colors.success,
  },
  actionDoneText: {
    fontSize: SIZE(12),
    fontFamily: fonts.bold,
    color: colors.white,
  },
  actionSkip: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  actionSkipText: {
    fontSize: SIZE(12),
    fontFamily: fonts.bold,
    color: '#D97706',
  },
  // Centered & Empty States
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SIZE(24),
  },
  loadingText: {
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(10),
  },
  emptyIconCircle: {
    width: SIZE(60),
    height: SIZE(60),
    borderRadius: SIZE(30),
    backgroundColor: '#EAECF0',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SIZE(12),
  },
  emptyTitle: {
    fontSize: SIZE(16),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    marginBottom: SIZE(4),
  },
  emptySubtitle: {
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: SIZE(18),
    marginBottom: SIZE(16),
    maxWidth: SIZE(240),
  },
  resetButton: {
    paddingVertical: SIZE(8),
    paddingHorizontal: SIZE(16),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  resetButtonText: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.primary,
  },
  listFooter: {
    paddingVertical: SIZE(12),
    alignItems: 'center',
  },
  // Range & Status Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: SIZE(16),
  },
  rangeDialogBox: {
    backgroundColor: colors.white,
    borderRadius: SIZE(16),
    borderWidth: 1,
    borderColor: '#EAECF0',
    padding: SIZE(16),
    width: '100%',
    maxWidth: SIZE(380),
    gap: SIZE(12),
  },
  dialogHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dialogTitle: {
    fontSize: SIZE(16),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  dialogSubtitle: {
    fontSize: SIZE(12),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(2),
  },
  dialogCloseBtn: {
    width: SIZE(28),
    height: SIZE(28),
    borderRadius: SIZE(14),
    backgroundColor: '#F1F4F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogCloseText: {
    fontSize: SIZE(13),
    fontFamily: fonts.bold,
    color: colors.textSecondary,
  },
  presetLabel: {
    fontSize: SIZE(11),
    fontFamily: fonts.bold,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: SIZE(4),
  },
  presetsRow: {
    flexDirection: 'row',
    gap: SIZE(6),
  },
  presetChip: {
    flex: 1,
    paddingVertical: SIZE(7),
    alignItems: 'center',
    borderRadius: SIZE(8),
    backgroundColor: colors.inputBg,
    borderWidth: 1,
    borderColor: '#EAECF0',
  },
  presetChipText: {
    fontSize: SIZE(11),
    fontFamily: fonts.medium,
    color: colors.textSecondary,
  },
  customDateInputsRow: {
    flexDirection: 'row',
    gap: SIZE(8),
    marginTop: SIZE(4),
  },
  dialogButtonsRow: {
    flexDirection: 'row',
    gap: SIZE(8),
    marginTop: SIZE(8),
  },
  dialogCancelBtn: {
    flex: 1,
    paddingVertical: SIZE(10),
    borderRadius: SIZE(8),
    borderWidth: 1,
    borderColor: '#EAECF0',
    alignItems: 'center',
  },
  dialogCancelText: {
    fontSize: SIZE(13),
    fontFamily: fonts.medium,
    color: colors.textSecondary,
  },
  rangeDialogLimit: {
    maxHeight: '88%',
  },
  customDateInputsCol: {
    gap: SIZE(12),
  },
  rangeDialogContent: {
    gap: SIZE(14),
  },
  dialogApplyBtnDisabled: {
    opacity: 0.5,
  },
  dialogApplyBtn: {
    flex: 1,
    paddingVertical: SIZE(10),
    borderRadius: SIZE(8),
    backgroundColor: colors.primary,
    alignItems: 'center',
  },
  dialogApplyText: {
    alignSelf: 'stretch',
    textAlign: 'center',
    fontSize: SIZE(13),
    fontFamily: fonts.bold,
    color: colors.white,
  },
  statusDialogBox: {
    backgroundColor: colors.white,
    borderRadius: SIZE(16),
    borderWidth: 1,
    borderColor: '#EAECF0',
    padding: SIZE(16),
    width: '100%',
    maxWidth: SIZE(320),
    gap: SIZE(10),
  },
  statusOptionsList: {
    gap: SIZE(4),
  },
  statusOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SIZE(10),
    paddingHorizontal: SIZE(12),
    borderRadius: SIZE(8),
  },
  statusOptionRowActive: {
    backgroundColor: colors.primaryLight,
  },
  statusOptionLabel: {
    fontSize: SIZE(13),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
  },
  statusOptionLabelActive: {
    color: colors.primary,
    fontFamily: fonts.bold,
  },
  // Bottom Sheet Container & Overlay
  sheetOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  sheetBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  sheetContainer: {
    height: '88%',
    backgroundColor: colors.pageBg,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  sheetHandleWrap: {
    alignItems: 'center',
    paddingTop: SIZE(8),
    paddingBottom: SIZE(4),
    backgroundColor: colors.white,
  },
  sheetHandle: {
    width: SIZE(38),
    height: SIZE(4),
    borderRadius: SIZE(2),
    backgroundColor: colors.borderHover,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SIZE(16),
    paddingTop: SIZE(4),
    paddingBottom: SIZE(12),
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalTitle: {
    fontSize: SIZE(18),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  modalSubtitle: {
    fontSize: SIZE(12),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(2),
  },
  modalCloseBtn: {
    width: SIZE(32),
    height: SIZE(32),
    borderRadius: radius.full,
    backgroundColor: colors.inputBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCloseText: {
    fontSize: SIZE(14),
    fontFamily: fonts.bold,
    color: colors.textSecondary,
  },
  modalScroll: {
    padding: SIZE(16),
    paddingBottom: SIZE(24),
    gap: SIZE(14),
  },
  errorBanner: {
    backgroundColor: colors.dangerLight,
    borderWidth: 1,
    borderColor: colors.danger,
    borderRadius: radius.md,
    padding: SIZE(12),
  },
  errorText: {
    fontSize: SIZE(12),
    fontFamily: fonts.medium,
    color: colors.danger,
  },
  // Form Cards
  formCard: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: SIZE(14),
  },
  formCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(8),
    marginBottom: SIZE(12),
  },
  stepNumBadge: {
    width: SIZE(22),
    height: SIZE(22),
    borderRadius: SIZE(11),
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumText: {
    fontSize: SIZE(11),
    fontFamily: fonts.bold,
    color: colors.primary,
  },
  formCardTitle: {
    fontSize: SIZE(14),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  inputLabel: {
    fontSize: SIZE(12),
    fontFamily: fonts.medium,
    color: colors.textSecondary,
    marginBottom: SIZE(6),
  },
  requiredAsterisk: {
    color: colors.danger,
  },
  phoneInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.inputBg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  phonePrefixBox: {
    backgroundColor: colors.inputBg,
    paddingHorizontal: SIZE(12),
    paddingVertical: SIZE(11),
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  phonePrefixText: {
    fontSize: SIZE(13),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  phoneInput: {
    flex: 1,
    paddingHorizontal: SIZE(12),
    paddingVertical: SIZE(10),
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
    color: colors.textPrimary,
  },
  inputSpinner: {
    marginRight: SIZE(12),
  },
  inputClearBtn: {
    paddingHorizontal: SIZE(12),
    paddingVertical: SIZE(8),
  },
  modalInput: {
    backgroundColor: colors.inputBg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: SIZE(12),
    paddingVertical: SIZE(10),
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
    color: colors.textPrimary,
  },
  matchedPatientCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.successLight,
    borderWidth: 1,
    borderColor: colors.success,
    borderRadius: radius.md,
    padding: SIZE(10),
    marginTop: SIZE(10),
    gap: SIZE(10),
  },
  matchedPatientAvatar: {
    width: SIZE(38),
    height: SIZE(38),
    borderRadius: SIZE(19),
    borderWidth: 1,
    borderColor: colors.success,
  },
  matchedHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SIZE(6),
  },
  matchedPatientName: {
    fontSize: SIZE(13),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  matchedTag: {
    backgroundColor: colors.white,
    paddingHorizontal: SIZE(6),
    paddingVertical: SIZE(2),
    borderRadius: radius.sm,
  },
  matchedTagText: {
    fontSize: SIZE(10),
    fontFamily: fonts.bold,
    color: colors.success,
  },
  matchedPatientMeta: {
    fontSize: SIZE(11),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(2),
  },
  genderRow: {
    flexDirection: 'row',
    gap: SIZE(8),
  },
  genderChip: {
    flex: 1,
    paddingVertical: SIZE(9),
    alignItems: 'center',
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.inputBg,
  },
  genderChipActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  genderChipText: {
    fontSize: SIZE(12),
    fontFamily: fonts.medium,
    color: colors.textSecondary,
  },
  genderChipTextActive: {
    color: colors.primary,
    fontFamily: fonts.bold,
  },
  // Doctor Selection in Modal
  doctorSingleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.inputBg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: SIZE(10),
    gap: SIZE(10),
  },
  doctorCardAvatar: {
    width: SIZE(40),
    height: SIZE(40),
    borderRadius: SIZE(20),
    borderWidth: 1,
    borderColor: colors.border,
  },
  doctorCardName: {
    fontSize: SIZE(14),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  doctorCardSpecialty: {
    fontSize: SIZE(12),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(2),
  },
  doctorScrollRow: {
    gap: SIZE(10),
    paddingVertical: SIZE(2),
  },
  doctorSelectCard: {
    backgroundColor: colors.inputBg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: SIZE(10),
    alignItems: 'center',
    width: SIZE(120),
  },
  doctorSelectCardActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  doctorSelectAvatar: {
    width: SIZE(44),
    height: SIZE(44),
    borderRadius: SIZE(22),
    marginBottom: SIZE(6),
    borderWidth: 1,
    borderColor: colors.border,
  },
  doctorSelectName: {
    fontSize: SIZE(12),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  doctorSelectNameActive: {
    color: colors.primary,
  },
  doctorSelectSpecialty: {
    fontSize: SIZE(10),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(2),
    textAlign: 'center',
  },
  doctorSelectSpecialtyActive: {
    color: colors.primary,
  },
  // Date Selection in Modal
  dateScrollRow: {
    gap: SIZE(8),
    paddingVertical: SIZE(2),
  },
  dateSelectCard: {
    backgroundColor: colors.inputBg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: SIZE(10),
    paddingHorizontal: SIZE(12),
    alignItems: 'center',
    minWidth: SIZE(70),
  },
  dateSelectCardActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  dateSelectWeekday: {
    fontSize: SIZE(11),
    fontFamily: fonts.medium,
    color: colors.textSecondary,
  },
  dateSelectWeekdayActive: {
    color: colors.primary,
    fontFamily: fonts.bold,
  },
  dateSelectDay: {
    fontSize: SIZE(12),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    marginTop: SIZE(4),
  },
  dateSelectDayActive: {
    color: colors.primary,
  },
  // Session Selection in Modal
  loadingSchedulesBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(8),
    padding: SIZE(14),
    backgroundColor: colors.inputBg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  loadingSchedulesText: {
    fontSize: SIZE(12),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
  },
  noSchedulesBox: {
    padding: SIZE(14),
    backgroundColor: colors.inputBg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  noSchedulesText: {
    fontSize: SIZE(12),
    fontFamily: fonts.regular,
    color: colors.textMuted,
    lineHeight: SIZE(18),
  },
  schedulesGrid: {
    gap: SIZE(8),
  },
  scheduleCard: {
    backgroundColor: colors.inputBg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: SIZE(12),
    gap: SIZE(6),
  },
  scheduleCardActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  scheduleCardDisabled: {
    opacity: 0.5,
  },
  scheduleCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  scheduleTimeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(6),
  },
  scheduleTimeText: {
    fontSize: SIZE(13),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  scheduleTimeTextActive: {
    color: colors.primary,
  },
  tokenPill: {
    paddingHorizontal: SIZE(8),
    paddingVertical: SIZE(3),
    borderRadius: radius.full,
  },
  tokenPillText: {
    fontSize: SIZE(10),
    fontFamily: fonts.bold,
  },
  tokenPillSuccess: {
    backgroundColor: colors.successLight,
  },
  tokenPillTextSuccess: {
    fontSize: SIZE(10),
    fontFamily: fonts.bold,
    color: colors.success,
  },
  tokenPillWarning: {
    backgroundColor: colors.warningLight,
  },
  tokenPillTextWarning: {
    fontSize: SIZE(10),
    fontFamily: fonts.bold,
    color: colors.warning,
  },
  tokenPillFull: {
    backgroundColor: colors.dangerLight,
  },
  tokenPillTextFull: {
    fontSize: SIZE(10),
    fontFamily: fonts.bold,
    color: colors.danger,
  },
  scheduleSubText: {
    fontSize: SIZE(11),
    fontFamily: fonts.regular,
    color: colors.textMuted,
  },
  // Bottom Sticky Bar
  modalStickyFooter: {
    backgroundColor: colors.white,
    paddingHorizontal: SIZE(16),
    paddingVertical: SIZE(12),
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  bookSubmitBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: SIZE(13),
    alignItems: 'center',
    justifyContent: 'center',
  },
  bookSubmitBtnDisabled: {
    opacity: 0.6,
  },
  bookSubmitBtnText: {
    color: colors.white,
    fontSize: SIZE(14),
    fontFamily: fonts.bold,
  },
  // Confirmation Screen Styles
  confirmationScroll: {
    padding: SIZE(16),
    paddingBottom: SIZE(40),
    gap: SIZE(14),
  },
  tokenHeroCard: {
    backgroundColor: colors.white,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: SIZE(24),
    paddingHorizontal: SIZE(16),
    alignItems: 'center',
    gap: SIZE(8),
  },
  tokenHeroLabel: {
    fontSize: SIZE(11),
    fontFamily: fonts.bold,
    color: colors.textMuted,
    letterSpacing: 1,
  },
  tokenHeroNumber: {
    fontSize: SIZE(48),
    fontFamily: fonts.bold,
    color: colors.primary,
    letterSpacing: -1,
  },
  tokenHeroBadge: {
    backgroundColor: colors.successLight,
    paddingHorizontal: SIZE(10),
    paddingVertical: SIZE(4),
    borderRadius: radius.full,
  },
  tokenHeroBadgeText: {
    fontSize: SIZE(11),
    fontFamily: fonts.bold,
    color: colors.success,
  },
  confirmSectionCard: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: SIZE(14),
    gap: SIZE(10),
  },
  confirmSectionTitle: {
    fontSize: SIZE(11),
    fontFamily: fonts.bold,
    color: colors.textMuted,
    letterSpacing: 0.5,
  },
  confirmProfileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(12),
  },
  confirmProfileAvatar: {
    width: SIZE(44),
    height: SIZE(44),
    borderRadius: SIZE(22),
    borderWidth: 1,
    borderColor: colors.border,
  },
  confirmProfileName: {
    fontSize: SIZE(15),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  confirmProfileMeta: {
    fontSize: SIZE(12),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(2),
  },
  confirmDetailsBox: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: SIZE(14),
    gap: SIZE(10),
  },
  confirmDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  confirmDetailLabel: {
    fontSize: SIZE(12),
    fontFamily: fonts.medium,
    color: colors.textSecondary,
  },
  confirmDetailValue: {
    fontSize: SIZE(13),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  confirmDetailDivider: {
    height: 1,
    backgroundColor: colors.border,
  },
  confirmActionsRow: {
    flexDirection: 'row',
    gap: SIZE(10),
    marginTop: SIZE(8),
  },
  bookAnotherBtn: {
    flex: 1,
    backgroundColor: colors.inputBg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: SIZE(13),
    alignItems: 'center',
    justifyContent: 'center',
  },
  bookAnotherBtnText: {
    fontSize: SIZE(13),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  confirmDoneBtn: {
    flex: 1,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: SIZE(13),
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmDoneBtnText: {
    fontSize: SIZE(13),
    fontFamily: fonts.bold,
    color: colors.white,
  },
});

export default AppointmentsScreen;
