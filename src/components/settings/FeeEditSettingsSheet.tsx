// Manager only (switch payments.editFee): who besides managers can change one
// appointment's consultation fee. Saving replaces the whole list.
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Switch, Text, View } from 'react-native';
import { refreshFeeEditPermission } from '../../hooks/useFeeEditPermission';
import {
  getFeeEditPeople,
  getFeeEditSettings,
  parseApiError,
  updateFeeEditSettings,
} from '../../services/api';
import type { FeeEditPerson, StaffRole } from '../../services/types';
import { colors } from '../../styles/theme';
import { ActionButton, ErrorBanner, Sheet, uiStyles } from '../ui';

const ROLE_LABEL: Record<StaffRole, string> = {
  'medical-center-manager': 'Manager',
  'staff-member': 'Staff',
  doctor: 'Doctor',
};
const ROLE_ORDER: StaffRole[] = [
  'staff-member',
  'doctor',
  'medical-center-manager',
];
const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && a.every(x => b.includes(x));

const FeeEditSettingsSheet: React.FC<{
  visible: boolean;
  onClose: () => void;
  inline?: boolean | 'page';
}> = ({ visible, onClose, inline }) => {
  const [people, setPeople] = useState<FeeEditPerson[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const [draft, setDraft] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [invalidIds, setInvalidIds] = useState<string[]>([]);

  const load = () => {
    setLoading(true);
    setLoadError('');
    Promise.all([getFeeEditSettings(), getFeeEditPeople()])
      .then(([s, p]) => {
        const ids = s.success ? s.data.editors.map(e => e.userId) : [];
        const list = p.success ? p.data : [];
        // Editors who left the clinic still show, so they can be removed
        const extra = s.success
          ? s.data.editors.filter(e => !list.some(x => x.userId === e.userId))
          : [];
        setPeople([...list, ...extra]);
        setSaved(ids);
        setDraft(ids);
      })
      .catch(err =>
        setLoadError(
          parseApiError(err, "Couldn't load who can change the fee.").message,
        ),
      )
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!visible) return;
    setError('');
    setInvalidIds([]);
    load();
  }, [visible]);

  const dirty = !sameSet(saved, draft);
  const rows = useMemo(
    () =>
      people
        .filter(p => p.role !== 'medical-center-manager')
        .sort(
          (a, b) =>
            ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) ||
            a.name.localeCompare(b.name),
        ),
    [people],
  );

  const toggle = (id: string) => {
    setError('');
    setDraft(d => (d.includes(id) ? d.filter(x => x !== id) : [...d, id]));
  };

  const save = async () => {
    setSaving(true);
    setError('');
    setInvalidIds([]);
    try {
      const r = await updateFeeEditSettings(draft);
      if (r.success) {
        const ids = r.data.editors.map(e => e.userId);
        setSaved(ids);
        setDraft(ids);
        refreshFeeEditPermission();
        Alert.alert('Saved', 'The change applies right away.');
      }
    } catch (err) {
      const data = (
        err as { response?: { data?: { invalidUserIds?: string[] } } }
      )?.response?.data;
      setInvalidIds(data?.invalidUserIds ?? []);
      setError(
        parseApiError(
          err,
          "Couldn't save. Check your connection and try again.",
        ).message,
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      inline={inline}
      visible={visible}
      title="Who can change the fee"
      subtitle="They can change the fee of one appointment when booking, or later while it's unpaid. The doctor's usual fee never changes. Managers can always do this."
      onClose={onClose}
      footer={
        !loading && !loadError ? (
          <>
            <ActionButton
              label="Discard"
              variant="outline"
              onPress={() => {
                setDraft(saved);
                setError('');
                setInvalidIds([]);
              }}
              disabled={!dirty || saving}
            />
            <ActionButton
              label="Save changes"
              onPress={save}
              loading={saving}
              disabled={!dirty}
            />
          </>
        ) : undefined
      }
    >
      {loading ? (
        <ActivityIndicator color={colors.primary} />
      ) : loadError ? (
        <>
          <ErrorBanner message={loadError} />
          <ActionButton label="Try again" variant="outline" onPress={load} />
        </>
      ) : rows.length === 0 ? (
        <Text allowFontScaling={false} style={uiStyles.muted}>
          No staff or doctors yet.
        </Text>
      ) : (
        rows.map(p => (
          <View key={p.userId} style={[uiStyles.card, uiStyles.rowBetween]}>
            <View style={uiStyles.flex1}>
              <Text allowFontScaling={false} style={uiStyles.sectionTitle}>
                {p.name}
              </Text>
              <Text
                allowFontScaling={false}
                style={[
                  uiStyles.muted,
                  invalidIds.includes(p.userId) && { color: colors.danger },
                ]}
              >
                {invalidIds.includes(p.userId)
                  ? 'No longer part of this clinic'
                  : ROLE_LABEL[p.role] ?? p.role}
              </Text>
            </View>
            <Switch
              value={draft.includes(p.userId)}
              onValueChange={() => toggle(p.userId)}
              trackColor={{ true: colors.primary, false: undefined }}
            />
          </View>
        ))
      )}
      <ErrorBanner message={error} />
    </Sheet>
  );
};

export default FeeEditSettingsSheet;
