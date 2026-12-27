import React, {
  useEffect,
  useRef,
  useState,
  useCallback,
  useMemo,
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
import Svg, { Circle } from 'react-native-svg';
import {
  getDashboard,
  getDoctorSchedule,
  subscribeQueue,
  updateAppointmentStatus,
  pauseSchedule,
  cancelSchedulePause,
  openQueueSession,
  closeQueueSession,
} from '../../services/api';
import type {
  QueueSSEData,
  QueueAppointment,
  DoctorSchedule,
  DoctorScheduleSession,
  QueueScreenState,
} from '../../services/types';
import { useAppContext } from '../../context/AppContext';
import { useFeatures } from '../../context/FeaturesContext';
import { parseApiError } from '../../services/errors';
import TokenActionsSheet from '../../components/tokens/TokenActionsSheet';
import UnconfirmedQueueBar from '../../components/unconfirmed/UnconfirmedQueueBar';
import type { TokenRef } from '../../components/tokens/types';
import { Pill, StatusBarFill } from '../../components/ui';
import { AppHeader } from '../../components/AppHeader';
import { linkId, paymentBadge } from '../../utils/format';
import { colors, typography, spacing, radius, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import { useLayout } from '../../themes/layout';
import {
  InstantPauseIcon,
  ScheduledPauseIcon,
  RightArrowIcon,
  SkipIcon,
  QueueManagementIcon,
  CalendarIcon,
  PatientsIcon,
  ArrowDownIcon,
} from '../../assets/icons';

const defaultDoctorAvatar = require('../../assets/images/doctor-profile.png');
const defaultPatientAvatar = require('../../assets/images/user-profile.png');

// Same labels and palette as the web queue table's status badges (the raw status).
const getStatusConfig = (status: string) => {
  switch (status) {
    case 'done':
      return { label: 'done', bg: '#ECFDF3', text: '#027A48', dot: '#12B76A' };
    case 'ongoing':
      return {
        label: 'ongoing',
        bg: '#EFF8FF',
        text: '#175CD3',
        dot: '#2E90FA',
      };
    case 'skipped':
      return {
        label: 'skipped',
        bg: '#FFFAEB',
        text: '#B54708',
        dot: '#F79009',
      };
    case 'cancelled':
      return {
        label: 'cancelled',
        bg: '#FEF3F2',
        text: '#B42318',
        dot: '#F04438',
      };
    default:
      return {
        label: 'pending',
        bg: '#F8F9FB',
        text: '#636A79',
        dot: '#98A2B3',
      };
  }
};

// Estimated call time = now + (patients still waiting ahead × avg consult time).
const getEstimatedTime = (list: QueueAppointment[], index: number): string => {
  const ahead = list
    .slice(0, index)
    .filter(
      a => a.tokenStatus === 'pending' || a.tokenStatus === 'ongoing',
    ).length;
  const mins = list[index]?.doctor?.estimateConsultationTime || 5;
  const d = new Date(Date.now() + ahead * mins * 60000);
  return formatTo12h(
    `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(
      2,
      '0',
    )}`,
  );
};

interface QueueDoctor {
  id: string;
  name: string;
  profilePicture?: string | null;
  specialties?: string[];
}

const getTodayDateStr = () => {
  try {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  } catch {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
      2,
      '0',
    )}-${String(d.getDate()).padStart(2, '0')}`;
  }
};

const formatTo12h = (timeStr?: string) => {
  if (!timeStr) return '—';
  try {
    const [h, m] = timeStr.slice(0, 5).split(':').map(Number);
    const ampm = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 || 12;
    return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
  } catch {
    return timeStr;
  }
};

const formatClockTime = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return formatTo12h(
    `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(
      2,
      '0',
    )}`,
  );
};

// "2h 15m" / "45m" (same as web)
const formatDuration = (ms: number) => {
  const mins = Math.max(0, Math.floor(ms / 60000));
  const h = Math.floor(mins / 60);
  return h > 0 ? `${h}h ${mins % 60}m` : `${mins}m`;
};

const getApiErrorMessage = (err: unknown): string | undefined =>
  (err as { response?: { data?: { message?: string } } })?.response?.data
    ?.message;

const getApiErrorStatus = (err: unknown): number | undefined =>
  (err as { response?: { status?: number } })?.response?.status;

const formatPatientSubtitle = (patient?: {
  gender?: string;
  dateOfBirth?: string;
  phoneNumber?: string;
}) => {
  if (!patient) return 'Patient';
  const parts: string[] = [];
  if (patient.gender) {
    parts.push(
      patient.gender.charAt(0).toUpperCase() +
        patient.gender.slice(1).toLowerCase(),
    );
  }
  if (patient.dateOfBirth) {
    const dob = new Date(patient.dateOfBirth);
    if (!isNaN(dob.getTime())) {
      const now = new Date();
      let age = now.getFullYear() - dob.getFullYear();
      const m = now.getMonth() - dob.getMonth();
      if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age--;
      if (age >= 0 && age < 130) parts.push(`${age} yrs`);
    }
  }
  if (patient.phoneNumber) {
    parts.push(patient.phoneNumber);
  }
  return parts.length > 0 ? parts.join(' • ') : 'No additional info';
};

const QueueScreen: React.FC = () => {
  const { activeContext, activeDoctor } = useAppContext();
  const { isOn } = useFeatures();
  const paymentsOn = isOn('payments');
  const skipOn = isOn('queue.skip');
  const instantPauseOn = isOn('queue.instantPause');
  const scheduledPauseOn = isOn('queue.scheduledPause');
  const isDoctor = activeContext?.role?.toLowerCase() === 'doctor';
  const medicalCenterId = activeContext?.medicalCenter?.id;

  // Doctor state
  const [doctors, setDoctors] = useState<QueueDoctor[]>([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string | null>(null);
  const [loadingDoctors, setLoadingDoctors] = useState(true);

  // Schedules state
  const [schedules, setSchedules] = useState<DoctorSchedule[]>([]);
  const [selectedSchedule, setSelectedSchedule] =
    useState<DoctorSchedule | null>(null);
  const [loadingSchedules, setLoadingSchedules] = useState(false);

  // Queue state
  const [queueData, setQueueData] = useState<QueueSSEData>({
    session: null,
    appointments: [],
    activePauses: [],
  });
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [connected, setConnected] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  // Queue session state. `sseScheduleId` records which schedule has received
  // at least one SSE message, so we don't flash "Start Session" before the
  // server has told us the real session state.
  const [sseScheduleId, setSseScheduleId] = useState<string | null>(null);
  const [sessionLoading, setSessionLoading] = useState(false);

  // Per-patient "⋯" action sheet
  const [menuToken, setMenuToken] = useState<TokenRef | null>(null);

  // Pause modal state
  const [showPauseModal, setShowPauseModal] = useState(false);
  const [customStopTime, setCustomStopTime] = useState('');
  const [pauseSubmitting, setPauseSubmitting] = useState(false);

  const sseRef = useRef<EventSource | null>(null);

  // 1. Fetch / Initialize Doctors
  useEffect(() => {
    if (isDoctor && activeDoctor) {
      const doc: QueueDoctor = {
        id: activeDoctor.id,
        name: activeDoctor.name,
        profilePicture: activeDoctor.profilePicture ?? null,
      };
      setDoctors([doc]);
      setSelectedDoctorId(doc.id);
      setLoadingDoctors(false);
      return;
    }

    if (!medicalCenterId) {
      setLoadingDoctors(false);
      return;
    }

    // Like the web: only doctors with a session today who are not on leave
    // (today's doctors come from the dashboard data).
    setLoadingDoctors(true);
    getDashboard(medicalCenterId)
      .then(res => {
        const today = (res.success ? res.data.todayDoctors : []).filter(
          d => !d.isOnLeave && d.schedules.length > 0,
        );
        if (today.length > 0) {
          const mapped: QueueDoctor[] = today.map(d => ({
            id: d.id,
            name: d.name,
            profilePicture: d.profilePicture ?? null,
            specialties: d.specialties?.map(sp => sp.name) || [],
          }));
          setDoctors(mapped);
          setSelectedDoctorId(mapped[0].id);
        } else {
          setDoctors([]);
          setSelectedDoctorId(null);
        }
      })
      .catch(() => {
        setDoctors([]);
        setSelectedDoctorId(null);
      })
      .finally(() => {
        setLoadingDoctors(false);
      });
  }, [isDoctor, activeDoctor, medicalCenterId]);

  // Current selected doctor
  const currentDoctor = useMemo(() => {
    return doctors.find(d => d.id === selectedDoctorId) || doctors[0] || null;
  }, [doctors, selectedDoctorId]);

  // 2. Fetch Doctor Schedules for Today
  const fetchSchedules = useCallback(
    async (docId: string) => {
      if (!docId || !medicalCenterId) {
        setSchedules([]);
        setSelectedSchedule(null);
        return;
      }

      setLoadingSchedules(true);
      const today = getTodayDateStr();

      try {
        const res = await getDoctorSchedule(docId, today, medicalCenterId);
        if (res.success && Array.isArray(res.data)) {
          setSchedules(res.data);
          if (res.data.length > 0) {
            setSelectedSchedule(res.data[0]);
          } else {
            setSelectedSchedule(null);
          }
        } else {
          setSchedules([]);
          setSelectedSchedule(null);
        }
      } catch {
        setSchedules([]);
        setSelectedSchedule(null);
      } finally {
        setLoadingSchedules(false);
      }
    },
    [medicalCenterId],
  );

  useEffect(() => {
    if (selectedDoctorId) {
      fetchSchedules(selectedDoctorId);
    } else {
      setSchedules([]);
      setSelectedSchedule(null);
    }
  }, [selectedDoctorId, fetchSchedules]);

  // 3. Live queue. The SSE stream sends the full appointment list for the
  // schedule as soon as it connects, then pushes every change, so no separate
  // REST fetch is needed. To get a fresh snapshot (pull-to-refresh, failed
  // action) we reconnect the stream.
  const [reconnectKey, setReconnectKey] = useState(0);
  const reconnectQueue = useCallback(() => setReconnectKey(k => k + 1), []);
  const lastSubscribedScheduleRef = useRef<string | null>(null);

  // 4. Subscribe to the live queue for the active schedule
  useEffect(() => {
    if (!selectedSchedule || !currentDoctor) {
      lastSubscribedScheduleRef.current = null;
      setQueueData({ session: null, appointments: [], activePauses: [] });
      setConnected(false);
      return;
    }

    if (sseRef.current) {
      try {
        sseRef.current.close();
      } catch {}
      sseRef.current = null;
    }

    // A reconnect for the same schedule keeps what's on screen until the new
    // snapshot arrives; switching schedule clears it.
    const isReconnect =
      lastSubscribedScheduleRef.current === selectedSchedule.id;
    lastSubscribedScheduleRef.current = selectedSchedule.id;
    if (!isReconnect) {
      setConnected(false);
      setSseScheduleId(null);
      setQueueData({ session: null, appointments: [], activePauses: [] });
      setLoadingQueue(true);
    }

    // Subscribe SSE
    subscribeQueue(
      selectedSchedule.id,
      data => {
        if (data && Array.isArray(data.appointments)) {
          const sortedAppointments = [...data.appointments].sort(
            (a, b) => a.tokenNumber - b.tokenNumber,
          );
          setQueueData({
            ...data,
            session: data.session ?? null,
            appointments: sortedAppointments,
          });
          setSseScheduleId(selectedSchedule.id);
          setConnected(true);
          setLoadingQueue(false);
        }
      },
      () => {
        setConnected(false);
        setLoadingQueue(false);
      },
    )
      .then(es => {
        sseRef.current = es;
      })
      .catch(() => {
        setConnected(false);
        setLoadingQueue(false);
      });

    return () => {
      if (sseRef.current) {
        try {
          sseRef.current.close();
        } catch {}
        sseRef.current = null;
      }
    };
  }, [selectedSchedule?.id, currentDoctor?.id, reconnectKey]);

  // Pull to refresh
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    if (selectedDoctorId) {
      await fetchSchedules(selectedDoctorId);
    }
    reconnectQueue();
    setRefreshing(false);
  }, [selectedDoctorId, fetchSchedules, reconnectQueue]);

  // Status updates
  const handleStatusUpdate = async (
    id: string,
    status: 'pending' | 'done' | 'cancelled' | 'skipped' | 'ongoing',
  ) => {
    setActionLoading(id);
    // Optimistic UI update
    setQueueData(prev => ({
      ...prev,
      appointments: prev.appointments.map(a =>
        a.id === id ? { ...a, tokenStatus: status } : a,
      ),
    }));

    try {
      await updateAppointmentStatus(id, status);
    } catch (err) {
      // Undo the optimistic update by pulling a fresh snapshot
      reconnectQueue();
      Alert.alert('Could not update token', parseApiError(err).message);
    } finally {
      setActionLoading(null);
    }
  };

  // Next Token quick action
  const handleNextToken = async () => {
    const ongoing = queueData.appointments.find(
      a => a.tokenStatus === 'ongoing',
    );
    const nextPending = queueData.appointments.find(
      a => a.tokenStatus === 'pending',
    );

    if (ongoing) {
      setActionLoading(ongoing.id);
      try {
        await updateAppointmentStatus(ongoing.id, 'done');
        if (nextPending) {
          await updateAppointmentStatus(nextPending.id, 'ongoing');
        }
        // The live stream pushes the updated queue
      } catch (err) {
        reconnectQueue();
        Alert.alert('Could not update token', parseApiError(err).message);
      } finally {
        setActionLoading(null);
      }
    } else if (nextPending) {
      handleStatusUpdate(nextPending.id, 'ongoing');
    }
  };

  // Pause schedule handling
  const handlePauseSubmit = async (stopTime: string) => {
    if (!selectedSchedule || !stopTime) return;
    const today = getTodayDateStr();
    const nowTime = new Date().toTimeString().slice(0, 5);

    setPauseSubmitting(true);
    try {
      const res = await pauseSchedule(selectedSchedule.id, {
        date: today,
        startTime: nowTime,
        stopTime,
      });
      if (res.success && res.data) {
        setQueueData(prev => ({
          ...prev,
          activePauses: [...(prev.activePauses || []), res.data],
        }));
      }
      setShowPauseModal(false);
      setCustomStopTime('');
    } catch (err) {
      Alert.alert('Could not pause', parseApiError(err).message);
    } finally {
      setPauseSubmitting(false);
    }
  };

  const handleQuickPause = (minutes: number) => {
    const now = new Date();
    now.setMinutes(now.getMinutes() + minutes);
    const stopTime = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes(),
    ).padStart(2, '0')}`;
    handlePauseSubmit(stopTime);
  };

  const handleCancelPause = async (pauseId: string) => {
    try {
      await cancelSchedulePause(pauseId);
      setQueueData(prev => ({
        ...prev,
        activePauses: prev.activePauses.filter(p => p.id !== pauseId),
      }));
    } catch (err) {
      Alert.alert('Could not resume', parseApiError(err).message);
    }
  };

  // ─── Queue session (Start / Close / Reopen) ──────────────────────────────────
  const applySession = (session: DoctorScheduleSession | undefined) => {
    if (session) setQueueData(prev => ({ ...prev, session }));
  };

  const handleOpenSession = async () => {
    if (!selectedSchedule || sessionLoading) return;
    setSessionLoading(true);
    try {
      const res = await openQueueSession(selectedSchedule.id);
      // SSE also pushes the new state; applying the response avoids a lag.
      applySession(res?.data);
    } catch (err) {
      const status = getApiErrorStatus(err);
      Alert.alert(
        'Unable to start session',
        getApiErrorMessage(err) ??
          (status === 409
            ? "Today's session can't be started right now. Pull down to refresh."
            : 'Something went wrong. Please try again.'),
      );
    } finally {
      setSessionLoading(false);
    }
  };

  const handleCloseSession = async () => {
    if (!selectedSchedule || sessionLoading) return;
    setSessionLoading(true);
    try {
      const res = await closeQueueSession(selectedSchedule.id);
      applySession(res?.data);
    } catch (err) {
      const status = getApiErrorStatus(err);
      Alert.alert(
        'Unable to end session',
        status === 404
          ? 'No active session to end.'
          : getApiErrorMessage(err) ??
              'Something went wrong. Please try again.',
      );
    } finally {
      setSessionLoading(false);
    }
  };

  const confirmCloseSession = () => {
    Alert.alert(
      'End Session',
      "Are you sure you want to end today's session? No new patients will be able to join the queue until it is reopened.",
      [
        { text: 'Close', style: 'cancel' },
        {
          text: 'End Session',
          style: 'destructive',
          onPress: handleCloseSession,
        },
      ],
    );
  };

  // Filtered Appointments sorted by tokenNumber ascending (First on top)
  const ongoingAppts = useMemo(
    () =>
      queueData.appointments
        .filter(a => a.tokenStatus === 'ongoing')
        .sort((a, b) => a.tokenNumber - b.tokenNumber),
    [queueData.appointments],
  );
  const pendingAppts = useMemo(
    () =>
      queueData.appointments
        .filter(a => a.tokenStatus === 'pending')
        .sort((a, b) => a.tokenNumber - b.tokenNumber),
    [queueData.appointments],
  );
  const activePauses = queueData.activePauses || [];
  const isPaused = activePauses.length > 0;

  const sessionData = queueData.session ?? null;
  const queueState: QueueScreenState | null =
    !selectedSchedule || sseScheduleId !== selectedSchedule.id
      ? null
      : sessionData === null
      ? 'NOT_STARTED'
      : sessionData.status === 'open'
      ? 'OPEN'
      : 'CLOSED';
  const isSessionOpen = queueState === 'OPEN';
  // Tablets: the queue is a table, same columns as the web
  const { isWide, isXWide } = useLayout();
  const [statsOpen, setStatsOpen] = useState(false);
  const completedCount = queueData.appointments.filter(
    a => a.tokenStatus === 'done',
  ).length;

  // "Session" line (same as web): ticks every 30 s while the session is open
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (queueState !== 'OPEN') return;
    setNowMs(Date.now());
    const t = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(t);
  }, [queueState]);
  // Same as web: the doctor's consult time from the queue data (10 until it arrives)
  const avgInterval =
    queueData.appointments[0]?.doctor?.estimateConsultationTime || 10;
  const openedAt = sessionData?.openedAt;
  const closedAt = sessionData?.closedAt;
  const sessionDuration = !openedAt
    ? null
    : queueState === 'OPEN'
    ? formatDuration(nowMs - Date.parse(openedAt))
    : queueState === 'CLOSED' && closedAt
    ? formatDuration(Date.parse(closedAt) - Date.parse(openedAt))
    : null;
  const sessionTimeText = !openedAt
    ? null
    : queueState === 'OPEN'
    ? `Started ${formatClockTime(openedAt)} · ${formatDuration(
        nowMs - Date.parse(openedAt),
      )}`
    : queueState === 'CLOSED' && closedAt
    ? `${formatClockTime(openedAt)} – ${formatClockTime(
        closedAt,
      )} · ${formatDuration(Date.parse(closedAt) - Date.parse(openedAt))}`
    : null;
  const canControlQueue = isSessionOpen && !isPaused;
  const allConsulted =
    queueData.appointments.length > 0 &&
    queueData.appointments.every(a =>
      ['done', 'cancelled', 'skipped'].includes(a.tokenStatus),
    );

  const displayList = useMemo(
    () =>
      [...queueData.appointments].sort((a, b) => a.tokenNumber - b.tokenNumber),
    [queueData.appointments],
  );

  const toTokenRef = (a: QueueAppointment): TokenRef => ({
    ...a,
    appointmentDate: a.appointmentDate ?? getTodayDateStr(),
    doctorId: a.doctor?.id ?? currentDoctor?.id,
    doctorName: currentDoctor?.name,
  });

  // RENDER: Loading Doctors
  if (loadingDoctors) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text allowFontScaling={false} style={styles.loadingText}>
            Loading doctors...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  // RENDER: No Doctors in Clinic
  if (doctors.length === 0) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.centered}>
          <View style={styles.emptyCircle}>
            <PatientsIcon
              width={SIZE(34)}
              height={SIZE(34)}
              color={colors.primary}
              stroke={colors.primary}
            />
          </View>
          <Text allowFontScaling={false} style={styles.emptyTitle}>
            No Doctors Today
          </Text>
          <Text allowFontScaling={false} style={styles.emptySubtitle}>
            No doctor has a session today, or they are all on leave.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const renderQueueItem = ({
    item,
    index,
  }: {
    item: QueueAppointment;
    index: number;
  }) => {
    const isOngoing = item.tokenStatus === 'ongoing';
    const isSkipped = item.tokenStatus === 'skipped';
    const isCancelled = item.tokenStatus === 'cancelled';
    const isPending = item.tokenStatus === 'pending';
    const isBusy = actionLoading === item.id;

    const statusCfg = getStatusConfig(item.tokenStatus);
    // Every token gets a "⋯" menu: status changes while the session is open,
    // plus payment, follow-up, edit patient and history when those are on.
    const isFollowUp = !!linkId(item.followUpOf);
    const payBadge = paymentsOn ? paymentBadge(item) : null;

    return (
      <View
        style={[
          styles.queueCard,
          isOngoing && styles.queueCardCurrent,
          isCancelled && styles.queueCardCancelled,
        ]}
      >
        <View style={styles.queueCardTop}>
          {/* Token */}
          <View style={[styles.tokenBox, isOngoing && styles.tokenBoxCurrent]}>
            <Text
              allowFontScaling={false}
              style={[
                styles.tokenNumText,
                isOngoing && styles.tokenNumTextCurrent,
              ]}
            >
              {String(item.tokenNumber).padStart(2, '0')}
            </Text>
          </View>

          {/* Avatar */}
          {/* Same plain patient photo as the web (no coloured initials) */}
          <Image source={defaultPatientAvatar} style={styles.patientAvatar} />

          {/* Name + phone / est. time */}
          <View style={styles.queueInfo}>
            <Text
              allowFontScaling={false}
              style={[
                styles.queuePatient,
                isCancelled && styles.queuePatientCancelled,
              ]}
              numberOfLines={1}
            >
              {item.patient.name}
            </Text>
            <Text
              allowFontScaling={false}
              style={styles.queueMeta}
              numberOfLines={1}
            >
              {item.patient.phoneNumber || '—'}
              {isPending
                ? `  ·  Est. ${getEstimatedTime(displayList, index)}`
                : ''}
            </Text>
          </View>

          {/* Status badge */}
          <View style={[styles.statusBadge, { backgroundColor: statusCfg.bg }]}>
            <View
              style={[styles.statusDot, { backgroundColor: statusCfg.dot }]}
            />
            <Text
              allowFontScaling={false}
              style={[styles.statusText, { color: statusCfg.text }]}
            >
              {statusCfg.label}
            </Text>
          </View>

          <TouchableOpacity
            style={styles.dotsBtn}
            onPress={() => setMenuToken(toTokenRef(item))}
            disabled={isBusy}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            activeOpacity={0.7}
          >
            {isBusy ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Svg width={SIZE(18)} height={SIZE(18)} viewBox="0 0 24 24">
                <Circle cx={12} cy={5} r={1.8} fill={colors.textMuted} />
                <Circle cx={12} cy={12} r={1.8} fill={colors.textMuted} />
                <Circle cx={12} cy={19} r={1.8} fill={colors.textMuted} />
              </Svg>
            )}
          </TouchableOpacity>
        </View>

        {(payBadge || isFollowUp) && (
          <View style={styles.tagRow}>
            {payBadge && <Pill {...payBadge} />}
            {isFollowUp && (
              <Pill label="Follow-up" bg="#F4F3FF" text="#5925DC" />
            )}
          </View>
        )}

        {/* Skipped tokens can be called back in (same as web "Consult") */}
        {isSessionOpen && isSkipped && (
          <View style={styles.queueCardActions}>
            <TouchableOpacity
              style={[styles.rowBtn, styles.rowBtnPrimary]}
              onPress={() => handleStatusUpdate(item.id, 'ongoing')}
              disabled={isBusy}
              activeOpacity={0.8}
            >
              <Text
                allowFontScaling={false}
                style={[styles.rowBtnText, styles.rowBtnTextPrimary]}
              >
                Consult
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  };

  // ── Tablet table (web: TOKEN · PATIENT · PHONE · TIME · STATUS · PAYMENT · actions) ──
  // The app has no start/finish times per token, so Time shows the estimate
  // for waiting tokens, "Now" for the one in consultation, and the last update
  // for done/cancelled ones.
  const tableHeader = (
    <View style={[styles.qtRow, styles.qtHeaderRow]}>
      {(
        [
          ['Token', styles.qtToken],
          ['Patient', styles.qtPatient],
          ['Phone', styles.qtPhone],
          ['Time', styles.qtTime],
          ['Status', styles.qtStatus],
          ...(paymentsOn ? [['Payment', styles.qtPayment]] : []),
          ['', styles.qtActions],
        ] as Array<[string, object]>
      ).map(([label, col], i) => (
        <View key={i} style={[styles.qtCell, col]}>
          <Text allowFontScaling={false} style={styles.qtHeaderText}>
            {label.toUpperCase()}
          </Text>
        </View>
      ))}
    </View>
  );

  const renderQueueRow = ({
    item,
    index,
  }: {
    item: QueueAppointment;
    index: number;
  }) => {
    const isOngoing = item.tokenStatus === 'ongoing';
    const isSkipped = item.tokenStatus === 'skipped';
    const isCancelled = item.tokenStatus === 'cancelled';
    const isDone = item.tokenStatus === 'done';
    const isBusy = actionLoading === item.id;
    const statusCfg = getStatusConfig(item.tokenStatus);
    const isFollowUp = !!linkId(item.followUpOf);
    const payBadge = paymentsOn ? paymentBadge(item) : null;
    const last = index === displayList.length - 1;
    const time = isOngoing
      ? { main: 'Now', sub: 'In consultation' }
      : isDone || isCancelled
      ? {
          main: formatClockTime(item.updatedAt) || '—',
          sub: isDone ? 'Done' : 'Cancelled',
        }
      : { main: getEstimatedTime(displayList, index), sub: 'Est.' };

    return (
      <View
        style={[
          styles.qtRow,
          styles.qtBodyRow,
          isOngoing && styles.qtRowCurrent,
          last && styles.qtLastRow,
        ]}
      >
        <View style={[styles.qtCell, styles.qtToken]}>
          <View style={[styles.tokenBox, isOngoing && styles.tokenBoxCurrent]}>
            <Text
              allowFontScaling={false}
              style={[
                styles.tokenNumText,
                isOngoing && styles.tokenNumTextCurrent,
              ]}
            >
              {String(item.tokenNumber).padStart(2, '0')}
            </Text>
          </View>
        </View>

        <View style={[styles.qtCell, styles.qtPatient, styles.qtPerson]}>
          <Image source={defaultPatientAvatar} style={styles.patientAvatar} />
          <View style={styles.qtFlex}>
            <Text
              allowFontScaling={false}
              style={[
                styles.queuePatient,
                isCancelled && styles.queuePatientCancelled,
              ]}
              numberOfLines={1}
            >
              {item.patient.name}
            </Text>
            {isFollowUp && (
              <View style={styles.qtTags}>
                <Pill label="Follow-up" bg="#F4F3FF" text="#5925DC" />
              </View>
            )}
          </View>
        </View>

        <View style={[styles.qtCell, styles.qtPhone]}>
          <Text
            allowFontScaling={false}
            style={styles.qtText}
            numberOfLines={1}
          >
            {item.patient.phoneNumber || '—'}
          </Text>
        </View>

        <View style={[styles.qtCell, styles.qtTime]}>
          <Text
            allowFontScaling={false}
            style={styles.qtText}
            numberOfLines={1}
          >
            {time.main}
          </Text>
          <Text allowFontScaling={false} style={styles.qtSub} numberOfLines={1}>
            {time.sub}
          </Text>
        </View>

        <View style={[styles.qtCell, styles.qtStatus]}>
          <View style={[styles.statusBadge, { backgroundColor: statusCfg.bg }]}>
            <View
              style={[styles.statusDot, { backgroundColor: statusCfg.dot }]}
            />
            <Text
              allowFontScaling={false}
              style={[styles.statusText, { color: statusCfg.text }]}
            >
              {statusCfg.label}
            </Text>
          </View>
        </View>

        {paymentsOn && (
          <View style={[styles.qtCell, styles.qtPayment]}>
            {payBadge && <Pill {...payBadge} />}
          </View>
        )}

        <View style={[styles.qtCell, styles.qtActions, styles.qtActionsRow]}>
          {/* Skipped tokens can be called back in (web "Consult") */}
          {isSessionOpen && isSkipped && (
            <TouchableOpacity
              style={[styles.rowBtn, styles.rowBtnPrimary, styles.qtConsult]}
              onPress={() => handleStatusUpdate(item.id, 'ongoing')}
              disabled={isBusy}
              activeOpacity={0.8}
            >
              <Text
                allowFontScaling={false}
                style={[styles.rowBtnText, styles.rowBtnTextPrimary]}
              >
                Consult
              </Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={styles.dotsBtn}
            onPress={() => setMenuToken(toTokenRef(item))}
            disabled={isBusy}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            activeOpacity={0.7}
            accessibilityLabel="Token actions"
          >
            {isBusy ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Svg width={SIZE(18)} height={SIZE(18)} viewBox="0 0 24 24">
                <Circle cx={5} cy={12} r={1.8} fill={colors.textMuted} />
                <Circle cx={12} cy={12} r={1.8} fill={colors.textMuted} />
                <Circle cx={19} cy={12} r={1.8} fill={colors.textMuted} />
              </Svg>
            )}
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  // Session details (same as the web queue header)
  const statItems = selectedSchedule
    ? [
        ...(sessionTimeText
          ? [
              {
                key: 'session',
                label: sessionData?.opener?.name
                  ? `Session · by ${sessionData.opener.name}`
                  : 'Session',
                value: sessionTimeText,
              },
            ]
          : []),
        {
          key: 'work',
          label: 'Working Time',
          value: `${formatTo12h(
            selectedSchedule.startTime,
          ).toLowerCase()} to ${formatTo12h(
            selectedSchedule.stopTime,
          ).toLowerCase()}`,
        },
        {
          key: 'total',
          label: 'Total Patient',
          value: String(queueData.appointments.length),
        },
        {
          key: 'done',
          label: 'Completed Patient',
          value: String(completedCount),
        },
        {
          key: 'avg',
          label: 'Average Interval',
          value: `${avgInterval} minutes`,
        },
      ]
    : [];

  // ── Tablet session header (web layout): doctor on the left, the buttons
  // that apply right now on the right, session details always shown below ──
  const canNext =
    canControlQueue && !allConsulted && queueData.appointments.length > 0;
  const wideHero = currentDoctor ? (
    <View style={[styles.heroCard, styles.heroCardWide]}>
      <View style={[styles.heroWideTop, !isXWide && styles.heroWideTopStacked]}>
        <View
          style={[
            styles.heroWideDoctor,
            !isXWide && styles.heroWideDoctorStacked,
          ]}
        >
          <Image
            source={
              currentDoctor.profilePicture
                ? { uri: currentDoctor.profilePicture }
                : defaultDoctorAvatar
            }
            style={styles.heroAvatarWide}
          />
          <View style={styles.heroDoctorInfo}>
            <View style={styles.heroDoctorNameRow}>
              <Text
                allowFontScaling={false}
                style={[styles.heroDoctorName, styles.heroDoctorNameWide]}
                numberOfLines={1}
              >
                {currentDoctor.name}
              </Text>
              {queueState === 'OPEN' && (
                <View style={styles.liveBadge}>
                  <View style={styles.liveDotGreen} />
                  <Text allowFontScaling={false} style={styles.liveBadgeText}>
                    Live
                  </Text>
                </View>
              )}
              {queueState === 'CLOSED' && (
                <View style={[styles.liveBadge, styles.closedBadge]}>
                  <View style={[styles.liveDotGreen, styles.closedDot]} />
                  <Text
                    allowFontScaling={false}
                    style={[styles.liveBadgeText, styles.closedBadgeText]}
                  >
                    Session ended
                  </Text>
                </View>
              )}
            </View>
            <Text
              allowFontScaling={false}
              style={styles.heroDoctorSpecialty}
              numberOfLines={1}
            >
              {currentDoctor.specialties && currentDoctor.specialties.length > 0
                ? currentDoctor.specialties.join(', ')
                : 'Physician'}
              {sessionDuration
                ? `  ·  ${sessionDuration} ${
                    queueState === 'OPEN' ? 'consulting' : 'consulted'
                  }`
                : ''}
              {queueState === 'CLOSED' && closedAt
                ? `  ·  Closed ${formatClockTime(closedAt)}`
                : ''}
            </Text>
          </View>
        </View>

        {selectedSchedule && (
          <View
            style={[
              styles.heroWideActions,
              !isXWide && styles.heroWideActionsStacked,
            ]}
          >
            {queueState === null && (
              <View style={styles.sessionConnectingWide}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text
                  allowFontScaling={false}
                  style={styles.sessionConnectingText}
                >
                  Connecting to live queue...
                </Text>
              </View>
            )}

            {(queueState === 'NOT_STARTED' || queueState === 'CLOSED') && (
              <TouchableOpacity
                style={[
                  styles.nextTokenBtn,
                  styles.sessionPrimaryBtn,
                  styles.wideBtn,
                  !isXWide && styles.wideBtnStacked,
                ]}
                onPress={handleOpenSession}
                disabled={sessionLoading}
                activeOpacity={0.85}
              >
                {sessionLoading ? (
                  <ActivityIndicator size="small" color={colors.white} />
                ) : (
                  <Text allowFontScaling={false} style={styles.nextTokenText}>
                    {queueState === 'CLOSED'
                      ? 'Reopen Session'
                      : 'Start Session'}
                  </Text>
                )}
              </TouchableOpacity>
            )}

            {queueState === 'OPEN' && (
              <>
                {instantPauseOn && canControlQueue && (
                  <TouchableOpacity
                    style={[
                      styles.heroPill,
                      styles.wideBtn,
                      !isXWide && styles.wideBtnStacked,
                    ]}
                    onPress={() => handleQuickPause(15)}
                    activeOpacity={0.8}
                  >
                    <InstantPauseIcon
                      width={SIZE(14)}
                      height={SIZE(14)}
                      stroke="#494F5A"
                      color="#494F5A"
                    />
                    <Text allowFontScaling={false} style={styles.heroPillText}>
                      Instant Pause
                    </Text>
                  </TouchableOpacity>
                )}
                {scheduledPauseOn && canControlQueue && (
                  <TouchableOpacity
                    style={[
                      styles.heroPill,
                      styles.wideBtn,
                      !isXWide && styles.wideBtnStacked,
                    ]}
                    onPress={() => setShowPauseModal(true)}
                    activeOpacity={0.8}
                  >
                    <ScheduledPauseIcon
                      width={SIZE(14)}
                      height={SIZE(14)}
                      stroke="#494F5A"
                      color="#494F5A"
                    />
                    <Text allowFontScaling={false} style={styles.heroPillText}>
                      Scheduled Pause
                    </Text>
                  </TouchableOpacity>
                )}
                {skipOn && canControlQueue && ongoingAppts.length > 0 && (
                  <TouchableOpacity
                    style={[
                      styles.heroPill,
                      styles.wideBtn,
                      !isXWide && styles.wideBtnStacked,
                    ]}
                    onPress={() =>
                      handleStatusUpdate(ongoingAppts[0].id, 'skipped')
                    }
                    activeOpacity={0.8}
                  >
                    <SkipIcon
                      width={SIZE(14)}
                      height={SIZE(14)}
                      stroke="#494F5A"
                      color="#494F5A"
                    />
                    <Text allowFontScaling={false} style={styles.heroPillText}>
                      Skip
                    </Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={[
                    styles.closeSessionBtn,
                    styles.wideBtn,
                    !isXWide && styles.wideBtnStacked,
                  ]}
                  onPress={confirmCloseSession}
                  disabled={sessionLoading}
                  activeOpacity={0.8}
                >
                  {sessionLoading ? (
                    <ActivityIndicator size="small" color={colors.danger} />
                  ) : (
                    <Text
                      allowFontScaling={false}
                      style={styles.closeSessionText}
                    >
                      End Session
                    </Text>
                  )}
                </TouchableOpacity>
                {canNext && (
                  <TouchableOpacity
                    style={[
                      styles.nextTokenBtn,
                      styles.wideBtn,
                      !isXWide && styles.wideBtnStacked,
                    ]}
                    onPress={handleNextToken}
                    activeOpacity={0.85}
                  >
                    <Text allowFontScaling={false} style={styles.nextTokenText}>
                      Next Token
                    </Text>
                    <RightArrowIcon
                      width={SIZE(16)}
                      height={SIZE(16)}
                      stroke={colors.white}
                    />
                  </TouchableOpacity>
                )}
              </>
            )}
          </View>
        )}
      </View>

      {statItems.length > 0 && (
        <View style={styles.qStatsWide}>
          {statItems.map((st, i) => (
            <View
              key={st.key}
              style={[styles.qStatWideCell, i > 0 && styles.qStatWideDivider]}
            >
              <Text
                allowFontScaling={false}
                style={styles.qStatLabel}
                numberOfLines={1}
              >
                {st.label}
              </Text>
              <Text
                allowFontScaling={false}
                style={[styles.qStatValue, styles.qStatValueWide]}
                numberOfLines={1}
                // Portrait has less room per cell: shrink a little, don't cut off
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {st.value}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  ) : null;

  const queueHeader = (
    <View style={styles.headerStack}>
      {/* Tablets: status strip on top, then the web-style session header */}
      {isWide && selectedSchedule && queueState === 'NOT_STARTED' && (
        <View style={styles.statusStripWide}>
          <Text allowFontScaling={false} style={styles.statusStripText}>
            Queue hasn't started yet. Scheduled to begin at{' '}
            {formatTo12h(selectedSchedule.startTime)}. Start the session to
            begin calling tokens.
          </Text>
        </View>
      )}
      {isWide && wideHero}

      {/* 5. Hero Card (phones) */}
      {currentDoctor && !isWide && (
        <View style={styles.heroCard}>
          {/* Doctor row: tap to show the session details */}
          <TouchableOpacity
            style={styles.heroTop}
            onPress={() => setStatsOpen(o => !o)}
            disabled={!selectedSchedule}
            activeOpacity={0.7}
            accessibilityLabel={
              statsOpen ? 'Hide session details' : 'Show session details'
            }
          >
            <Image
              source={
                currentDoctor.profilePicture
                  ? { uri: currentDoctor.profilePicture }
                  : defaultDoctorAvatar
              }
              style={styles.heroAvatar}
            />
            <View style={styles.heroDoctorInfo}>
              <View style={styles.heroDoctorNameRow}>
                <Text
                  allowFontScaling={false}
                  style={styles.heroDoctorName}
                  numberOfLines={1}
                >
                  {currentDoctor.name}
                </Text>
                {queueState === 'OPEN' && (
                  <View style={styles.liveBadge}>
                    <View style={styles.liveDotGreen} />
                    <Text allowFontScaling={false} style={styles.liveBadgeText}>
                      Live
                    </Text>
                  </View>
                )}
                {queueState === 'CLOSED' && (
                  <View style={[styles.liveBadge, styles.closedBadge]}>
                    <View style={[styles.liveDotGreen, styles.closedDot]} />
                    <Text
                      allowFontScaling={false}
                      style={[styles.liveBadgeText, styles.closedBadgeText]}
                    >
                      Session ended
                    </Text>
                  </View>
                )}
              </View>
              <Text
                allowFontScaling={false}
                style={styles.heroDoctorSpecialty}
                numberOfLines={1}
              >
                {currentDoctor.specialties &&
                currentDoctor.specialties.length > 0
                  ? currentDoctor.specialties.join(', ')
                  : 'Physician'}
              </Text>
            </View>
            {selectedSchedule && (
              <View style={styles.heroRight}>
                {/* How long the session has been running (or ran) */}
                {sessionDuration || (queueState === 'CLOSED' && closedAt) ? (
                  <View style={styles.heroDuration}>
                    {sessionDuration ? (
                      <>
                        <Text
                          allowFontScaling={false}
                          style={styles.heroDurationValue}
                        >
                          {sessionDuration}
                        </Text>
                        <Text
                          allowFontScaling={false}
                          style={styles.heroDurationLabel}
                        >
                          {queueState === 'OPEN' ? 'consulting' : 'consulted'}
                        </Text>
                      </>
                    ) : null}
                    {/* Closed sessions: when it was closed, under the time */}
                    {queueState === 'CLOSED' && closedAt ? (
                      <Text
                        allowFontScaling={false}
                        style={styles.heroDurationLabel}
                      >
                        Closed {formatClockTime(closedAt)}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
                <ArrowDownIcon
                  width={SIZE(16)}
                  height={SIZE(16)}
                  color={colors.textSecondary}
                  style={statsOpen ? styles.qCaretOpen : undefined}
                />
              </View>
            )}
          </TouchableOpacity>

          {/* Stats (same as the web queue header) */}
          {selectedSchedule && statsOpen && (
            <View style={styles.qStats}>
              {statItems.map((st, i, all) => {
                // Lines only between cells: a top line from the second row, a middle line on the left column
                const off = all[0].key === 'session' ? 1 : 0;
                const pos = i - off;
                return (
                  <View
                    key={st.key}
                    style={[
                      styles.qStat,
                      st.key === 'session'
                        ? styles.qStatWide
                        : pos % 2 === 0 && styles.qStatLeft,
                    ]}
                  >
                    <Text
                      allowFontScaling={false}
                      style={styles.qStatLabel}
                      numberOfLines={1}
                    >
                      {st.label}
                    </Text>
                    <Text
                      allowFontScaling={false}
                      style={styles.qStatValue}
                      numberOfLines={1}
                    >
                      {st.value}
                    </Text>
                  </View>
                );
              })}
            </View>
          )}

          {/* Action buttons row */}
          {selectedSchedule && queueState === null && (
            <View style={styles.sessionConnecting}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text
                allowFontScaling={false}
                style={styles.sessionConnectingText}
              >
                Connecting to live queue...
              </Text>
            </View>
          )}

          {selectedSchedule && queueState === 'NOT_STARTED' && (
            <TouchableOpacity
              style={[styles.nextTokenBtn, styles.sessionPrimaryBtn]}
              onPress={handleOpenSession}
              disabled={sessionLoading}
              activeOpacity={0.85}
            >
              {sessionLoading ? (
                <ActivityIndicator size="small" color={colors.white} />
              ) : (
                <Text allowFontScaling={false} style={styles.nextTokenText}>
                  Start Session
                </Text>
              )}
            </TouchableOpacity>
          )}

          {selectedSchedule && queueState === 'CLOSED' && (
            <TouchableOpacity
              style={[styles.nextTokenBtn, styles.sessionPrimaryBtn]}
              onPress={handleOpenSession}
              disabled={sessionLoading}
              activeOpacity={0.85}
            >
              {sessionLoading ? (
                <ActivityIndicator size="small" color={colors.white} />
              ) : (
                <Text allowFontScaling={false} style={styles.nextTokenText}>
                  Reopen Session
                </Text>
              )}
            </TouchableOpacity>
          )}

          {selectedSchedule && queueState === 'OPEN' && (
            <>
              <View style={styles.heroBtnsRow}>
                {instantPauseOn && (
                  <TouchableOpacity
                    style={[
                      styles.heroPill,
                      isPaused && styles.heroPillActive,
                      !canControlQueue && styles.heroPillDisabled,
                    ]}
                    onPress={() => handleQuickPause(15)}
                    disabled={!canControlQueue}
                    activeOpacity={0.8}
                  >
                    <InstantPauseIcon
                      width={SIZE(14)}
                      height={SIZE(14)}
                      stroke={isPaused ? colors.white : '#494F5A'}
                      color={isPaused ? colors.white : '#494F5A'}
                    />
                    <Text
                      allowFontScaling={false}
                      style={[
                        styles.heroPillText,
                        isPaused && styles.heroPillTextActive,
                      ]}
                      numberOfLines={1}
                    >
                      Instant Pause
                    </Text>
                  </TouchableOpacity>
                )}

                {scheduledPauseOn && (
                  <TouchableOpacity
                    style={[
                      styles.heroPill,
                      !canControlQueue && styles.heroPillDisabled,
                    ]}
                    onPress={() => setShowPauseModal(true)}
                    disabled={!canControlQueue}
                    activeOpacity={0.8}
                  >
                    <ScheduledPauseIcon
                      width={SIZE(14)}
                      height={SIZE(14)}
                      stroke="#494F5A"
                      color="#494F5A"
                    />
                    <Text
                      allowFontScaling={false}
                      style={styles.heroPillText}
                      numberOfLines={1}
                    >
                      Scheduled Pause
                    </Text>
                  </TouchableOpacity>
                )}

                {skipOn && (
                  <TouchableOpacity
                    style={[
                      styles.heroPill,
                      (!canControlQueue || ongoingAppts.length === 0) &&
                        styles.heroPillDisabled,
                    ]}
                    onPress={() =>
                      ongoingAppts.length > 0 &&
                      handleStatusUpdate(ongoingAppts[0].id, 'skipped')
                    }
                    disabled={!canControlQueue || ongoingAppts.length === 0}
                    activeOpacity={0.8}
                  >
                    <Text allowFontScaling={false} style={styles.heroPillText}>
                      Skip
                    </Text>
                    <SkipIcon
                      width={SIZE(14)}
                      height={SIZE(14)}
                      stroke="#494F5A"
                      color="#494F5A"
                    />
                  </TouchableOpacity>
                )}
              </View>

              {/* End Session and Next Token on one row */}
              <View style={styles.ctaRow}>
                <TouchableOpacity
                  style={[styles.closeSessionBtn, styles.ctaClose]}
                  onPress={confirmCloseSession}
                  disabled={sessionLoading}
                  activeOpacity={0.8}
                >
                  {sessionLoading ? (
                    <ActivityIndicator size="small" color={colors.danger} />
                  ) : (
                    <Text
                      allowFontScaling={false}
                      style={styles.closeSessionText}
                    >
                      End Session
                    </Text>
                  )}
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.nextTokenBtn,
                    styles.ctaNext,
                    (!canControlQueue ||
                      allConsulted ||
                      queueData.appointments.length === 0) &&
                      styles.nextTokenBtnDisabled,
                  ]}
                  onPress={handleNextToken}
                  disabled={
                    !canControlQueue ||
                    allConsulted ||
                    queueData.appointments.length === 0
                  }
                  activeOpacity={0.85}
                >
                  <Text allowFontScaling={false} style={styles.nextTokenText}>
                    Next Token
                  </Text>
                  <RightArrowIcon
                    width={SIZE(16)}
                    height={SIZE(16)}
                    stroke={colors.white}
                  />
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>
      )}

      {/* Session state banners */}
      {!isWide && selectedSchedule && queueState === 'NOT_STARTED' && (
        <View style={[styles.sessionBanner, styles.sessionBannerRow]}>
          <View style={styles.flex1}>
            <Text allowFontScaling={false} style={styles.sessionBannerTitle}>
              Queue hasn't started yet
            </Text>
            <Text allowFontScaling={false} style={styles.sessionBannerSub}>
              Scheduled to begin at{' '}
              <Text style={styles.sessionBannerTime}>
                {formatTo12h(selectedSchedule.startTime)}
              </Text>
            </Text>
            <Text allowFontScaling={false} style={styles.sessionBannerHint}>
              Start the session to begin calling tokens.
            </Text>
          </View>
        </View>
      )}
      {queueState === 'OPEN' && allConsulted && !isPaused && (
        <View style={styles.sessionBanner}>
          <Text allowFontScaling={false} style={styles.sessionBannerText}>
            All patients have been consulted. Waiting for new appointments or
            session end time.
          </Text>
        </View>
      )}

      {/* 5. Active Pauses Banner */}
      {queueState === 'OPEN' && activePauses.length > 0 && (
        <View style={styles.pauseBanner}>
          <View style={styles.pauseItemLeft}>
            <InstantPauseIcon
              width={SIZE(16)}
              height={SIZE(16)}
              stroke={colors.warning}
              color={colors.warning}
            />
            <Text allowFontScaling={false} style={styles.pauseText}>
              Queue paused until {formatTo12h(activePauses[0].stopTime)}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.resumeBtn}
            onPress={() => handleCancelPause(activePauses[0].id)}
            activeOpacity={0.8}
          >
            <Text allowFontScaling={false} style={styles.resumeBtnText}>
              Resume Queue
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {selectedSchedule && queueState !== 'CLOSED' && (
        <UnconfirmedQueueBar
          scheduleId={selectedSchedule.id}
          date={getTodayDateStr()}
          freeTokens={selectedSchedule.remainingTokenCount}
          onChanged={reconnectQueue}
        />
      )}
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <StatusBarFill />
      {/* 1. Header */}
      <AppHeader title="Queue Management" inset={false} />

      {/* 2. Doctor Selector Tabs */}
      {doctors.length > 1 && (
        <View style={styles.doctorTabsWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.doctorTabsContent}
          >
            {doctors.map(doc => {
              const isSelected = doc.id === selectedDoctorId;
              return (
                <TouchableOpacity
                  key={doc.id}
                  style={[
                    styles.doctorTab,
                    isSelected && styles.doctorTabActive,
                  ]}
                  onPress={() => setSelectedDoctorId(doc.id)}
                  activeOpacity={0.8}
                >
                  <Text
                    allowFontScaling={false}
                    style={[
                      styles.doctorTabText,
                      isSelected && styles.doctorTabTextActive,
                    ]}
                    numberOfLines={1}
                  >
                    {doc.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* 4. Session Tab Strip */}
      {schedules.length > 0 && (
        <View style={styles.sessionTabBar}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.sessionTabBarContent}
          >
            {schedules.map(s => {
              const isActive = selectedSchedule?.id === s.id;
              return (
                <TouchableOpacity
                  key={s.id}
                  style={[
                    styles.sessionTab,
                    isActive && styles.sessionTabActive,
                  ]}
                  onPress={() => setSelectedSchedule(s)}
                  activeOpacity={0.8}
                >
                  <Text
                    allowFontScaling={false}
                    style={[
                      styles.sessionTabText,
                      isActive && styles.sessionTabTextActive,
                    ]}
                  >
                    {formatTo12h(s.startTime).toLowerCase()} –{' '}
                    {formatTo12h(s.stopTime).toLowerCase()}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* Doctor card, stats, controls and banners: fixed only when there's no list;
          with tokens they scroll away with the list so the list gets the screen */}
      {displayList.length === 0 || loadingSchedules || schedules.length === 0
        ? queueHeader
        : null}

      {/* Queue Patient List */}
      {loadingSchedules ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text allowFontScaling={false} style={styles.loadingText}>
            Loading schedules...
          </Text>
        </View>
      ) : schedules.length === 0 ? (
        <ScrollView
          contentContainerStyle={styles.centered}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
        >
          <View style={styles.emptyCircle}>
            <CalendarIcon
              width={SIZE(34)}
              height={SIZE(34)}
              color={colors.primary}
              stroke={colors.primary}
            />
          </View>
          <Text allowFontScaling={false} style={styles.emptyTitle}>
            No Schedule Today
          </Text>
          <Text allowFontScaling={false} style={styles.emptySubtitle}>
            {currentDoctor?.name
              ? `${currentDoctor.name} has no consultation sessions scheduled for today.`
              : 'No doctor schedule found for today.'}
          </Text>
        </ScrollView>
      ) : loadingQueue && displayList.length === 0 ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text allowFontScaling={false} style={styles.loadingText}>
            Syncing queue data...
          </Text>
        </View>
      ) : displayList.length === 0 ? (
        <ScrollView
          contentContainerStyle={styles.centered}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
        >
          <View style={styles.emptyCircle}>
            <QueueManagementIcon
              width={SIZE(34)}
              height={SIZE(34)}
              color={colors.primary}
              stroke={colors.primary}
            />
          </View>
          <Text allowFontScaling={false} style={styles.emptyTitle}>
            Queue is Empty
          </Text>
          <Text allowFontScaling={false} style={styles.emptySubtitle}>
            {'All patients have been consulted or no appointments booked yet.'}
          </Text>
        </ScrollView>
      ) : (
        <FlatList
          // Phones: token cards. Tablets: a table like the web.
          key={isWide ? 'table' : 'cards'}
          data={displayList}
          keyExtractor={item => item.id}
          renderItem={isWide ? renderQueueRow : renderQueueItem}
          ListHeaderComponent={
            <>
              <View style={styles.listHeader}>{queueHeader}</View>
              {isWide && tableHeader}
            </>
          }
          contentContainerStyle={[
            styles.queueList,
            isWide && styles.queueListTable,
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
        />
      )}

      {/* Patient action sheet (⋯) */}
      <TokenActionsSheet
        token={menuToken}
        onClose={() => setMenuToken(null)}
        onChanged={reconnectQueue}
        onPatched={(id, patch) =>
          setQueueData(prev => ({
            ...prev,
            appointments: prev.appointments.map(a =>
              a.id === id ? ({ ...a, ...patch } as QueueAppointment) : a,
            ),
          }))
        }
      />

      {/* 9. Sleek Pause Modal */}
      <Modal
        visible={showPauseModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowPauseModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={styles.modalIconWrap}>
                <InstantPauseIcon
                  width={SIZE(20)}
                  height={SIZE(20)}
                  stroke={colors.warning}
                  color={colors.warning}
                />
              </View>
              <View>
                <Text allowFontScaling={false} style={styles.modalTitle}>
                  Pause Consultation
                </Text>
                <Text allowFontScaling={false} style={styles.modalSubtitle}>
                  Patients in queue will be notified
                </Text>
              </View>
            </View>

            <Text allowFontScaling={false} style={styles.modalSectionLabel}>
              QUICK PAUSE
            </Text>
            <View style={styles.quickPauseRow}>
              {[15, 30, 45, 60].map(mins => (
                <TouchableOpacity
                  key={mins}
                  style={styles.quickPauseBtn}
                  onPress={() => handleQuickPause(mins)}
                  disabled={pauseSubmitting}
                  activeOpacity={0.8}
                >
                  <Text
                    allowFontScaling={false}
                    style={styles.quickPauseBtnText}
                  >
                    +{mins}m
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text allowFontScaling={false} style={styles.modalSectionLabel}>
              OR CUSTOM STOP TIME
            </Text>
            <TextInput
              allowFontScaling={false}
              style={styles.modalInput}
              placeholder="e.g. 14:30"
              placeholderTextColor={colors.placeholder}
              value={customStopTime}
              onChangeText={setCustomStopTime}
              keyboardType="numbers-and-punctuation"
            />

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setShowPauseModal(false)}
                disabled={pauseSubmitting}
              >
                <Text allowFontScaling={false} style={styles.modalCancelText}>
                  Cancel
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.modalSubmitBtn,
                  !customStopTime && { opacity: 0.6 },
                ]}
                onPress={() => handlePauseSubmit(customStopTime)}
                disabled={!customStopTime || pauseSubmitting}
                activeOpacity={0.85}
              >
                {pauseSubmitting ? (
                  <ActivityIndicator size="small" color={colors.white} />
                ) : (
                  <Text allowFontScaling={false} style={styles.modalSubmitText}>
                    Confirm Pause
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  qStats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: SIZE(12),
    borderWidth: 1,
    borderColor: '#E4ECFB',
    borderRadius: SIZE(10),
    backgroundColor: '#F5F8FF',
    overflow: 'hidden',
  },
  qCaretOpen: { transform: [{ rotate: '180deg' }] },
  heroRight: { flexDirection: 'row', alignItems: 'center', gap: SIZE(8) },
  heroDuration: { alignItems: 'flex-end' },
  heroDurationValue: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  heroDurationLabel: {
    fontSize: SIZE(10.5),
    fontFamily: fonts.regular,
    color: colors.textMuted,
  },
  qStat: {
    width: '50%',
    paddingVertical: SIZE(5),
    paddingHorizontal: SIZE(10),
    borderColor: '#E4ECFB',
    borderTopWidth: 1,
  },
  // Inner line between the two columns only (no double edge on the right)
  qStatLeft: { borderRightWidth: 1 },
  qStatWide: { width: '100%', borderTopWidth: 0 },
  // Doctor card + banners: even space between them, and below the last one
  headerStack: { gap: SIZE(10), paddingBottom: SIZE(10) },
  listHeader: {
    marginHorizontal: -SIZE(16),
    marginTop: -SIZE(8),
  },
  qStatLabel: {
    fontSize: SIZE(10.5),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
  },
  qStatValue: {
    fontSize: SIZE(12.5),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
    marginTop: SIZE(1),
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SIZE(6),
    marginTop: SIZE(8),
    paddingLeft: SIZE(4),
  },
  safe: {
    flex: 1,
    backgroundColor: '#F5F5F6',
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SIZE(24),
  },
  loadingText: {
    marginTop: SIZE(8),
    color: colors.textSecondary,
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
  },
  emptyCircle: {
    width: SIZE(80),
    height: SIZE(80),
    borderRadius: SIZE(40),
    backgroundColor: '#EEF4FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SIZE(16),
  },
  emptyTitle: {
    fontSize: SIZE(18),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  emptySubtitle: {
    fontSize: SIZE(13),
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: SIZE(4),
    paddingHorizontal: SIZE(24),
    lineHeight: SIZE(20),
  },

  // Header

  // Doctor Tabs
  doctorTabsWrap: {
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: '#EAECF0',
  },
  doctorTabsContent: {
    paddingHorizontal: SIZE(16),
    paddingVertical: SIZE(8),
    gap: SIZE(8),
  },
  doctorTab: {
    paddingVertical: SIZE(7),
    paddingHorizontal: SIZE(14),
    borderRadius: 999,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#EAECF0',
  },
  doctorTabActive: {
    borderColor: colors.primary,
    backgroundColor: '#E9F2FF',
  },
  doctorTabText: {
    fontSize: SIZE(13),
    color: colors.textSecondary,
    fontFamily: fonts.medium,
  },
  doctorTabTextActive: {
    color: colors.primary,
    fontFamily: fonts.semiBold,
  },

  // Session Tab Strip
  sessionTabBar: {
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: '#EAECF0',
  },
  sessionTabBarContent: {
    paddingHorizontal: SIZE(16),
    gap: SIZE(20),
  },
  sessionTab: {
    paddingVertical: SIZE(10),
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  sessionTabActive: {
    borderBottomColor: '#FF7B63',
  },
  sessionTabText: {
    fontSize: SIZE(13),
    fontFamily: fonts.medium,
    color: colors.textSecondary,
  },
  sessionTabTextActive: {
    fontFamily: fonts.semiBold,
    color: '#FF7B63',
  },

  // Hero Section
  heroCard: {
    backgroundColor: colors.white,
    paddingHorizontal: SIZE(16),
    paddingTop: SIZE(12),
    paddingBottom: SIZE(14),
    gap: SIZE(10),
    borderBottomWidth: 1,
    borderBottomColor: '#EAECF0',
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(12),
  },
  heroAvatar: {
    width: SIZE(46),
    height: SIZE(46),
    borderRadius: SIZE(23),
  },
  heroDoctorInfo: { flex: 1 },
  heroDoctorNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(8),
    flexWrap: 'nowrap',
  },
  heroDoctorName: {
    fontSize: SIZE(16),
    fontFamily: fonts.regular,
    color: '#0A0A0A',
    flexShrink: 1,
  },
  heroDoctorSpecialty: {
    fontSize: SIZE(11),
    color: colors.textSecondary,
    fontFamily: fonts.regular,
    marginTop: SIZE(2),
  },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(5),
    backgroundColor: '#ECFDF3',
    paddingHorizontal: SIZE(10),
    paddingVertical: SIZE(4),
    borderRadius: radius.full,
  },
  liveDotGreen: {
    width: SIZE(7),
    height: SIZE(7),
    borderRadius: SIZE(4),
    backgroundColor: '#16A34A',
  },
  liveBadgeText: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: '#16A34A',
  },
  heroBtnsRow: {
    flexDirection: 'row',
    gap: SIZE(8),
  },
  // Widths follow the label (Scheduled Pause is the longest), then share the spare room
  heroPill: {
    flexGrow: 1,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SIZE(4),
    paddingVertical: SIZE(9),
    paddingHorizontal: SIZE(10),
    borderRadius: radius.md,
    backgroundColor: '#F1F2F4',
    borderWidth: 1,
    borderColor: '#E8EAED',
  },
  heroPillActive: {},
  heroPillDisabled: {
    opacity: 0.45,
  },
  // Grey when it can't be pressed, instead of a washed-out green
  nextTokenBtnDisabled: {
    backgroundColor: '#D0D5DD',
  },
  sessionPrimaryBtn: {
    backgroundColor: colors.primary,
  },
  ctaRow: { flexDirection: 'row', gap: SIZE(8) },
  ctaClose: { width: 'auto', flex: 1, paddingVertical: SIZE(10) },
  ctaNext: { width: 'auto', flex: 1.6 },
  closeSessionBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    paddingVertical: SIZE(10),
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
  },
  closeSessionText: {
    fontSize: SIZE(14),
    fontFamily: fonts.semiBold,
    color: colors.danger,
  },
  sessionConnecting: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SIZE(8),
    paddingVertical: SIZE(12),
  },
  sessionConnectingText: {
    fontSize: SIZE(13),
    fontFamily: fonts.medium,
    color: '#64748B',
  },
  // Same colours as the web's "Session ended" badge
  closedBadge: {
    backgroundColor: '#F2F4F7',
  },
  closedDot: {
    backgroundColor: '#98A2B3',
  },
  closedBadgeText: {
    color: '#344054',
  },
  sessionBannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(12),
    paddingVertical: SIZE(12),
  },
  sessionBannerTitle: {
    fontSize: SIZE(14),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
    marginBottom: SIZE(2),
  },
  sessionBannerSub: {
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
    color: '#344054',
  },
  sessionBannerTime: { fontFamily: fonts.semiBold, color: colors.primary },
  sessionBannerHint: {
    fontSize: SIZE(12),
    fontFamily: fonts.regular,
    color: colors.textMuted,
    marginTop: SIZE(2),
  },
  flex1: { flex: 1 },
  sessionBanner: {
    marginHorizontal: SIZE(16),
    backgroundColor: '#EFF6FF',
    borderRadius: radius.md,
    paddingHorizontal: SIZE(14),
    paddingVertical: SIZE(10),
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  sessionBannerText: {
    fontSize: SIZE(12),
    lineHeight: SIZE(17),
    fontFamily: fonts.medium,
    color: '#1E40AF',
  },
  heroPillText: {
    fontSize: SIZE(12.5),
    flexShrink: 1,
    fontFamily: fonts.medium,
    color: '#32363E',
  },
  heroPillTextActive: {
    color: colors.white,
    fontFamily: fonts.semiBold,
  },
  nextTokenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SIZE(8),
    width: '100%',
    paddingVertical: SIZE(11),
    borderRadius: radius.md,
    backgroundColor: '#16A34A',
  },
  nextTokenText: {
    fontSize: SIZE(14),
    fontFamily: fonts.bold,
    color: colors.white,
  },

  // Pause Banner
  pauseBanner: {
    marginHorizontal: SIZE(16),
    backgroundColor: '#FFF7EC',
    borderRadius: radius.md,
    paddingHorizontal: SIZE(16),
    paddingVertical: SIZE(8),
    borderWidth: 1,
    borderColor: '#FED7AA',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pauseItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(4),
    flex: 1,
  },
  pauseText: {
    fontSize: SIZE(11),
    color: '#B54708',
    fontFamily: fonts.medium,
  },
  resumeBtn: {
    backgroundColor: '#F79009',
    paddingHorizontal: SIZE(12),
    paddingVertical: SIZE(5),
    borderRadius: radius.sm,
  },
  resumeBtnText: {
    fontSize: SIZE(11),
    color: colors.white,
    fontFamily: fonts.bold,
  },

  // Queue List
  // ── Tablet session header ──
  heroCardWide: { paddingTop: SIZE(14), gap: SIZE(14) },
  heroWideTop: { flexDirection: 'row', alignItems: 'center', gap: SIZE(16) },
  // Portrait: buttons get their own row under the doctor
  heroWideDoctorStacked: { flex: 0, minWidth: 0 },
  heroWideTopStacked: { flexDirection: 'column', alignItems: 'stretch' },
  heroWideActionsStacked: { flexWrap: 'nowrap', justifyContent: 'flex-start' },
  wideBtnStacked: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    paddingHorizontal: SIZE(12),
  },
  heroWideDoctor: {
    flex: 1,
    // Landscape: keep room for the name next to the buttons
    minWidth: SIZE(220),
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(12),
  },
  heroAvatarWide: { width: SIZE(52), height: SIZE(52), borderRadius: SIZE(26) },
  heroDoctorNameWide: { fontSize: SIZE(17), fontFamily: fonts.semiBold },
  heroWideActions: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: SIZE(8),
    flexShrink: 1,
  },
  // Buttons size to their label instead of stretching
  wideBtn: {
    flexGrow: 0,
    flexShrink: 0,
    width: 'auto',
    paddingHorizontal: SIZE(16),
  },
  sessionConnectingWide: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(8),
  },
  qStatsWide: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: '#E4ECFB',
    borderRadius: SIZE(10),
    backgroundColor: '#F5F8FF',
    overflow: 'hidden',
  },
  qStatWideCell: {
    flex: 1,
    paddingVertical: SIZE(8),
    paddingHorizontal: SIZE(12),
  },
  qStatWideDivider: { borderLeftWidth: 1, borderColor: '#E4ECFB' },
  qStatValueWide: { fontSize: SIZE(13.5) },
  statusStripWide: {
    backgroundColor: '#EFF8F0',
    paddingHorizontal: SIZE(16),
    paddingVertical: SIZE(10),
  },
  statusStripText: {
    fontSize: SIZE(13),
    fontFamily: fonts.medium,
    color: '#2E7D32',
  },
  // ── Tablet table ──
  queueListTable: { gap: 0 },
  qtRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SIZE(12),
    backgroundColor: colors.white,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: '#EAECF0',
  },
  qtHeaderRow: {
    backgroundColor: '#F9FAFB',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderTopLeftRadius: SIZE(14),
    borderTopRightRadius: SIZE(14),
    paddingVertical: SIZE(11),
    marginTop: SIZE(8),
  },
  qtHeaderText: {
    fontSize: SIZE(11),
    fontFamily: fonts.semiBold,
    color: colors.textSecondary,
    letterSpacing: 0.3,
  },
  qtBodyRow: {
    paddingVertical: SIZE(11),
    borderBottomWidth: 1,
    borderBottomColor: '#F2F4F7',
  },
  qtRowCurrent: { backgroundColor: '#F5F9FF' },
  qtLastRow: {
    borderBottomColor: '#EAECF0',
    borderBottomLeftRadius: SIZE(14),
    borderBottomRightRadius: SIZE(14),
  },
  qtCell: { paddingHorizontal: SIZE(6), alignItems: 'flex-start' },
  qtToken: { flex: 0.7 },
  qtPatient: { flex: 2.2 },
  qtPhone: { flex: 1.4 },
  qtTime: { flex: 1.2 },
  qtStatus: { flex: 1.2 },
  qtPayment: { flex: 1.4 },
  qtActions: { flex: 1.2 },
  qtPerson: { flexDirection: 'row', alignItems: 'center', gap: SIZE(8) },
  qtActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: SIZE(8),
  },
  qtConsult: { paddingVertical: SIZE(5), paddingHorizontal: SIZE(12) },
  qtFlex: { flex: 1 },
  qtTags: { flexDirection: 'row', marginTop: SIZE(3) },
  qtText: {
    fontSize: SIZE(13),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
  },
  qtSub: {
    fontSize: SIZE(11),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(1),
  },
  queueList: {
    paddingHorizontal: SIZE(16),
    paddingTop: SIZE(8),
    paddingBottom: SIZE(32),
    gap: SIZE(8),
  },
  queueCard: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    paddingVertical: SIZE(12),
    paddingHorizontal: SIZE(12),
    borderWidth: 1,
    borderColor: '#EAECF0',
  },
  queueCardCurrent: {
    borderColor: colors.primary,
    backgroundColor: '#F0F5FF',
  },
  queueCardCancelled: {
    opacity: 0.7,
  },
  queueCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(10),
  },

  // Token badge (bordered square, filled when current)
  tokenBox: {
    width: SIZE(34),
    height: SIZE(34),
    borderRadius: SIZE(8),
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tokenBoxCurrent: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  tokenNumText: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  tokenNumTextCurrent: {
    color: colors.white,
  },

  // Initials avatar
  patientAvatar: {
    width: SIZE(32),
    height: SIZE(32),
    borderRadius: SIZE(16),
    backgroundColor: '#EEF0F4',
  },

  // Patient info
  queueInfo: {
    flex: 1,
    minWidth: 0,
  },
  queuePatient: {
    fontSize: SIZE(14),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  queuePatientCancelled: {
    textDecorationLine: 'line-through',
    color: colors.textSecondary,
  },
  queueMeta: {
    fontSize: SIZE(12),
    color: colors.textSecondary,
    fontFamily: fonts.medium,
    marginTop: SIZE(2),
  },

  // Status badge (pill with dot)
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(5),
    paddingHorizontal: SIZE(8),
    paddingVertical: SIZE(3),
    borderRadius: radius.full,
  },
  statusDot: {
    width: SIZE(6),
    height: SIZE(6),
    borderRadius: SIZE(3),
  },
  statusText: {
    fontSize: SIZE(11),
    fontFamily: fonts.semiBold,
  },

  // Row actions
  queueCardActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: SIZE(8),
    marginTop: SIZE(10),
    paddingTop: SIZE(10),
    borderTopWidth: 1,
    borderTopColor: '#F2F4F7',
  },
  rowBtn: {
    paddingVertical: SIZE(7),
    paddingHorizontal: SIZE(14),
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    alignItems: 'center',
  },
  rowBtnPrimary: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  rowBtnText: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: '#344054',
  },
  rowBtnTextPrimary: {
    color: colors.white,
  },

  dotsBtn: {
    width: SIZE(28),
    height: SIZE(28),
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -SIZE(4),
  },

  // Patient action sheet
  sheetOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  sheetCard: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: SIZE(20),
    paddingTop: SIZE(20),
    paddingBottom: SIZE(32),
  },
  sheetTitle: {
    fontSize: SIZE(16),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  sheetSubtitle: {
    fontSize: SIZE(13),
    fontFamily: fonts.medium,
    color: colors.textSecondary,
    marginTop: SIZE(2),
    marginBottom: SIZE(12),
  },
  sheetOption: {
    paddingVertical: SIZE(14),
    borderTopWidth: 1,
    borderTopColor: '#F2F4F7',
  },
  sheetOptionText: {
    fontSize: SIZE(15),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  sheetOptionDanger: {
    color: '#D92D20',
  },
  sheetDismiss: {
    marginTop: SIZE(8),
    alignItems: 'center',
    borderRadius: radius.md,
    borderTopWidth: 0,
    backgroundColor: '#F2F4F7',
  },
  sheetDismissText: {
    fontSize: SIZE(15),
    fontFamily: fonts.semiBold,
    color: '#344054',
  },

  // Pause Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: SIZE(20),
  },
  modalCard: {
    width: '100%',
    maxWidth: SIZE(380),
    backgroundColor: colors.white,
    borderRadius: radius.xl,
    padding: SIZE(24),
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(12),
    marginBottom: SIZE(16),
  },
  modalIconWrap: {
    width: SIZE(44),
    height: SIZE(44),
    borderRadius: SIZE(22),
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    fontSize: SIZE(18),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  modalSubtitle: {
    fontSize: SIZE(11),
    color: colors.textSecondary,
    marginTop: SIZE(2),
  },
  modalSectionLabel: {
    fontSize: SIZE(10),
    fontFamily: fonts.bold,
    color: colors.textMuted,
    letterSpacing: 0.5,
    marginBottom: SIZE(4),
  },
  quickPauseRow: {
    flexDirection: 'row',
    gap: SIZE(8),
    marginBottom: SIZE(16),
  },
  quickPauseBtn: {
    flex: 1,
    paddingVertical: SIZE(10),
    backgroundColor: '#FFF7EC',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: '#FED7AA',
    alignItems: 'center',
  },
  quickPauseBtnText: {
    fontSize: SIZE(13),
    color: '#D97706',
    fontFamily: fonts.bold,
  },
  modalInput: {
    height: SIZE(46),
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: radius.md,
    paddingHorizontal: SIZE(12),
    fontSize: SIZE(15),
    color: colors.textPrimary,
    marginBottom: SIZE(20),
    backgroundColor: '#F8FAFC',
  },
  modalActions: {
    flexDirection: 'row',
    gap: SIZE(8),
    justifyContent: 'flex-end',
  },
  modalCancelBtn: {
    paddingVertical: SIZE(10),
    paddingHorizontal: SIZE(20),
    borderRadius: radius.md,
    backgroundColor: '#F1F5F9',
  },
  modalCancelText: {
    fontSize: SIZE(13),
    color: colors.textSecondary,
    fontFamily: fonts.semiBold,
  },
  modalSubmitBtn: {
    backgroundColor: '#D97706',
    paddingVertical: SIZE(10),
    paddingHorizontal: SIZE(24),
    borderRadius: radius.md,
  },
  modalSubmitText: {
    fontSize: SIZE(13),
    color: colors.white,
    fontFamily: fonts.bold,
  },
});

export default QueueScreen;
