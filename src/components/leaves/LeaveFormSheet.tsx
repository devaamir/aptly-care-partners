import React, { useEffect, useState } from 'react';
import { Switch, Text, View } from 'react-native';
import {
  ActionButton,
  Chips,
  DateField,
  ErrorBanner,
  Field,
  FieldError,
  InfoBanner,
  Label,
  Sheet,
  uiStyles,
} from '../ui';
import { useAppContext } from '../../context/AppContext';
import {
  applyLeave,
  editLeave,
  getDoctors,
  parseApiError,
} from '../../services/api';
import type { Leave, LeaveSession } from '../../services/types';
import { colors } from '../../styles/theme';
import { todayISO } from '../../utils/format';

interface Props {
  visible: boolean;
  /** Set to edit a leave; leave out to apply a new one. */
  leave?: Leave | null;
  /** Fix the doctor (doctor profile). Managers pick one otherwise. */
  doctorId?: string;
  onClose: () => void;
  onSaved: (message?: string) => void;
}

const SESSIONS: Array<{ value: LeaveSession; label: string }> = [
  { value: 'morning', label: 'Morning' },
  { value: 'afternoon', label: 'Afternoon' },
];

const LeaveFormSheet: React.FC<Props> = ({
  visible,
  leave,
  doctorId: fixedDoctorId,
  onClose,
  onSaved,
}) => {
  const { activeContext } = useAppContext();
  const isDoctor = activeContext?.role === 'doctor';
  const isEdit = !!leave;

  const [doctors, setDoctors] = useState<
    Array<{ value: string; label: string }>
  >([]);
  const [doctorId, setDoctorId] = useState<string | undefined>();
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isHalfDay, setIsHalfDay] = useState(false);
  const [session, setSession] = useState<LeaveSession>('morning');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  // Web: "Appointments May Be Affected" step before saving
  const [confirming, setConfirming] = useState(false);

  const pickDoctor = !isEdit && !isDoctor && !fixedDoctorId;

  useEffect(() => {
    if (!visible) return;
    setConfirming(false);
    setError('');
    setFieldErrors({});
    setStartDate(leave?.startDate ?? todayISO());
    setEndDate(leave?.endDate ?? todayISO());
    setIsHalfDay(leave?.isHalfDay ?? false);
    setSession(leave?.session ?? 'morning');
    setReason(leave?.reason ?? '');
    setDoctorId(fixedDoctorId);
    if (pickDoctor) {
      getDoctors(activeContext?.medicalCenter?.id)
        .then(res => {
          const list = (res.data ?? []).map(d => ({
            value: d.id,
            label: d.name,
          }));
          setDoctors(list);
          if (list.length === 1) setDoctorId(list[0].value);
        })
        .catch(err => setError(parseApiError(err).message));
    }
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  // Step 1: check the form, then ask to confirm (like the web)
  const submit = () => {
    const errs: Record<string, string> = {};
    if (pickDoctor && !doctorId) errs.doctorId = 'Choose a doctor.';
    if (!startDate) errs.startDate = 'Choose a start date.';
    const end = isHalfDay ? startDate : endDate;
    if (!end) errs.endDate = 'Choose an end date.';
    else if (end < startDate)
      errs.endDate = 'End date is before the start date.';
    if (!reason.trim()) errs.reason = 'Add a reason.';
    if (Object.keys(errs).length) {
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});
    setError('');
    setConfirming(true);
  };

  // Step 2: save
  const save = async () => {
    const end = isHalfDay ? startDate : endDate;

    const body = {
      startDate,
      endDate: end,
      isHalfDay,
      session: isHalfDay ? session : null,
      reason: reason.trim(),
    };
    setSaving(true);
    setError('');
    setFieldErrors({});
    try {
      const res = isEdit
        ? await editLeave(leave!.id, body)
        : await applyLeave({
            ...body,
            // Doctors apply for themselves and leave out doctorId.
            ...(!isDoctor && doctorId ? { doctorId } : {}),
          });
      onSaved(res.message);
    } catch (err) {
      const e = parseApiError(err);
      setConfirming(false);
      setError(e.message);
      setFieldErrors(e.fieldErrors);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={isEdit ? 'Edit leave' : 'Apply leave'}
      subtitle={
        isEdit
          ? leave?.doctor?.name
          : isDoctor
          ? 'Your request goes to the clinic manager for approval.'
          : 'Leave added by a manager is approved straight away.'
      }
      footer={
        confirming ? (
          <>
            <ActionButton
              label="Go Back"
              variant="outline"
              onPress={() => setConfirming(false)}
              disabled={saving}
            />
            <ActionButton
              label={isEdit ? 'Yes, Update Leave' : 'Yes, Apply Leave'}
              onPress={save}
              loading={saving}
            />
          </>
        ) : (
          <>
            <ActionButton label="Cancel" variant="outline" onPress={onClose} />
            <ActionButton label={isEdit ? 'Save' : 'Apply'} onPress={submit} />
          </>
        )
      }
    >
      <ErrorBanner message={error} />
      {confirming && (
        <InfoBanner
          tone="warning"
          message={
            isEdit
              ? 'Appointments may be affected. Updating these leave dates may cancel existing appointments or schedules in the affected period. Patients will be notified automatically. Do you want to proceed?'
              : 'Appointments may be affected. Any existing appointments or schedules during this leave period will be cancelled. Patients will be notified about the cancellation automatically. Do you want to proceed?'
          }
        />
      )}

      {pickDoctor && (
        <View>
          <Label>Doctor</Label>
          <Chips options={doctors} value={doctorId} onChange={setDoctorId} />
          <FieldError message={fieldErrors.doctorId} />
        </View>
      )}

      <View style={uiStyles.rowBetween}>
        <Text allowFontScaling={false} style={uiStyles.body}>
          Half day
        </Text>
        <Switch
          value={isHalfDay}
          onValueChange={setIsHalfDay}
          trackColor={{ true: colors.primary, false: colors.border }}
        />
      </View>

      <DateField
        label={isHalfDay ? 'Date' : 'From'}
        value={startDate}
        onChange={d => {
          setStartDate(d);
          if (endDate < d) setEndDate(d);
        }}
        minDate={isEdit ? undefined : todayISO()}
        error={fieldErrors.startDate}
      />

      {isHalfDay ? (
        <View>
          <Label>Session</Label>
          <Chips options={SESSIONS} value={session} onChange={setSession} />
          <FieldError message={fieldErrors.session} />
        </View>
      ) : (
        <DateField
          label="To"
          value={endDate}
          onChange={setEndDate}
          minDate={startDate || todayISO()}
          error={fieldErrors.endDate}
        />
      )}

      <Field
        label="Reason"
        value={reason}
        onChangeText={setReason}
        placeholder="Why is the doctor on leave?"
        multiline
        maxLength={500}
        error={fieldErrors.reason}
      />
    </Sheet>
  );
};

export default LeaveFormSheet;
