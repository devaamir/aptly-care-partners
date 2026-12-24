// Manager: edit the clinic profile (PATCH /clinics/me, multipart).
import React, { useEffect, useState } from 'react';
import {
  Alert,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useAppContext } from '../../context/AppContext';
import { useFeatures } from '../../context/FeaturesContext';
import {
  getMedicalSystems,
  parseApiError,
  updateClinic,
  type UploadFile,
} from '../../services/api';
import type { MedicalSystem } from '../../services/types';
import { colors, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import { needsCompression, pickImage, prepareImage } from '../../utils/image';
import { MultiSelectField, SelectField, SwitchRow } from '../forms';
import { ActionButton, ErrorBanner, Field, Sheet } from '../ui';

const stripCountryCode = (v: string) =>
  v
    .trim()
    .replace(/^\+91\s*/, '')
    .replace(/^91(?=[6-9]\d{9}$)/, '');
const isValidPhone = (v: string) => /^[6-9]\d{9}$/.test(v.trim());
const isValidEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

const ClinicProfileSheet: React.FC<{
  visible: boolean;
  onClose: () => void;
}> = ({ visible, onClose }) => {
  const {
    activeContext,
    setActiveContext,
    specialties: allSpecialties,
  } = useAppContext();
  const { isOn, reload: reloadFeatures } = useFeatures();
  const open24On = isOn('open24Hours');
  const mc = activeContext?.medicalCenter;

  const [name, setName] = useState('');
  const [systemId, setSystemId] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [about, setAbout] = useState('');
  const [address, setAddress] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [specialtyIds, setSpecialtyIds] = useState<string[]>([]);
  const [open24, setOpen24] = useState(false);
  const [avatar, setAvatar] = useState<UploadFile | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [systems, setSystems] = useState<MedicalSystem[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible || !mc) return;
    setName(mc.name ?? '');
    setSystemId(mc.medicalSystem?.id ?? '');
    setPhone(stripCountryCode(mc.phoneNumber ?? ''));
    setEmail(mc.emailAddress ?? '');
    setWebsite(mc.websiteUrl ?? '');
    setAbout(mc.about ?? '');
    setAddress(mc.address ?? '');
    setLat(mc.latitude != null ? String(mc.latitude) : '');
    setLng(mc.longitude != null ? String(mc.longitude) : '');
    setSpecialtyIds(mc.specialties?.map(s => s.id) ?? []);
    setOpen24(mc.isOpen24Hours === true);
    setAvatar(null);
    setErrors({});
    setError('');
    getMedicalSystems()
      .then(r => r.success && setSystems(r.data))
      .catch(() => {});
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = 'Enter the clinic name.';
    if (phone && !isValidPhone(phone))
      errs.phone = 'Enter a valid 10-digit Indian mobile number.';
    if (email && !isValidEmail(email))
      errs.email = 'Enter a valid email address.';
    if (lat && isNaN(Number(lat))) errs.lat = 'Enter a number.';
    if (lng && isNaN(Number(lng))) errs.lng = 'Enter a number.';
    setErrors(errs);
    if (Object.keys(errs).length || !activeContext) return;

    setSaving(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('name', name.trim());
      if (systemId) fd.append('medicalSystemId', systemId);
      if (phone) fd.append('phoneNumber', phone.trim());
      if (email) fd.append('emailAddress', email.trim());
      if (about) fd.append('about', about);
      if (website) fd.append('websiteUrl', website.trim());
      if (address) fd.append('address', address);
      if (lat) fd.append('latitude', lat);
      if (lng) fd.append('longitude', lng);
      if (avatar) fd.append('profilePicture', avatar as unknown as Blob);
      // Feature off for this clinic: leave it out, or the whole save is rejected
      if (open24On) fd.append('isOpen24Hours', String(open24));
      specialtyIds.forEach(id => fd.append('specialtyIds', id));
      const res = await updateClinic(fd);
      const d = res.data;
      await setActiveContext({
        ...activeContext,
        medicalCenter: {
          ...activeContext.medicalCenter,
          name: name.trim(),
          phoneNumber: phone,
          emailAddress: email,
          about,
          websiteUrl: website,
          address,
          latitude: parseFloat(lat) || 0,
          longitude: parseFloat(lng) || 0,
          profilePicture:
            d?.profilePicture ?? activeContext.medicalCenter.profilePicture,
          ...(d?.logo !== undefined ? { logo: d.logo } : {}),
          ...(d?.medicalSystem ? { medicalSystem: d.medicalSystem } : {}),
          isOpen24Hours:
            typeof d?.isOpen24Hours === 'boolean' ? d.isOpen24Hours : open24,
          specialties:
            d?.specialties ??
            allSpecialties.filter(s => specialtyIds.includes(s.id)),
        },
      });
      Alert.alert('Saved', 'Clinic profile updated.');
      onClose();
    } catch (err) {
      const e = parseApiError(err, 'Failed to save changes.');
      if (e.code === 'FEATURE_DISABLED') reloadFeatures();
      setError(e.message);
      setErrors(e.fieldErrors);
    } finally {
      setSaving(false);
    }
  };

  const picture = avatar?.uri ?? mc?.profilePicture;

  return (
    <Sheet
      visible={visible}
      title="Edit clinic profile"
      onClose={saving ? () => {} : onClose}
      footer={
        <>
          <ActionButton
            label="Cancel"
            variant="outline"
            onPress={onClose}
            disabled={saving}
          />
          <ActionButton
            label="Save"
            onPress={save}
            loading={saving}
            disabled={compressing}
          />
        </>
      }
    >
      <TouchableOpacity
        style={st.avatarRow}
        disabled={compressing || saving}
        onPress={async () => {
          const f = (await pickImage())?.[0];
          if (!f) return;
          setError('');
          setCompressing(needsCompression(f));
          const prepared = await prepareImage(f);
          setCompressing(false);
          if (prepared.file) setAvatar(prepared.file);
          else setError(prepared.error);
        }}
      >
        {picture ? (
          <Image source={{ uri: picture }} style={st.avatar} />
        ) : (
          <View style={[st.avatar, st.avatarEmpty]}>
            <Text allowFontScaling={false} style={st.avatarLetter}>
              {(name || '?').charAt(0).toUpperCase()}
            </Text>
          </View>
        )}
        <Text allowFontScaling={false} style={st.link}>
          {compressing ? 'Compressing photo…' : 'Change picture'}
        </Text>
      </TouchableOpacity>

      <Field
        label="Clinic name"
        value={name}
        onChangeText={setName}
        error={errors.name}
      />
      <SelectField
        label="System of medicine"
        options={systems.map(s => ({ id: s.id, name: s.name }))}
        value={systemId}
        onChange={setSystemId}
        placeholder="Select"
      />
      <MultiSelectField
        label="Specialties"
        options={allSpecialties.map(s => ({ id: s.id, name: s.name }))}
        selected={specialtyIds}
        onChange={setSpecialtyIds}
        placeholder="Search specialties"
      />
      <Field
        label="Phone"
        value={phone}
        onChangeText={v => setPhone(v.replace(/\D/g, '').slice(0, 10))}
        keyboardType="phone-pad"
        maxLength={10}
        error={errors.phone || errors.phoneNumber}
      />
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        error={errors.email || errors.emailAddress}
      />
      <Field
        label="Website"
        optional
        value={website}
        onChangeText={setWebsite}
        autoCapitalize="none"
      />
      <Field
        label="About"
        optional
        value={about}
        onChangeText={setAbout}
        multiline
      />
      <Field
        label="Address"
        value={address}
        onChangeText={setAddress}
        multiline
        error={errors.address}
      />
      <View style={st.row}>
        <View style={st.flex1}>
          <Field
            label="Latitude"
            optional
            value={lat}
            onChangeText={setLat}
            keyboardType="numbers-and-punctuation"
            error={errors.lat || errors.latitude}
          />
        </View>
        <View style={st.flex1}>
          <Field
            label="Longitude"
            optional
            value={lng}
            onChangeText={setLng}
            keyboardType="numbers-and-punctuation"
            error={errors.lng || errors.longitude}
          />
        </View>
      </View>
      {open24On && (
        <SwitchRow
          label="Open 24 hours"
          hint="For clinics with beds or emergency care. Shown to patients."
          value={open24}
          onChange={setOpen24}
        />
      )}
      <ErrorBanner message={error} />
    </Sheet>
  );
};

const st = StyleSheet.create({
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: SIZE(14) },
  avatar: { width: SIZE(64), height: SIZE(64), borderRadius: SIZE(32) },
  avatarEmpty: {
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: {
    fontSize: SIZE(24),
    fontFamily: fonts.bold,
    color: colors.primary,
  },
  link: {
    fontSize: SIZE(14),
    fontFamily: fonts.semiBold,
    color: colors.primary,
  },
  row: { flexDirection: 'row', gap: SIZE(10) },
  flex1: { flex: 1 },
});

export default ClinicProfileSheet;
