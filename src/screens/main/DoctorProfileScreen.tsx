import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { SharedStackParamList } from '../../navigation/types';
import { useAppContext } from '../../context/AppContext';
import { useFeatures } from '../../context/FeaturesContext';
import {
  getDoctor,
  getDoctorStatusHistory,
  getLeaves,
  parseApiError,
  updateDoctorSchedule,
} from '../../services/api';
import type {
  AppointmentSchedule,
  DoctorDetail,
  DoctorStatusLog,
  Leave,
  Pagination,
} from '../../services/types';
import DoctorFormSheet from '../../components/doctors/DoctorFormSheet';
import WeeklyScheduleSheet from '../../components/doctors/WeeklyScheduleSheet';
import { Centered, ErrorBanner, uiStyles } from '../../components/ui';
import { colors, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import { MAX_COLUMN_WIDTH } from '../../themes/layout';
import {
  formatDateTime,
  formatMoney,
  formatTime12h,
  roleLabel,
} from '../../utils/format';
import {
  ClockBlueIcon,
  PatientsGreenIcon,
  PatientsRedIcon,
} from '../../assets/icons';

type Props = NativeStackScreenProps<SharedStackParamList, 'DoctorProfile'>;

const doctorProfileImg = require('../../assets/images/doctor-profile.png');

const DAY_ORDER = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const dayIndex = (d: string) => {
  const i = DAY_ORDER.indexOf(d.slice(0, 3).toLowerCase());
  return i < 0 ? 99 : i;
};

const LEAVE_PAGE = 20;

// Leave status colours (same as the web)
const LEAVE_STATUS: Record<string, { bg: string; text: string; dot: string }> =
  {
    Approved: { bg: '#ECFDF3', text: '#027A48', dot: '#12B76A' },
    Rejected: { bg: '#FEF3F2', text: '#B42318', dot: '#F04438' },
    Pending: { bg: '#FFFAEB', text: '#B54708', dot: '#F79009' },
    Cancelled: { bg: '#F2F4F7', text: '#344054', dot: '#667085' },
  };
/** "2026-12-10" → "Dec 10, 2026" (a calendar date, no timezone shift) */
const formatLeaveDate = (ymd: string) => {
  const [y, m, d] = (ymd ?? '').slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return ymd;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

const WEEK = [
  { key: 'mon', short: 'Mon', day: 'Monday' },
  { key: 'tue', short: 'Tue', day: 'Tuesday' },
  { key: 'wed', short: 'Wed', day: 'Wednesday' },
  { key: 'thu', short: 'Thu', day: 'Thursday' },
  { key: 'fri', short: 'Fri', day: 'Friday' },
  { key: 'sat', short: 'Sat', day: 'Saturday' },
  { key: 'sun', short: 'Sun', day: 'Sunday' },
];

const DoctorProfileScreen: React.FC<Props> = ({ route, navigation }) => {
  const { doctorId, doctorName } = route.params;
  const { activeContext, activeDoctor, setActiveDoctor } = useAppContext();
  const { isOn } = useFeatures();
  const clinicId = activeContext?.medicalCenter?.id;
  const isManager = activeContext?.role !== 'doctor';
  // A doctor can edit their own profile and weekly schedule (same as the web)
  const isSelf = !isManager && !!activeDoctor && activeDoctor.id === doctorId;
  const canEditProfile = isManager || isSelf;
  const schedulesOn = isOn('doctors.schedules');
  const disableOn = isOn('doctors.disable');
  const showLeave = isOn('leave');
  const [showEdit, setShowEdit] = useState(false);
  // Tabs, like the web's Doctor Profile
  type Tab = 'overview' | 'schedule' | 'leaves' | 'history';
  const [tab, setTab] = useState<Tab>('overview');
  const [showModify, setShowModify] = useState(false);
  const [history, setHistory] = useState<DoctorStatusLog[] | null>(null);
  const [historyError, setHistoryError] = useState('');

  const [doctor, setDoctor] = useState<DoctorDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [leaves, setLeaves] = useState<Leave[]>([]);
  const [leavePage, setLeavePage] = useState<Pagination | null>(null);
  const [leavesLoading, setLeavesLoading] = useState(false);
  const [leaveError, setLeaveError] = useState('');

  useLayoutEffect(() => {
    navigation.setOptions({
      title: doctorName
        ? `Dr. ${doctorName.replace(/^Dr\.?\s*/i, '')}`
        : 'Doctor',
    });
  }, [navigation, doctorName]);

  const loadDoctor = useCallback(async () => {
    setError('');
    try {
      const res = await getDoctor(doctorId);
      setDoctor(res.data);
    } catch (err) {
      const e = parseApiError(err);
      setError(e.message);
    }
  }, [doctorId]);

  // This doctor's leaves at this clinic, newest first, 20 a page (same as the web)
  const leavesReq = useRef(0);
  const loadLeaves = useCallback(
    async (page: number) => {
      if (!showLeave) return;
      const req = ++leavesReq.current;
      setLeavesLoading(true);
      setLeaveError('');
      try {
        const res = await getLeaves({ doctorId, page, limit: LEAVE_PAGE });
        if (req !== leavesReq.current) return;
        const got = res.data ?? [];
        setLeaves(prev =>
          page === 1
            ? got
            : [...prev, ...got.filter(l => !prev.some(x => x.id === l.id))],
        );
        setLeavePage(res.pagination ?? null);
      } catch (err) {
        if (req === leavesReq.current)
          setLeaveError(parseApiError(err).message);
      } finally {
        if (req === leavesReq.current) setLeavesLoading(false);
      }
    },
    [doctorId, showLeave],
  );

  // Fresh load each time the Leaves tab opens
  useEffect(() => {
    if (tab === 'leaves') loadLeaves(1);
  }, [tab, loadLeaves]);

  const clinicLink = doctor?.medicalCenters?.find(c => c.id === clinicId);
  // History is readable even with the switch off, once the backend knows about statuses
  const showHistory =
    isManager && (disableOn || clinicLink?.status !== undefined);

  const loadHistory = useCallback(async () => {
    setHistoryError('');
    try {
      const res = await getDoctorStatusHistory(doctorId);
      setHistory(res.data ?? []);
    } catch (err) {
      setHistory(null);
      setHistoryError(
        parseApiError(err, "Couldn't load status history.").message,
      );
    }
  }, [doctorId]);

  useEffect(() => {
    if (showHistory) loadHistory();
  }, [showHistory, loadHistory]);

  const reloadAll = useCallback(async () => {
    await Promise.all([loadDoctor(), loadLeaves(1)]);
  }, [loadDoctor, loadLeaves]);

  useEffect(() => {
    setLoading(true);
    reloadAll().finally(() => setLoading(false));
  }, [reloadAll]);

  const schedulesByDay = useMemo(() => {
    if (!doctor) return [];
    const centers = doctor.medicalCenters ?? [];
    const here = centers.filter(c => c.id === clinicId);
    const list: AppointmentSchedule[] = (here.length ? here : centers).flatMap(
      c => c.schedules ?? [],
    );
    const map = new Map<string, AppointmentSchedule[]>();
    list.forEach(s => {
      const k = s.dayOfWeek;
      map.set(k, [...(map.get(k) ?? []), s]);
    });
    return [...map.entries()]
      .sort((a, b) => dayIndex(a[0]) - dayIndex(b[0]))
      .map(([day, items]) => ({
        day,
        items: items.sort((a, b) => a.startTime.localeCompare(b.startTime)),
      }));
  }, [doctor, clinicId]);

  const weeklyRows = useMemo(
    () =>
      schedulesByDay.flatMap(d =>
        d.items.map(s => ({
          id: s.id,
          dayOfWeek: s.dayOfWeek,
          startTime: s.startTime,
          stopTime: s.stopTime,
          tokenLimit: s.tokenLimit,
        })),
      ),
    [schedulesByDay],
  );

  // Mon → Sun, days without a session shown as Off (as on the web)
  const weekSchedule = useMemo(
    () =>
      WEEK.map(d => ({
        ...d,
        sessions:
          schedulesByDay.find(x => x.day.slice(0, 3).toLowerCase() === d.key)
            ?.items ?? [],
      })),
    [schedulesByDay],
  );

  if (loading) return <Centered />;

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.content}
        scrollEventThrottle={200}
        onScroll={e => {
          if (
            tab !== 'leaves' ||
            leavesLoading ||
            leaveError ||
            !leavePage?.hasNextPage
          )
            return;
          const { layoutMeasurement, contentOffset, contentSize } =
            e.nativeEvent;
          if (
            layoutMeasurement.height + contentOffset.y >=
            contentSize.height - 200
          )
            loadLeaves(leavePage.currentPage + 1);
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await reloadAll();
              setRefreshing(false);
            }}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        <ErrorBanner message={error} />

        {doctor && (
          <>
            <View style={[uiStyles.card, styles.hero]}>
              <Image
                source={
                  doctor.profilePicture
                    ? { uri: doctor.profilePicture }
                    : doctorProfileImg
                }
                style={styles.avatar}
              />
              <View style={uiStyles.flex1}>
                <Text allowFontScaling={false} style={styles.name}>
                  {doctor.name.startsWith('Dr.')
                    ? doctor.name
                    : `Dr. ${doctor.name}`}
                </Text>
                <Text allowFontScaling={false} style={uiStyles.muted}>
                  {doctor.specialties?.map(s => s.name).join(', ') ||
                    'General Medicine'}
                </Text>
                {doctor.qualifications?.length ? (
                  <Text
                    allowFontScaling={false}
                    style={[uiStyles.muted, styles.line]}
                  >
                    {doctor.qualifications.map(q => q.name).join(', ')}
                  </Text>
                ) : null}
                {clinicLink?.status === 'inactive' && (
                  <Text allowFontScaling={false} style={styles.disabled}>
                    Disabled at this clinic
                  </Text>
                )}
              </View>
              {canEditProfile && (
                <TouchableOpacity
                  onPress={() => setShowEdit(true)}
                  style={styles.editBtn}
                >
                  <Text allowFontScaling={false} style={styles.link}>
                    Edit
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Tabs */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.tabs}
            >
              {(
                [
                  ['overview', 'Overview'],
                  ['schedule', 'Schedule'],
                  ...(showLeave ? [['leaves', 'Leaves']] : []),
                  ...(showHistory ? [['history', 'Status History']] : []),
                ] as Array<[Tab, string]>
              ).map(([key, label]) => (
                <TouchableOpacity
                  key={key}
                  style={[styles.tab, tab === key && styles.tabOn]}
                  onPress={() => setTab(key)}
                  activeOpacity={0.75}
                >
                  <Text
                    allowFontScaling={false}
                    style={[styles.tabText, tab === key && styles.tabTextOn]}
                  >
                    {label}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {tab === 'overview' && (
              <>
                <View style={styles.statsRow}>
                  {[
                    {
                      label: 'Experience',
                      value:
                        doctor.yearsOfExperience != null
                          ? `${doctor.yearsOfExperience} yrs`
                          : '—',
                      Icon: PatientsGreenIcon,
                    },
                    {
                      label: 'Consultation fee',
                      value:
                        doctor.consultationFee != null
                          ? formatMoney(doctor.consultationFee)
                          : '—',
                      Icon: PatientsRedIcon,
                    },
                    {
                      label: 'Avg time / patient',
                      value: doctor.estimateConsultationTime
                        ? `${doctor.estimateConsultationTime} min`
                        : '—',
                      Icon: ClockBlueIcon,
                    },
                  ].map(({ label, value, Icon }) => (
                    <View key={label} style={styles.statCard}>
                      <Icon width={SIZE(18)} height={SIZE(18)} />
                      <Text
                        allowFontScaling={false}
                        style={styles.statValue}
                        numberOfLines={1}
                      >
                        {value}
                      </Text>
                      <Text
                        allowFontScaling={false}
                        style={styles.statLabel}
                        numberOfLines={2}
                      >
                        {label}
                      </Text>
                    </View>
                  ))}
                </View>

                <View style={uiStyles.card}>
                  <Text
                    allowFontScaling={false}
                    style={[uiStyles.sectionTitle, styles.sectionGap]}
                  >
                    This Week's Schedule
                  </Text>
                  <View style={styles.weekList}>
                    {weekSchedule.map(d => (
                      <View
                        key={d.key}
                        style={[
                          styles.weekRow,
                          !d.sessions.length && styles.weekRowOff,
                        ]}
                      >
                        <Text allowFontScaling={false} style={styles.weekDay}>
                          {d.short}
                        </Text>
                        <View style={styles.weekSessions}>
                          {d.sessions.length === 0 ? (
                            <Text
                              allowFontScaling={false}
                              style={styles.weekOff}
                            >
                              Off
                            </Text>
                          ) : (
                            d.sessions.map(x => (
                              <Text
                                key={x.id}
                                allowFontScaling={false}
                                style={styles.weekTime}
                              >
                                {formatTime12h(x.startTime)} –{' '}
                                {formatTime12h(x.stopTime)}
                              </Text>
                            ))
                          )}
                        </View>
                      </View>
                    ))}
                  </View>
                </View>

                <View style={uiStyles.card}>
                  <Info
                    label="Medical system"
                    value={doctor.medicalSystem?.name}
                  />
                  <Info
                    label="Experience"
                    value={
                      doctor.yearsOfExperience != null
                        ? `${doctor.yearsOfExperience} yrs`
                        : undefined
                    }
                  />
                  <Info
                    label="Consultation fee"
                    value={
                      doctor.consultationFee != null
                        ? formatMoney(doctor.consultationFee)
                        : undefined
                    }
                  />
                  <Info
                    label="Avg. consultation"
                    value={
                      doctor.estimateConsultationTime
                        ? `${doctor.estimateConsultationTime} min`
                        : undefined
                    }
                  />
                  <Info label="Phone" value={doctor.phoneNumber} />
                  <Info label="Email" value={doctor.emailAddress} />
                  {doctor.about ? (
                    <Text
                      allowFontScaling={false}
                      style={[uiStyles.body, styles.about]}
                    >
                      {doctor.about}
                    </Text>
                  ) : null}
                </View>
              </>
            )}

            {tab === 'schedule' && (
              <>
                <View style={uiStyles.rowBetween}>
                  <Text allowFontScaling={false} style={uiStyles.sectionTitle}>
                    This Week's Schedule
                  </Text>
                  {((schedulesOn && isManager) || isSelf) && (
                    <TouchableOpacity
                      style={styles.modifyBtn}
                      onPress={() => setShowModify(true)}
                      activeOpacity={0.75}
                    >
                      <Text allowFontScaling={false} style={styles.modifyText}>
                        Modify Schedule
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
                {weekSchedule.map(d => (
                  <View key={d.key} style={styles.dayCard}>
                    <View style={uiStyles.rowBetween}>
                      <Text allowFontScaling={false} style={styles.dayName}>
                        {d.day}
                      </Text>
                      <View
                        style={[
                          styles.dayBadge,
                          !d.sessions.length && styles.dayBadgeOff,
                        ]}
                      >
                        <Text
                          allowFontScaling={false}
                          style={[
                            styles.dayBadgeText,
                            !d.sessions.length && styles.dayBadgeTextOff,
                          ]}
                        >
                          {d.sessions.length ? 'Working Day' : 'Off Day'}
                        </Text>
                      </View>
                    </View>
                    {d.sessions.map(x => (
                      <View key={x.id} style={styles.session}>
                        <Text
                          allowFontScaling={false}
                          style={styles.sessionTime}
                        >
                          {formatTime12h(x.startTime)} –{' '}
                          {formatTime12h(x.stopTime)}
                        </Text>
                        <Text
                          allowFontScaling={false}
                          style={styles.sessionMeta}
                        >
                          Max {x.tokenLimit} tokens
                        </Text>
                      </View>
                    ))}
                  </View>
                ))}
              </>
            )}

            {tab === 'history' && (
              <View style={uiStyles.card}>
                <Text
                  allowFontScaling={false}
                  style={[uiStyles.sectionTitle, styles.sectionGap]}
                >
                  Status history
                </Text>
                <ErrorBanner message={historyError} />
                {history === null && !historyError ? (
                  <ActivityIndicator color={colors.primary} />
                ) : history?.length === 0 ? (
                  <Text allowFontScaling={false} style={uiStyles.muted}>
                    Never disabled at this clinic.
                  </Text>
                ) : (
                  history?.map((h, i) => (
                    <View key={`${h.createdAt}-${i}`} style={styles.historyRow}>
                      <Text
                        allowFontScaling={false}
                        style={[
                          styles.historyAction,
                          h.action === 'disabled' && styles.historyDisabled,
                        ]}
                      >
                        {h.action === 'disabled' ? 'Disabled' : 'Enabled'}
                        <Text style={styles.slotMeta}>
                          {' '}
                          · {formatDateTime(h.createdAt)}
                        </Text>
                      </Text>
                      {h.performedBy && (
                        <Text allowFontScaling={false} style={uiStyles.muted}>
                          By {h.performedBy.name}
                          {roleLabel(h.performedBy.role)
                            ? ` (${roleLabel(h.performedBy.role)})`
                            : ''}
                        </Text>
                      )}
                      {h.reason ? (
                        <Text allowFontScaling={false} style={uiStyles.muted}>
                          Reason: {h.reason}
                        </Text>
                      ) : null}
                      {h.cancelledAppointmentCount > 0 && (
                        <Text allowFontScaling={false} style={uiStyles.muted}>
                          {h.cancelledAppointmentCount} appointment
                          {h.cancelledAppointmentCount === 1 ? '' : 's'}{' '}
                          cancelled
                        </Text>
                      )}
                    </View>
                  ))
                )}
              </View>
            )}

            {tab === 'leaves' && (
              <View style={uiStyles.card}>
                <Text
                  allowFontScaling={false}
                  style={[uiStyles.sectionTitle, styles.sectionGap]}
                >
                  Leave History
                </Text>
                {leaves.length === 0 ? (
                  <View style={styles.leavesEmpty}>
                    {leavesLoading ? (
                      <ActivityIndicator color={colors.primary} />
                    ) : leaveError ? (
                      <Text allowFontScaling={false} style={uiStyles.muted}>
                        Couldn't load leaves.{' '}
                        <Text style={styles.link} onPress={() => loadLeaves(1)}>
                          Try again
                        </Text>
                      </Text>
                    ) : (
                      <Text allowFontScaling={false} style={uiStyles.muted}>
                        No leaves yet.
                      </Text>
                    )}
                  </View>
                ) : (
                  leaves.map((l, i) => {
                    const tone =
                      LEAVE_STATUS[l.status] ?? LEAVE_STATUS.Cancelled;
                    return (
                      <View
                        key={l.id}
                        style={[styles.leaveRow, i > 0 && styles.leaveRowSep]}
                      >
                        <View style={uiStyles.flex1}>
                          <Text
                            allowFontScaling={false}
                            style={styles.leaveDates}
                          >
                            {l.startDate === l.endDate
                              ? formatLeaveDate(l.startDate)
                              : `${formatLeaveDate(
                                  l.startDate,
                                )} – ${formatLeaveDate(l.endDate)}`}
                          </Text>
                          <Text
                            allowFontScaling={false}
                            style={styles.leaveMeta}
                          >
                            {l.duration} · Applied{' '}
                            {formatLeaveDate(l.appliedDate)}
                          </Text>
                          <Text
                            allowFontScaling={false}
                            style={styles.leaveReason}
                            numberOfLines={3}
                          >
                            {l.reason || '—'}
                          </Text>
                          {l.status === 'Rejected' && !!l.rejectionReason && (
                            <Text
                              allowFontScaling={false}
                              style={styles.leaveRejected}
                            >
                              Rejected: {l.rejectionReason}
                            </Text>
                          )}
                        </View>
                        <View
                          style={[
                            styles.leaveBadge,
                            { backgroundColor: tone.bg },
                          ]}
                        >
                          <View
                            style={[
                              styles.leaveDot,
                              { backgroundColor: tone.dot },
                            ]}
                          />
                          <Text
                            allowFontScaling={false}
                            style={[
                              styles.leaveBadgeText,
                              { color: tone.text },
                            ]}
                          >
                            {l.status}
                          </Text>
                        </View>
                      </View>
                    );
                  })
                )}
                {/* Next page loads on its own near the bottom; error lets you retry */}
                {leaves.length > 0 && leavesLoading && (
                  <ActivityIndicator
                    color={colors.primary}
                    style={styles.footer}
                  />
                )}
                {leaves.length > 0 && !leavesLoading && !!leaveError && (
                  <Text
                    allowFontScaling={false}
                    style={[uiStyles.muted, styles.center, styles.footer]}
                  >
                    Couldn't load more leaves.{' '}
                    <Text
                      style={styles.link}
                      onPress={() =>
                        loadLeaves((leavePage?.currentPage ?? 1) + 1)
                      }
                    >
                      Try again
                    </Text>
                  </Text>
                )}
              </View>
            )}
          </>
        )}
      </ScrollView>
      <DoctorFormSheet
        visible={showEdit}
        doctor={doctor}
        onClose={() => setShowEdit(false)}
        selfEdit={isSelf}
        onUpdated={updated => {
          setDoctor(updated);
          loadDoctor();
          // Keep the signed-in doctor's name and picture in step elsewhere
          if (isSelf && activeDoctor && setActiveDoctor)
            setActiveDoctor({
              ...activeDoctor,
              name: updated.name,
              profilePicture: updated.profilePicture,
            });
        }}
      />
      <WeeklyScheduleSheet
        visible={showModify}
        schedules={weeklyRows}
        subtitle={doctor?.name}
        onClose={() => setShowModify(false)}
        onSave={async body => {
          await updateDoctorSchedule(doctorId, body);
          setShowModify(false);
          await loadDoctor();
          Alert.alert('Saved', 'Weekly schedule updated.');
        }}
      />
    </View>
  );
};

const Info: React.FC<{ label: string; value?: string | null }> = ({
  label,
  value,
}) =>
  value ? (
    <View style={styles.infoRow}>
      <Text allowFontScaling={false} style={styles.infoLabel}>
        {label}
      </Text>
      <Text allowFontScaling={false} style={styles.infoValue} numberOfLines={2}>
        {value}
      </Text>
    </View>
  ) : null;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.pageBg },
  content: {
    width: '100%',
    maxWidth: MAX_COLUMN_WIDTH,
    alignSelf: 'center',
    padding: SIZE(16),
    gap: SIZE(12),
    paddingBottom: SIZE(40),
  },
  hero: { flexDirection: 'row', alignItems: 'center', gap: SIZE(14) },
  avatar: {
    width: SIZE(64),
    height: SIZE(64),
    borderRadius: SIZE(32),
    backgroundColor: '#EEF2F6',
  },
  name: {
    fontSize: SIZE(18),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  line: { marginTop: SIZE(2) },
  about: { marginTop: SIZE(10), fontFamily: fonts.regular },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: SIZE(4),
    gap: SIZE(12),
  },
  infoLabel: {
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
  },
  infoValue: {
    flex: 1,
    textAlign: 'right',
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  sectionGap: { marginBottom: SIZE(10) },
  day: {
    width: SIZE(96),
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  slot: {
    fontSize: SIZE(13),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
    paddingVertical: SIZE(1),
  },
  slotMeta: {
    fontFamily: fonts.regular,
    color: colors.textMuted,
    fontSize: SIZE(12),
  },
  editBtn: { alignSelf: 'flex-start', paddingVertical: SIZE(4) },
  disabled: {
    marginTop: SIZE(4),
    fontSize: SIZE(12),
    fontFamily: fonts.semiBold,
    color: colors.danger,
  },
  historyRow: {
    paddingVertical: SIZE(8),
    borderTopWidth: 1,
    borderTopColor: '#F2F4F7',
    gap: SIZE(2),
  },
  historyAction: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: '#027A48',
  },
  historyDisabled: { color: colors.danger },
  link: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.primary,
  },
  center: { textAlign: 'center' },
  footer: { marginVertical: SIZE(12) },
  leavesEmpty: { paddingVertical: SIZE(16), alignItems: 'center' },
  leaveRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SIZE(10),
    paddingVertical: SIZE(10),
  },
  leaveRowSep: { borderTopWidth: 1, borderTopColor: '#F2F4F7' },
  leaveDates: {
    fontSize: SIZE(14),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  leaveMeta: {
    fontSize: SIZE(12),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(2),
  },
  leaveReason: {
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
    color: colors.textPrimary,
    marginTop: SIZE(4),
  },
  leaveRejected: {
    fontSize: SIZE(12),
    fontFamily: fonts.medium,
    color: '#B42318',
    marginTop: SIZE(2),
  },
  leaveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(5),
    paddingHorizontal: SIZE(8),
    paddingVertical: SIZE(3),
    borderRadius: 999,
  },
  leaveDot: { width: SIZE(6), height: SIZE(6), borderRadius: SIZE(3) },
  leaveBadgeText: { fontSize: SIZE(11), fontFamily: fonts.semiBold },
  tabs: {
    flexDirection: 'row',
    gap: SIZE(4),
    padding: SIZE(4),
    backgroundColor: '#EAECF0',
    borderRadius: SIZE(12),
  },
  tab: {
    paddingVertical: SIZE(7),
    paddingHorizontal: SIZE(14),
    borderRadius: SIZE(9),
  },
  tabOn: { backgroundColor: colors.white },
  tabText: {
    fontSize: SIZE(13),
    fontFamily: fonts.medium,
    color: colors.textSecondary,
  },
  tabTextOn: { color: colors.textPrimary, fontFamily: fonts.semiBold },
  statsRow: { flexDirection: 'row', gap: SIZE(8) },
  statCard: {
    flex: 1,
    backgroundColor: colors.white,
    borderRadius: SIZE(12),
    borderWidth: 1,
    borderColor: '#EAECF0',
    padding: SIZE(12),
  },
  statValue: {
    fontSize: SIZE(17),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    marginTop: SIZE(8),
  },
  statLabel: {
    fontSize: SIZE(11),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(2),
  },
  weekList: { gap: SIZE(6) },
  weekRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SIZE(10),
    paddingHorizontal: SIZE(12),
    borderRadius: SIZE(10),
    backgroundColor: '#EFF6FF',
  },
  weekRowOff: { backgroundColor: '#F9FAFB' },
  weekDay: {
    width: SIZE(48),
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  weekSessions: { flex: 1, alignItems: 'flex-end', gap: SIZE(2) },
  weekTime: {
    fontSize: SIZE(13),
    fontFamily: fonts.medium,
    color: colors.primary,
  },
  weekOff: {
    fontSize: SIZE(12),
    fontFamily: fonts.regular,
    color: colors.textMuted,
  },
  modifyBtn: {
    paddingVertical: SIZE(6),
    paddingHorizontal: SIZE(12),
    borderRadius: SIZE(8),
    borderWidth: 1,
    borderColor: colors.primary,
  },
  modifyText: {
    fontSize: SIZE(12),
    fontFamily: fonts.semiBold,
    color: colors.primary,
  },
  dayCard: {
    backgroundColor: colors.white,
    borderRadius: SIZE(12),
    borderWidth: 1,
    borderColor: '#EAECF0',
    padding: SIZE(12),
    gap: SIZE(8),
  },
  dayName: {
    fontSize: SIZE(14),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  dayBadge: {
    paddingHorizontal: SIZE(8),
    paddingVertical: SIZE(3),
    borderRadius: 999,
    backgroundColor: '#ECFDF3',
  },
  dayBadgeOff: { backgroundColor: '#F2F4F7' },
  dayBadgeText: {
    fontSize: SIZE(11),
    fontFamily: fonts.semiBold,
    color: '#027A48',
  },
  dayBadgeTextOff: { color: '#667085' },
  session: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    borderRadius: SIZE(8),
    paddingVertical: SIZE(8),
    paddingHorizontal: SIZE(10),
  },
  sessionTime: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.primary,
  },
  sessionMeta: {
    fontSize: SIZE(12),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
  },
});

export default DoctorProfileScreen;
