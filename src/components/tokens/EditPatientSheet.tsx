import React, { useEffect, useState } from 'react';
import {
  ActionButton,
  Chips,
  ErrorBanner,
  Field,
  FieldError,
  Label,
  Sheet,
} from '../ui';
import { parseApiError, updatePatient } from '../../services/api';
import type { Patient, UpdatePatientRequest } from '../../services/types';
import { ageInputFromDob, dobFromAgeInput, formatAge } from '../../utils/format';
import type { TokenRef } from './types';

interface Props {
  token: TokenRef | null;
  visible: boolean;
  onClose: () => void;
  onSaved: (patient: Patient) => void;
}

// Same as the web: the server only takes male or female. '' = not set yet.
type Gender = 'male' | 'female' | '';

const GENDERS: Array<{ value: Gender; label: string }> = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
];

const toGender = (g?: string | null): Gender => {
  const v = (g ?? '').toLowerCase();
  return v === 'male' || v === 'female' ? v : '';
};

const EditPatientSheet: React.FC<Props> = ({ token, visible, onClose, onSaved }) => {
  const patient = token?.patient;
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [gender, setGender] = useState<Gender>('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible && patient) {
      setName(patient.name ?? '');
      setAge(ageInputFromDob(patient.dateOfBirth));
      setGender(toGender(patient.gender));
      setError('');
      setFieldErrors({});
    }
  }, [visible, token?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const newDob = age.trim() ? dobFromAgeInput(age) : null;
  const agePreview = newDob ? formatAge(newDob) : '';

  const submit = async () => {
    if (!token || !patient?.id) return;
    const body: UpdatePatientRequest = { appointmentId: token.id };
    const errs: Record<string, string> = {};

    if (name.trim() !== (patient.name ?? '').trim()) {
      if (!name.trim()) errs.name = 'Enter the patient name.';
      else body.name = name.trim();
    }

    const oldAge = ageInputFromDob(patient.dateOfBirth);
    if (age.trim() !== oldAge) {
      if (!age.trim()) body.dateOfBirth = null;
      else if (!newDob) errs.dateOfBirth = 'Enter age as years.months, for example 34 or 0.8 for 8 months.';
      else body.dateOfBirth = newDob;
    }

    if (gender !== toGender(patient.gender)) {
      body.gender = gender || null;
    }

    if (Object.keys(errs).length) {
      setFieldErrors(errs);
      return;
    }
    if (Object.keys(body).length === 1) {
      setError('Nothing has changed.');
      return;
    }

    setSaving(true);
    setError('');
    setFieldErrors({});
    try {
      const res = await updatePatient(patient.id, body);
      onSaved(res.data);
    } catch (err) {
      const e = parseApiError(err);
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
      title="Edit patient"
      subtitle={token ? `From token #${token.tokenNumber}` : undefined}
      footer={
        <>
          <ActionButton label="Cancel" variant="outline" onPress={onClose} />
          <ActionButton label="Save" onPress={submit} loading={saving} />
        </>
      }
    >
      <ErrorBanner message={error} />
      <Field
        label="Phone number"
        value={patient?.phoneNumber ?? ''}
        onChangeText={() => {}}
        editable={false}
        hint="The phone number can't be changed."
      />
      <Field
        label="Name"
        value={name}
        onChangeText={setName}
        placeholder="Full name"
        autoCapitalize="words"
        error={fieldErrors.name}
      />
      <Field
        label="Age"
        optional
        value={age}
        onChangeText={t => setAge(t.replace(/[^\d.]/g, ''))}
        placeholder="e.g. 34, or 0.8 for 8 months"
        keyboardType="decimal-pad"
        error={fieldErrors.dateOfBirth}
        hint={agePreview ? `Age: ${agePreview}` : 'years.months — leave empty to clear'}
      />
      <Label>Gender</Label>
      <Chips options={GENDERS} value={gender} onChange={setGender} />
      <FieldError message={fieldErrors.gender} />
    </Sheet>
  );
};

export default EditPatientSheet;
