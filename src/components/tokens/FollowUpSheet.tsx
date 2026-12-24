import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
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
import { useAppContext } from '../../context/AppContext';
import { useFeatures } from '../../context/FeaturesContext';
import {
  bookFollowUp,
  getDoctors,
  getFollowUpQuote,
  parseApiError,
} from '../../services/api';
import type { CreatedAppointment, FollowUpQuote } from '../../services/types';
import { colors } from '../../styles/theme';
import { formatDisplayDate, formatMoney, isISODate, todayISO } from '../../utils/format';
import type { TokenRef } from './types';

interface Props {
  token: TokenRef | null;
  visible: boolean;
  onClose: () => void;
  onBooked: () => void;
}

const WHY_NOT: Record<string, string> = {
  too_late: 'Too long since the visit for a free follow-up.',
  other_doctor: 'Free follow-ups apply only with the same doctor.',
  limit_reached: 'The free follow-up limit for this visit is used up.',
  disabled: 'Free follow-ups are switched off for this clinic.',
};

const FollowUpSheet: React.FC<Props> = ({ token, visible, onClose, onBooked }) => {
  const { activeContext } = useAppContext();
  const { canMarkPayments } = useFeatures();
  const isDoctor = activeContext?.role === 'doctor';

  const [doctors, setDoctors] = useState<Array<{ value: string; label: string }>>([]);
  const [doctorId, setDoctorId] = useState<string | undefined>(undefined);
  const [date, setDate] = useState('');
  const [scheduleId, setScheduleId] = useState<string | null>(null);
  const [quote, setQuote] = useState<FollowUpQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [fee, setFee] = useState('');
  const [feeReason, setFeeReason] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [booked, setBooked] = useState<CreatedAppointment | null>(null);

  useEffect(() => {
    if (!visible || !token) return;
    setDoctorId(token.doctorId);
    setDate(todayISO());
    setScheduleId(null);
    setQuote(null);
    setFee('');
    setFeeReason('');
    setNote('');
    setError('');
    setFieldErrors({});
    setBooked(null);
    if (!isDoctor) {
      getDoctors(activeContext?.medicalCenter?.id)
        .then(res =>
          setDoctors((res.data ?? []).map(d => ({ value: d.id, label: d.name }))),
        )
        .catch(() => setDoctors([]));
    }
  }, [visible, token?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Price check whenever the date or doctor changes.
  useEffect(() => {
    if (!visible || !token || !isISODate(date)) return;
    let alive = true;
    setQuoteLoading(true);
    getFollowUpQuote(token.id, date, doctorId)
      .then(res => {
        if (!alive) return;
        setQuote(res.data);
        setFee(String(res.data.fee));
      })
      .catch(err => alive && setError(parseApiError(err).message))
      .finally(() => alive && setQuoteLoading(false));
    return () => {
      alive = false;
    };
  }, [visible, token?.id, date, doctorId]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    if (!token) return;
    if (!scheduleId) {
      setFieldErrors({ doctorScheduleId: 'Choose a session.' });
      return;
    }
    const feeNum = fee.trim() === '' ? undefined : Number(fee);
    if (feeNum !== undefined && (isNaN(feeNum) || feeNum < 0)) {
      setFieldErrors({ fee: 'Enter a valid amount.' });
      return;
    }
    const overrideFee = canMarkPayments && quote && feeNum !== undefined && feeNum !== quote.fee;

    setSaving(true);
    setError('');
    setFieldErrors({});
    try {
      const res = await bookFollowUp(token.id, {
        appointmentDate: date,
        doctorScheduleId: scheduleId,
        ...(doctorId && doctorId !== token.doctorId ? { doctorId } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
        ...(overrideFee ? { fee: feeNum } : {}),
        ...(overrideFee && feeReason.trim() ? { feeOverrideReason: feeReason.trim() } : {}),
      });
      setBooked(res.data);
      onBooked();
    } catch (err) {
      const e = parseApiError(err);
      setError(e.message);
      setFieldErrors(e.fieldErrors);
    } finally {
      setSaving(false);
    }
  };

  if (booked) {
    return (
      <Sheet
        visible={visible}
        onClose={onClose}
        title="Follow-up booked"
        footer={<ActionButton label="Done" onPress={onClose} />}
      >
        <InfoBanner
          tone="success"
          message={`Token #${booked.tokenNumber} on ${formatDisplayDate(booked.appointmentDate)} for ${token?.patient.name}.`}
        />
      </Sheet>
    );
  }

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Book follow-up"
      subtitle={token ? `${token.patient.name} · from token #${token.tokenNumber}` : undefined}
      footer={
        <>
          <ActionButton label="Cancel" variant="outline" onPress={onClose} />
          <ActionButton label="Book follow-up" onPress={submit} loading={saving} />
        </>
      }
    >
      <ErrorBanner message={error} />

      {!isDoctor && doctors.length > 1 && (
        <>
          <Label>Doctor</Label>
          <Chips options={doctors} value={doctorId} onChange={setDoctorId} />
        </>
      )}

      <DateField
        label="Date"
        value={date}
        onChange={setDate}
        minDate={todayISO()}
        error={fieldErrors.appointmentDate}
      />

      {quoteLoading ? (
        <ActivityIndicator color={colors.primary} />
      ) : quote ? (
        <View style={uiStyles.card}>
          <View style={uiStyles.rowBetween}>
            <Text allowFontScaling={false} style={[uiStyles.body, uiStyles.flex1]}>
              {quote.label}
            </Text>
            <Text allowFontScaling={false} style={uiStyles.sectionTitle}>
              {quote.fee === 0 ? 'Free' : formatMoney(quote.fee)}
            </Text>
          </View>
          {quote.fee !== quote.fullFee ? (
            <Text allowFontScaling={false} style={uiStyles.muted}>
              Full fee {formatMoney(quote.fullFee)}
            </Text>
          ) : null}
          {quote.whyNot && WHY_NOT[quote.whyNot] ? (
            <Text allowFontScaling={false} style={uiStyles.muted}>
              {WHY_NOT[quote.whyNot]}
            </Text>
          ) : null}
        </View>
      ) : null}

      <SchedulePicker
        doctorId={doctorId}
        date={date}
        value={scheduleId}
        onChange={setScheduleId}
        error={fieldErrors.doctorScheduleId}
      />

      {canMarkPayments && quote && (
        <>
          <Field
            label="Fee"
            value={fee}
            onChangeText={t => setFee(t.replace(/[^\d.]/g, ''))}
            keyboardType="decimal-pad"
            error={fieldErrors.fee}
            hint="Change only to charge a different amount."
          />
          {fee.trim() !== '' && Number(fee) !== quote.fee && (
            <Field
              label="Why the different fee?"
              optional
              value={feeReason}
              onChangeText={setFeeReason}
              placeholder="Reason"
              maxLength={200}
              error={fieldErrors.feeOverrideReason}
            />
          )}
        </>
      )}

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

export default FollowUpSheet;
