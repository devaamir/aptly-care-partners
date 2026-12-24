// Disable or enable a doctor at this clinic (manager only, switch doctors.disable).
import React, { useEffect, useState } from 'react';
import { Text, TouchableOpacity } from 'react-native';
import {
  getDoctorDisablePreview,
  parseApiError,
  setDoctorClinicStatus,
} from '../../services/api';
import type { DoctorDisablePreview, DoctorStatusResult } from '../../services/types';
import { ActionButton, ErrorBanner, Field, InfoBanner, Sheet, uiStyles } from '../ui';

/** Errors that mean the list on screen is out of date: close, tell the user, reload */
export const STALE_STATUS_CODES = [
  'DOCTOR_ALREADY_INACTIVE',
  'DOCTOR_ALREADY_ACTIVE',
  'DOCTOR_NOT_IN_CLINIC',
  'DOCTOR_NOT_FOUND',
  'DOCTOR_INVITATION_PENDING',
  'FEATURE_DISABLED',
  'FORBIDDEN',
];

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

interface Props {
  doctor: { id: string; name: string } | null;
  mode: 'disable' | 'enable';
  onClose: () => void;
  onDone: (result: DoctorStatusResult) => void;
  /** The list is out of date: show the message and reload */
  onStale: (message: string) => void;
}

const DoctorStatusSheet: React.FC<Props> = ({ doctor, mode, onClose, onDone, onStale }) => {
  const disabling = mode === 'disable';
  const [preview, setPreview] = useState<DoctorDisablePreview | null>(null);
  const [previewError, setPreviewError] = useState('');
  const [previewKey, setPreviewKey] = useState(0);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setReason('');
    setError('');
  }, [doctor]);

  // How many upcoming tokens disabling would cancel, shown before confirming
  useEffect(() => {
    if (!doctor || !disabling) return;
    let stale = false;
    setPreview(null);
    setPreviewError('');
    getDoctorDisablePreview(doctor.id)
      .then(r => !stale && setPreview(r.data))
      .catch(err => {
        if (stale) return;
        const e = parseApiError(err, "Couldn't check upcoming appointments.");
        if (e.code && STALE_STATUS_CODES.includes(e.code)) onStale(e.message);
        else setPreviewError(e.message);
      });
    return () => {
      stale = true;
    };
  }, [doctor, disabling, previewKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const confirm = async () => {
    if (!doctor) return;
    setBusy(true);
    setError('');
    try {
      const trimmed = reason.trim();
      const res = await setDoctorClinicStatus(
        doctor.id,
        disabling ? { status: 'inactive', ...(trimmed && { reason: trimmed }) } : { status: 'active' },
      );
      onDone(res.data);
    } catch (err) {
      const e = parseApiError(err, `Couldn't ${mode} the doctor. Try again.`);
      if (e.code && STALE_STATUS_CODES.includes(e.code)) onStale(e.message);
      else setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const upcoming = preview?.upcomingAppointmentCount ?? 0;
  const today = preview?.todayAppointmentCount ?? 0;
  const ready = !disabling || preview !== null;

  return (
    <Sheet
      visible={!!doctor}
      title={disabling ? 'Disable doctor' : 'Enable doctor'}
      subtitle={doctor?.name}
      onClose={busy ? () => {} : onClose}
      footer={
        <>
          <ActionButton label="Cancel" variant="outline" onPress={onClose} disabled={busy} />
          <ActionButton
            label={disabling ? (upcoming > 0 ? 'Disable & cancel' : 'Disable') : 'Enable'}
            variant={disabling ? 'danger' : 'primary'}
            onPress={confirm}
            loading={busy}
            disabled={!ready || (disabling && !!previewError)}
          />
        </>
      }
    >
      {disabling ? (
        <>
          <Text allowFontScaling={false} style={uiStyles.body}>
            {doctor?.name} won't take new bookings at this clinic. Their past appointments, payments
            and analytics stay. You can enable them again any time.
          </Text>
          {preview === null && !previewError && (
            <Text allowFontScaling={false} style={uiStyles.muted}>
              Checking upcoming appointments…
            </Text>
          )}
          {!!previewError && (
            <TouchableOpacity onPress={() => setPreviewKey(k => k + 1)}>
              <ErrorBanner message={`${previewError} Tap to try again.`} />
            </TouchableOpacity>
          )}
          {preview && upcoming > 0 && (
            <InfoBanner
              tone="warning"
              message={`${plural(upcoming, 'upcoming appointment')}${today > 0 ? ` (${today} today)` : ''} will be cancelled. Patients get a notification, and paid tokens show under refunds pending.`}
            />
          )}
          {preview && upcoming === 0 && (
            <Text allowFontScaling={false} style={uiStyles.muted}>
              No upcoming appointments to cancel.
            </Text>
          )}
          <Field
            label="Reason"
            optional
            value={reason}
            onChangeText={setReason}
            placeholder="e.g. Left the clinic"
            multiline
            maxLength={255}
            editable={!busy}
          />
        </>
      ) : (
        <Text allowFontScaling={false} style={uiStyles.body}>
          {doctor?.name} can take bookings at this clinic again and their schedules come back.
          Appointments cancelled when they were disabled stay cancelled.
        </Text>
      )}
      <ErrorBanner message={error} />
    </Sheet>
  );
};

export default DoctorStatusSheet;
