// Add a doctor to the clinic, or edit one (same rules as the web DoctorFormModal).
// Create mode can pick a doctor already registered on Aptly: their details are
// filled in and locked, and saving sends the invitation to this clinic.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  createDoctor,
  getDoctorsList,
  parseApiError,
  updateDoctor,
  type UploadFile,
} from '../../services/api';
import type {
  AppointmentDoctor,
  DoctorDetail,
  DoctorListItem,
  Speciality,
} from '../../services/types';
import { useAppContext } from '../../context/AppContext';
import { useFeatures } from '../../context/FeaturesContext';
import { colors, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import { needsCompression, pickImage, prepareImage } from '../../utils/image';
import {
  ActionButton,
  ErrorBanner,
  Field,
  FieldError,
  InfoBanner,
  Label,
  Sheet,
} from '../ui';
import { ArrowDownIcon, CameraIcon } from '../../assets/icons';
import { MultiSelectField, SelectField } from '../forms';

const doctorProfileImg = require('../../assets/images/doctor-profile.png');

const SALUTATIONS = ['Dr.', 'Mr.', 'Mrs.', 'Ms.'] as const;

export const splitSalutation = (fullName: string) => {
  for (const s of SALUTATIONS) {
    if (fullName.startsWith(s + ' '))
      return { salutation: s as string, name: fullName.slice(s.length + 1) };
  }
  // Names saved without the period, e.g. "Dr John"
  for (const s of SALUTATIONS) {
    const bare = s.slice(0, -1);
    if (fullName.startsWith(bare + '. '))
      return { salutation: s as string, name: fullName.slice(bare.length + 2) };
    if (fullName.startsWith(bare + ' '))
      return { salutation: s as string, name: fullName.slice(bare.length + 1) };
  }
  return { salutation: 'Dr.', name: fullName };
};

type FormState = {
  name: string;
  phoneNumber: string;
  emailAddress: string;
  about: string;
  consultationFee: string;
  yearsOfExperience: string;
  advanceBookingLimit: string;
  estimateConsultationTime: string;
  medicalSystemId: string;
};

const fromDoctor = (d?: Partial<DoctorDetail | DoctorListItem>): FormState => ({
  name: splitSalutation(d?.name ?? '').name,
  phoneNumber: d?.phoneNumber ?? '',
  emailAddress: d?.emailAddress ?? '',
  about: d?.about ?? '',
  consultationFee: d?.consultationFee != null ? String(d.consultationFee) : '',
  yearsOfExperience:
    d?.yearsOfExperience != null ? String(d.yearsOfExperience) : '',
  advanceBookingLimit:
    d?.advanceBookingLimit != null ? String(d.advanceBookingLimit) : '',
  estimateConsultationTime:
    d?.estimateConsultationTime != null
      ? String(d.estimateConsultationTime)
      : '',
  medicalSystemId: d?.medicalSystem?.id ?? '',
});

interface Props {
  visible: boolean;
  /** Edit mode when given */
  doctor?: DoctorDetail | null;
  onClose: () => void;
  onCreated?: (doctor: AppointmentDoctor) => void;
  onUpdated?: (doctor: DoctorDetail) => void;
  /** The signed-in doctor editing their own profile */
  selfEdit?: boolean;
}

const DoctorFormSheet: React.FC<Props> = ({
  visible,
  doctor,
  onClose,
  onCreated,
  onUpdated,
  selfEdit,
}) => {
  const isEdit = !!doctor;
  const {
    specialties,
    medicalSystems,
    qualifications,
    activeContext,
    setActiveContext,
  } = useAppContext();
  const { isOn } = useFeatures();

  // autoAddSpecialties on: any specialty (the server adds it to the clinic).
  // Off: only the clinic's own list, plus the doctor's current ones.
  const clinicSpecialties = useMemo(
    () => activeContext?.medicalCenter?.specialties ?? [],
    [activeContext],
  );
  const specialtyOptions = useMemo(
    () =>
      isOn('doctors.autoAddSpecialties') || !clinicSpecialties.length
        ? specialties
        : [
            ...clinicSpecialties,
            ...(doctor?.specialties ?? []).filter(
              s => !clinicSpecialties.some(c => c.id === s.id),
            ),
          ],
    [isOn, clinicSpecialties, specialties, doctor],
  );

  const [salutation, setSalutation] = useState('Dr.');
  const [salOpen, setSalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(fromDoctor());
  const [specialtyIds, setSpecialtyIds] = useState<string[]>([]);
  const [qualificationIds, setQualificationIds] = useState<string[]>([]);
  const [avatar, setAvatar] = useState<UploadFile | null>(null);
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState('');
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState(false);

  // Registered doctor search (create mode)
  const [results, setResults] = useState<DoctorListItem[]>([]);
  const [picked, setPicked] = useState<DoctorListItem | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reset every time the sheet opens
  useEffect(() => {
    if (!visible) return;
    setSalutation(splitSalutation(doctor?.name ?? '').salutation);
    setForm(fromDoctor(doctor ?? undefined));
    setSpecialtyIds(doctor?.specialties.map(s => s.id) ?? []);
    setQualificationIds(doctor?.qualifications.map(q => q.id) ?? []);
    setAvatar(null);
    setAvatarUri(doctor?.profilePicture || null);
    setErrors({});
    setSalOpen(false);
    setSubmitError('');
    setCreated(false);
    setPicked(null);
    setResults([]);
  }, [visible, doctor]);

  useEffect(() => {
    if (isEdit || picked || !visible) return;
    if (timer.current) clearTimeout(timer.current);
    const q = form.name.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    timer.current = setTimeout(() => {
      getDoctorsList({ search: q, limit: 8 })
        .then(r => r.success && setResults(r.data))
        .catch(() => {});
    }, 350);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [form.name, isEdit, picked, visible]);

  const readOnly = !!picked;
  const set = (k: keyof FormState) => (v: string) => {
    setForm(p => ({ ...p, [k]: v }));
    if (errors[k]) setErrors(p => ({ ...p, [k]: '' }));
  };

  const pickRegistered = (d: DoctorListItem) => {
    setSalutation(splitSalutation(d.name).salutation);
    setForm(fromDoctor(d));
    setSpecialtyIds(d.specialties.map(s => s.id));
    setQualificationIds(d.qualifications.map(q => q.id));
    setAvatarUri(d.profilePicture || null);
    setAvatar(null);
    setPicked(d);
    setResults([]);
    setErrors({});
  };

  const clearPicked = () => {
    setPicked(null);
    setForm(fromDoctor());
    setSpecialtyIds([]);
    setQualificationIds([]);
    setAvatarUri(null);
  };

  const chooseAvatar = async () => {
    const f = (await pickImage())?.[0];
    if (!f) return;
    // Over 2 MB: shrunk on the phone first, the same as the web
    setCompressing(needsCompression(f));
    const prepared = await prepareImage(f);
    setCompressing(false);
    if (!prepared.file) {
      Alert.alert('Photo not added', prepared.error);
      return;
    }
    setAvatar(prepared.file);
    setAvatarUri(prepared.file.uri);
  };

  const validate = () => {
    const e: Record<string, string> = {};
    if (!form.name.trim()) e.name = 'Full name is required';
    if (!form.medicalSystemId) e.medicalSystemId = 'Medical system is required';
    if (!specialtyIds.length)
      e.specialty = 'At least one specialty is required';
    if (!qualificationIds.length)
      e.qualification = 'At least one qualification is required';
    if (!form.yearsOfExperience) e.yearsOfExperience = 'Experience is required';
    if (form.phoneNumber && !/^[6-9]\d{9}$/.test(form.phoneNumber.trim()))
      e.phoneNumber = 'Enter a valid 10-digit mobile number';
    if (!form.emailAddress.trim()) e.emailAddress = 'Email is required';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.emailAddress.trim()))
      e.emailAddress = 'Enter a valid email address';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const fullName = `${salutation} ${form.name.trim()}`.trim();
  const num = (v: string) => (v.trim() ? Number(v) : undefined);

  const buildFormData = () => {
    const fd = new FormData();
    fd.append('name', fullName);
    if (!isEdit && form.phoneNumber)
      fd.append('phoneNumber', form.phoneNumber.trim());
    if (form.emailAddress) fd.append('emailAddress', form.emailAddress.trim());
    if (form.about) fd.append('about', form.about);
    if (form.consultationFee)
      fd.append('consultationFee', form.consultationFee);
    if (form.yearsOfExperience)
      fd.append('yearsOfExperience', form.yearsOfExperience);
    if (form.advanceBookingLimit)
      fd.append('advanceBookingLimit', form.advanceBookingLimit);
    if (form.estimateConsultationTime)
      fd.append('estimateConsultationTime', form.estimateConsultationTime);
    if (form.medicalSystemId)
      fd.append('medicalSystemId', form.medicalSystemId);
    specialtyIds.forEach(id => fd.append('specialtyIds', id));
    qualificationIds.forEach(id => fd.append('qualificationIds', id));
    if (avatar) fd.append('profilePicture', avatar as unknown as Blob);
    return fd;
  };

  // Keep the clinic's specialty list in step with what the server added.
  const applyAdded = (added: Speciality[]) => {
    if (!added.length || !activeContext) return;
    const current = activeContext.medicalCenter.specialties ?? [];
    const fresh = added.filter(a => !current.some(c => c.id === a.id));
    if (!fresh.length) return;
    setActiveContext({
      ...activeContext,
      medicalCenter: {
        ...activeContext.medicalCenter,
        specialties: [...current, ...fresh],
      },
    });
  };

  const submit = async () => {
    if (!validate()) return;
    setSaving(true);
    setSubmitError('');
    try {
      if (isEdit && doctor) {
        const body = avatar
          ? buildFormData()
          : {
              name: fullName,
              emailAddress: form.emailAddress.trim() || undefined,
              about: form.about || undefined,
              consultationFee: num(form.consultationFee),
              yearsOfExperience: num(form.yearsOfExperience),
              advanceBookingLimit: num(form.advanceBookingLimit),
              estimateConsultationTime: num(form.estimateConsultationTime),
              medicalSystemId: form.medicalSystemId || undefined,
              specialtyIds,
              qualificationIds,
            };
        const res = await updateDoctor(doctor.id, body);
        if (res.success) {
          const { addedClinicSpecialties = [], ...data } = res.data;
          applyAdded(addedClinicSpecialties);
          onUpdated?.({ ...doctor, ...data } as DoctorDetail);
          onClose();
        }
      } else {
        const body = avatar
          ? buildFormData()
          : {
              name: fullName,
              phoneNumber: form.phoneNumber.trim(),
              yearsOfExperience: Number(form.yearsOfExperience),
              medicalSystemId: form.medicalSystemId,
              qualificationIds,
              specialtyIds,
              ...(form.emailAddress && {
                emailAddress: form.emailAddress.trim(),
              }),
              ...(form.about && { about: form.about }),
              ...(form.consultationFee && {
                consultationFee: Number(form.consultationFee),
              }),
              ...(form.advanceBookingLimit && {
                advanceBookingLimit: Number(form.advanceBookingLimit),
              }),
              ...(form.estimateConsultationTime && {
                estimateConsultationTime: Number(form.estimateConsultationTime),
              }),
            };
        const res = await createDoctor(body);
        if (res.success) {
          const { addedClinicSpecialties = [], ...data } = res.data;
          applyAdded(addedClinicSpecialties);
          onCreated?.(data);
          setCreated(true);
        }
      }
    } catch (err) {
      const e = parseApiError(err);
      const known = [
        'name',
        'phoneNumber',
        'emailAddress',
        'medicalSystemId',
        'yearsOfExperience',
      ];
      const mapped: Record<string, string> = {};
      const other: string[] = [];
      Object.entries(e.fieldErrors).forEach(([k, v]) =>
        known.includes(k) ? (mapped[k] = v) : other.push(v),
      );
      if (Object.keys(mapped).length) setErrors(p => ({ ...p, ...mapped }));
      setSubmitError(
        other.length
          ? other.join(', ')
          : Object.keys(mapped).length
          ? ''
          : e.message,
      );
    } finally {
      setSaving(false);
    }
  };

  if (created) {
    return (
      <Sheet
        visible={visible}
        title="Doctor added"
        onClose={onClose}
        footer={<ActionButton label="Done" onPress={onClose} />}
      >
        <InfoBanner
          tone="success"
          message="An invitation email has been sent. The doctor must finish account setup by creating a password before they can sign in."
        />
      </Sheet>
    );
  }

  return (
    <Sheet
      visible={visible}
      title={
        selfEdit ? 'Edit My Profile' : isEdit ? 'Edit Doctor' : 'Add Doctor'
      }
      subtitle={
        isEdit ? undefined : 'Search by name to add a doctor already on Aptly'
      }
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
            label={isEdit ? 'Save Changes' : 'Add Doctor'}
            onPress={submit}
            loading={saving}
            disabled={compressing}
          />
        </>
      }
    >
      {/* Photo: big circle with a camera badge (as on the web) */}
      <View style={st.avatarWrap}>
        <TouchableOpacity
          onPress={chooseAvatar}
          disabled={readOnly || compressing}
          activeOpacity={0.85}
        >
          <Image
            source={avatarUri ? { uri: avatarUri } : doctorProfileImg}
            style={st.avatar}
          />
          {compressing && (
            <View style={st.avatarBusy}>
              <ActivityIndicator color={colors.white} />
            </View>
          )}
          {!readOnly && (
            <View style={st.cameraBadge}>
              <CameraIcon
                width={SIZE(16)}
                height={SIZE(16)}
                color={colors.textPrimary}
                fill={colors.textPrimary}
              />
            </View>
          )}
        </TouchableOpacity>
        {!readOnly && avatar && (
          <TouchableOpacity
            style={st.avatarUndo}
            onPress={() => {
              setAvatar(null);
              setAvatarUri(doctor?.profilePicture || null);
            }}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityLabel="Remove new photo"
          >
            <Text allowFontScaling={false} style={st.avatarUndoText}>
              ✕
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Full name, with the title (Dr., Mr., …) picked inside the box */}
      <View>
        <Label required>Full Name</Label>
        <View style={[st.nameBox, !!errors.name && st.nameBoxError]}>
          <TouchableOpacity
            style={st.salutation}
            onPress={() => setSalOpen(o => !o)}
            disabled={readOnly}
            activeOpacity={0.7}
          >
            <Text allowFontScaling={false} style={st.salutationText}>
              {salutation}
            </Text>
            <ArrowDownIcon
              width={SIZE(14)}
              height={SIZE(14)}
              color={colors.textSecondary}
            />
          </TouchableOpacity>
          <TextInput
            allowFontScaling={false}
            style={st.nameInput}
            value={form.name}
            onChangeText={v => {
              if (picked) setPicked(null);
              set('name')(v);
            }}
            placeholder={isEdit ? 'Full name' : 'Search doctor by name...'}
            placeholderTextColor={colors.placeholder}
            autoCapitalize="words"
            editable={!readOnly}
          />
        </View>
        {salOpen && (
          <View style={st.salMenu}>
            {SALUTATIONS.map(x => (
              <TouchableOpacity
                key={x}
                style={[st.salOption, x === salutation && st.salOptionOn]}
                onPress={() => {
                  setSalutation(x);
                  setSalOpen(false);
                }}
              >
                <Text
                  allowFontScaling={false}
                  style={[
                    st.salOptionText,
                    x === salutation && st.salOptionTextOn,
                  ]}
                >
                  {x}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        <FieldError message={errors.name} />
        {readOnly && (
          <TouchableOpacity onPress={clearPicked} style={st.clearPicked}>
            <Text allowFontScaling={false} style={st.link}>
              Not this doctor? Clear
            </Text>
          </TouchableOpacity>
        )}
        {!isEdit && !picked && results.length > 0 && (
          <View style={st.results}>
            {results.map(d => (
              <TouchableOpacity
                key={d.id}
                style={st.result}
                onPress={() => pickRegistered(d)}
              >
                <Image
                  source={
                    d.profilePicture
                      ? { uri: d.profilePicture }
                      : doctorProfileImg
                  }
                  style={st.resultAvatar}
                />
                <View style={st.flex}>
                  <Text
                    allowFontScaling={false}
                    style={st.resultName}
                    numberOfLines={1}
                  >
                    {d.name}
                  </Text>
                  <Text
                    allowFontScaling={false}
                    style={st.resultSub}
                    numberOfLines={1}
                  >
                    {d.specialties.map(x => x.name).join(', ') ||
                      d.emailAddress}
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>
      {readOnly && (
        <InfoBanner message="This doctor is already on Aptly. Their profile is filled in; saving invites them to your clinic." />
      )}

      <SelectField
        label="Medical System"
        required
        options={medicalSystems}
        value={form.medicalSystemId}
        onChange={set('medicalSystemId')}
        error={errors.medicalSystemId}
        disabled={readOnly}
        placeholder="Select medical system"
      />
      <MultiSelectField
        label="Specialty"
        required
        options={specialtyOptions}
        selected={specialtyIds}
        onChange={ids => {
          setSpecialtyIds(ids);
          if (errors.specialty) setErrors(p => ({ ...p, specialty: '' }));
        }}
        placeholder="Search specialty..."
        error={errors.specialty}
        disabled={readOnly}
      />
      <MultiSelectField
        label="Qualification"
        required
        options={qualifications}
        selected={qualificationIds}
        onChange={ids => {
          setQualificationIds(ids);
          if (errors.qualification)
            setErrors(p => ({ ...p, qualification: '' }));
        }}
        placeholder="Search qualification..."
        error={errors.qualification}
        disabled={readOnly}
      />
      {!isEdit && (
        <Field
          label="Phone Number"
          prefix="+91"
          value={form.phoneNumber}
          onChangeText={v =>
            set('phoneNumber')(v.replace(/\D/g, '').slice(0, 10))
          }
          placeholder="Enter phone"
          keyboardType="phone-pad"
          maxLength={10}
          error={errors.phoneNumber}
          editable={!readOnly}
        />
      )}
      <Field
        label="Email"
        required
        value={form.emailAddress}
        onChangeText={set('emailAddress')}
        placeholder="Enter email"
        keyboardType="email-address"
        autoCapitalize="none"
        error={errors.emailAddress}
        editable={!readOnly}
      />
      <View style={st.row}>
        <View style={st.flex}>
          <Field
            label="Experience (years)"
            value={form.yearsOfExperience}
            onChangeText={set('yearsOfExperience')}
            placeholder="e.g. 5"
            keyboardType="number-pad"
            error={errors.yearsOfExperience}
            editable={!readOnly}
          />
        </View>
        <View style={st.flex}>
          <Field
            label="Avg Time / Patient (min)"
            value={form.estimateConsultationTime}
            onChangeText={set('estimateConsultationTime')}
            placeholder="e.g. 15"
            keyboardType="number-pad"
            editable={!readOnly}
          />
        </View>
      </View>
      <View style={st.row}>
        <View style={st.flex}>
          <Field
            label="Consultation Fee"
            prefix="₹"
            value={form.consultationFee}
            onChangeText={set('consultationFee')}
            placeholder="e.g. 500"
            keyboardType="number-pad"
            editable={!readOnly}
          />
        </View>
        <View style={st.flex}>
          <Field
            label="Advance Booking (days)"
            value={form.advanceBookingLimit}
            onChangeText={set('advanceBookingLimit')}
            placeholder="e.g. 7"
            keyboardType="number-pad"
            editable={!readOnly}
          />
        </View>
      </View>
      <Field
        label="Biography / About"
        value={form.about}
        onChangeText={set('about')}
        placeholder="Write a short bio..."
        multiline
        maxLength={1000}
        editable={!readOnly}
      />
      <ErrorBanner message={submitError} />
    </Sheet>
  );
};

const st = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: SIZE(10) },
  avatarWrap: { alignSelf: 'center', marginVertical: SIZE(4) },
  avatar: {
    width: SIZE(96),
    height: SIZE(96),
    borderRadius: SIZE(48),
    backgroundColor: '#E8EEFC',
  },
  avatarBusy: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: SIZE(48),
    backgroundColor: 'rgba(16,24,40,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraBadge: {
    position: 'absolute',
    right: SIZE(-2),
    bottom: SIZE(-2),
    width: SIZE(32),
    height: SIZE(32),
    borderRadius: SIZE(16),
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  avatarUndo: {
    position: 'absolute',
    top: 0,
    right: SIZE(-4),
    width: SIZE(24),
    height: SIZE(24),
    borderRadius: SIZE(12),
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarUndoText: { fontSize: SIZE(11), color: colors.textSecondary },
  nameBox: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: SIZE(44),
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: SIZE(10),
    backgroundColor: colors.inputBg,
  },
  nameBoxError: { borderColor: colors.danger },
  salutation: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(4),
    paddingHorizontal: SIZE(12),
    alignSelf: 'stretch',
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  salutationText: {
    fontSize: SIZE(14),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
  },
  nameInput: {
    flex: 1,
    paddingHorizontal: SIZE(12),
    fontSize: SIZE(14),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
  },
  salMenu: {
    marginTop: SIZE(6),
    width: SIZE(120),
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: SIZE(10),
    backgroundColor: colors.white,
    overflow: 'hidden',
  },
  salOption: { paddingVertical: SIZE(10), paddingHorizontal: SIZE(12) },
  salOptionOn: { backgroundColor: colors.primaryLight },
  salOptionText: {
    fontSize: SIZE(14),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
  },
  salOptionTextOn: { color: colors.primary, fontFamily: fonts.semiBold },
  link: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.primary,
  },
  clearPicked: { marginTop: SIZE(6) },
  results: {
    marginTop: SIZE(6),
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: SIZE(10),
    overflow: 'hidden',
  },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(10),
    padding: SIZE(10),
    borderTopWidth: 1,
    borderTopColor: '#F2F4F7',
  },
  resultAvatar: {
    width: SIZE(32),
    height: SIZE(32),
    borderRadius: SIZE(16),
    backgroundColor: '#EDF4FE',
  },
  resultName: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  resultSub: {
    fontSize: SIZE(11),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
  },
});

export default DoctorFormSheet;
