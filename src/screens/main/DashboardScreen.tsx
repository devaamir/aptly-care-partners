import React, { useCallback, useEffect, useRef, useState } from 'react';
import Svg, {
  Defs,
  LinearGradient as SvgLinearGradient,
  Stop,
  Rect,
} from 'react-native-svg';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Image,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NavigationProp } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppContext } from '../../context/AppContext';
import { useFeatures } from '../../context/FeaturesContext';
import { getDashboard } from '../../services/api';
import { parseApiError } from '../../services/errors';
import type { DashboardData, SessionStatus } from '../../services/types';
import RevenueCard, { pct } from '../../components/charts/RevenueCard';
import { BarChart } from '../../components/charts/Charts';
import { drName, formatMoney } from '../../utils/format';
import {
  NotificationIcon,
  ClockBlueIcon,
  GrowIcon,
  UpArrowGreenIcon,
  DownArrowRedIcon,
  RightArrowIcon,
  AppointmentBlueIcon,
  PatientsBlueIcon,
  DoctorsIcon,
  AvatarIcon,
  CalendarIcon,
} from '../../assets/icons';
import { colors, typography, spacing, radius, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import { useLayout, MAX_CONTENT_WIDTH } from '../../themes/layout';

const doctorProfileImg = require('../../assets/images/doctor-profile.png');
const logoImg = require('../../assets/images/logo.png');
const patientImg = require('../../assets/images/user-profile.png');

type DashboardNavProp = NavigationProp<any>;

const formatNum = (n: number) => {
  if (!n && n !== 0) return '0';
  return n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : `${n}`;
};

const to12h = (t?: string) => {
  if (!t) return '—';
  const [h, m] = t.slice(0, 5).split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${ampm}`;
};

type DoctorStatusVariant =
  | 'leave'
  | 'live'
  | 'notStarted'
  | 'booking'
  | 'ended';

type TodaySchedule = {
  startTime: string;
  stopTime: string;
  isLive?: boolean;
  sessionStatus?: SessionStatus | null;
};

const toMin = (t: string) => {
  const [h, m] = t.slice(0, 5).split(':').map(Number);
  return h * 60 + m;
};
const nowMin = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};

// Same as the web: a doctor can have several sessions today; show the one that
// matters now — the live one, else the next unfinished one, else the last one.
const pickSchedule = <T extends TodaySchedule>(schedules: T[]) => {
  if (!schedules.length) return undefined;
  const sorted = [...schedules].sort(
    (a, b) => toMin(a.startTime) - toMin(b.startTime),
  );
  const cur = nowMin();
  return (
    sorted.find(sc => sc.sessionStatus === 'live' || sc.isLive) ??
    sorted.find(
      sc => sc.sessionStatus !== 'ended' && toMin(sc.stopTime) >= cur,
    ) ??
    sorted[sorted.length - 1]
  );
};

// Same rules and words as the web's "Today's Active Doctors"
const getDoctorStatus = (
  isOnLeave: boolean | undefined,
  schedule?: TodaySchedule,
): { label: string; variant: DoctorStatusVariant } | null => {
  if (isOnLeave) return { label: 'On leave', variant: 'leave' };
  if (schedule?.sessionStatus === 'live')
    return { label: 'Live', variant: 'live' };
  if (schedule?.sessionStatus === 'ended')
    return { label: 'Session ended', variant: 'ended' };
  if (schedule?.sessionStatus !== 'not_started' && schedule?.isLive)
    return { label: 'Live', variant: 'live' };
  if (!schedule?.startTime)
    return schedule?.sessionStatus === 'not_started'
      ? { label: 'Not started', variant: 'notStarted' }
      : null;
  // Past the start time without the session being started = late
  if (nowMin() >= toMin(schedule.startTime))
    return { label: 'Not started', variant: 'notStarted' };
  return { label: 'Booking open', variant: 'booking' };
};

const STATUS_PILL_STYLES: Record<
  DoctorStatusVariant,
  { bg: string; text: string }
> = {
  live: { bg: '#ECFDF3', text: '#00A63E' },
  booking: { bg: '#DBEAFE', text: '#3B82F6' },
  notStarted: { bg: '#FFFAEB', text: '#B54708' },
  ended: { bg: '#F2F4F7', text: '#344054' },
  leave: { bg: '#FEF3F2', text: '#B42318' },
};

const DashboardScreen: React.FC = () => {
  const navigation = useNavigation<DashboardNavProp>();
  const { activeContext, activeDoctor } = useAppContext();
  // Tablets: side-by-side cards, a 4-across stat row, 2-column doctor list
  const { isWide, isXWide, width: winW, height: winH } = useLayout();
  // Doctors on Duty: a list on phones, cards (2 or 3 per row) on tablets
  const doctorCols = isXWide ? 3 : isWide ? 2 : 1;
  const doctorCardBasis = {
    flexBasis: doctorCols === 3 ? '30%' : '45%',
  } as const;
  const { isOn } = useFeatures();
  // Only link to tabs that are switched on.
  const goTo = (tab: 'Queue' | 'Doctors' | 'Appointments') => {
    const key =
      tab === 'Queue'
        ? 'queue'
        : tab === 'Doctors'
        ? 'doctors'
        : 'appointments';
    if (isOn(key)) navigation.navigate(tab);
  };
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const isDoctor = activeContext?.role === 'doctor';
  const [revenueLoading, setRevenueLoading] = useState(false);
  // Hidden when the clinic has payments off; the backend leaves it out for other roles
  const revenue = isOn('payments') ? data?.revenue : undefined;
  const analyticsOn = isOn('analytics') && !!revenue;

  // Picking another month only swaps revenue.selectedMonth
  const pickRevenueMonth = (month: string) => {
    const id = activeContext?.medicalCenter.id;
    if (!id) return;
    setRevenueLoading(true);
    getDashboard(id, month)
      .then(res => {
        const next = res.data?.revenue;
        if (next)
          setData(cur =>
            cur
              ? {
                  ...cur,
                  revenue: {
                    ...(cur.revenue ?? next),
                    selectedMonth: next.selectedMonth,
                  },
                }
              : cur,
          );
      })
      .catch(() => {})
      .finally(() => setRevenueLoading(false));
  };

  const dataRef = useRef(data);
  dataRef.current = data;

  const fetchDashboard = async (isRefresh = false, quiet = false) => {
    if (!activeContext?.medicalCenter.id) return;
    // quiet: refresh in the background, no spinner
    if (!quiet) {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
    }
    setError('');
    try {
      const res = await getDashboard(activeContext.medicalCenter.id);
      if (res.success) setData(res.data);
    } catch (err) {
      // A background refresh that fails keeps what's already on screen
      // (e.g. the dev server restarting, or a brief network drop)
      if (quiet && dataRef.current) return;
      const e = parseApiError(err);
      if (__DEV__) console.warn('[dashboard] load failed', e);
      setError(
        e.message
          ? `Couldn't load the dashboard: ${e.message}`
          : "Couldn't load the dashboard. Pull down to try again.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, [activeContext?.medicalCenter.id]);

  // Coming back to the tab: refresh quietly so "Waiting now" and the numbers stay current
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      fetchDashboard(true, true);
    }, [activeContext?.medicalCenter.id]), // eslint-disable-line react-hooks/exhaustive-deps
  );

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const clinicName = activeContext?.medicalCenter.name ?? 'Clinic';
  const doctorName = activeDoctor?.name;
  const avatarUri = isDoctor
    ? activeDoctor?.profilePicture ||
      activeContext?.medicalCenter.profilePicture
    : activeContext?.medicalCenter.profilePicture;

  const metricCardSize = isWide
    ? styles.metricCardQuarter
    : styles.metricCardHalf;

  // ─── Waiting now (same as web): the server sends only tokens still waiting, first 10 ───
  // Shown at the bottom, under Doctors on Duty.
  const waitingSection = data ? (
    <View style={styles.cardSection}>
      <View style={styles.sectionHeaderRow}>
        <View style={styles.titleWithBadge}>
          <Text allowFontScaling={false} style={styles.sectionTitle}>
            Waiting now
          </Text>
          {data.todayAppointments.length > 0 && (
            <View style={styles.countBadge}>
              <Text allowFontScaling={false} style={styles.countBadgeText}>
                {data.todayAppointments.length}
              </Text>
            </View>
          )}
        </View>
        <TouchableOpacity onPress={() => goTo('Queue')}>
          <Text allowFontScaling={false} style={styles.viewAllText}>
            Open queue
          </Text>
        </TouchableOpacity>
      </View>

      {data.todayAppointments.length === 0 ? (
        <Text allowFontScaling={false} style={styles.waitingEmpty}>
          No patients waiting right now.
        </Text>
      ) : (
        // Tablets: each waiting patient is a card, laid out like Doctors on Duty
        <View style={isWide && styles.doctorGrid}>
          {data.todayAppointments.slice(0, 5).map((appt, idx) => (
            <TouchableOpacity
              key={appt.id}
              style={
                isWide
                  ? [styles.apptCard, doctorCardBasis]
                  : [
                      styles.apptRow,
                      idx === Math.min(data.todayAppointments.length, 5) - 1 &&
                        styles.apptRowLast,
                    ]
              }
              activeOpacity={0.7}
              onPress={() => goTo('Queue')}
            >
              <Image source={patientImg} style={styles.apptAvatar} />
              <View style={styles.apptDetailsCol}>
                <Text
                  allowFontScaling={false}
                  style={styles.apptPatientName}
                  numberOfLines={1}
                >
                  {appt.patient.name}
                </Text>
                <Text
                  allowFontScaling={false}
                  style={styles.apptDoctorName}
                  numberOfLines={1}
                >
                  {drName(appt.doctor.name)}
                </Text>
              </View>
              <RightArrowIcon
                width={SIZE(12)}
                height={SIZE(12)}
                stroke={colors.textMuted}
                color={colors.textMuted}
              />
            </TouchableOpacity>
          ))}
          {isWide &&
            Array.from({
              length:
                (doctorCols -
                  (Math.min(data.todayAppointments.length, 5) % doctorCols)) %
                doctorCols,
            }).map((_, i) => (
              <View
                key={`filler-${i}`}
                style={[styles.doctorCardFiller, doctorCardBasis]}
              />
            ))}
        </View>
      )}
    </View>
  ) : null;

  const confirmedToday = data?.todayAppointmentCounts.confirmedCount ?? 0;
  const cancelledToday = data?.todayAppointmentCounts.cancelledCount ?? 0;
  const totalToday = confirmedToday + cancelledToday;

  return (
    <View style={styles.screenRoot}>
      {/* ─── Full-screen SVG gradient background ─── */}
      {/* Sized from the window so it redraws when an iPad rotates */}
      <Svg width={winW} height={winH} style={StyleSheet.absoluteFill}>
        <Defs>
          <SvgLinearGradient id="screenGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
            <Stop offset="100%" stopColor="#F5F5F6" stopOpacity="1" />
          </SvgLinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#screenGrad)" />
      </Svg>

      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        {/* ─── Top Header ─── */}
        <View style={[styles.header, isWide && styles.wideFrame]}>
          {/* Logo */}
          <View style={styles.logoWrap}>
            <Image
              source={logoImg}
              style={styles.logoImg}
              resizeMode="contain"
            />
          </View>

          {/* Right actions */}
          <View style={styles.headerActions}>
            {/* Notification bell */}
            <TouchableOpacity
              style={styles.iconCircle}
              activeOpacity={0.7}
              onPress={() => navigation.navigate('Notifications')}
              accessibilityRole="button"
              accessibilityLabel="Notifications"
            >
              <NotificationIcon
                width={SIZE(25)}
                height={SIZE(25)}
                color={colors.textPrimary}
              />
              {/* Unread dot: show once a notifications API exists */}
            </TouchableOpacity>

            {/* Profile avatar */}
            <TouchableOpacity
              style={styles.iconCircle}
              activeOpacity={0.8}
              onPress={() => navigation.navigate('Settings')}
              accessibilityRole="button"
              accessibilityLabel="Profile"
            >
              {avatarUri ? (
                <Image source={{ uri: avatarUri }} style={styles.avatarImage} />
              ) : (
                <AvatarIcon
                  width={SIZE(18)}
                  height={SIZE(18)}
                  color={colors.textMuted}
                />
              )}
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, isWide && styles.contentWide]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchDashboard(true)}
              tintColor={colors.primary}
            />
          }
        >
          {error ? (
            <View style={styles.errorBox}>
              <Text allowFontScaling={false} style={styles.errorText}>
                {error}
              </Text>
            </View>
          ) : null}

          {/* ─── Today's Operations Hero Card (phones; tablets use a stat card, like the web) ─── */}
          {!isWide && (
            <View style={styles.heroCard}>
              {/* SVG gradient background */}
              <Svg style={StyleSheet.absoluteFill}>
                <Defs>
                  <SvgLinearGradient
                    id="heroGrad"
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="100%"
                  >
                    <Stop offset="0%" stopColor="#C8DFF8" stopOpacity="1" />
                    <Stop offset="50%" stopColor="#E4F0FC" stopOpacity="1" />
                    <Stop offset="100%" stopColor="#D0E8FA" stopOpacity="1" />
                  </SvgLinearGradient>
                </Defs>
                <Rect
                  x="0"
                  y="0"
                  width="100%"
                  height="100%"
                  fill="url(#heroGrad)"
                  rx={SIZE(18)}
                />
              </Svg>

              <View style={styles.heroTopRow}>
                <View style={styles.heroLiveBadge}>
                  <View style={styles.pulsingDot} />
                  <Text allowFontScaling={false} style={styles.heroLiveText}>
                    TODAY'S OPERATIONS
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => goTo('Queue')}
                  activeOpacity={0.7}
                  style={styles.heroActionBtn}
                >
                  <Text allowFontScaling={false} style={styles.heroActionText}>
                    Live Queue
                  </Text>
                  <RightArrowIcon
                    width={SIZE(10)}
                    height={SIZE(10)}
                    stroke={colors.white}
                    color={colors.white}
                  />
                </TouchableOpacity>
              </View>

              <View style={styles.heroStatsRow}>
                <View style={styles.heroStatItem}>
                  <Text allowFontScaling={false} style={styles.heroStatValue}>
                    {confirmedToday}
                  </Text>
                  <Text allowFontScaling={false} style={styles.heroStatLabel}>
                    Confirmed
                  </Text>
                </View>
                <View style={styles.heroDivider} />
                <View style={styles.heroStatItem}>
                  <Text allowFontScaling={false} style={styles.heroStatValue}>
                    {totalToday}
                  </Text>
                  <Text allowFontScaling={false} style={styles.heroStatLabel}>
                    Total Booked
                  </Text>
                </View>
                <View style={styles.heroDivider} />
                <View style={styles.heroStatItem}>
                  <Text
                    allowFontScaling={false}
                    style={[styles.heroStatValue, styles.heroStatCancelled]}
                  >
                    {cancelledToday}
                  </Text>
                  <Text allowFontScaling={false} style={styles.heroStatLabel}>
                    Cancelled
                  </Text>
                </View>
              </View>
            </View>
          )}

          {/* ─── Overview & Performance ─── */}
          {data && (
            <View style={styles.metricsSection}>
              <View style={styles.sectionHeaderRow}>
                <Text allowFontScaling={false} style={styles.sectionTitle}>
                  Overview & Performance
                </Text>
                <Text allowFontScaling={false} style={styles.sectionSubtext}>
                  Current Month
                </Text>
              </View>

              <View style={styles.metricsGrid}>
                {/* Today's Appointments (tablets, same as the web) */}
                {isWide && (
                  <TouchableOpacity
                    style={[styles.metricCard, metricCardSize]}
                    activeOpacity={0.7}
                    onPress={() => goTo('Queue')}
                  >
                    <View style={styles.metricCardHeader}>
                      <Text
                        allowFontScaling={false}
                        style={styles.metricCardLabel}
                      >
                        Today's Appointments
                      </Text>
                      <View
                        style={[
                          styles.metricIconWrap,
                          { backgroundColor: '#E8F1FF' },
                        ]}
                      >
                        <ClockBlueIcon
                          width={SIZE(14)}
                          height={SIZE(14)}
                          stroke={colors.primary}
                          color={colors.primary}
                        />
                      </View>
                    </View>
                    <Text
                      allowFontScaling={false}
                      style={styles.metricCardValue}
                    >
                      {totalToday}
                    </Text>
                    <View style={styles.metricTrendRow}>
                      <Text allowFontScaling={false} style={styles.metricNote}>
                        {confirmedToday} confirmed,{' '}
                        <Text
                          style={cancelledToday > 0 && styles.metricNoteDanger}
                        >
                          {cancelledToday} cancelled
                        </Text>
                      </Text>
                    </View>
                  </TouchableOpacity>
                )}

                {/* Monthly Visits */}
                <View style={[styles.metricCard, metricCardSize]}>
                  <View style={styles.metricCardHeader}>
                    <Text
                      allowFontScaling={false}
                      style={styles.metricCardLabel}
                    >
                      Monthly Visits
                    </Text>
                    <View
                      style={[
                        styles.metricIconWrap,
                        { backgroundColor: '#E8F1FF' },
                      ]}
                    >
                      <CalendarIcon
                        width={SIZE(14)}
                        height={SIZE(14)}
                        stroke={colors.primary}
                        color={colors.primary}
                      />
                    </View>
                  </View>
                  <Text allowFontScaling={false} style={styles.metricCardValue}>
                    {formatNum(data.monthlyAppointments.currentCount)}
                  </Text>
                  <View style={styles.metricTrendRow}>
                    <View
                      style={[
                        styles.trendBadge,
                        data.monthlyAppointments.growthPercentage >= 0
                          ? styles.trendNegative
                          : styles.trendNegative,
                      ]}
                    >
                      {data.monthlyAppointments.growthPercentage >= 0 ? (
                        <DownArrowRedIcon
                          width={SIZE(8)}
                          height={SIZE(8)}
                          style={{ marginRight: SIZE(2) }}
                        />
                      ) : (
                        <DownArrowRedIcon
                          width={SIZE(8)}
                          height={SIZE(8)}
                          style={{ marginRight: SIZE(2) }}
                        />
                      )}
                      <Text
                        allowFontScaling={false}
                        style={[styles.trendText, styles.trendTextNegative]}
                      >
                        {Math.abs(
                          data.monthlyAppointments.growthPercentage,
                        ).toFixed(0)}
                        %
                      </Text>
                    </View>
                    <Text allowFontScaling={false} style={styles.metricSub}>
                      {' '}
                      vs last mo
                    </Text>
                  </View>
                </View>

                {/* Total Patients */}
                <View style={[styles.metricCard, metricCardSize]}>
                  <View style={styles.metricCardHeader}>
                    <Text
                      allowFontScaling={false}
                      style={styles.metricCardLabel}
                    >
                      Total Patients
                    </Text>
                    <View
                      style={[
                        styles.metricIconWrap,
                        { backgroundColor: '#FFF3E0' },
                      ]}
                    >
                      <PatientsBlueIcon
                        width={SIZE(14)}
                        height={SIZE(14)}
                        stroke="#F59E0B"
                        color="#F59E0B"
                      />
                    </View>
                  </View>
                  <Text allowFontScaling={false} style={styles.metricCardValue}>
                    {formatNum(data.patients.currentCount)}
                  </Text>
                  <View style={styles.metricTrendRow}>
                    <View
                      style={[
                        styles.trendBadge,
                        data.patients.growthPercentage >= 0
                          ? styles.trendPositive
                          : styles.trendNegative,
                      ]}
                    >
                      {data.patients.growthPercentage >= 0 ? (
                        <UpArrowGreenIcon
                          width={SIZE(8)}
                          height={SIZE(8)}
                          style={{ marginRight: SIZE(2) }}
                        />
                      ) : (
                        <DownArrowRedIcon
                          width={SIZE(8)}
                          height={SIZE(8)}
                          style={{ marginRight: SIZE(2) }}
                        />
                      )}
                      <Text
                        allowFontScaling={false}
                        style={[
                          styles.trendText,
                          data.patients.growthPercentage >= 0
                            ? styles.trendTextPositive
                            : styles.trendTextNegative,
                        ]}
                      >
                        {Math.abs(data.patients.growthPercentage).toFixed(0)}%
                      </Text>
                    </View>
                    <Text allowFontScaling={false} style={styles.metricSub}>
                      {' '}
                      growth
                    </Text>
                  </View>
                </View>

                {/* Doctors on Duty (phones; tablets list them further down) */}
                {!isWide && (
                  <View style={[styles.metricCard, metricCardSize]}>
                    <View style={styles.metricCardHeader}>
                      <Text
                        allowFontScaling={false}
                        style={styles.metricCardLabel}
                      >
                        Doctors on Duty
                      </Text>
                      <View
                        style={[
                          styles.metricIconWrap,
                          { backgroundColor: '#F0EEFF' },
                        ]}
                      >
                        <DoctorsIcon
                          width={SIZE(14)}
                          height={SIZE(14)}
                          stroke="#7C3AED"
                          color="#7C3AED"
                        />
                      </View>
                    </View>
                    <Text
                      allowFontScaling={false}
                      style={styles.metricCardValue}
                    >
                      {data.todayDoctors.length}
                    </Text>
                    <View style={styles.metricTrendRow}>
                      <Text allowFontScaling={false} style={styles.metricNote}>
                        active today
                      </Text>
                    </View>
                  </View>
                )}

                {/* Estimated Revenue */}
                <View style={[styles.metricCard, metricCardSize]}>
                  <View style={styles.metricCardHeader}>
                    <Text
                      allowFontScaling={false}
                      style={styles.metricCardLabel}
                    >
                      Estimated Revenue
                    </Text>
                    <View
                      style={[
                        styles.metricIconWrap,
                        { backgroundColor: '#E6F9F0' },
                      ]}
                    >
                      <GrowIcon width={SIZE(14)} height={SIZE(14)} />
                    </View>
                  </View>
                  <Text allowFontScaling={false} style={styles.metricCardValue}>
                    {revenue ? formatMoney(revenue.thisMonth.net) : '—'}
                  </Text>
                  <View style={styles.metricTrendRow}>
                    <Text allowFontScaling={false} style={styles.metricNote}>
                      {revenue
                        ? `${
                            revenue.thisMonth.growthPercentage != null
                              ? `${pct(revenue.thisMonth.growthPercentage)} `
                              : ''
                          }${revenue.thisMonth.compareLabel}`
                        : 'this month'}
                    </Text>
                  </View>
                </View>
              </View>
            </View>
          )}

          <View style={isXWide && styles.wideRow}>
            {/* ─── Total revenue (payment roles) ─── */}
            {revenue && (
              <View style={[styles.chartSection, isXWide && styles.wideCol]}>
                <RevenueCard
                  revenue={revenue}
                  loading={revenueLoading}
                  onPickMonth={pickRevenueMonth}
                  onOpenAnalytics={
                    analyticsOn
                      ? () => navigation.navigate('Analytics')
                      : undefined
                  }
                />
              </View>
            )}

            {/* ─── Appointment overview (12 months) ─── */}
            {data && data.yearlyAppointments?.length > 0 && (
              <View
                style={[
                  styles.cardSection,
                  styles.chartGap,
                  isXWide && styles.wideCol,
                ]}
              >
                <View style={styles.sectionHeaderRow}>
                  <Text allowFontScaling={false} style={styles.sectionTitle}>
                    Appointment overview
                  </Text>
                  <View style={styles.legendRow}>
                    <View
                      style={[styles.legendBox, { backgroundColor: '#3B82F6' }]}
                    />
                    <Text
                      allowFontScaling={false}
                      style={styles.sectionSubtext}
                    >
                      Active
                    </Text>
                    <View
                      style={[styles.legendBox, { backgroundColor: '#C1DAFF' }]}
                    />
                    <Text
                      allowFontScaling={false}
                      style={styles.sectionSubtext}
                    >
                      Cancelled
                    </Text>
                  </View>
                </View>
                <BarChart
                  groups={data.yearlyAppointments.map(a => [
                    a.confirmedCount,
                    a.cancelledCount,
                  ])}
                  labels={data.yearlyAppointments.map(a =>
                    String(a.month).slice(0, 3),
                  )}
                  seriesColors={['#3B82F6', '#C1DAFF']}
                />
              </View>
            )}
          </View>

          {/* ─── Doctors on Duty Today ─── */}
          {data && (
            <View style={styles.cardSection}>
              <View style={styles.sectionHeaderRow}>
                <View style={styles.titleWithBadge}>
                  <Text allowFontScaling={false} style={styles.sectionTitle}>
                    Doctors on Duty
                  </Text>
                  <View style={styles.countBadge}>
                    <Text
                      allowFontScaling={false}
                      style={styles.countBadgeText}
                    >
                      {data.todayDoctors.length}
                    </Text>
                  </View>
                </View>
                {!isDoctor && data.todayDoctors.length > 0 && (
                  <TouchableOpacity onPress={() => goTo('Doctors')}>
                    <Text allowFontScaling={false} style={styles.viewAllText}>
                      View All
                    </Text>
                  </TouchableOpacity>
                )}
              </View>

              {data.todayDoctors.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Text allowFontScaling={false} style={styles.emptyTitle}>
                    No doctors scheduled today
                  </Text>
                  <Text allowFontScaling={false} style={styles.emptySubtitle}>
                    Schedules configured in management will appear here.
                  </Text>
                </View>
              ) : (
                <View style={isWide && styles.doctorGrid}>
                  {[...data.todayDoctors]
                    .map(doc => {
                      const sch = pickSchedule(doc.schedules);
                      const live =
                        sch?.sessionStatus === 'live' || (sch?.isLive ?? false);
                      // Done for the day: not live, and ended or past its end
                      const finished =
                        !!sch &&
                        !live &&
                        (sch.sessionStatus === 'ended' ||
                          nowMin() > toMin(sch.stopTime));
                      return { doc, sch, finished };
                    })
                    // Live / upcoming first, then finished, then on leave (web order)
                    .sort(
                      (a, b) =>
                        Number(!!a.doc.isOnLeave) - Number(!!b.doc.isOnLeave) ||
                        Number(a.finished) - Number(b.finished),
                    )
                    .map(({ doc, sch: schedule }, idx) => {
                      const status = getDoctorStatus(doc.isOnLeave, schedule);
                      const pill = status
                        ? STATUS_PILL_STYLES[status.variant]
                        : null;
                      const specialtyName =
                        doc.specialties[0]?.name || 'General Medicine';

                      return (
                        <View
                          key={doc.id}
                          style={
                            isWide
                              ? [styles.doctorCard, doctorCardBasis]
                              : [
                                  styles.doctorRow,
                                  idx === data.todayDoctors.length - 1 &&
                                    styles.doctorRowLast,
                                ]
                          }
                        >
                          {/* Avatar */}
                          <Image
                            source={
                              doc.profilePicture
                                ? { uri: doc.profilePicture }
                                : doctorProfileImg
                            }
                            style={styles.doctorAvatarImg}
                          />

                          {/* Info */}
                          <View style={styles.doctorInfoCol}>
                            <Text
                              allowFontScaling={false}
                              style={styles.doctorNameText}
                              numberOfLines={1}
                            >
                              {doc.name.startsWith('Dr.')
                                ? doc.name
                                : `Dr. ${doc.name}`}
                            </Text>
                            <Text
                              allowFontScaling={false}
                              style={styles.doctorSpecialtyText}
                              numberOfLines={1}
                            >
                              {specialtyName}
                            </Text>
                            {schedule && (
                              <View style={styles.doctorTimeRow}>
                                <ClockBlueIcon
                                  width={SIZE(11)}
                                  height={SIZE(11)}
                                  stroke={colors.textMuted}
                                  color={colors.textMuted}
                                />
                                <Text
                                  allowFontScaling={false}
                                  style={styles.doctorTimeText}
                                >
                                  {to12h(schedule.startTime)} –{' '}
                                  {to12h(schedule.stopTime)}
                                </Text>
                              </View>
                            )}
                          </View>

                          {/* Status pill (web: "• Live", "• Not started", "• Session ended") */}
                          {status && pill && (
                            <View
                              style={[
                                styles.statusPill,
                                { backgroundColor: pill.bg },
                              ]}
                            >
                              <Text
                                allowFontScaling={false}
                                style={[
                                  styles.statusPillText,
                                  { color: pill.text },
                                ]}
                              >
                                • {status.label}
                              </Text>
                            </View>
                          )}
                        </View>
                      );
                    })}
                  {/* Blank cells keep the last row's cards the same width */}
                  {isWide &&
                    Array.from({
                      length:
                        (doctorCols - (data.todayDoctors.length % doctorCols)) %
                        doctorCols,
                    }).map((_, i) => (
                      <View
                        key={`filler-${i}`}
                        style={[styles.doctorCardFiller, doctorCardBasis]}
                      />
                    ))}
                </View>
              )}
            </View>
          )}

          {/* Waiting now at the bottom, under Doctors on Duty */}
          {waitingSection}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  chartSection: { marginBottom: SIZE(16) },
  // ── Tablet layout ──
  wideFrame: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
  },
  contentWide: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
  },
  wideRow: { flexDirection: 'row', gap: SIZE(16) },
  wideCol: { flex: 1 },
  metricCardHalf: { width: '48.2%' },
  metricNoteDanger: { color: colors.danger },
  metricCardQuarter: { flex: 1 },
  doctorGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SIZE(12) },
  doctorCard: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    padding: SIZE(14),
    borderRadius: SIZE(14),
    borderWidth: 1,
    borderColor: '#EAECF0',
    backgroundColor: '#FCFCFD',
  },
  doctorCardFiller: { flexGrow: 1 },
  chartGap: { gap: SIZE(10) },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: SIZE(4) },
  legendBox: {
    width: SIZE(10),
    height: SIZE(10),
    borderRadius: SIZE(2),
    marginLeft: SIZE(6),
  },
  screenRoot: {
    flex: 1,
  },
  safe: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  scroll: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  content: {
    paddingHorizontal: SIZE(22),
    paddingTop: SIZE(16),
    paddingBottom: SIZE(48),
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.pageBg,
  },

  /* ─── Header ─── */
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'transparent',
    paddingHorizontal: SIZE(22),
    paddingVertical: SIZE(12),
  },
  logoWrap: {
    flex: 1,
  },
  logoImg: {
    width: SIZE(138.72),
    height: SIZE(34),
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(6),
  },
  iconCircle: {
    width: SIZE(36),
    height: SIZE(36),
    borderRadius: SIZE(18),
    overflow: 'hidden',
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifDot: {
    position: 'absolute',
    top: SIZE(0),
    right: SIZE(0),
    width: SIZE(17),
    height: SIZE(17),
    borderRadius: SIZE(9),
    backgroundColor: colors.danger,
    borderWidth: 1.5,
    borderColor: colors.white,
  },
  avatarImage: {
    width: SIZE(34),
    height: SIZE(34),
    borderRadius: SIZE(17),
  },

  /* ─── Hero Card (LinearGradient) ─── */
  heroCard: {
    borderRadius: SIZE(18),
    padding: SIZE(14),
    marginBottom: SIZE(16),
    overflow: 'hidden',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SIZE(12),
  },
  heroLiveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  pulsingDot: {
    width: SIZE(8),
    height: SIZE(8),
    borderRadius: SIZE(4),
    backgroundColor: '#34D399',
    marginRight: SIZE(6),
  },
  heroLiveText: {
    fontSize: SIZE(10),
    fontFamily: fonts.bold,
    color: '#4A5568',
    letterSpacing: 0.5,
  },
  heroActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    paddingHorizontal: SIZE(12),
    paddingVertical: SIZE(6),
    borderRadius: radius.full,
    gap: SIZE(4),
  },
  heroActionText: {
    fontSize: SIZE(11),
    fontFamily: fonts.semiBold,
    color: colors.white,
  },
  heroStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#1E293B',
    borderRadius: SIZE(14),
    paddingVertical: SIZE(14),
    paddingHorizontal: SIZE(8),
  },
  heroStatItem: {
    flex: 1,
    alignItems: 'center',
  },
  heroDivider: {
    width: 1,
    height: SIZE(28),
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
  },
  heroStatValue: {
    fontSize: SIZE(24),
    fontFamily: fonts.bold,
    color: colors.white,
    letterSpacing: -0.5,
  },
  heroStatCancelled: {
    color: '#F87171',
  },
  heroStatLabel: {
    fontSize: SIZE(10),
    fontFamily: fonts.medium,
    color: '#94A3B8',
    marginTop: SIZE(2),
  },

  /* ─── Metrics ─── */
  metricsSection: {
    marginBottom: SIZE(16),
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SIZE(12),
  },
  sectionTitle: {
    fontSize: SIZE(16),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    letterSpacing: -0.2,
  },
  sectionSubtext: {
    fontSize: SIZE(11),
    fontFamily: fonts.medium,
    color: colors.textMuted,
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SIZE(10),
  },
  metricCard: {
    backgroundColor: colors.white,
    borderRadius: SIZE(14),
    padding: SIZE(14),
    borderWidth: 1,
    borderColor: '#EAECF0',
  },
  metricCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SIZE(8),
  },
  metricCardLabel: {
    fontSize: SIZE(11),
    fontFamily: fonts.semiBold,
    color: colors.textSecondary,
    flex: 1,
    paddingRight: SIZE(4),
  },
  metricIconWrap: {
    width: SIZE(30),
    height: SIZE(30),
    borderRadius: SIZE(15),
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricCardValue: {
    fontSize: SIZE(24),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    letterSpacing: -0.5,
    marginBottom: SIZE(6),
  },
  metricTrendRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  trendBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SIZE(5),
    paddingVertical: SIZE(2),
    borderRadius: SIZE(4),
  },
  trendPositive: {
    backgroundColor: '#DCFCE7',
  },
  trendNegative: {
    backgroundColor: '#FEE2E2',
  },
  trendText: {
    fontSize: SIZE(10),
    fontFamily: fonts.bold,
  },
  trendTextPositive: {
    color: '#15803D',
  },
  trendTextNegative: {
    color: '#B91C1C',
  },
  metricSub: {
    fontSize: SIZE(10),
    fontFamily: fonts.regular,
    color: colors.textMuted,
  },
  metricNote: {
    fontSize: SIZE(11),
    fontFamily: fonts.regular,
    color: colors.textMuted,
  },

  /* ─── Card Section ─── */
  cardSection: {
    backgroundColor: colors.white,
    borderRadius: SIZE(18),
    padding: SIZE(16),
    marginBottom: SIZE(16),
    borderWidth: 1,
    borderColor: '#EAECF0',
  },
  titleWithBadge: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  countBadge: {
    backgroundColor: '#F1F4F9',
    paddingHorizontal: SIZE(8),
    paddingVertical: SIZE(2),
    borderRadius: radius.full,
    marginLeft: SIZE(8),
  },
  countBadgeText: {
    fontSize: SIZE(11),
    fontFamily: fonts.bold,
    color: colors.textSecondary,
  },
  viewAllText: {
    fontSize: SIZE(12),
    fontFamily: fonts.semiBold,
    color: colors.primary,
  },

  /* ─── Doctor Row ─── */
  doctorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SIZE(12),
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  doctorRowLast: {
    borderBottomWidth: 0,
    paddingBottom: 0,
  },
  doctorAvatarImg: {
    width: SIZE(44),
    height: SIZE(44),
    borderRadius: SIZE(22),
    marginRight: SIZE(10),
    backgroundColor: '#EDF4FE',
  },
  doctorInfoCol: {
    flex: 1,
    paddingRight: SIZE(8),
    gap: SIZE(2),
  },
  doctorNameText: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  doctorSpecialtyText: {
    fontSize: SIZE(11),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
  },
  doctorTimeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(4),
    marginTop: SIZE(2),
  },
  doctorTimeText: {
    fontSize: SIZE(11),
    fontFamily: fonts.regular,
    color: colors.textMuted,
  },
  statusPill: {
    paddingHorizontal: SIZE(10),
    paddingVertical: SIZE(4),
    borderRadius: radius.full,
  },
  statusPillText: {
    fontSize: SIZE(11),
    fontFamily: fonts.semiBold,
  },

  /* ─── Appointment Row ─── */
  apptCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: SIZE(12),
    borderRadius: SIZE(14),
    borderWidth: 1,
    borderColor: '#EAECF0',
    backgroundColor: '#FCFCFD',
  },
  apptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SIZE(10),
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  apptRowLast: {
    borderBottomWidth: 0,
  },
  // Plain patient photo, same as the queue and patient screens
  apptAvatar: {
    width: SIZE(36),
    height: SIZE(36),
    borderRadius: SIZE(18),
    backgroundColor: '#EEF0F4',
    marginRight: SIZE(10),
  },
  waitingEmpty: {
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
    color: colors.textMuted,
    paddingVertical: SIZE(8),
  },
  apptDetailsCol: {
    flex: 1,
    paddingRight: SIZE(8),
  },
  apptPatientName: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  apptDoctorName: {
    fontSize: SIZE(11),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(2),
  },
  apptRightCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(6),
  },

  /* ─── Empty State ─── */
  emptyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SIZE(24),
  },
  emptyTitle: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.textSecondary,
    marginBottom: SIZE(4),
  },
  emptySubtitle: {
    fontSize: SIZE(11),
    fontFamily: fonts.regular,
    color: colors.textMuted,
    textAlign: 'center',
  },

  /* ─── Error Box ─── */
  errorBox: {
    backgroundColor: colors.dangerLight,
    borderRadius: radius.md,
    padding: SIZE(12),
    marginBottom: SIZE(16),
  },
  errorText: {
    color: colors.danger,
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
  },
});

export default DashboardScreen;
