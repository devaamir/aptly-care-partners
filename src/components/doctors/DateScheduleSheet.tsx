// Edit one doctor's sessions for one date ("Only this date"), mark or cancel
// leave that day, or reset the date to the regular weekly schedule.
// A 409 BOOKINGS_AFFECTED asks before saving again with force.
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  applyLeave,
  cancelLeave,
  parseApiError,
  resetDoctorScheduleForDate,
  updateDoctorScheduleForDate,
} from '../../services/api';
import type {
  DateScheduleRequest,
  DateScheduleResponse,
  LeaveSession,
  ScheduleDay,
  ScheduleDoctor,
} from '../../services/types';
import { colors, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import {
  ActionButton,
  Chips,
  ErrorBanner,
  Field,
  InfoBanner,
  Sheet,
  uiStyles,
} from '../ui';
import ShiftRows, {
  hm,
  hms,
  humanizeTimes,
  validateShifts,
  type ShiftRow,
} from './ShiftRows';

type LeaveChoice = 'full' | LeaveSession;

export const leaveLabel = (l: ScheduleDay['leave']) =>
  !l
    ? ''
    : l.isHalfDay
    ? `${l.session === 'morning' ? 'Morning' : 'Afternoon'} leave`
    : 'Full-day leave';

const parse = (k: string) => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const fmtLong = (k: string) =>
  parse(k).toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
export const fmtShort = (k: string) =>
  parse(k).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
export const weekdayOf = (k: string) =>
  [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ][parse(k).getDay()];

const isBookingsAffected = (err: unknown) => {
  const e = parseApiError(err);
  return e.status === 409 && e.code === 'BOOKINGS_AFFECTED';
};

interface Props {
  target: { doctor: ScheduleDoctor; day: ScheduleDay } | null;
  onClose: () => void;
  /** Saved: reload the list and show the message */
  onSaved: (message: string) => void;
  /** "Every <weekday>": open the weekly sheet */
  onOpenWeekly: (doctor: ScheduleDoctor, weekday: string) => void;
}

const DateScheduleSheet: React.FC<Props> = ({
  target,
  onClose,
  onSaved,
  onOpenWeekly,
}) => {
  const [rows, setRows] = useState<ShiftRow[]>([]);
  const [leaveChoice, setLeaveChoice] = useState<LeaveChoice>('full');
  const [leaveReason, setLeaveReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState<{
    message: string;
    run: () => Promise<void>;
  } | null>(null);

  useEffect(() => {
    if (!target) return;
    setRows(
      target.day.sessions.map(s => ({
        id: s.id,
        startTime: hm(s.startTime),
        stopTime: hm(s.stopTime),
        tokenLimit: s.tokenLimit,
      })),
    );
    setLeaveChoice('full');
    setLeaveReason('');
    setError('');
    setConfirm(null);
    setBusy(false);
  }, [target]);

  if (!target) return null;
  const { doctor, day } = target;

  const withBookingsConfirm = async (
    call: (force: boolean) => Promise<DateScheduleResponse>,
    okMsg: string,
  ) => {
    setBusy(true);
    setError('');
    try {
      await call(false);
      onSaved(okMsg);
    } catch (err) {
      if (isBookingsAffected(err)) {
        setConfirm({
          message: humanizeTimes(
            parseApiError(err, 'Some patients are booked in this session.')
              .message,
          ),
          run: async () => {
            setBusy(true);
            try {
              await call(true);
              onSaved(okMsg);
            } catch (e) {
              setConfirm(null);
              setError(
                humanizeTimes(parseApiError(e, 'Failed to save.').message),
              );
            } finally {
              setBusy(false);
            }
          },
        });
      } else {
        setError(humanizeTimes(parseApiError(err, 'Failed to save.').message));
      }
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    const v = validateShifts(rows);
    if (v.error) {
      setError(v.error);
      return;
    }
    const original = new Map(day.sessions.map(s => [s.id, s]));
    const body: Omit<DateScheduleRequest, 'force'> = {
      toAdd: [],
      toUpdate: [],
      toRemove: [],
    };
    const kept = new Set<string>();
    for (const s of v.rows) {
      const row = {
        startTime: hms(s.startTime),
        stopTime: hms(s.stopTime),
        tokenLimit: s.tokenLimit,
      };
      if (!s.id) {
        body.toAdd.push(row);
        continue;
      }
      kept.add(s.id);
      const o = original.get(s.id);
      if (
        !o ||
        hm(o.startTime) !== s.startTime ||
        hm(o.stopTime) !== s.stopTime ||
        o.tokenLimit !== row.tokenLimit
      ) {
        body.toUpdate.push({ id: s.id, ...row });
      }
    }
    body.toRemove = day.sessions.map(s => s.id).filter(id => !kept.has(id));
    if (!body.toAdd.length && !body.toUpdate.length && !body.toRemove.length) {
      onClose();
      return;
    }
    withBookingsConfirm(
      force =>
        updateDoctorScheduleForDate(doctor.id, day.date, { ...body, force }),
      `Updated ${fmtShort(day.date)} for ${doctor.name}`,
    );
  };

  const reset = () =>
    withBookingsConfirm(
      force => resetDoctorScheduleForDate(doctor.id, day.date, force),
      `${fmtShort(day.date)} reset to the regular schedule`,
    );

  const markLeave = async () => {
    setBusy(true);
    setError('');
    try {
      await applyLeave({
        doctorId: doctor.id,
        startDate: day.date,
        endDate: day.date,
        isHalfDay: leaveChoice !== 'full',
        session: leaveChoice === 'full' ? null : leaveChoice,
        reason: leaveReason.trim() || 'Marked from Doctor Schedules',
      });
      onSaved(`Leave added for ${doctor.name} on ${fmtShort(day.date)}`);
    } catch (err) {
      setError(parseApiError(err, 'Failed to mark leave.').message);
    } finally {
      setBusy(false);
    }
  };

  const unmarkLeave = async () => {
    if (!day.leave) return;
    setBusy(true);
    setError('');
    try {
      await cancelLeave(day.leave.id);
      onSaved(`Leave cancelled for ${doctor.name} on ${fmtShort(day.date)}`);
    } catch (err) {
      setError(parseApiError(err, 'Failed to cancel leave.').message);
    } finally {
      setBusy(false);
    }
  };

  const changed = day.sessions.some(s => s.source !== 'weekly');

  return (
    <Sheet
      visible
      title="Edit schedule"
      subtitle={`${doctor.name} · ${fmtLong(day.date)}`}
      onClose={busy ? () => {} : onClose}
      footer={
        confirm ? (
          <>
            <ActionButton
              label="Go back"
              variant="outline"
              onPress={() => setConfirm(null)}
              disabled={busy}
            />
            <ActionButton
              label="Continue anyway"
              variant="danger"
              onPress={confirm.run}
              loading={busy}
            />
          </>
        ) : (
          <>
            <ActionButton
              label="Cancel"
              variant="outline"
              onPress={onClose}
              disabled={busy}
            />
            <ActionButton label="Save" onPress={save} loading={busy} />
          </>
        )
      }
    >
      {confirm ? (
        <>
          <InfoBanner
            tone="warning"
            message={`Patients are booked. ${confirm.message}`}
          />
          <Text allowFontScaling={false} style={uiStyles.muted}>
            Patients in removed sessions will be cancelled and notified.
            Shortened sessions keep their bookings.
          </Text>
        </>
      ) : (
        <>
          <Text allowFontScaling={false} style={uiStyles.sectionTitle}>
            Leave
          </Text>
          {day.leave ? (
            <View style={uiStyles.rowBetween}>
              <Text allowFontScaling={false} style={uiStyles.body}>
                {leaveLabel(day.leave)} · {day.leave.status}
              </Text>
              <TouchableOpacity onPress={unmarkLeave} disabled={busy}>
                <Text allowFontScaling={false} style={st.danger}>
                  Cancel leave
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={st.gap}>
              <Chips
                options={[
                  { value: 'full', label: 'Full day' },
                  { value: 'morning', label: 'Morning' },
                  { value: 'afternoon', label: 'Afternoon' },
                ]}
                value={leaveChoice}
                onChange={v => setLeaveChoice(v as LeaveChoice)}
              />
              <Field
                value={leaveReason}
                onChangeText={setLeaveReason}
                placeholder="Reason (optional)"
              />
              <ActionButton
                label="Mark leave"
                variant="secondary"
                onPress={markLeave}
                disabled={busy}
              />
            </View>
          )}

          <View style={uiStyles.divider} />
          <Text allowFontScaling={false} style={uiStyles.sectionTitle}>
            Sessions on {fmtShort(day.date)} only
          </Text>
          <Text allowFontScaling={false} style={uiStyles.muted}>
            One-time change. The regular schedule stays the same.
          </Text>
          <ShiftRows rows={rows} onChange={setRows} />
          <TouchableOpacity
            onPress={() => onOpenWeekly(doctor, weekdayOf(day.date))}
          >
            <Text allowFontScaling={false} style={st.link}>
              Change every {weekdayOf(day.date)} instead →
            </Text>
          </TouchableOpacity>
          {changed && (
            <TouchableOpacity onPress={reset} disabled={busy}>
              <Text allowFontScaling={false} style={st.link}>
                Reset to regular schedule
              </Text>
            </TouchableOpacity>
          )}
        </>
      )}
      <ErrorBanner message={error} />
    </Sheet>
  );
};

const st = StyleSheet.create({
  gap: { gap: SIZE(10) },
  link: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.primary,
  },
  danger: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.danger,
  },
});

export default DateScheduleSheet;
