import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import {
  ActionButton,
  Chips,
  DateField,
  ErrorBanner,
  Field,
  InfoBanner,
  Label,
  Sheet,
  uiStyles,
} from '../ui';
import SchedulePicker from './SchedulePicker';
import { parseApiError, rescheduleAppointment } from '../../services/api';
import type { RescheduleReason, RescheduleResponse } from '../../services/types';
import {
  CANCEL_REASONS,
  formatDisplayDate,
  formatMoney,
  todayISO,
} from '../../utils/format';
import type { TokenRef } from './types';

interface Props {
  token: TokenRef | null;
  visible: boolean;
  onClose: () => void;
  /** Called after the token has moved (the old one is now cancelled). */
  onMoved: () => void;
  onGone?: () => void;
}

const RescheduleSheet: React.FC<Props> = ({ token, visible, onClose, onMoved, onGone }) => {
  const [date, setDate] = useState('');
  const [scheduleId, setScheduleId] = useState<string | null>(null);
  const [reason, setReason] = useState<RescheduleReason>('patient_request');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<RescheduleResponse['data'] | null>(null);

  useEffect(() => {
    if (visible) {
      setDate(todayISO());
      setScheduleId(null);
      setReason('patient_request');
      setNote('');
      setError('');
      setFieldErrors({});
      setResult(null);
    }
  }, [visible]);

  const submit = async () => {
    if (!token) return;
    if (!scheduleId) {
      setFieldErrors({ doctorScheduleId: 'Choose a session.' });
      return;
    }
    setSaving(true);
    setError('');
    setFieldErrors({});
    try {
      const res = await rescheduleAppointment(token.id, {
        doctorScheduleId: scheduleId,
        appointmentDate: date,
        reason,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      setResult(res.data);
      onMoved();
    } catch (err) {
      // Errors come with a code (NO_SESSION, DOCTOR_ON_LEAVE, …); the
      // message already explains it.
      const e = parseApiError(err);
      setError(e.message);
      setFieldErrors(e.fieldErrors);
      if (e.status === 404 || e.code === 'NOT_FOUND') onGone?.();
    } finally {
      setSaving(false);
    }
  };

  if (result) {
    const p = result.payment;
    return (
      <Sheet
        visible={visible}
        onClose={onClose}
        title="Token moved"
        footer={<ActionButton label="Done" onPress={onClose} />}
      >
        <InfoBanner
          tone="success"
          message={`New token #${result.appointment.tokenNumber} on ${formatDisplayDate(
            result.appointment.appointmentDate,
          )}. Token #${result.from.tokenNumber} is now cancelled.`}
        />
        {p?.moved ? (
          <Text allowFontScaling={false} style={uiStyles.body}>
            Payment moved: {formatMoney(p.creditApplied)} applied
            {p.amountDue > 0 ? `, ${formatMoney(p.amountDue)} still due` : ''}
            {p.creditLeft > 0 ? `, ${formatMoney(p.creditLeft)} credit left` : ''}.
          </Text>
        ) : null}
      </Sheet>
    );
  }

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={token ? `Reschedule token #${token.tokenNumber}` : 'Reschedule'}
      subtitle={token ? `${token.patient.name}${token.doctorName ? ` · Dr. ${token.doctorName}` : ''}` : undefined}
      footer={
        <>
          <ActionButton label="Cancel" variant="outline" onPress={onClose} />
          <ActionButton label="Move token" onPress={submit} loading={saving} />
        </>
      }
    >
      <ErrorBanner message={error} />
      <DateField
        label="New date"
        value={date}
        onChange={setDate}
        minDate={todayISO()}
        error={fieldErrors.appointmentDate}
      />
      <SchedulePicker
        doctorId={token?.doctorId}
        date={date}
        value={scheduleId}
        onChange={setScheduleId}
        error={fieldErrors.doctorScheduleId}
      />
      <Label>Reason</Label>
      <Chips options={CANCEL_REASONS} value={reason} onChange={setReason} />
      <Field
        label="Note"
        optional
        value={note}
        onChangeText={setNote}
        placeholder="Add a note"
        multiline
        maxLength={200}
        error={fieldErrors.note}
      />
    </Sheet>
  );
};

export default RescheduleSheet;
