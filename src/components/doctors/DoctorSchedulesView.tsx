// All doctors' sessions for a day or a week (Doctors → Schedules tab).
// Managers and staff can edit any date from today on: one date, leave, or the weekly schedule.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useAppContext } from '../../context/AppContext';
import { getDoctorSchedules, parseApiError, updateDoctorSchedule } from '../../services/api';
import type { ScheduleDay, ScheduleDoctor, ScheduleSession } from '../../services/types';
import { colors, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import { todayISO, toISODate } from '../../utils/format';
import { Segmented } from '../forms';
import { Chips } from '../ui';
import DateScheduleSheet, { fmtLong, fmtShort, leaveLabel, weekdayOf } from './DateScheduleSheet';
import { to12h } from './ShiftRows';
import WeeklyScheduleSheet from './WeeklyScheduleSheet';
import GridFlatList from '../GridFlatList';

const doctorProfileImg = require('../../assets/images/doctor-profile.png');

type StatusFilter = 'All' | 'Available' | 'On Leave' | 'No Session';
type ViewMode = 'Day' | 'Week';

const parse = (k: string) => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (k: string, n: number) => {
  const d = parse(k);
  d.setDate(d.getDate() + n);
  return toISODate(d);
};
/** Monday of that week */
const startOfWeek = (k: string) => addDays(k, -((parse(k).getDay() + 6) % 7));
const emptyDay = (date: string): ScheduleDay => ({
  date,
  dayOfWeek: weekdayOf(date),
  status: 'none',
  leave: null,
  sessions: [],
});
const activeSessions = (day: ScheduleDay) => day.sessions.filter(s => !s.onLeave);

const DoctorSchedulesView: React.FC = () => {
  const { activeContext } = useAppContext();
  const medicalCenterId = activeContext?.medicalCenter.id;
  const canEdit = (activeContext?.role ?? '').toLowerCase() !== 'doctor';
  const TODAY = todayISO();
  const TOMORROW = addDays(TODAY, 1);

  const [date, setDate] = useState(TOMORROW);
  const [view, setView] = useState<ViewMode>('Day');
  const [search, setSearch] = useState('');
  const [specialty, setSpecialty] = useState('All');
  const [status, setStatus] = useState<StatusFilter>('All');
  const [doctors, setDoctors] = useState<ScheduleDoctor[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [editing, setEditing] = useState<{ doctor: ScheduleDoctor; day: ScheduleDay } | null>(null);
  const [weekly, setWeekly] = useState<{ doctor: ScheduleDoctor; focusDay: string } | null>(null);

  const weekDates = useMemo(() => {
    const ws = startOfWeek(date);
    return Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  }, [date]);
  const rangeStart = view === 'Week' ? weekDates[0] : date;
  const rangeEnd = view === 'Week' ? weekDates[6] : date;

  const load = useCallback(
    async (isRefresh = false) => {
      if (!medicalCenterId) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setLoadError('');
      try {
        const res = await getDoctorSchedules({ startDate: rangeStart, endDate: rangeEnd, medicalCenterId });
        setDoctors(res.success ? res.data.doctors : []);
      } catch (err) {
        setDoctors([]);
        setLoadError(parseApiError(err, 'Failed to load schedules.').message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [rangeStart, rangeEnd, medicalCenterId],
  );

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  const specialties = useMemo(
    () => [
      'All',
      ...Array.from(new Set(doctors.map(d => d.specialty?.name).filter((s): s is string => !!s))).sort(),
    ],
    [doctors],
  );

  const dayOf = (doc: ScheduleDoctor, k: string) => doc.days.find(d => d.date === k) ?? emptyDay(k);
  const matchesBase = (doc: ScheduleDoctor) =>
    (specialty === 'All' || doc.specialty?.name === specialty) &&
    (!search.trim() || doc.name.toLowerCase().includes(search.trim().toLowerCase()));
  const statusMatch = (day: ScheduleDay) =>
    status === 'All' ||
    (status === 'Available' && activeSessions(day).length > 0) ||
    (status === 'On Leave' && (day.status === 'leave' || day.status === 'partial_leave')) ||
    (status === 'No Session' && day.status === 'none');

  const dayRowsAll = doctors.filter(matchesBase).map(doctor => ({ doctor, day: dayOf(doctor, date) }));
  const rank = (d: ScheduleDay) => (activeSessions(d).length ? 0 : d.status === 'none' ? 2 : 1);
  const dayRows = dayRowsAll
    .filter(r => statusMatch(r.day))
    .sort(
      (a, b) =>
        rank(a.day) - rank(b.day) ||
        (activeSessions(a.day)[0]?.startTime ?? '').localeCompare(activeSessions(b.day)[0]?.startTime ?? ''),
    );
  const stats = dayRowsAll.reduce(
    (acc, { day }) => {
      const act = activeSessions(day);
      if (act.length) acc.available++;
      if (day.status === 'leave' || day.status === 'partial_leave') acc.leave++;
      acc.sessions += act.length;
      acc.booked += act.reduce((n, s) => n + s.bookedCount, 0);
      acc.capacity += act.reduce((n, s) => n + s.tokenLimit, 0);
      return acc;
    },
    { available: 0, leave: 0, sessions: 0, booked: 0, capacity: 0 },
  );
  const weekDoctors = doctors
    .filter(matchesBase)
    .filter(d => status === 'All' || weekDates.some(k => statusMatch(dayOf(d, k))));

  const openEdit = (doctor: ScheduleDoctor, k: string) => {
    if (!canEdit || k < TODAY) return;
    setEditing({ doctor, day: dayOf(doctor, k) });
  };

  const onSaved = (msg: string) => {
    setEditing(null);
    setReloadKey(k => k + 1);
    Alert.alert('Saved', msg);
  };

  const sessionTag = (s: ScheduleSession) =>
    s.source === 'override' ? ' · Changed' : s.source === 'one_off' ? ' · Extra' : '';

  const statusPill = (day: ScheduleDay) => {
    const map = {
      available: { label: 'Available', bg: '#ECFDF3', text: '#027A48' },
      partial_leave: { label: leaveLabel(day.leave), bg: '#FFFAEB', text: '#B54708' },
      leave: { label: 'On leave', bg: '#FEF3F2', text: '#B42318' },
      none: { label: 'Not scheduled', bg: '#F2F4F7', text: '#475467' },
    }[day.status];
    return (
      <View style={st.pills}>
        <View style={[st.pill, { backgroundColor: map.bg }]}>
          <Text allowFontScaling={false} style={[st.pillText, { color: map.text }]}>
            {map.label}
          </Text>
        </View>
        {day.leave?.status === 'Pending' && (
          <View style={[st.pill, { backgroundColor: '#EFF8FF' }]}>
            <Text allowFontScaling={false} style={[st.pillText, { color: '#175CD3' }]}>
              Leave pending
            </Text>
          </View>
        )}
      </View>
    );
  };

  const header = (
    <View style={st.controls}>
      <View style={st.rowBetween}>
        <Chips
          options={[
            { value: TODAY, label: 'Today' },
            { value: TOMORROW, label: 'Tomorrow' },
          ]}
          value={date}
          onChange={setDate}
        />
        <View style={st.viewToggle}>
          <Segmented
            options={[
              { value: 'Day', label: 'Day' },
              { value: 'Week', label: 'Week' },
            ]}
            value={view}
            onChange={setView}
          />
        </View>
      </View>
      <View style={st.dateNav}>
        <TouchableOpacity onPress={() => setDate(addDays(date, view === 'Week' ? -7 : -1))} style={st.navBtn}>
          <Text allowFontScaling={false} style={st.navText}>
            ‹
          </Text>
        </TouchableOpacity>
        <Text allowFontScaling={false} style={st.dateTitle} numberOfLines={1}>
          {view === 'Day' ? fmtLong(date) : `Week of ${fmtShort(weekDates[0])} – ${fmtShort(weekDates[6])}`}
        </Text>
        <TouchableOpacity onPress={() => setDate(addDays(date, view === 'Week' ? 7 : 1))} style={st.navBtn}>
          <Text allowFontScaling={false} style={st.navText}>
            ›
          </Text>
        </TouchableOpacity>
      </View>
      <TextInput
        allowFontScaling={false}
        style={st.search}
        value={search}
        onChangeText={setSearch}
        placeholder="Search doctor"
        placeholderTextColor={colors.placeholder}
        autoCorrect={false}
      />
      {specialties.length > 2 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Chips
            options={specialties.map(s => ({ value: s, label: s === 'All' ? 'All specialties' : s }))}
            value={specialty}
            onChange={setSpecialty}
          />
        </ScrollView>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <Chips
          options={(['All', 'Available', 'On Leave', 'No Session'] as StatusFilter[]).map(f => ({ value: f, label: f }))}
          value={status}
          onChange={setStatus}
        />
      </ScrollView>
      {view === 'Day' && !loading && !loadError && (
        <View style={st.stats}>
          {[
            ['Available', String(stats.available)],
            ['Sessions', String(stats.sessions)],
            ['Booked', `${stats.booked}/${stats.capacity}`],
            ['On leave', String(stats.leave)],
          ].map(([label, value]) => (
            <View key={label} style={st.stat}>
              <Text allowFontScaling={false} style={st.statValue}>
                {value}
              </Text>
              <Text allowFontScaling={false} style={st.statLabel}>
                {label}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );

  const renderDayRow = ({ item: { doctor, day } }: { item: { doctor: ScheduleDoctor; day: ScheduleDay } }) => {
    const editable = canEdit && date >= TODAY;
    return (
      <TouchableOpacity
        style={[st.card, !activeSessions(day).length && st.cardMuted]}
        onPress={() => openEdit(doctor, date)}
        disabled={!editable}
        activeOpacity={0.8}
      >
        <View style={st.cardHead}>
          <Image source={doctor.profilePicture ? { uri: doctor.profilePicture } : doctorProfileImg} style={st.avatar} />
          <View style={st.flex}>
            <Text allowFontScaling={false} style={st.docName} numberOfLines={1}>
              {doctor.name}
            </Text>
            <Text allowFontScaling={false} style={st.docSpec} numberOfLines={1}>
              {doctor.specialty?.name ?? '—'}
            </Text>
          </View>
          {statusPill(day)}
        </View>
        {day.sessions.length === 0 ? (
          <Text allowFontScaling={false} style={st.muted}>
            {day.status === 'leave' ? 'On leave' : 'No session'}
          </Text>
        ) : (
          day.sessions.map(s => {
            const pct = s.tokenLimit ? Math.min(100, Math.round((s.bookedCount / s.tokenLimit) * 100)) : 0;
            return (
              <View key={s.id} style={st.session}>
                <Text
                  allowFontScaling={false}
                  style={[st.sessionTime, s.onLeave && st.strike]}
                  numberOfLines={1}
                >
                  {to12h(s.startTime)} – {to12h(s.stopTime)}
                  {sessionTag(s)}
                  {s.sessionStatus === 'live' ? ' · Live' : ''}
                </Text>
                {s.onLeave ? (
                  <Text allowFontScaling={false} style={st.muted}>
                    Leave{s.bookedCount ? ` · ${s.bookedCount} booked` : ''}
                  </Text>
                ) : (
                  <View style={st.bookingRow}>
                    <View style={st.bar}>
                      <View
                        style={[
                          st.barFill,
                          { width: `${pct}%` },
                          pct >= 100 ? st.barFull : pct >= 80 ? st.barHigh : null,
                        ]}
                      />
                    </View>
                    <Text allowFontScaling={false} style={st.bookingText}>
                      {s.bookedCount}/{s.tokenLimit}
                      {s.remainingTokenCount <= 0 ? ' · Full' : ` · ${s.remainingTokenCount} left`}
                    </Text>
                  </View>
                )}
              </View>
            );
          })
        )}
        {editable && (
          <Text allowFontScaling={false} style={st.editHint}>
            Tap to edit
          </Text>
        )}
      </TouchableOpacity>
    );
  };

  const renderWeekRow = ({ item: doc }: { item: ScheduleDoctor }) => (
    <View style={st.card}>
      <Text allowFontScaling={false} style={st.docName} numberOfLines={1}>
        {doc.name}
      </Text>
      <Text allowFontScaling={false} style={st.docSpec} numberOfLines={1}>
        {doc.specialty?.name ?? '—'}
      </Text>
      <View style={st.weekGrid}>
        {weekDates.map(k => {
          const day = dayOf(doc, k);
          const editable = canEdit && k >= TODAY;
          return (
            <TouchableOpacity
              key={k}
              style={[st.weekCell, k === TODAY && st.weekToday, !statusMatch(day) && st.dim]}
              onPress={() => openEdit(doc, k)}
              onLongPress={() => {
                setDate(k);
                setView('Day');
              }}
              disabled={!editable}
            >
              <Text allowFontScaling={false} style={st.weekDay}>
                {weekdayOf(k).slice(0, 3)}
              </Text>
              <Text allowFontScaling={false} style={st.weekDate}>
                {Number(k.slice(8))}
              </Text>
              {day.status === 'leave' ? (
                <Text allowFontScaling={false} style={st.weekLeave}>
                  Leave
                </Text>
              ) : day.status === 'none' ? (
                <Text allowFontScaling={false} style={st.weekNone}>
                  —
                </Text>
              ) : (
                day.sessions.map(s => (
                  <Text
                    key={s.id}
                    allowFontScaling={false}
                    style={[st.weekShift, s.source !== 'weekly' && st.weekOverride, s.onLeave && st.strike]}
                  >
                    {to12h(s.startTime).replace(':00', '').replace(' ', '')}
                  </Text>
                ))
              )}
              {day.leave?.status === 'Pending' && (
                <Text allowFontScaling={false} style={st.weekPending}>
                  pending
                </Text>
              )}
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );

  const refresh = <RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.primary} />;

  return (
    <View style={st.flex}>
      {loading ? (
        <ScrollView contentContainerStyle={st.list} keyboardShouldPersistTaps="handled">
          {header}
          <ActivityIndicator style={st.loader} size="large" color={colors.primary} />
        </ScrollView>
      ) : loadError ? (
        <ScrollView contentContainerStyle={st.list} keyboardShouldPersistTaps="handled">
          {header}
          <View style={st.errorBox}>
            <Text allowFontScaling={false} style={st.errorText}>
              {loadError}
            </Text>
            <TouchableOpacity onPress={() => setReloadKey(k => k + 1)}>
              <Text allowFontScaling={false} style={st.retry}>
                Retry
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      ) : view === 'Day' ? (
        <GridFlatList
          data={dayRows}
          keyExtractor={r => r.doctor.id}
          renderItem={renderDayRow}
          ListHeaderComponent={header}
          ListEmptyComponent={
            <Text allowFontScaling={false} style={st.empty}>
              No doctors match. Try a different date or clear the filters.
            </Text>
          }
          contentContainerStyle={st.list}
          refreshControl={refresh}
          keyboardShouldPersistTaps="handled"
        />
      ) : (
        <FlatList
          data={weekDoctors}
          keyExtractor={d => d.id}
          renderItem={renderWeekRow}
          ListHeaderComponent={
            <>
              {header}
              <Text allowFontScaling={false} style={st.legend}>
                Blue = changed or extra for that date.{canEdit ? ' Tap a day to edit, long-press to open it.' : ' Long-press a day to open it.'}
              </Text>
            </>
          }
          ListEmptyComponent={
            <Text allowFontScaling={false} style={st.empty}>
              No doctors match.
            </Text>
          }
          contentContainerStyle={st.list}
          refreshControl={refresh}
          keyboardShouldPersistTaps="handled"
        />
      )}

      <DateScheduleSheet
        target={editing}
        onClose={() => setEditing(null)}
        onSaved={onSaved}
        onOpenWeekly={(doctor, weekday) => {
          setEditing(null);
          setWeekly({ doctor, focusDay: weekday });
        }}
      />
      <WeeklyScheduleSheet
        visible={!!weekly}
        schedules={weekly?.doctor.weeklySchedule ?? []}
        focusDay={weekly?.focusDay}
        subtitle={weekly?.doctor.name}
        onClose={() => setWeekly(null)}
        onSave={async body => {
          if (!weekly) return;
          await updateDoctorSchedule(weekly.doctor.id, body);
          const name = weekly.doctor.name;
          setWeekly(null);
          setReloadKey(k => k + 1);
          Alert.alert('Saved', `Weekly schedule updated for ${name}`);
        }}
      />
    </View>
  );
};

const st = StyleSheet.create({
  flex: { flex: 1 },
  list: { padding: SIZE(16), gap: SIZE(12), paddingBottom: SIZE(40) },
  controls: { gap: SIZE(10), marginBottom: SIZE(4) },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SIZE(8) },
  viewToggle: { width: SIZE(130) },
  dateNav: { flexDirection: 'row', alignItems: 'center', gap: SIZE(8) },
  navBtn: {
    width: SIZE(36),
    height: SIZE(36),
    borderRadius: SIZE(8),
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navText: { fontSize: SIZE(20), color: colors.textPrimary, fontFamily: fonts.bold, marginTop: -2 },
  dateTitle: { flex: 1, textAlign: 'center', fontSize: SIZE(14), fontFamily: fonts.bold, color: colors.textPrimary },
  search: {
    height: SIZE(42),
    borderWidth: 1,
    borderColor: '#EAECF0',
    borderRadius: SIZE(10),
    backgroundColor: colors.white,
    paddingHorizontal: SIZE(12),
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
    color: colors.textPrimary,
  },
  stats: { flexDirection: 'row', gap: SIZE(8) },
  stat: {
    flex: 1,
    backgroundColor: colors.white,
    borderRadius: SIZE(10),
    borderWidth: 1,
    borderColor: '#EAECF0',
    paddingVertical: SIZE(8),
    alignItems: 'center',
  },
  statValue: { fontSize: SIZE(15), fontFamily: fonts.bold, color: colors.textPrimary },
  statLabel: { fontSize: SIZE(10), fontFamily: fonts.medium, color: colors.textSecondary, marginTop: 2 },
  card: {
    backgroundColor: colors.white,
    borderRadius: SIZE(14),
    borderWidth: 1,
    borderColor: '#EAECF0',
    padding: SIZE(14),
    gap: SIZE(8),
  },
  cardMuted: { opacity: 0.75 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: SIZE(10) },
  avatar: { width: SIZE(40), height: SIZE(40), borderRadius: SIZE(20), backgroundColor: '#EDF4FE' },
  docName: { fontSize: SIZE(14), fontFamily: fonts.semiBold, color: colors.textPrimary },
  docSpec: { fontSize: SIZE(12), fontFamily: fonts.regular, color: colors.textSecondary },
  pills: { alignItems: 'flex-end', gap: SIZE(4) },
  pill: { borderRadius: 999, paddingHorizontal: SIZE(8), paddingVertical: SIZE(3) },
  pillText: { fontSize: SIZE(10), fontFamily: fonts.bold },
  session: { gap: SIZE(4) },
  sessionTime: { fontSize: SIZE(13), fontFamily: fonts.semiBold, color: colors.textPrimary },
  strike: { textDecorationLine: 'line-through', color: colors.textMuted },
  bookingRow: { flexDirection: 'row', alignItems: 'center', gap: SIZE(8) },
  bar: { flex: 1, height: SIZE(6), borderRadius: 3, backgroundColor: '#F2F4F7', overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: colors.primary },
  barHigh: { backgroundColor: colors.warning },
  barFull: { backgroundColor: colors.danger },
  bookingText: { fontSize: SIZE(11), fontFamily: fonts.medium, color: colors.textSecondary },
  muted: { fontSize: SIZE(12), fontFamily: fonts.regular, color: colors.textMuted },
  editHint: { fontSize: SIZE(11), fontFamily: fonts.semiBold, color: colors.primary, textAlign: 'right' },
  weekGrid: { flexDirection: 'row', gap: SIZE(4), marginTop: SIZE(4) },
  weekCell: {
    flex: 1,
    minHeight: SIZE(70),
    borderRadius: SIZE(8),
    borderWidth: 1,
    borderColor: '#EAECF0',
    paddingVertical: SIZE(4),
    alignItems: 'center',
    gap: 2,
  },
  weekToday: { borderColor: colors.primary },
  dim: { opacity: 0.35 },
  weekDay: { fontSize: SIZE(9), fontFamily: fonts.semiBold, color: colors.textSecondary },
  weekDate: { fontSize: SIZE(12), fontFamily: fonts.bold, color: colors.textPrimary },
  weekShift: { fontSize: SIZE(9), fontFamily: fonts.medium, color: colors.textPrimary },
  weekOverride: { color: colors.primary, fontFamily: fonts.bold },
  weekLeave: { fontSize: SIZE(9), fontFamily: fonts.bold, color: colors.danger },
  weekNone: { fontSize: SIZE(11), color: colors.textMuted },
  weekPending: { fontSize: SIZE(8), color: '#175CD3' },
  legend: { fontSize: SIZE(11), fontFamily: fonts.regular, color: colors.textSecondary, marginTop: SIZE(4) },
  loader: { marginTop: SIZE(40) },
  errorBox: { alignItems: 'center', gap: SIZE(8), marginTop: SIZE(30) },
  errorText: { fontSize: SIZE(13), fontFamily: fonts.semiBold, color: colors.danger, textAlign: 'center' },
  retry: { fontSize: SIZE(13), fontFamily: fonts.bold, color: colors.primary },
  empty: { textAlign: 'center', marginTop: SIZE(30), fontSize: SIZE(13), fontFamily: fonts.regular, color: colors.textSecondary },
});

export default DoctorSchedulesView;
