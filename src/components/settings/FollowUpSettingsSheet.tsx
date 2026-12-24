// What a follow-up costs: a clinic default plus optional per-doctor rules.
// Managers edit; others can view. Same rules and checks as the web.
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useAppContext } from '../../context/AppContext';
import {
  getDoctors,
  getFollowUpSettings,
  parseApiError,
  updateFollowUpSettings,
} from '../../services/api';
import type {
  AppointmentDoctor,
  FollowUpFeeType,
  FollowUpRule,
  FollowUpSettings,
} from '../../services/types';
import { colors, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import { clearFollowUpVisitCache } from '../booking/FollowUpVisitPicker';
import { Segmented, SwitchRow } from '../forms';
import {
  ActionButton,
  ErrorBanner,
  Field,
  InfoBanner,
  Label,
  Sheet,
  uiStyles,
} from '../ui';

const DEFAULT_RULE: FollowUpRule = {
  enabled: true,
  feeType: 'free',
  feeValue: null,
  validDays: 7,
  sameDoctorOnly: true,
  maxPerVisit: 1,
};

const FEE_TYPES: Array<{ value: FollowUpFeeType; label: string }> = [
  { value: 'free', label: 'Free' },
  { value: 'fixed', label: 'Fixed ₹' },
  { value: 'percent', label: '% of fee' },
  { value: 'full', label: 'Full fee' },
];

export const ruleSummary = (r: FollowUpRule) => {
  if (!r.enabled || r.feeType === 'full')
    return "Follow-ups charge the doctor's full fee.";
  const price =
    r.feeType === 'free'
      ? 'Free'
      : r.feeType === 'fixed'
      ? `₹${r.feeValue ?? '?'}`
      : `${r.feeValue ?? '?'}% of the fee`;
  const parts = [
    `${price} within ${r.validDays} day${
      r.validDays === 1 ? '' : 's'
    } of the visit`,
    r.sameDoctorOnly ? 'same doctor only' : 'any doctor',
    r.maxPerVisit == null ? 'no limit per visit' : `${r.maxPerVisit} per visit`,
  ];
  return `${parts.join(', ')}. After that: full fee.`;
};

const ruleError = (r: FollowUpRule): string | null => {
  if (
    r.feeType === 'fixed' &&
    (r.feeValue == null || !Number.isInteger(r.feeValue) || r.feeValue < 0)
  )
    return 'Enter a fixed fee in whole rupees.';
  if (
    r.feeType === 'percent' &&
    (r.feeValue == null ||
      !Number.isInteger(r.feeValue) ||
      r.feeValue < 1 ||
      r.feeValue > 100)
  )
    return 'Enter a percentage from 1 to 100.';
  if (!Number.isInteger(r.validDays) || r.validDays < 1 || r.validDays > 365)
    return 'Days must be from 1 to 365.';
  if (
    r.maxPerVisit != null &&
    (!Number.isInteger(r.maxPerVisit) || r.maxPerVisit < 1)
  )
    return 'The limit must be 1 or more.';
  return null;
};

const num = (v: string) => (v.trim() === '' ? NaN : Number(v));

const RuleEditor: React.FC<{
  rule: FollowUpRule;
  onChange: (r: FollowUpRule) => void;
  readOnly: boolean;
}> = ({ rule, onChange, readOnly }) => {
  const set = (patch: Partial<FollowUpRule>) =>
    !readOnly && onChange({ ...rule, ...patch });
  const on = rule.enabled && rule.feeType !== 'full';
  const err = ruleError(rule);
  return (
    <View style={st.rule}>
      <SwitchRow
        label="Give follow-ups a special price"
        value={rule.enabled}
        onChange={v => set({ enabled: v })}
        disabled={readOnly}
      />
      {rule.enabled && (
        <>
          <Label>Price</Label>
          <Segmented
            options={FEE_TYPES}
            value={rule.feeType}
            onChange={t =>
              set({
                feeType: t,
                feeValue:
                  t === 'fixed' || t === 'percent'
                    ? rule.feeValue ?? (t === 'percent' ? 50 : 100)
                    : null,
              })
            }
          />
          {(rule.feeType === 'fixed' || rule.feeType === 'percent') && (
            <Field
              label={
                rule.feeType === 'fixed' ? 'Fee (₹)' : "% of the doctor's fee"
              }
              value={rule.feeValue == null ? '' : String(rule.feeValue)}
              onChangeText={v =>
                set({ feeValue: Number.isNaN(num(v)) ? null : num(v) })
              }
              keyboardType="number-pad"
              editable={!readOnly}
            />
          )}
          {on && (
            <>
              <Field
                label="Within how many days of the visit"
                value={
                  Number.isNaN(rule.validDays) ? '' : String(rule.validDays)
                }
                onChangeText={v => set({ validDays: num(v) })}
                keyboardType="number-pad"
                editable={!readOnly}
              />
              <SwitchRow
                label="Only with the same doctor"
                hint="Another doctor charges the full fee."
                value={rule.sameDoctorOnly}
                onChange={v => set({ sameDoctorOnly: v })}
                disabled={readOnly}
              />
              <SwitchRow
                label="No limit per visit"
                value={rule.maxPerVisit == null}
                onChange={v => set({ maxPerVisit: v ? null : 1 })}
                disabled={readOnly}
              />
              {rule.maxPerVisit != null && (
                <Field
                  label="Follow-ups per visit"
                  value={
                    Number.isNaN(rule.maxPerVisit)
                      ? ''
                      : String(rule.maxPerVisit)
                  }
                  onChangeText={v => set({ maxPerVisit: num(v) })}
                  keyboardType="number-pad"
                  editable={!readOnly}
                />
              )}
            </>
          )}
        </>
      )}
      <Text
        allowFontScaling={false}
        style={[st.summary, !!err && st.summaryBad]}
      >
        {err ?? ruleSummary(rule)}
      </Text>
    </View>
  );
};

const FollowUpSettingsSheet: React.FC<{
  visible: boolean;
  onClose: () => void;
  inline?: boolean | 'page';
}> = ({ visible, onClose, inline }) => {
  const { activeContext } = useAppContext();
  const isManager = activeContext?.role === 'medical-center-manager';
  const clinicId = activeContext?.medicalCenter?.id;
  const [saved, setSaved] = useState<FollowUpSettings | null>(null);
  const [draft, setDraft] = useState<FollowUpSettings | null>(null);
  const [doctors, setDoctors] = useState<AppointmentDoctor[]>([]);
  const [openDoctor, setOpenDoctor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setLoadError('');
    getFollowUpSettings()
      .then(r => {
        if (!r.success) return;
        const s = {
          default: r.data.default ?? DEFAULT_RULE,
          doctors: r.data.doctors ?? {},
        };
        setSaved(s);
        setDraft(s);
      })
      .catch(err =>
        setLoadError(
          parseApiError(err, "Couldn't load follow-up settings.").message,
        ),
      )
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!visible) return;
    setError('');
    setOpenDoctor(null);
    load();
    if (clinicId)
      getDoctors(clinicId)
        .then(r => r.success && setDoctors(r.data))
        .catch(() => {});
  }, [visible, clinicId]);

  const dirty = useMemo(
    () => JSON.stringify(saved) !== JSON.stringify(draft),
    [saved, draft],
  );
  const invalid =
    !!draft &&
    (!!ruleError(draft.default) ||
      Object.values(draft.doctors).some(r => !!ruleError(r)));

  const save = async () => {
    if (!draft || !saved || invalid) return;
    const doctorsPatch: Record<string, FollowUpRule | null> = {};
    for (const id of new Set([
      ...Object.keys(saved.doctors),
      ...Object.keys(draft.doctors),
    ])) {
      const before = saved.doctors[id];
      const after = draft.doctors[id];
      if (!after) doctorsPatch[id] = null;
      else if (JSON.stringify(before) !== JSON.stringify(after))
        doctorsPatch[id] = after;
    }
    setSaving(true);
    setError('');
    try {
      const r = await updateFollowUpSettings({
        default: draft.default,
        doctors: doctorsPatch,
      });
      if (r.success) {
        const s = { default: r.data.default, doctors: r.data.doctors ?? {} };
        setSaved(s);
        setDraft(s);
        clearFollowUpVisitCache();
        Alert.alert(
          'Saved',
          'Follow-up fees saved. They apply to new follow-ups.',
        );
      }
    } catch (err) {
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

  const setDoctor = (id: string, r: FollowUpRule | null) =>
    setDraft(d => {
      if (!d) return d;
      const next = { ...d.doctors };
      if (r) next[id] = r;
      else delete next[id];
      return { ...d, doctors: next };
    });

  const doctorRows = draft
    ? [
        ...doctors.map(d => ({ id: d.id, name: d.name })),
        ...Object.keys(draft.doctors)
          .filter(id => !doctors.some(d => d.id === id))
          .map(id => ({ id, name: 'Removed doctor' })),
      ].sort(
        (a, b) =>
          Number(!!draft.doctors[b.id]) - Number(!!draft.doctors[a.id]) ||
          a.name.localeCompare(b.name),
      )
    : [];

  return (
    <Sheet
      inline={inline}
      visible={visible}
      title="Follow-up fees"
      subtitle="What a follow-up costs when it's booked from a visit. Changes apply to new follow-ups only."
      onClose={onClose}
      footer={
        isManager && draft ? (
          <>
            <ActionButton
              label="Discard"
              variant="outline"
              onPress={() => {
                setDraft(saved);
                setError('');
              }}
              disabled={!dirty || saving}
            />
            <ActionButton
              label="Save changes"
              onPress={save}
              loading={saving}
              disabled={!dirty || invalid}
            />
          </>
        ) : undefined
      }
    >
      {loading && !draft ? (
        <ActivityIndicator color={colors.primary} />
      ) : loadError || !draft ? (
        <>
          <ErrorBanner
            message={loadError || "Couldn't load follow-up settings."}
          />
          <ActionButton label="Try again" variant="outline" onPress={load} />
        </>
      ) : (
        <>
          {!isManager && (
            <InfoBanner message="Only the clinic manager can change these." />
          )}
          <Text allowFontScaling={false} style={uiStyles.sectionTitle}>
            Clinic default
          </Text>
          <Text allowFontScaling={false} style={uiStyles.muted}>
            Used for every doctor without their own rule.
          </Text>
          <RuleEditor
            rule={draft.default}
            onChange={r => setDraft(d => d && { ...d, default: r })}
            readOnly={!isManager}
          />

          <Text allowFontScaling={false} style={uiStyles.sectionTitle}>
            Doctor rules
          </Text>
          <Text allowFontScaling={false} style={uiStyles.muted}>
            A doctor's own rule replaces the clinic default for follow-ups with
            that doctor.
          </Text>
          {doctorRows.length === 0 ? (
            <Text allowFontScaling={false} style={uiStyles.muted}>
              No doctors yet.
            </Text>
          ) : (
            doctorRows.map(d => {
              const own = draft.doctors[d.id];
              const open = openDoctor === d.id;
              return (
                <View key={d.id} style={uiStyles.card}>
                  <View style={uiStyles.rowBetween}>
                    <View style={uiStyles.flex1}>
                      <Text allowFontScaling={false} style={st.docName}>
                        {d.name}
                      </Text>
                      <Text allowFontScaling={false} style={uiStyles.muted}>
                        {own ? ruleSummary(own) : 'Uses the clinic default'}
                      </Text>
                    </View>
                  </View>
                  {isManager && (
                    <View style={st.docActions}>
                      {own ? (
                        <>
                          <TouchableOpacity
                            onPress={() => setOpenDoctor(open ? null : d.id)}
                          >
                            <Text allowFontScaling={false} style={st.link}>
                              {open ? 'Done' : 'Edit'}
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => {
                              setDoctor(d.id, null);
                              if (open) setOpenDoctor(null);
                            }}
                          >
                            <Text
                              allowFontScaling={false}
                              style={[st.link, st.danger]}
                            >
                              Use default
                            </Text>
                          </TouchableOpacity>
                        </>
                      ) : (
                        <TouchableOpacity
                          onPress={() => {
                            setDoctor(d.id, { ...draft.default });
                            setOpenDoctor(d.id);
                          }}
                        >
                          <Text allowFontScaling={false} style={st.link}>
                            Set own rule
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )}
                  {own && open && (
                    <RuleEditor
                      rule={own}
                      onChange={r => setDoctor(d.id, r)}
                      readOnly={!isManager}
                    />
                  )}
                </View>
              );
            })
          )}
          {dirty && !error && isManager ? (
            <Text allowFontScaling={false} style={uiStyles.muted}>
              Unsaved changes
            </Text>
          ) : null}
          <ErrorBanner message={error} />
        </>
      )}
    </Sheet>
  );
};

const st = StyleSheet.create({
  rule: { gap: SIZE(10), paddingVertical: SIZE(6) },
  summary: {
    fontSize: SIZE(12),
    fontFamily: fonts.medium,
    color: colors.textSecondary,
  },
  summaryBad: { color: colors.danger },
  docName: {
    fontSize: SIZE(14),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  docActions: { flexDirection: 'row', gap: SIZE(16), marginTop: SIZE(8) },
  link: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.primary,
  },
  danger: { color: colors.danger },
});

export default FollowUpSettingsSheet;
