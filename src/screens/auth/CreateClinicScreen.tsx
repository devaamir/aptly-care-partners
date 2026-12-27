import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppContext } from '../../context/AppContext';
import {
  createClinic,
  getContexts,
  parseApiError,
  switchContext,
} from '../../services/api';
import {
  ActionButton,
  Chips,
  ErrorBanner,
  Field,
  FieldError,
  Label,
} from '../../components/ui';
import { colors, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import { MAX_FORM_WIDTH } from '../../themes/layout';

interface Props {
  onCreated: () => void;
  onLogout: () => void;
}

const CreateClinicScreen: React.FC<Props> = ({ onCreated, onLogout }) => {
  const {
    medicalSystems,
    specialties,
    setTokens,
    setContexts,
    setActiveContext,
    setActiveDoctor,
  } = useAppContext();

  const [name, setName] = useState('');
  const [medicalSystemId, setMedicalSystemId] = useState<string | null>(null);
  const [specialtyIds, setSpecialtyIds] = useState<string[]>([]);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [emailAddress, setEmailAddress] = useState('');
  const [address, setAddress] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [about, setAbout] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');

  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const toggleSpecialty = (id: string) =>
    setSpecialtyIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));

  const submit = async () => {
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = 'Enter the clinic name.';
    if (!medicalSystemId) errs.medicalSystemId = 'Choose a medical system.';
    if (specialtyIds.length === 0) errs.specialtyIds = 'Choose at least one specialty.';
    if (phoneNumber && !/^\d{10}$/.test(phoneNumber)) errs.phoneNumber = 'Enter a 10-digit phone number.';
    if (latitude && isNaN(Number(latitude))) errs.latitude = 'Enter a number.';
    if (longitude && isNaN(Number(longitude))) errs.longitude = 'Enter a number.';
    if (Object.keys(errs).length) {
      setFieldErrors(errs);
      setError('Please fix the highlighted fields.');
      return;
    }

    const form = new FormData();
    form.append('name', name.trim());
    form.append('medicalSystemId', medicalSystemId!);
    specialtyIds.forEach(id => form.append('specialtyIds', id));
    const optional: Array<[string, string]> = [
      ['phoneNumber', phoneNumber],
      ['emailAddress', emailAddress.trim().toLowerCase()],
      ['address', address.trim()],
      ['latitude', latitude.trim()],
      ['longitude', longitude.trim()],
      ['about', about.trim()],
      ['websiteUrl', websiteUrl.trim()],
    ];
    optional.forEach(([k, v]) => v && form.append(k, v));

    setSaving(true);
    setError('');
    setFieldErrors({});
    try {
      setStep('Creating clinic…');
      const created = await createClinic(form);
      const clinicId = created.data?.id;

      // Then: contexts → switch-context → open the app.
      setStep('Setting up your account…');
      const ctxRes = await getContexts();
      const contexts = ctxRes.data ?? [];
      setContexts(contexts);
      const ctx = contexts.find(c => c.medicalCenter.id === clinicId) ?? contexts[0];
      if (!ctx) throw new Error('The new clinic was not found on your account.');

      const sw = await switchContext(ctx.role, ctx.medicalCenter.id);
      await setTokens(sw.data.accessToken, sw.data.refreshToken);
      await setActiveContext({ role: ctx.role, medicalCenter: sw.data.medicalCenter });
      await setActiveDoctor(sw.data.doctor);
      await AsyncStorage.setItem('selectedContextId', ctx.medicalCenter.id);
      await AsyncStorage.removeItem('pendingClinicSetup');
      onCreated();
    } catch (err) {
      const e = parseApiError(err, (err as Error)?.message);
      setError(e.message);
      setFieldErrors(e.fieldErrors);
    } finally {
      setSaving(false);
      setStep('');
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text allowFontScaling={false} style={styles.title}>
            Create your clinic
          </Text>
          <Text allowFontScaling={false} style={styles.subtitle}>
            Add your clinic's details to start using Aptly.
          </Text>

          <ErrorBanner message={error} />

          <Field label="Clinic name" value={name} onChangeText={setName} placeholder="e.g. City Care Clinic" autoCapitalize="words" error={fieldErrors.name} />

          <View>
            <Label>Medical system</Label>
            {medicalSystems.length === 0 ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <Chips
                options={medicalSystems.map(m => ({ value: m.id, label: m.name }))}
                value={medicalSystemId}
                onChange={setMedicalSystemId}
              />
            )}
            <FieldError message={fieldErrors.medicalSystemId} />
          </View>

          <View>
            <Label>Specialties</Label>
            {specialties.length === 0 ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <View style={styles.chips}>
                {specialties.map(sp => {
                  const active = specialtyIds.includes(sp.id);
                  return (
                    <TouchableOpacity
                      key={sp.id}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() => toggleSpecialty(sp.id)}
                      activeOpacity={0.75}
                    >
                      <Text allowFontScaling={false} style={[styles.chipText, active && styles.chipTextActive]}>
                        {active ? '✓ ' : ''}
                        {sp.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
            <FieldError message={fieldErrors.specialtyIds} />
          </View>

          <Field
            label="Phone number"
            value={phoneNumber}
            onChangeText={t => setPhoneNumber(t.replace(/\D/g, '').slice(0, 10))}
            placeholder="10-digit number"
            keyboardType="phone-pad"
            error={fieldErrors.phoneNumber}
          />
          <Field
            label="Email address"
            value={emailAddress}
            onChangeText={setEmailAddress}
            placeholder="clinic@example.com"
            keyboardType="email-address"
            error={fieldErrors.emailAddress}
          />
          <Field label="Address" value={address} onChangeText={setAddress} placeholder="Street, area, town" multiline error={fieldErrors.address} />
          <View style={styles.row}>
            <View style={styles.flex}>
              <Field label="Latitude" optional value={latitude} onChangeText={setLatitude} placeholder="10.0159" keyboardType="numbers-and-punctuation" error={fieldErrors.latitude} />
            </View>
            <View style={styles.flex}>
              <Field label="Longitude" optional value={longitude} onChangeText={setLongitude} placeholder="76.3419" keyboardType="numbers-and-punctuation" error={fieldErrors.longitude} />
            </View>
          </View>
          <Field label="About" optional value={about} onChangeText={setAbout} placeholder="A short description" multiline error={fieldErrors.about} />
          <Field label="Website" optional value={websiteUrl} onChangeText={setWebsiteUrl} placeholder="https://" keyboardType="url" error={fieldErrors.websiteUrl} />

          <ActionButton label={step || 'Create clinic'} onPress={submit} loading={saving} style={styles.submit} />
          {saving && step ? (
            <Text allowFontScaling={false} style={styles.step}>
              {step}
            </Text>
          ) : null}

          <TouchableOpacity onPress={onLogout} style={styles.logout} disabled={saving}>
            <Text allowFontScaling={false} style={styles.logoutText}>
              Sign out
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.white },
  flex: { flex: 1 },
  content: { width: '100%', maxWidth: MAX_FORM_WIDTH, alignSelf: 'center', padding: SIZE(20), gap: SIZE(14), paddingBottom: SIZE(40) },
  title: { fontSize: SIZE(24), fontFamily: fonts.bold, color: colors.textPrimary },
  subtitle: { fontSize: SIZE(14), fontFamily: fonts.regular, color: colors.textSecondary, marginTop: -SIZE(8) },
  row: { flexDirection: 'row', gap: SIZE(10) },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SIZE(8) },
  chip: {
    paddingVertical: SIZE(8),
    paddingHorizontal: SIZE(12),
    borderRadius: SIZE(8),
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  chipActive: { borderColor: colors.primary, backgroundColor: '#E9F2FF' },
  chipText: { fontSize: SIZE(13), fontFamily: fonts.medium, color: colors.textSecondary },
  chipTextActive: { color: colors.primary, fontFamily: fonts.semiBold },
  submit: { flex: 0, marginTop: SIZE(6) },
  step: { textAlign: 'center', fontSize: SIZE(12), fontFamily: fonts.regular, color: colors.textSecondary },
  logout: { alignSelf: 'center', padding: SIZE(10) },
  logoutText: { fontSize: SIZE(14), fontFamily: fonts.semiBold, color: colors.danger },
});

export default CreateClinicScreen;
