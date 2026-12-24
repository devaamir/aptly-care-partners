// Book a token: new consultation or follow-up, optional payment at booking,
// a changed fee for this visit, and "not confirmed yet" bookings.
// Same rules as the web ScheduleAppointmentModal.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useAppContext } from '../../context/AppContext';
import { useFeatures } from '../../context/FeaturesContext';
import { useFeeEditPermission } from '../../hooks/useFeeEditPermission';
import {
  bookFollowUp,
  confirmUnconfirmedBooking,
  createAppointment,
  createPatient,
  createUnconfirmedBooking,
  getDoctorSchedule,
  getDoctors,
  getFollowUpQuote,
  getPatientCredits,
  getUnconfirmedBookings,
  parseApiError,
  rescheduleAppointment,
  searchPatients,
  updateAppointmentPayment,
} from '../../services/api';
import type {
  AppointmentDoctor,
  CreatedAppointment,
  DoctorSchedule,
  FollowUpQuote,
  Patient,
  PatientHistoryAppointment,
  PaymentCredit,
  PaymentMethod,
  UnconfirmedBooking,
} from '../../services/types';
import { colors, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import {
  FEE_REASON_MAX,
  PAYMENT_METHODS,
  ageInputFromDob,
  bookableDoctors,
  dobFromAgeInput,
  formatDisplayDate,
  formatMoney,
  formatTime12h,
  parseFee,
  paymentMethodLabel,
  toISODate,
  todayISO,
} from '../../utils/format';
import {
  UNCONFIRMED_NOTE_MAX,
  dayLabel,
  parseUnconfirmedError,
  sessionLabel,
} from '../../utils/unconfirmed';
import { Segmented, SelectField } from '../forms';
import {
  ActionButton,
  Chips,
  ErrorBanner,
  Field,
  InfoBanner,
  Label,
  Sheet,
  uiStyles,
} from '../ui';
import FollowUpVisitPicker, {
  clearFollowUpVisitCache,
  dueFollowUp,
  fuDay,
} from './FollowUpVisitPicker';

const userProfileImg = require('../../assets/images/user-profile.png');

export interface BookingSheetProps {
  visible: boolean;
  onClose: () => void;
  onCreated?: (appointment: CreatedAppointment) => void;
  /** Saved as an unconfirmed booking (no token) */
  onUnconfirmedSaved?: () => void;
  /** Patient to start with; the user can still change it */
  initialPatient?: Patient | null;
  /** Open on Follow-up for this earlier appointment */
  followUpOf?: string;
  /** Open on Follow-up without a visit picked yet */
  startFollowUp?: boolean;
  /** Phone to start with when the patient record isn't at hand */
  initialPhone?: string;
  initialDoctorId?: string;
}

const PHONE_RE = /^[6-9]\d{9}$/;

const sessionEndedOn = (s: DoctorSchedule | undefined, date: string) => {
  if (!s || date !== todayISO()) return false;
  const [h, m] = s.stopTime.split(':').map(Number);
  const stop = new Date();
  stop.setHours(h, m, 0, 0);
  return new Date() > stop;
};

const next30Days = () =>
  Array.from({ length: 30 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    return toISODate(d);
  });

// One choice in "Booking type" (radio card, like the web)
const TypeCard: React.FC<{
  title: string;
  text: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  /** "Not confirmed": amber when picked */
  maybe?: boolean;
}> = ({ title, text, selected, onPress, disabled, maybe }) => (
  <TouchableOpacity
    style={[
      st.typeCard,
      selected && (maybe ? st.typeCardMaybe : st.typeCardOn),
      disabled && st.typeCardOff,
    ]}
    onPress={onPress}
    disabled={disabled}
    activeOpacity={0.8}
    accessibilityRole="radio"
    accessibilityState={{ checked: selected, disabled }}
  >
    <View style={[st.radio, selected && (maybe ? st.radioMaybe : st.radioOn)]}>
      {selected && <View style={st.radioDot} />}
    </View>
    <View style={st.flex1}>
      <Text allowFontScaling={false} style={st.typeTitle}>
        {title}
      </Text>
      <Text allowFontScaling={false} style={st.typeText}>
        {text}
      </Text>
    </View>
  </TouchableOpacity>
);

const BookingSheet: React.FC<BookingSheetProps> = props => {
  // Remount on every open so each booking starts clean
  const [openKey, setOpenKey] = useState(0);
  useEffect(() => {
    if (props.visible) setOpenKey(k => k + 1);
  }, [props.visible]);
  if (!props.visible) return null;
  return <BookingForm key={openKey} {...props} />;
};

const BookingForm: React.FC<BookingSheetProps> = ({
  onClose,
  onCreated,
  onUnconfirmedSaved,
  initialPatient,
  followUpOf,
  startFollowUp,
  initialPhone,
  initialDoctorId,
}) => {
  const {
    activeContext,
    activeDoctor,
    specialties: allSpecialties,
  } = useAppContext();
  const { isOn, canMarkPayments } = useFeatures();
  const isDoctor = activeContext?.role?.toLowerCase() === 'doctor';
  const clinicId = activeContext?.medicalCenter?.id;
  const specialties = activeContext?.medicalCenter?.specialties?.length
    ? activeContext.medicalCenter.specialties
    : allSpecialties;

  // ── Patient ──
  const [phone, setPhone] = useState(
    initialPatient?.phoneNumber ?? initialPhone ?? '',
  );
  const [results, setResults] = useState<Patient[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchedFor, setSearchedFor] = useState('');
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(
    initialPatient ?? null,
  );
  const [name, setName] = useState(initialPatient?.name ?? '');
  const [age, setAge] = useState(
    initialPatient ? ageInputFromDob(initialPatient.dateOfBirth) : '',
  );
  const [gender, setGender] = useState<string>(
    initialPatient?.gender?.toLowerCase() ?? '',
  );
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (phone.trim().length < 3) {
      setResults([]);
      return;
    }
    timer.current = setTimeout(() => {
      setSearching(true);
      searchPatients(phone)
        .then(res => {
          if (res.success) {
            setResults(res.data);
            setSearchedFor(phone);
          }
        })
        .catch(() => {})
        .finally(() => setSearching(false));
    }, 350);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [phone]);

  const pickPatient = (p: Patient) => {
    setSelectedPatient(p);
    setPhone(p.phoneNumber);
    setName(p.name);
    setGender(p.gender?.toLowerCase() ?? '');
    setAge(ageInputFromDob(p.dateOfBirth));
  };
  const clearPatient = () => {
    setSelectedPatient(null);
    setName('');
    setAge('');
    setGender('');
  };

  // ── Doctor / date / session ──
  const [doctors, setDoctors] = useState<AppointmentDoctor[]>([]);
  const [specialty, setSpecialty] = useState('');
  const [doctorId, setDoctorId] = useState(
    isDoctor && activeDoctor ? activeDoctor.id : initialDoctorId ?? '',
  );
  const [date, setDate] = useState(todayISO());
  const [schedules, setSchedules] = useState<DoctorSchedule[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const dates = useMemo(next30Days, []);

  useEffect(() => {
    if (isDoctor) return;
    getDoctors(clinicId)
      .then(res => {
        if (!res.success) return;
        const list = bookableDoctors(res.data);
        setDoctors(list);
        if (!doctorId && list.length === 1) setDoctorId(list[0].id);
      })
      .catch(() => {});
  }, [clinicId, isDoctor]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setSchedules([]);
    setSessionId(null);
    if (!doctorId || !clinicId) return;
    let stale = false;
    setLoadingSessions(true);
    getDoctorSchedule(doctorId, date, clinicId)
      .then(res => {
        if (stale || !res.success) return;
        setSchedules(res.data);
        if (res.data.length === 1) setSessionId(res.data[0].id);
      })
      .catch(() => {})
      .finally(() => !stale && setLoadingSessions(false));
    return () => {
      stale = true;
    };
  }, [doctorId, date, clinicId]);

  const filteredDoctors = doctors.filter(
    d => !specialty || d.specialties.some(s => s.id === specialty),
  );
  const selectedSchedule = schedules.find(s => s.id === sessionId);
  const sessionEnded = sessionEndedOn(selectedSchedule, date);

  // ── Visit type ──
  const followUpsOn = isOn('followUps');
  const rescheduleOn = isOn('appointments.reschedule');
  const [visitType, setVisitType] = useState<'new' | 'followup'>(
    followUpOf || startFollowUp ? 'followup' : 'new',
  );
  const isFollowUp = followUpsOn && visitType === 'followup';
  const phoneValid = PHONE_RE.test(phone.trim());
  // Only patients with a seen visit can have a follow-up
  const fuPatients = useMemo(
    () =>
      isFollowUp && phoneValid
        ? results.filter(
            p =>
              p.phoneNumber === phone &&
              (p.visitCount == null || p.visitCount > 0),
          )
        : [],
    [isFollowUp, phoneValid, results, phone],
  );
  const fuNoPatient =
    isFollowUp &&
    phoneValid &&
    !searching &&
    searchedFor === phone &&
    fuPatients.length === 0;
  const [fuVisit, setFuVisit] = useState<PatientHistoryAppointment | null>(
    null,
  );
  const [fuQuote, setFuQuote] = useState<FollowUpQuote | null>(null);
  const [fuQuoteError, setFuQuoteError] = useState('');

  useEffect(() => {
    if (!isFollowUp || fuPatients.length === 0) return;
    if (selectedPatient && fuPatients.some(p => p.id === selectedPatient.id))
      return;
    if (fuPatients.length === 1) pickPatient(fuPatients[0]);
    else if (selectedPatient) clearPatient();
  }, [isFollowUp, fuPatients.map(p => p.id).join(','), selectedPatient?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!isFollowUp || !selectedPatient) setFuVisit(null);
  }, [isFollowUp, selectedPatient?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const fuDue = isFollowUp && fuVisit ? dueFollowUp(fuVisit) : null;
  const fuAlreadyBooked =
    !!fuDue &&
    (fuDue.tokenStatus === 'ongoing' ||
      fuDue.appointmentDate === date ||
      !rescheduleOn);
  const fuMoving = !!fuDue && !fuAlreadyBooked;

  const chooseVisit = (v: PatientHistoryAppointment | null) => {
    setFuVisit(v);
    if (!v) return;
    if (!isDoctor && v.doctor?.id && v.doctor.id !== doctorId) {
      setSpecialty('');
      setDoctorId(v.doctor.id);
    }
    const due = dueFollowUp(v);
    if (due) setDate(due.appointmentDate);
  };

  const fuDoctorId = isDoctor ? activeDoctor?.id ?? '' : doctorId;
  useEffect(() => {
    setFuQuote(null);
    setFuQuoteError('');
    if (!isFollowUp || !fuVisit || !fuDoctorId) return;
    let stale = false;
    getFollowUpQuote(
      fuVisit.id,
      date,
      fuDoctorId !== fuVisit.doctor?.id ? fuDoctorId : undefined,
    )
      .then(r => !stale && r.success && setFuQuote(r.data))
      .catch(
        err =>
          !stale &&
          setFuQuoteError(
            parseApiError(err, "Couldn't work out the fee.").message,
          ),
      );
    return () => {
      stale = true;
    };
  }, [isFollowUp, fuVisit?.id, fuDoctorId, date]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Payment at booking ──
  const canMarkPayment = canMarkPayments;
  const creditsOn = isOn('payments.credits');
  const [payWhen, setPayWhen] = useState<'now' | 'later'>('now');
  const [payMethod, setPayMethod] = useState<PaymentMethod | null>(null);
  const [payNote, setPayNote] = useState('');
  const [paymentError, setPaymentError] = useState('');
  const [credits, setCredits] = useState<PaymentCredit[]>([]);
  const [useCredit, setUseCredit] = useState<string | null>(null);
  useEffect(() => {
    setCredits([]);
    setUseCredit(null);
    if (
      !selectedPatient?.id ||
      !(selectedPatient.openCreditTotal ?? 0) ||
      !canMarkPayment ||
      !creditsOn
    )
      return;
    let stale = false;
    getPatientCredits(selectedPatient.id)
      .then(res => {
        if (stale || !res.success) return;
        const list = res.data.credits.filter(c => c.creditRemaining > 0);
        setCredits(list);
        setUseCredit(list[0]?.appointmentId ?? null);
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [selectedPatient?.id, canMarkPayment, creditsOn]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Unconfirmed ("I'll call on the day") ──
  const unconfirmedOn = isOn('booking.unconfirmed') && !isFollowUp;
  const [unconfMode, setUnconfMode] = useState(false);
  const [unconfNote, setUnconfNote] = useState('');
  const [savedUnconf, setSavedUnconf] = useState<UnconfirmedBooking | null>(
    null,
  );
  const [existingUnconf, setExistingUnconf] =
    useState<UnconfirmedBooking | null>(null);
  useEffect(() => {
    setExistingUnconf(null);
    if (!unconfirmedOn || !selectedPatient?.id || !sessionId) return;
    let stale = false;
    getUnconfirmedBookings({
      date,
      doctorScheduleId: sessionId,
      status: ['open'],
    })
      .then(res => {
        if (!stale && res.success)
          setExistingUnconf(
            res.data.find(b => b.patient.id === selectedPatient.id) ?? null,
          );
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [unconfirmedOn, selectedPatient?.id, sessionId, date]);
  useEffect(() => {
    if (sessionEnded) setUnconfMode(false);
  }, [sessionEnded]);
  const savingUnconf = unconfirmedOn && unconfMode && !existingUnconf;

  // ── Fee for this visit only (payments.editFee) ──
  const { canEditFee, refresh: refreshFeeEdit } = useFeeEditPermission();
  const consultFee = doctors.find(d => d.id === doctorId)?.consultationFee;
  const canEditFeeHere =
    canEditFee &&
    !savingUnconf &&
    !existingUnconf &&
    (isFollowUp
      ? !!fuVisit && !fuAlreadyBooked && !fuMoving && !!fuQuote
      : !!doctorId);
  const baseFee = isFollowUp ? fuQuote?.fee ?? null : consultFee ?? null;
  const [feeEditOpen, setFeeEditOpen] = useState(false);
  const [feeInput, setFeeInput] = useState('');
  const [feeReason, setFeeReason] = useState('');
  const closeFeeEdit = () => {
    setFeeEditOpen(false);
    setFeeInput('');
    setFeeReason('');
  };
  useEffect(() => {
    closeFeeEdit();
  }, [doctorId, isFollowUp, fuVisit?.id]);
  const editingFee = canEditFeeHere && feeEditOpen;
  const editedFee = editingFee ? parseFee(feeInput) : null;
  const feeInvalid = editingFee && feeInput.trim() !== '' && editedFee == null;
  const feeOverride =
    editedFee != null && editedFee !== baseFee ? editedFee : null;
  const fuFree = isFollowUp && !fuMoving && (feeOverride ?? fuQuote?.fee) === 0;
  const showPayForm =
    canMarkPayment &&
    !savingUnconf &&
    (!isFollowUp || (!!fuVisit && !fuAlreadyBooked && !fuMoving && !fuFree));

  // ── Submit ──
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<CreatedAppointment | null>(null);
  const ageError =
    !selectedPatient && age.trim() !== '' && !dobFromAgeInput(age)
      ? 'Enter age as years.months, e.g. 28, or 0.8 for 8 months.'
      : '';

  const payBody = () =>
    useCredit
      ? {
          paymentStatus: 'paid' as const,
          useCreditFrom: useCredit,
          ...(payMethod ? { paymentMethod: payMethod } : {}),
        }
      : {
          paymentStatus: 'paid' as const,
          paymentMethod: payMethod!,
          ...(payNote.trim() ? { paymentNote: payNote.trim() } : {}),
        };

  const markPaid = async (appt: CreatedAppointment, label: string) => {
    if (!canMarkPayment || payWhen !== 'now' || (!payMethod && !useCredit))
      return appt;
    try {
      const pay = await updateAppointmentPayment(appt.id, payBody());
      return pay.success ? { ...appt, ...pay.data } : appt;
    } catch (err) {
      setPaymentError(
        `${label} booked, but it was not marked paid: ${
          parseApiError(err).message
        } You can mark it from the list.`,
      );
      return appt;
    }
  };

  const submit = async () => {
    if (!sessionId) return setError('Pick a session.');
    if (!phoneValid) return setError('Enter a valid 10-digit mobile number.');
    if (!name.trim()) return setError("Enter the patient's name.");
    if (ageError) return setError(ageError);
    setSubmitting(true);
    setError('');
    try {
      if (isFollowUp) {
        if (!fuVisit || fuAlreadyBooked) return;
        let appt: CreatedAppointment;
        if (fuMoving && fuDue) {
          // Move the follow-up that's already booked; its fee and payment go with it
          const r = await rescheduleAppointment(fuDue.id, {
            doctorScheduleId: sessionId,
            appointmentDate: date,
            reason: 'patient_request',
          });
          appt = r.data.appointment as unknown as CreatedAppointment;
        } else {
          const r = await bookFollowUp(fuVisit.id, {
            appointmentDate: date,
            doctorScheduleId: sessionId,
            ...(fuDoctorId && fuDoctorId !== fuVisit.doctor?.id
              ? { doctorId: fuDoctorId }
              : {}),
            ...(feeOverride != null
              ? {
                  fee: feeOverride,
                  ...(feeReason.trim()
                    ? { feeOverrideReason: feeReason.trim() }
                    : {}),
                }
              : {}),
          });
          appt = fuFree ? r.data : await markPaid(r.data, 'Follow-up');
        }
        clearFollowUpVisitCache();
        setCreated(appt);
        onCreated?.(appt);
        return;
      }

      let patientId = selectedPatient?.id;
      if (!patientId) {
        const dob = age.trim() ? dobFromAgeInput(age) : null;
        const pr = await createPatient({
          name: name.trim(),
          phoneNumber: phone.trim(),
          ...(dob ? { dateOfBirth: dob } : {}),
          ...(gender === 'male' || gender === 'female' ? { gender } : {}),
        });
        if (!pr.success) {
          setError(
            pr.message || 'Could not add the patient. Please try again.',
          );
          return;
        }
        patientId = pr.data.id;
        // Keep the new patient so a retry doesn't create them twice
        setSelectedPatient(pr.data);
      }

      if (savingUnconf) {
        try {
          const ur = await createUnconfirmedBooking({
            patientId,
            doctorScheduleId: sessionId,
            appointmentDate: date,
            ...(unconfNote.trim() ? { note: unconfNote.trim() } : {}),
          });
          if (ur.success) {
            setSavedUnconf(ur.data);
            onUnconfirmedSaved?.();
          }
        } catch (err) {
          const e = parseUnconfirmedError(err);
          setError(
            e.code === 'ALREADY_HAS_TOKEN' && e.tokenNumber
              ? `${e.message} (token ${e.tokenNumber})`
              : e.message,
          );
        }
        return;
      }

      let appt: CreatedAppointment;
      if (existingUnconf) {
        // Confirm the saved unconfirmed booking instead of booking twice
        try {
          const cr = await confirmUnconfirmedBooking(existingUnconf.id);
          appt = cr.data.appointment;
        } catch (err) {
          const e = parseUnconfirmedError(err);
          if (
            ['ALREADY_CONFIRMED', 'EXPIRED', 'NOT_OPEN', 'NOT_FOUND'].includes(
              e.code ?? '',
            )
          )
            setExistingUnconf(null);
          setError(
            e.code === 'ALREADY_CONFIRMED' && e.appointment
              ? `Already confirmed: token ${e.appointment.tokenNumber}`
              : e.message,
          );
          return;
        }
      } else {
        const res = await createAppointment({
          appointmentDate: date,
          doctorScheduleId: sessionId,
          patientId,
          ...(feeOverride != null
            ? {
                fee: feeOverride,
                ...(feeReason.trim()
                  ? { feeOverrideReason: feeReason.trim() }
                  : {}),
              }
            : {}),
        });
        appt = res.data;
      }
      appt = await markPaid(appt, 'Token');
      setCreated(appt);
      onCreated?.(appt);
    } catch (err) {
      const e = parseApiError(err);
      setError(e.message);
      if (e.code === 'FEE_EDIT_NOT_ALLOWED') {
        closeFeeEdit();
        refreshFeeEdit();
      }
    } finally {
      setSubmitting(false);
    }
  };

  // ── Done views ──
  if (savedUnconf) {
    return (
      <Sheet
        visible
        title="Saved as not confirmed"
        onClose={onClose}
        footer={<ActionButton label="Done" onPress={onClose} />}
      >
        <Text allowFontScaling={false} style={uiStyles.body}>
          No token yet, and it doesn't use the token limit. When{' '}
          {savedUnconf.patient.name} calls on the day (or you call them),
          confirm it from the queue's Not confirmed list to give the next token.
        </Text>
        <View style={uiStyles.card}>
          <Row
            label="Patient"
            value={`${savedUnconf.patient.name} · +91 ${savedUnconf.patient.phoneNumber}`}
          />
          <Row label="Doctor" value={savedUnconf.doctor.name} />
          <Row label="Date" value={dayLabel(savedUnconf.appointmentDate)} />
          <Row label="Session" value={sessionLabel(savedUnconf)} />
          {savedUnconf.note ? (
            <Row label="Note" value={savedUnconf.note} />
          ) : null}
        </View>
      </Sheet>
    );
  }

  if (created) {
    const fu =
      created.followUpOf && typeof created.followUpOf !== 'string'
        ? created.followUpOf
        : null;
    return (
      <Sheet
        visible
        title="Token booked"
        onClose={onClose}
        footer={<ActionButton label="Done" onPress={onClose} />}
      >
        <View style={st.tokenBox}>
          <Text allowFontScaling={false} style={st.tokenLabel}>
            Token number
          </Text>
          <Text allowFontScaling={false} style={st.tokenNumber}>
            {created.tokenNumber ?? '—'}
          </Text>
        </View>
        <View style={st.patientRow}>
          <Image source={userProfileImg} style={st.patientAvatar} />
          <View>
            <Text allowFontScaling={false} style={uiStyles.sectionTitle}>
              {created.patient?.name}
            </Text>
            <Text allowFontScaling={false} style={uiStyles.muted}>
              +91 {created.patient?.phoneNumber}
            </Text>
          </View>
        </View>
        <View style={uiStyles.card}>
          <Row
            label="Date"
            value={formatDisplayDate(created.appointmentDate)}
          />
          <Row
            label="Session"
            value={`${formatTime12h(
              created.schedule?.startTime,
            )} – ${formatTime12h(created.schedule?.stopTime)}`}
          />
          <Row label="Doctor" value={created.doctor?.name} />
          {fu?.appointmentDate ? (
            <Row
              label="Follow-up of"
              value={`Token ${String(fu.tokenNumber ?? '').padStart(
                2,
                '0',
              )} · ${fuDay(fu.appointmentDate)}${
                created.followUpFee === 0 ? ' · free' : ''
              }`}
            />
          ) : null}
          {created.paymentStatus === 'paid' ? (
            <Row
              label="Payment"
              value={`Paid ${formatMoney(
                created.paymentAmount,
              )} · ${paymentMethodLabel(created.paymentMethod)}`}
            />
          ) : null}
        </View>
        <ErrorBanner message={paymentError} />
      </Sheet>
    );
  }

  // ── Form ──
  const submitLabel = savingUnconf
    ? 'Save as not confirmed'
    : existingUnconf
    ? 'Confirm booking'
    : isFollowUp && fuMoving
    ? 'Move follow-up'
    : isFollowUp
    ? 'Book follow-up'
    : 'Book token';
  const submitDisabled =
    !sessionId ||
    !phoneValid ||
    !name.trim() ||
    !!ageError ||
    feeInvalid ||
    (isFollowUp && (!fuVisit || fuAlreadyBooked));

  const showResults =
    !selectedPatient &&
    results.length > 0 &&
    (!isFollowUp || fuPatients.length > 1);
  const listed = isFollowUp ? fuPatients : results;

  return (
    <Sheet
      visible
      title={isFollowUp ? 'Book follow-up' : 'Book appointment'}
      onClose={submitting ? () => {} : onClose}
      footer={
        <>
          <ActionButton
            label="Cancel"
            variant="outline"
            onPress={onClose}
            disabled={submitting}
          />
          <ActionButton
            label={submitLabel}
            onPress={submit}
            loading={submitting}
            disabled={submitDisabled}
          />
        </>
      }
    >
      {followUpsOn && (
        <Segmented
          options={[
            { value: 'new', label: 'New consultation' },
            { value: 'followup', label: 'Follow-up' },
          ]}
          value={visitType}
          onChange={setVisitType}
        />
      )}

      {/* Patient */}
      <Field
        label="Mobile number"
        value={phone}
        onChangeText={v => {
          const cleaned = v.replace(/\D/g, '').slice(0, 10);
          setPhone(cleaned);
          if (selectedPatient && cleaned !== selectedPatient.phoneNumber)
            clearPatient();
        }}
        keyboardType="phone-pad"
        maxLength={10}
        placeholder="10-digit mobile"
        hint={searching ? 'Searching…' : undefined}
      />
      {showResults && (
        <View style={st.results}>
          {listed.slice(0, 6).map(p => (
            <TouchableOpacity
              key={p.id}
              style={st.result}
              onPress={() => pickPatient(p)}
            >
              <Text allowFontScaling={false} style={st.resultName}>
                {p.name}
              </Text>
              <Text allowFontScaling={false} style={uiStyles.muted}>
                +91 {p.phoneNumber}
                {p.dateOfBirth
                  ? ` · ${ageInputFromDob(p.dateOfBirth)} yrs`
                  : ''}
                {p.gender ? ` · ${p.gender}` : ''}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      {fuNoPatient && (
        <InfoBanner
          tone="warning"
          message="No patient with a seen visit on this number. A follow-up needs an earlier visit."
        />
      )}
      {selectedPatient ? (
        <View style={[uiStyles.card, st.pickedPatient]}>
          <View style={uiStyles.flex1}>
            <Text allowFontScaling={false} style={uiStyles.sectionTitle}>
              {selectedPatient.name}
            </Text>
            <Text allowFontScaling={false} style={uiStyles.muted}>
              {[
                ageInputFromDob(selectedPatient.dateOfBirth) &&
                  `${ageInputFromDob(selectedPatient.dateOfBirth)} yrs`,
                selectedPatient.gender,
              ]
                .filter(Boolean)
                .join(' · ') || 'Existing patient'}
              {(selectedPatient.openCreditTotal ?? 0) > 0
                ? ` · credit ${formatMoney(selectedPatient.openCreditTotal)}`
                : ''}
            </Text>
          </View>
          <TouchableOpacity onPress={clearPatient}>
            <Text allowFontScaling={false} style={st.link}>
              {isFollowUp ? 'Change' : 'New patient'}
            </Text>
          </TouchableOpacity>
        </View>
      ) : !isFollowUp ? (
        <>
          <Field
            label="Patient name"
            value={name}
            onChangeText={setName}
            autoCapitalize="words"
          />
          <View style={st.row}>
            <View style={uiStyles.flex1}>
              <Field
                label="Age"
                optional
                value={age}
                onChangeText={setAge}
                keyboardType="decimal-pad"
                placeholder="e.g. 28 or 0.8"
                error={ageError}
              />
            </View>
            <View style={uiStyles.flex1}>
              <Label optional>Gender</Label>
              <Chips
                options={[
                  { value: 'male', label: 'Male' },
                  { value: 'female', label: 'Female' },
                ]}
                value={gender}
                onChange={v => setGender(v === gender ? '' : v)}
              />
            </View>
          </View>
        </>
      ) : null}

      {isFollowUp && selectedPatient && (
        <>
          <Label>Follow-up for</Label>
          <FollowUpVisitPicker
            patientId={selectedPatient.id}
            patientName={selectedPatient.name}
            selectedId={fuVisit?.id ?? null}
            onSelect={chooseVisit}
            onNewConsultation={() => setVisitType('new')}
            preferId={followUpOf}
          />
          {fuDue && fuAlreadyBooked && (
            <InfoBanner
              message={
                fuDue.tokenStatus === 'ongoing'
                  ? 'This follow-up is in the queue now.'
                  : `A follow-up is already booked for ${fuDay(
                      fuDue.appointmentDate,
                    )}${rescheduleOn ? '. Pick another date to move it.' : '.'}`
              }
            />
          )}
          {fuMoving && fuDue && (
            <InfoBanner
              tone="warning"
              message={`The follow-up booked for ${fuDay(
                fuDue.appointmentDate,
              )} will move to ${fuDay(date)}. Its fee and payment go with it.`}
            />
          )}
        </>
      )}

      {/* Doctor */}
      {!isDoctor && (
        <>
          {specialties.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <Chips
                options={[
                  { value: '', label: 'All specialties' },
                  ...specialties.map(s => ({ value: s.id, label: s.name })),
                ]}
                value={specialty}
                onChange={v => {
                  setSpecialty(v);
                  if (
                    v &&
                    !doctors
                      .find(d => d.id === doctorId)
                      ?.specialties.some(s => s.id === v)
                  )
                    setDoctorId('');
                }}
              />
            </ScrollView>
          )}
          <SelectField
            label="Doctor"
            options={filteredDoctors.map(d => ({
              id: d.id,
              name: `${d.name}${
                d.consultationFee ? ` · ${formatMoney(d.consultationFee)}` : ''
              }`,
            }))}
            value={doctorId}
            onChange={setDoctorId}
            placeholder="Select a doctor"
            searchable={filteredDoctors.length > 8}
          />
        </>
      )}

      {/* Date */}
      <Label>Date</Label>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={st.dates}
      >
        {dates.map((d, i) => {
          const on = d === date;
          const dt = new Date();
          dt.setDate(dt.getDate() + i);
          return (
            <TouchableOpacity
              key={d}
              style={[st.dateCard, on && st.dateCardOn]}
              onPress={() => setDate(d)}
            >
              <Text
                allowFontScaling={false}
                style={[st.dateWeek, on && st.dateTextOn]}
              >
                {i === 0
                  ? 'Today'
                  : i === 1
                  ? 'Tmrw'
                  : dt.toLocaleDateString('en-US', { weekday: 'short' })}
              </Text>
              <Text
                allowFontScaling={false}
                style={[st.dateDay, on && st.dateTextOn]}
              >
                {dt.getDate()}
              </Text>
              <Text
                allowFontScaling={false}
                style={[st.dateWeek, on && st.dateTextOn]}
              >
                {dt.toLocaleDateString('en-US', { month: 'short' })}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Session */}
      <Label>Session</Label>
      {!doctorId && !isDoctor ? (
        <Text allowFontScaling={false} style={uiStyles.muted}>
          Pick a doctor first.
        </Text>
      ) : loadingSessions ? (
        <ActivityIndicator color={colors.primary} />
      ) : schedules.length === 0 ? (
        <Text allowFontScaling={false} style={uiStyles.muted}>
          No sessions on this date.
        </Text>
      ) : (
        <Chips
          options={schedules.map(s => {
            const ended = sessionEndedOn(s, date);
            const full = s.remainingTokenCount <= 0;
            return {
              value: s.id,
              label: `${formatTime12h(s.startTime)} – ${formatTime12h(
                s.stopTime,
              )}${
                full
                  ? ' · full'
                  : ended
                  ? ' · ended'
                  : ` · ${s.remainingTokenCount} left`
              }${s.sessionStatus === 'live' ? ' · Live' : ''}`,
              disabled: full,
            };
          })}
          value={sessionId}
          onChange={setSessionId}
        />
      )}
      {sessionEnded && (
        <InfoBanner
          tone="warning"
          message={
            unconfirmedOn
              ? 'This session has ended. You can still book a confirmed token, or pick another day for a not confirmed booking.'
              : 'This session has ended for today. You can still book a walk-in token.'
          }
        />
      )}

      {/* Not confirmed yet */}
      {/* Booking type (web: Confirmed / Not confirmed cards) */}
      {unconfirmedOn &&
        !!sessionId &&
        (existingUnconf ? (
          <InfoBanner
            tone="warning"
            message={`${existingUnconf.patient.name} has a not confirmed booking for this session. Booking now confirms it and gives the next token.`}
          />
        ) : (
          <View style={st.typeWrap}>
            <Text allowFontScaling={false} style={uiStyles.sectionTitle}>
              Booking type
            </Text>
            <TypeCard
              title="Confirmed booking"
              text="Assigns the next available token now"
              selected={!unconfMode}
              onPress={() => setUnconfMode(false)}
            />
            <TypeCard
              maybe
              title="Not confirmed booking"
              text={
                sessionEnded
                  ? 'Not available: this session has ended for today'
                  : 'No token yet. Confirm with the patient on the day of the visit'
              }
              selected={unconfMode}
              disabled={sessionEnded}
              onPress={() => setUnconfMode(true)}
            />
            {unconfMode && (
              <Field
                label="Note"
                optional
                value={unconfNote}
                onChangeText={setUnconfNote}
                maxLength={UNCONFIRMED_NOTE_MAX}
                placeholder="e.g. will call after 10am"
              />
            )}
          </View>
        ))}

      {/* Fee */}
      {(isFollowUp ? !!fuVisit : !!doctorId) && !savingUnconf && (
        <View style={uiStyles.card}>
          <View style={uiStyles.rowBetween}>
            <Text allowFontScaling={false} style={uiStyles.body}>
              {isFollowUp ? 'Follow-up fee' : 'Consultation fee'}
            </Text>
            <View style={st.row}>
              <Text allowFontScaling={false} style={st.fee}>
                {feeOverride != null
                  ? formatMoney(feeOverride)
                  : isFollowUp
                  ? fuQuote
                    ? fuQuote.fee == null
                      ? 'No fee set'
                      : formatMoney(fuQuote.fee)
                    : fuQuoteError
                    ? '—'
                    : '…'
                  : consultFee != null
                  ? formatMoney(consultFee)
                  : '—'}
              </Text>
              {canEditFeeHere && !feeEditOpen && (
                <TouchableOpacity
                  onPress={() => {
                    setFeeEditOpen(true);
                    setFeeInput(baseFee != null ? String(baseFee) : '');
                  }}
                >
                  <Text allowFontScaling={false} style={st.link}>
                    Edit
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
          {isFollowUp && fuQuote?.label ? (
            <Text allowFontScaling={false} style={uiStyles.muted}>
              {fuQuote.label}
            </Text>
          ) : null}
          {fuQuoteError ? <ErrorBanner message={fuQuoteError} /> : null}
          {editingFee && (
            <View style={st.feeEdit}>
              <View style={st.row}>
                <View style={uiStyles.flex1}>
                  <Field
                    label="Fee (₹)"
                    value={feeInput}
                    onChangeText={setFeeInput}
                    keyboardType="number-pad"
                    error={
                      feeInvalid
                        ? 'Whole amount from ₹0 to ₹1,00,000'
                        : undefined
                    }
                  />
                </View>
                <View style={uiStyles.flex1}>
                  <Field
                    label="Reason"
                    optional
                    value={feeReason}
                    onChangeText={setFeeReason}
                    maxLength={FEE_REASON_MAX}
                    placeholder={
                      isFollowUp ? 'e.g. Senior citizen' : 'e.g. Staff family'
                    }
                  />
                </View>
              </View>
              <Text allowFontScaling={false} style={uiStyles.muted}>
                {isFollowUp
                  ? "For this follow-up only. Enter 0 to make it free. The clinic's follow-up rules don't change."
                  : "For this visit only. The doctor's usual fee doesn't change."}
              </Text>
              <TouchableOpacity onPress={closeFeeEdit}>
                <Text allowFontScaling={false} style={st.link}>
                  {isFollowUp ? 'Use quoted fee' : 'Use usual fee'}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      )}

      {/* Payment */}
      {showPayForm && (
        <View style={uiStyles.card}>
          <Segmented
            options={[
              { value: 'now', label: 'Pay now' },
              { value: 'later', label: 'Pay later' },
            ]}
            value={payWhen}
            onChange={setPayWhen}
          />
          {payWhen === 'now' && (
            <View style={st.payBody}>
              {credits.length > 0 && (
                <>
                  <Label>Use carried credit</Label>
                  <Chips
                    options={[
                      ...credits.map(c => ({
                        value: c.appointmentId,
                        label: `${formatMoney(c.creditRemaining)} · token ${
                          c.tokenNumber
                        } (${formatDisplayDate(c.appointmentDate)})`,
                      })),
                      { value: '', label: "Don't use" },
                    ]}
                    value={useCredit ?? ''}
                    onChange={v => setUseCredit(v || null)}
                  />
                </>
              )}
              <Label optional={!!useCredit}>
                {useCredit ? 'Method for any extra' : 'Method'}
              </Label>
              <Chips
                options={PAYMENT_METHODS.map(m => ({
                  value: m.value,
                  label: m.label,
                }))}
                value={payMethod}
                onChange={m =>
                  setPayMethod(m === payMethod ? null : (m as PaymentMethod))
                }
              />
              {!useCredit && (
                <Field
                  label="Note"
                  optional
                  value={payNote}
                  onChangeText={setPayNote}
                  maxLength={200}
                />
              )}
              <Text allowFontScaling={false} style={uiStyles.muted}>
                {payMethod || useCredit
                  ? 'The token is marked paid right after booking.'
                  : 'Pick a method to mark it paid, or leave it to book unpaid.'}
              </Text>
            </View>
          )}
        </View>
      )}

      <ErrorBanner message={error} />
    </Sheet>
  );
};

const Row: React.FC<{ label: string; value?: string | null }> = ({
  label,
  value,
}) => (
  <View style={st.infoRow}>
    <Text allowFontScaling={false} style={uiStyles.muted}>
      {label}
    </Text>
    <Text allowFontScaling={false} style={st.infoValue} numberOfLines={2}>
      {value || '—'}
    </Text>
  </View>
);

const st = StyleSheet.create({
  typeWrap: { gap: SIZE(8) },
  flex1: { flex: 1 },
  typeCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SIZE(10),
    padding: SIZE(12),
    borderRadius: SIZE(10),
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: colors.white,
  },
  typeCardOn: { borderColor: '#2879E4', backgroundColor: '#EAF3FF' },
  typeCardMaybe: { borderColor: '#F79009', backgroundColor: '#FFFAEB' },
  typeCardOff: { opacity: 0.5, backgroundColor: '#F9FAFB' },
  radio: {
    width: SIZE(18),
    height: SIZE(18),
    borderRadius: SIZE(9),
    borderWidth: 1.5,
    borderColor: '#D0D5DD',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: SIZE(1),
    backgroundColor: colors.white,
  },
  radioOn: { borderColor: '#2879E4', backgroundColor: '#2879E4' },
  radioMaybe: { borderColor: '#F79009', backgroundColor: '#F79009' },
  radioDot: {
    width: SIZE(6),
    height: SIZE(6),
    borderRadius: SIZE(3),
    backgroundColor: colors.white,
  },
  typeTitle: {
    fontSize: SIZE(14),
    fontFamily: fonts.semiBold,
    color: '#1A1D1F',
  },
  typeText: {
    fontSize: SIZE(12),
    lineHeight: SIZE(17),
    fontFamily: fonts.regular,
    color: '#636A79',
    marginTop: SIZE(2),
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: SIZE(10) },
  link: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.primary,
  },
  results: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: SIZE(10),
    overflow: 'hidden',
    marginTop: -SIZE(6),
  },
  result: { padding: SIZE(10), borderTopWidth: 1, borderTopColor: '#F2F4F7' },
  resultName: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  pickedPatient: { flexDirection: 'row', alignItems: 'center', gap: SIZE(10) },
  dates: { gap: SIZE(8) },
  dateCard: {
    width: SIZE(56),
    paddingVertical: SIZE(8),
    borderRadius: SIZE(10),
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    backgroundColor: colors.white,
  },
  dateCardOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  dateWeek: {
    fontSize: SIZE(10),
    fontFamily: fonts.medium,
    color: colors.textSecondary,
  },
  dateDay: {
    fontSize: SIZE(16),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  dateTextOn: { color: colors.white },
  fee: {
    fontSize: SIZE(14),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  feeEdit: { gap: SIZE(8), marginTop: SIZE(10) },
  payBody: { gap: SIZE(8), marginTop: SIZE(10) },
  tokenBox: {
    backgroundColor: colors.primary,
    borderRadius: SIZE(14),
    paddingVertical: SIZE(18),
    alignItems: 'center',
  },
  tokenLabel: {
    fontSize: SIZE(12),
    fontFamily: fonts.medium,
    color: 'rgba(255,255,255,0.85)',
  },
  tokenNumber: {
    fontSize: SIZE(40),
    fontFamily: fonts.extraBold,
    color: colors.white,
  },
  patientRow: { flexDirection: 'row', alignItems: 'center', gap: SIZE(12) },
  patientAvatar: { width: SIZE(44), height: SIZE(44), borderRadius: SIZE(22) },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: SIZE(5),
    gap: SIZE(12),
  },
  infoValue: {
    flex: 1,
    textAlign: 'right',
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
});

export default BookingSheet;
