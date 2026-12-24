// Confirm / Log call / Move / Cancel for one unconfirmed ("call me on the day") booking.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useAppContext } from '../../context/AppContext';
import { useFeatures } from '../../context/FeaturesContext';
import {
  cancelUnconfirmedBooking,
  confirmUnconfirmedBooking,
  getDoctorSchedule,
  logUnconfirmedCall,
  updateUnconfirmedBooking,
} from '../../services/api';
import type {
  Appointment,
  CreatedAppointment,
  DoctorSchedule,
  UnconfirmedBooking,
  UnconfirmedCallResult,
  UnconfirmedCancelReason,
} from '../../services/types';
import { fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import { formatTime12h, todayISO } from '../../utils/format';
import {
  CALL_RESULT_LABELS,
  CANCEL_REASON_LABELS,
  UNCONFIRMED_NOTE_MAX,
  dayLabel,
  parseUnconfirmedError,
  sessionLabel,
  shouldRefreshAfter,
  timeAgo,
} from '../../utils/unconfirmed';
import { ActionButton, Chips, DateField, ErrorBanner, Field, InfoBanner, Label, Sheet, uiStyles } from '../ui';

type MoveBody = { doctorScheduleId?: string; appointmentDate?: string; note?: string | null };
type Mode = { kind: 'call' } | { kind: 'cancel'; reason: UnconfirmedCancelReason | null } | { kind: 'move' } | null;

/** An "unconfirmed" row of the appointments list, as a booking */
export const bookingFromRow = (a: Appointment): UnconfirmedBooking | null => {
  const u = a.unconfirmed;
  if (!u) return null;
  return {
    id: a.id,
    status: u.status,
    appointmentDate: a.appointmentDate.slice(0, 10),
    note: u.note,
    callAttempts: u.callAttempts,
    lastCallResult: u.lastCallResult,
    lastCalledAt: u.lastCalledAt,
    patient: {
      id: a.patient?.id,
      name: a.patient?.name,
      phoneNumber: a.patient?.phoneNumber,
      gender: a.patient?.gender ?? null,
      dateOfBirth: a.patient?.dateOfBirth ?? null,
    },
    doctor: { id: a.doctor?.id ?? '', name: a.doctor?.name ?? '' },
    schedule: { id: a.schedule?.id, startTime: a.schedule?.startTime, stopTime: a.schedule?.stopTime },
    appointment: u.appointment ? { ...u.appointment, tokenStatus: 'pending' } : null,
    creator: a.creator ? { id: a.creator.id, name: a.creator.name } : null,
    createdRole: a.creatorRole,
    createdAt: a.createdAt,
    confirmedAt: u.confirmedAt,
    cancelledAt: null,
    cancelReason: u.cancelReason,
    cancelNote: u.cancelNote,
    expiredAt: u.expiredAt,
    sessionUnavailable: u.sessionUnavailable,
    reason: u.reason,
  };
};

interface Props {
  booking: UnconfirmedBooking | null;
  /** Free tokens in the session that day; 0 disables Confirm */
  freeTokens?: number | null;
  onClose: () => void;
  /** Call, move or cancel saved (refetch the list) */
  onChanged: (message: string) => void;
  /** A token was given */
  onConfirmed: (appointment: CreatedAppointment) => void;
  /** What's on screen is out of date */
  onStale: (message: string) => void;
}

const UnconfirmedActionsSheet: React.FC<Props> = ({ booking: b, freeTokens, onClose, onChanged, onConfirmed, onStale }) => {
  const { activeContext } = useAppContext();
  const { reload: reloadFeatures } = useFeatures();
  const clinicId = activeContext?.medicalCenter?.id;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<Mode>(null);

  // Cancel form
  const [cancelReason, setCancelReason] = useState<UnconfirmedCancelReason | null>(null);
  const [cancelNote, setCancelNote] = useState('');
  // Move form
  const [date, setDate] = useState('');
  const [scheduleId, setScheduleId] = useState('');
  const [note, setNote] = useState('');
  const [sessions, setSessions] = useState<DoctorSchedule[] | null>(null);

  useEffect(() => {
    setMode(null);
    setError('');
    setBusy(false);
    if (b) {
      setDate(b.appointmentDate);
      setScheduleId(b.schedule.id);
      setNote(b.note ?? '');
    }
  }, [b]);

  useEffect(() => {
    if (mode?.kind === 'cancel') {
      setCancelReason(mode.reason);
      setCancelNote('');
    }
  }, [mode]);

  useEffect(() => {
    if (mode?.kind !== 'move' || !b) return;
    if (!clinicId || !b.doctor?.id) {
      setSessions([]);
      return;
    }
    let stale = false;
    setSessions(null);
    getDoctorSchedule(b.doctor.id, date, clinicId)
      .then(r => {
        if (stale) return;
        const list = r.success ? r.data : [];
        setSessions(list);
        setScheduleId(prev => (list.some(s => s.id === prev) ? prev : list.length === 1 ? list[0].id : ''));
      })
      .catch(() => !stale && setSessions([]));
    return () => {
      stale = true;
    };
  }, [mode?.kind, date, clinicId, b]);

  if (!b) return null;

  const full = freeTokens === 0;
  const confirmBlocked = full || b.sessionUnavailable;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (err) {
      const e = parseUnconfirmedError(err);
      if (e.code === 'FEATURE_DISABLED') {
        reloadFeatures();
        onStale(e.message);
        return;
      }
      let message = e.message;
      if (e.code === 'ALREADY_CONFIRMED' && e.appointment) message = `Already confirmed: token ${e.appointment.tokenNumber}`;
      if (e.code === 'ALREADY_HAS_TOKEN' && e.tokenNumber) message = `${message} (token ${e.tokenNumber})`;
      if (shouldRefreshAfter(e.code)) {
        onStale(message);
        return;
      }
      setError(message);
    } finally {
      setBusy(false);
    }
  };

  const confirm = () =>
    run(async () => {
      const res = await confirmUnconfirmedBooking(b.id);
      if (res.success) onConfirmed(res.data.appointment);
    });
  const logCall = (result: UnconfirmedCallResult) =>
    run(async () => {
      const res = await logUnconfirmedCall(b.id, result);
      if (!res.success) return;
      if (result === 'not_coming') setMode({ kind: 'cancel', reason: 'not_coming' });
      else onChanged(`Call logged: ${CALL_RESULT_LABELS[result]}`);
    });
  const cancel = () =>
    cancelReason &&
    run(async () => {
      const res = await cancelUnconfirmedBooking(b.id, cancelReason, cancelNote.trim() || undefined);
      if (res.success) onChanged(`${b.patient.name}'s booking cancelled`);
    });

  const moveBody: MoveBody = {};
  if (date !== b.appointmentDate) moveBody.appointmentDate = date;
  if (scheduleId && (scheduleId !== b.schedule.id || date !== b.appointmentDate)) moveBody.doctorScheduleId = scheduleId;
  if (note.trim() !== (b.note ?? '')) moveBody.note = note.trim() || null;
  const moveChanged = Object.keys(moveBody).length > 0;
  const moving = 'appointmentDate' in moveBody || 'doctorScheduleId' in moveBody;
  const move = () =>
    run(async () => {
      const res = await updateUnconfirmedBooking(b.id, moveBody);
      if (res.success) onChanged(moving ? 'Booking moved' : 'Saved');
    });

  const footer =
    mode === null ? (
      <ActionButton
        label="Confirm & give token"
        onPress={confirm}
        loading={busy}
        disabled={confirmBlocked}
      />
    ) : mode.kind === 'cancel' ? (
      <>
        <ActionButton label="Keep it" variant="outline" onPress={() => setMode(null)} disabled={busy} />
        <ActionButton label="Cancel booking" variant="danger" onPress={cancel} loading={busy} disabled={!cancelReason} />
      </>
    ) : mode.kind === 'move' ? (
      <>
        <ActionButton label="Back" variant="outline" onPress={() => setMode(null)} disabled={busy} />
        <ActionButton
          label={moving ? 'Move' : 'Save'}
          onPress={move}
          loading={busy}
          disabled={!moveChanged || (moving && !scheduleId)}
        />
      </>
    ) : (
      <ActionButton label="Back" variant="outline" onPress={() => setMode(null)} disabled={busy} />
    );

  return (
    <Sheet
      visible
      title={b.patient.name}
      subtitle={`Not confirmed · ${dayLabel(b.appointmentDate)} · ${sessionLabel(b)}`}
      onClose={busy ? () => {} : onClose}
      footer={footer}
    >
      <View style={uiStyles.card}>
        <Row label="Phone" value={`+91 ${b.patient.phoneNumber}`} />
        <Row label="Doctor" value={b.doctor.name || '—'} />
        <Row
          label="Calls"
          value={
            b.callAttempts
              ? `${b.callAttempts} · last: ${b.lastCallResult ? CALL_RESULT_LABELS[b.lastCallResult] : '—'}${
                  b.lastCalledAt ? ` (${timeAgo(b.lastCalledAt)})` : ''
                }`
              : 'Not called yet'
          }
        />
        {freeTokens != null && <Row label="Free tokens" value={String(freeTokens)} />}
        {b.note ? <Row label="Note" value={b.note} /> : null}
      </View>
      {b.sessionUnavailable && (
        <InfoBanner
          tone="warning"
          message={`${b.reason === 'leave' ? 'Doctor is on leave this day.' : 'This session was removed for this day.'} Call the patient and move or cancel the booking.`}
        />
      )}
      {full && !b.sessionUnavailable && (
        <InfoBanner message="No free tokens left in this session. Confirm becomes possible again if a token is cancelled." />
      )}

      {mode === null && (
        <View style={st.actions}>
          <ActionButton label="Log call" variant="secondary" onPress={() => setMode({ kind: 'call' })} disabled={busy} />
          <ActionButton label="Move / edit" variant="secondary" onPress={() => setMode({ kind: 'move' })} disabled={busy} />
          <ActionButton
            label="Cancel"
            variant="outline"
            onPress={() => setMode({ kind: 'cancel', reason: null })}
            disabled={busy}
          />
        </View>
      )}

      {mode?.kind === 'call' && (
        <>
          <Label>How did the call go?</Label>
          <View style={st.actionsCol}>
            {(Object.keys(CALL_RESULT_LABELS) as UnconfirmedCallResult[]).map(r => (
              <ActionButton key={r} label={CALL_RESULT_LABELS[r]} variant="outline" onPress={() => logCall(r)} disabled={busy} />
            ))}
          </View>
        </>
      )}

      {mode?.kind === 'cancel' && (
        <>
          <Label>{mode.reason === 'not_coming' ? 'Patient is not coming. Cancel this booking?' : 'Why cancel?'}</Label>
          <Chips
            options={(Object.keys(CANCEL_REASON_LABELS) as UnconfirmedCancelReason[]).map(r => ({
              value: r,
              label: CANCEL_REASON_LABELS[r],
            }))}
            value={cancelReason}
            onChange={setCancelReason}
          />
          <Field value={cancelNote} onChangeText={setCancelNote} placeholder="Note (optional)" maxLength={UNCONFIRMED_NOTE_MAX} />
        </>
      )}

      {mode?.kind === 'move' && (
        <>
          <DateField label="Date" value={date} onChange={setDate} minDate={todayISO()} />
          <Label>Session{b.doctor?.name ? ` · ${b.doctor.name}` : ''}</Label>
          {sessions === null ? (
            <ActivityIndicator />
          ) : sessions.length === 0 ? (
            <Text allowFontScaling={false} style={uiStyles.muted}>
              No session this day.
            </Text>
          ) : (
            <Chips
              options={sessions.map(s => ({
                value: s.id,
                label: `${formatTime12h(s.startTime)} – ${formatTime12h(s.stopTime)}${s.remainingTokenCount === 0 ? ' (full)' : ''}`,
              }))}
              value={scheduleId}
              onChange={setScheduleId}
            />
          )}
          <Field
            value={note}
            onChangeText={setNote}
            placeholder="Note (optional), e.g. will call after 10am"
            maxLength={UNCONFIRMED_NOTE_MAX}
          />
          {moving && (
            <Text allowFontScaling={false} style={uiStyles.muted}>
              Moving resets the call history.
            </Text>
          )}
        </>
      )}
      <ErrorBanner message={error} />
    </Sheet>
  );
};

const Row: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <View style={st.row}>
    <Text allowFontScaling={false} style={uiStyles.muted}>
      {label}
    </Text>
    <Text allowFontScaling={false} style={st.value} numberOfLines={2}>
      {value}
    </Text>
  </View>
);

const st = StyleSheet.create({
  actions: { flexDirection: 'row', gap: SIZE(8) },
  actionsCol: { gap: SIZE(8) },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: SIZE(4), gap: SIZE(12) },
  value: { flex: 1, textAlign: 'right', fontSize: SIZE(13), fontFamily: fonts.semiBold },
});

export default UnconfirmedActionsSheet;
