// Auth
export interface RegisterResponse {
  success: boolean
  message: string
  data: {
    expiresAt: string
    resendWaitTime: number
    token?: string
  }
}

export interface LoginResponse {
  success: boolean
  message: string
  data: {
    accessToken: string
    refreshToken: string
    user: {
      id: string
      name: string
      phoneNumber: string
      emailAddress: string
      createdAt: string
      updatedAt: string
      role: string
      medicalCenterId: string
    }
    context: {
      role: string
      medicalCenterId: string | null
    }
    hasMultipleContexts: boolean
  }
}

// Appointments
export interface Speciality { id: string; name: string; description: string; icon: string; createdAt: string; updatedAt: string }
export interface Qualification { id: string; name: string; createdAt: string; updatedAt: string }
export interface MedicalSystem { id: string; name: string; description: string; createdAt: string; updatedAt: string }
export interface AppointmentDoctor {
  id: string; name: string; referenceId: string; phoneNumber: string; emailAddress: string; yearsOfExperience: number
  advanceBookingLimit: number; estimateConsultationTime: number; latitude: number; longitude: number
  address: string; district: string; state: string; country: string; about: string
  consultationFee: number; profilePicture: string; createdAt: string; updatedAt: string
  specialties: Speciality[]; medicalSystem: MedicalSystem; qualifications: Qualification[]
  // GET /doctors/medical-center only. Missing on an older backend: treat as active, no appointments.
  invitationStatus?: 'accepted' | 'pending'
  status?: DoctorClinicStatus
  hasAppointments?: boolean
  disabledAt?: string | null
  disabledBy?: StatusActor | null
  disableReason?: string | null
}
/** A doctor's status in one clinic. Inactive = disabled: no bookings, kept for history and analytics. */
export type DoctorClinicStatus = 'active' | 'inactive'
export type StaffRole = 'medical-center-manager' | 'staff-member' | 'doctor'
export interface StatusActor { id: string; name: string; role: StaffRole }
/** GET /doctors/:id/medical-center/disable-preview: what disabling would cancel */
export interface DoctorDisablePreview { upcomingAppointmentCount: number; todayAppointmentCount: number }
/** PATCH /doctors/:id/medical-center/status */
export interface DoctorStatusResult {
  doctorId: string; status: DoctorClinicStatus
  disabledAt: string | null; disabledBy: StatusActor | null; disableReason: string | null
  cancelledAppointmentCount: number
}
/** GET /doctors/:id/medical-center/status-history, newest first */
export interface DoctorStatusLog {
  action: 'disabled' | 'enabled'; reason: string | null; performedBy: StatusActor | null
  cancelledAppointmentCount: number; createdAt: string
}
export type SessionStatus = 'live' | 'not_started' | 'ended' | 'upcoming'
export interface AppointmentPatient {
  id: string; name: string; referenceId: string; phoneNumber: string
  gender: string; dateOfBirth: string; createdAt: string; updatedAt: string; deletedAt: null | string
}
export interface AppointmentUser { id: string; name: string; phoneNumber: string; emailAddress: string; createdAt: string; updatedAt: string }
export interface AppointmentSchedule {
  id: string; dayOfWeek: string; startTime: string; stopTime: string
  tokenLimit: number; createdAt: string; updatedAt: string
  isLive?: boolean; sessionStatus?: SessionStatus
}
export interface Appointment extends PaymentInfo, TokenLinks {
  id: string; referenceId: string; tokenNumber: number; appointmentDate: string
  /** Only when the list was asked with ?type= (unconfirmed bookings switch on). Missing = token */
  kind?: 'token' | 'unconfirmed'
  /** Only on kind: "unconfirmed" rows. There, id is the unconfirmed booking id, tokenNumber and referenceId are null */
  unconfirmed?: UnconfirmedRowInfo
  tokenStatus: string; creatorRole: string; cancellerRole: string; createdAt: string; updatedAt: string
  doctor: AppointmentDoctor; patient: AppointmentPatient
  creator: AppointmentUser; canceller: AppointmentUser
  schedule: AppointmentSchedule
}
export interface Pagination {
  totalItems: number; totalPages: number; currentPage: number; limit: number; hasNextPage: boolean
}
export interface AppointmentsResponse {
  success: boolean; data: Appointment[]; pagination: Pagination
  /** Only when ?type= is sent */
  counts?: { unconfirmedOpen: number }
}
export interface AppointmentFilters {
  paymentStatus?: PaymentStatus
  refundPending?: boolean
  openCredit?: boolean
  /** true = only tokens moved out */
  moved?: boolean
  startDate?: string
  endDate?: string
  /** 2–100 characters; leave out otherwise (1 character → 400) */
  search?: string
  /** Unconfirmed bookings: only send when booking.unconfirmed is on */
  type?: 'all' | 'unconfirmed'
  unconfirmedStatus?: UnconfirmedStatus[]
}

// Auth Contexts
export interface MedicalCenterCreator { id: string; name: string; phoneNumber: string; emailAddress: string; createdAt: string; updatedAt: string }
export interface MedicalCenterCreatorManager { id: string; name: string; referenceId: string; emailAddress: string; phoneNumber: string; createdAt: string; updatedAt: string; deletedAt: string | null }

export interface UserMedicalCenter {
  id: string; name: string; type: string; phoneNumber: string; emailAddress: string
  latitude: number; longitude: number; address: string; district: string; state: string
  country: string; about: string; alternatePhoneNumber: string; websiteUrl: string
  profilePicture: string; createdAt: string; updatedAt: string
  creator: MedicalCenterCreator
  creatorManager: MedicalCenterCreatorManager | null
  specialties: Speciality[]
  medicalSystem?: MedicalSystem
  /** Clinic never closes (beds / emergency). Display only. */
  isOpen24Hours?: boolean
  /** Clinic photo gallery, in order (first = cover). */
  images?: ClinicImage[]
  /** Clinic logo, null when none is set. */
  logo?: ClinicLogo | null
}
/** Clinic logo. url is uncropped; thumbnailUrl is a 256x256 PNG with the logo fitted inside. */
export interface ClinicLogo {
  url: string; thumbnailUrl: string; width: number; height: number; updatedAt: string
}
/** One photo in the clinic gallery. Separate from profilePicture, which stays the avatar. */
export interface ClinicImage {
  id: string; url: string; thumbnailUrl: string; sortOrder: number; uploadedBy: string; createdAt: string
}
export interface UserContext { role: string; medicalCenter: UserMedicalCenter }
export interface ContextsResponse { success: boolean; data: UserContext[] }

// Switch Context
export interface SwitchContextResponse {
  success: boolean
  message: string
  data: {
    accessToken: string
    refreshToken: string
    medicalCenter: UserMedicalCenter & { isVerified: boolean; deletedAt: string | null }
    doctor: { id: string; name: string; referenceId: string; phoneNumber: string; emailAddress: string; profilePicture: string; isVerified: boolean; deletedAt: string | null } | null
  }
}

// Patients
export interface Patient {
  id: string; name: string; referenceId: string; phoneNumber: string
  gender: string; dateOfBirth: string; createdAt: string; updatedAt: string; deletedAt: null | string
  creator: AppointmentUser; creatorRole: string
  openCreditTotal?: number
  /** Completed visits at this clinic */
  visitCount?: number
  /** Latest completed visit (YYYY-MM-DD), null if none */
  lastVisitDate?: string | null
}
export interface PatientsResponse { success: boolean; data: Patient[] }
export interface PatientSearchResponse { success: boolean; data: Patient[] }
// Only name and phoneNumber are required. Leave the others out; never send a placeholder date.
export interface CreatePatientRequest { name: string; phoneNumber: string; gender?: string | null; dateOfBirth?: string | null }
export interface CreatePatientResponse { success: boolean; message: string; data: Patient }

// Create Appointment
export interface CreateAppointmentRequest {
  appointmentDate: string
  doctorScheduleId: string
  patientId: string
  /** Only when the fee was changed, and only by people allowed to (payments.editFee) */
  fee?: number
  feeOverrideReason?: string
}
export interface CreatedAppointment extends PaymentInfo, TokenLinks {
  id: string; referenceId: string; tokenNumber: number; appointmentDate: string
  tokenStatus: string; creatorRole: string; cancellerRole: string; createdAt: string; updatedAt: string
  doctor: AppointmentDoctor; patient: AppointmentPatient
  creator: AppointmentUser; canceller: AppointmentUser
  schedule: AppointmentSchedule & { deletedAt: null | string }
  medicalCenter: UserMedicalCenter & { isVerified: boolean; deletedAt: null | string }
}
export interface CreateAppointmentResponse { success: boolean; data: CreatedAppointment }

// Doctors
export interface DoctorsResponse { success: boolean; data: AppointmentDoctor[] }
export interface DoctorMedicalCenter extends UserMedicalCenter {
  isVerified: boolean
  status?: DoctorClinicStatus
  schedules: AppointmentSchedule[]
}
export interface DoctorDetail {
  id: string; name: string; referenceId: string; phoneNumber: string; emailAddress: string
  yearsOfExperience: number; advanceBookingLimit: number; estimateConsultationTime: number
  latitude: number; longitude: number; address: string; district: string; state: string
  country: string; about: string; consultationFee: number; profilePicture: string
  createdAt: string; updatedAt: string
  specialties: Speciality[]; medicalSystem: MedicalSystem; qualifications: Qualification[]
  medicalCenters: DoctorMedicalCenter[]
}
export interface GetDoctorResponse { success: boolean; data: DoctorDetail }
export interface SpecialtiesResponse { success: boolean; data: Speciality[] }
export interface MedicalSystemsResponse { success: boolean; data: MedicalSystem[] }
export interface QualificationsResponse { success: boolean; data: Qualification[] }

export interface UpdateScheduleRequest {
  toAdd: { dayOfWeek: string; startTime: string; stopTime: string; tokenLimit: number }[]
  toUpdate: { id: string; startTime: string; stopTime: string; tokenLimit: number }[]
  toRemove: string[]
  force: boolean
}
export interface UpdateScheduleResponse { success: boolean; data: AppointmentSchedule[] }
export interface CreateDoctorRequest {
  phoneNumber: string
  emailAddress?: string
  about?: string
  consultationFee?: number
  yearsOfExperience: number
  advanceBookingLimit?: number
  estimateConsultationTime?: number
  latitude?: number
  longitude?: number
  address?: string
  district?: string
  state?: string
  country?: string
  profilePicture?: string
  medicalSystemId: string
  qualificationIds: string[]
  specialtyIds: string[]
}
/** addedClinicSpecialties: specialties this save added to the active clinic's list (empty when none) */
export interface CreateDoctorResponse { success: boolean; data: AppointmentDoctor & { addedClinicSpecialties?: Speciality[] } }

export interface UpdateDoctorRequest {
  name?: string
  emailAddress?: string
  about?: string
  consultationFee?: number
  yearsOfExperience?: number
  advanceBookingLimit?: number
  estimateConsultationTime?: number
  medicalSystemId?: string
  qualificationIds?: string[]
  specialtyIds?: string[]
}

// Doctor Schedule
export interface DoctorSchedule {
  id: string; dayOfWeek: string; startTime: string; stopTime: string
  tokenLimit: number; createdAt: string; updatedAt: string; deletedAt: null | string; remainingTokenCount: number
  isLive?: boolean; sessionStatus?: SessionStatus
}
export interface DoctorScheduleResponse { success: boolean; data: DoctorSchedule[] }

// Queue SSE
export interface QueueAppointment extends PaymentInfo, TokenLinks {
  id: string
  tokenNumber: number
  tokenStatus: string
  appointmentDate?: string
  createdAt: string
  updatedAt: string
  patient: { id?: string; name: string; phoneNumber: string; gender: string; dateOfBirth: string }
  doctor: { id?: string; estimateConsultationTime: number }
}
export interface ActivePause {
  id: string; date: string; startTime: string; stopTime: string
  status: string; createdAt: string; updatedAt: string
}
export interface PauseScheduleResponse { success: boolean; data: ActivePause }

// Queue Session
export interface SessionUser {
  id: string
  name: string
  emailAddress: string
}
export interface DoctorScheduleSession {
  id: string
  sessionDate: string                // 'YYYY-MM-DD'
  status: 'open' | 'closed'
  openedAt: string                   // ISO 8601
  closedAt: string | null
  openedByRole: 'doctor' | 'medical-center-manager' | 'staff-member'
  closedByRole: 'doctor' | 'medical-center-manager' | 'staff-member' | null
  opener: SessionUser
  closer: SessionUser | null
  createdAt: string
  updatedAt: string
}
export interface OpenSessionResponse {
  success: boolean
  message?: string
  data: DoctorScheduleSession
}
export interface CloseSessionResponse {
  success: boolean
  message?: string
  data: DoctorScheduleSession
}
export type QueueScreenState = 'NOT_STARTED' | 'OPEN' | 'CLOSED'

export interface QueueSSEData {
  session: DoctorScheduleSession | null   // null = session not opened today
  appointments: QueueAppointment[]
  activePauses: ActivePause[]
  paymentSummary?: QueuePaymentSummary | null
}

// Doctors List (public search)
export interface DoctorListMedicalCenterSchedule {
  id: string; dayOfWeek: string; startTime: string; stopTime: string
  tokenLimit: number; createdAt: string; updatedAt: string; deletedAt: null | string
}
export interface DoctorListMedicalCenter {
  id: string; name: string; type: string; phoneNumber: string; emailAddress: string
  latitude: number; longitude: number; address: string; district: string; state: string
  country: string; about: string; alternatePhoneNumber: string; websiteUrl: string
  profilePicture: string; isVerified: boolean; createdAt: string; updatedAt: string; deletedAt: null | string
  distanceInMeters: number; nextSchedule: DoctorListMedicalCenterSchedule | null
}
export interface DoctorListItem {
  id: string; name: string; referenceId: string; phoneNumber: string; emailAddress: string
  yearsOfExperience: number; advanceBookingLimit: number; estimateConsultationTime: number
  latitude: number; longitude: number; address: string; district: string; state: string
  country: string; about: string; consultationFee: number; profilePicture: string
  createdAt: string; updatedAt: string; deletedAt: null | string
  specialties: Speciality[]; medicalCenters: DoctorListMedicalCenter[]
  medicalSystem: MedicalSystem; qualifications: Qualification[]
}
export interface DoctorsListResponse { success: boolean; data: DoctorListItem[]; pagination: Pagination }

// Create Clinic
export interface ClinicData {
  logo?: ClinicLogo | null
  isOpen24Hours?: boolean
  id: string; name: string; type: string; phoneNumber: string; emailAddress: string
  latitude: number; longitude: number; address: string; district: string; state: string
  country: string; about: string; alternatePhoneNumber: string; websiteUrl: string
  profilePicture: string; isVerified: boolean; createdAt: string; updatedAt: string
  specialties: Speciality[]; medicalSystem: MedicalSystem
}
export interface CreateClinicResponse { success: boolean; data: ClinicData }

// Dashboard
export interface DashboardData {
  /** Missing for roles not in the clinic's paymentRoles */
  revenue?: DashboardRevenue
  todayAppointmentCounts: { confirmedCount: number; cancelledCount: number; movedCount?: number }
  monthlyAppointments: {
    currentCount: number
    previousCount: number
    growthPercentage: number
  }
  patients: {
    currentCount: number
    previousCount: number
    growthPercentage: number
  }
  yearlyAppointments: {
    month: string
    confirmedCount: number
    cancelledCount: number
    movedCount?: number
  }[]
  todayDoctors: {
    id: string
    name: string
    profilePicture: string | null
    isOnLeave: boolean
    specialties: { id: string; name: string }[]
    schedules: {
      id: string
      dayOfWeek: string
      startTime: string
      stopTime: string
      tokenLimit: number
      isLive: boolean
      sessionStatus?: SessionStatus
    }[]
  }[]
  todayAppointments: {
    id: string
    patient: { id: string; name: string }
    doctor: { id: string; name: string }
  }[]
}

// Notifications (UI only for now — no backend list API yet)
export interface AppNotification {
  id: string
  type: string            // e.g. 'APPOINTMENT_BOOKED' (matches push data.type)
  title: string
  body: string
  createdAt: string       // ISO 8601
  read: boolean
  data?: Record<string, string>
}

// Leave Management
export type LeaveStatus = 'Pending' | 'Approved' | 'Rejected' | 'Cancelled'
export type LeaveSession = 'morning' | 'afternoon'

export interface LeaveDoctor {
  id: string
  name: string
  profilePicture: string
  specialty: string | null
}

export interface Leave {
  id: string
  doctor: LeaveDoctor
  appliedDate: string
  startDate: string
  endDate: string
  duration: string
  isHalfDay: boolean
  session: LeaveSession | null
  reason: string
  status: LeaveStatus
  rejectionReason: string | null
  creatorRole: string          // 'doctor' | 'medical-center-manager' | 'staff-member'
  createdAt: string
  updatedAt: string
}

export interface LeavesResponse {
  success: boolean
  data: Leave[]
  pagination: Pagination
}

export interface LeaveResponse {
  success: boolean
  message: string
  data: Leave
}

export interface LeaveStatusUpdateResponse {
  success: boolean
  message: string
  data: {
    id: string
    status: LeaveStatus
    updatedAt: string
  }
}

export interface ApplyLeaveRequest {
  doctorId?: string          // omit when doctor is calling for themselves
  startDate: string          // YYYY-MM-DD
  endDate: string            // YYYY-MM-DD
  isHalfDay: boolean
  session: LeaveSession | null
  reason: string
}

export interface EditLeaveRequest {
  startDate: string          // YYYY-MM-DD
  endDate: string            // YYYY-MM-DD
  isHalfDay: boolean
  session: LeaveSession | null
  reason: string
}

export interface DeleteLeaveResponse {
  success: boolean
  message: string
}

export interface GetLeavesParams {
  status?: LeaveStatus
  search?: string
  doctorId?: string
  page?: number
  limit?: number
}

// ─── Clinic feature switches ──────────────────────────────────────────────────
export type FeatureKey =
  | 'dashboard'
  | 'queue'
  | 'queue.skip'
  | 'queue.instantPause'
  | 'queue.scheduledPause'
  | 'appointments'
  | 'appointments.reschedule'
  | 'patients'
  | 'patients.history'
  | 'doctors'
  | 'doctors.schedules'
  | 'doctors.autoAddSpecialties'
  | 'doctors.disable'
  | 'leave'
  | 'analytics'
  | 'booking'
  | 'booking.unconfirmed'
  | 'editPatient'
  | 'printOpSheet'
  | 'payments'
  | 'payments.refunds'
  | 'payments.credits'
  | 'payments.editFee'
  | 'followUps'
  | 'clinicPhotos'
  | 'clinicLogo'
  | 'open24Hours'

export interface ClinicFeaturesResponse {
  success: boolean
  data: { features: Record<string, boolean>; updatedAt: string | null }
}

export interface PaymentSettingsResponse {
  success: boolean
  data: { paymentRoles: string[] }
}

// ─── Payments ─────────────────────────────────────────────────────────────────
export type PaymentStatus = 'unpaid' | 'paid' | 'refunded'
export type PaymentMethod = 'cash' | 'upi' | 'card'

export interface PaymentActor {
  id: string
  name: string
  role: string
}

export interface PaymentInfo {
  paymentStatus?: PaymentStatus | null
  paymentAmount?: number | null
  paymentMethod?: PaymentMethod | null
  paymentNote?: string | null
  paidAt?: string | null
  paidBy?: PaymentActor | null
  refundPending?: boolean | null
  refundMethod?: PaymentMethod | null
  refundNote?: string | null
  refundedAt?: string | null
  creditRemaining?: number | null
  creditUses?: CreditLink[]
  /** On a token that used a credit. inUse is false once the credit went back */
  creditFrom?: (CreditLink & { inUse: boolean }) | null
  creditAmount?: number | null
  /** New money taken on this token (paymentAmount − creditAmount) */
  paidNowAmount?: number | null
  openCreditTotal?: number
  paymentEditedAt?: string | null
  paymentEditedBy?: PaymentActor | null
  refundedBy?: PaymentActor | null
  paymentKeptAt?: string | null
  paymentKeptBy?: PaymentActor | null
  paymentKeptReason?: string | null
  paymentKeepType?: KeepType | null
  followUpFee?: number | null
  followUpFeeReason?: FollowUpFeeReason | null
  followUpFeeOverrideReason?: string | null
  // Consultation fee of this appointment (switch payments.editFee). The doctor's own fee never changes.
  consultationFee?: number | null
  feeReason?: FeeReason | null
  feeOverrideReason?: string | null
  feeOverriddenBy?: { id: string; name: string } | null
  feeOverriddenAt?: string | null
  keep?: boolean | null
  keepType?: KeepType | null
  keptReason?: string | null
}

export type KeepType = 'carry' | 'other'
export type FeeReason = 'default' | 'override'
export type FollowUpFeeReason = 'rule' | 'full' | 'override'
/** Where a credit went, or where it came from */
export interface CreditLink { appointmentId: string; tokenNumber: number; appointmentDate: string; amount: number }

export type CancelReason =
  | 'patient_request'
  | 'doctor_leave'
  | 'session_cancelled'
  | 'schedule_changed'
  | 'doctor_removed'
  | 'doctor_disabled'
  | 'clinic_other'

export type TokenStatus = 'pending' | 'ongoing' | 'done' | 'skipped' | 'cancelled'

export interface CancelPaymentDecision {
  paymentAction: 'refund' | 'keep'
  refundMethod?: PaymentMethod
  keepType?: KeepType
  paymentActionNote?: string
}

export interface UpdateStatusOptions extends Partial<CancelPaymentDecision> {
  cancelReason?: CancelReason
}

export interface UpdateStatusResponse {
  success: boolean
  data: {
    tokenStatus: TokenStatus
    cancelReason?: CancelReason | null
    paymentActionApplied?: boolean
    payment?: PaymentInfo
  }
}

export type UpdatePaymentRequest =
  | { paymentStatus: 'paid'; paymentMethod: PaymentMethod; paymentNote?: string }
  | { paymentStatus: 'unpaid' }
  | { paymentStatus: 'refunded'; refundMethod: PaymentMethod; refundNote?: string }
  | { paymentStatus: 'paid'; undoRefund: true }
  | { paymentStatus: 'paid'; useCreditFrom: string; paymentMethod?: PaymentMethod }
  | { keep: true; keepType: KeepType; keptReason?: string }

export interface UpdatePaymentResponse {
  success: boolean
  data: PaymentInfo
}

export interface PaymentCredit {
  appointmentId: string
  tokenNumber: number
  appointmentDate: string
  creditRemaining: number
  [key: string]: unknown
}

export interface PatientCreditsResponse {
  success: boolean
  data: { totalRemaining: number; credits: PaymentCredit[] }
}

export interface QueuePaymentSummary {
  cashCollected: number
  paidCount: number
  unpaidCount: number
  byMethod: { cash: number; upi: number; card: number }
  refundsPendingCount: number
}

// ─── Follow-ups / reschedule links on a token ────────────────────────────────
export interface TokenLink {
  id?: string
  appointmentId?: string
  tokenNumber?: number
  appointmentDate?: string
  tokenStatus?: string
  doctor?: { id?: string; name?: string } | null
}

export interface TokenLinks {
  followUpOf?: TokenLink | string | null
  followUps?: Array<TokenLink | string> | null
  movedTo?: TokenLink | string | null
  movedFrom?: TokenLink | string | null
  cancelReason?: CancelReason | null
}

// ─── Reschedule ───────────────────────────────────────────────────────────────
export type RescheduleReason = CancelReason

export interface RescheduleRequest {
  doctorScheduleId: string
  appointmentDate: string
  reason: RescheduleReason
  note?: string
}

export interface RescheduleResponse {
  success: boolean
  data: {
    appointment: Appointment
    from: {
      appointmentId: string
      tokenNumber: number
      appointmentDate: string
      tokenStatus: TokenStatus
    }
    payment?: {
      moved: boolean
      creditApplied: number
      creditLeft: number
      amountDue: number
    } | null
  }
}

// ─── Edit patient ─────────────────────────────────────────────────────────────
export interface UpdatePatientRequest {
  appointmentId?: string
  name?: string
  dateOfBirth?: string | null
  gender?: string | null
}

export interface UpdatePatientResponse {
  success: boolean
  data: Patient
}

// ─── Patient visit history ────────────────────────────────────────────────────
export type PatientHistoryFilter = 'all' | 'upcoming' | 'past' | 'cancelled'

export interface PatientHistorySummary {
  totalCount: number
  visitCount: number
  upcomingCount: number
  cancelledCount: number
  skippedCount: number
  missedCount: number
  firstVisitDate: string | null
  lastVisitDate: string | null
  lastVisitDoctor: { id: string; name: string } | string | null
  nextAppointment: {
    id?: string
    appointmentDate?: string
    tokenNumber?: number
    doctor?: { id: string; name: string }
    /** What the server sends today (the web reads this) */
    doctorName?: string
  } | null
  totalPaid: number
  unpaidCount: number
  openCreditTotal: number
  /** Moved to another day or doctor; not in cancelledCount */
  movedCount?: number
  /** For the doctor filter, sorted by count */
  doctors?: Array<{ id: string; name: string; count: number }>
}

export interface PatientHistoryAppointment extends PaymentInfo, TokenLinks {
  id: string
  tokenNumber: number
  appointmentDate: string
  tokenStatus: TokenStatus
  missed?: boolean
  /** First visit of the follow-up chain */
  followUpRootId?: string | null
  doctor?: {
    id?: string
    name?: string
    profilePicture?: string | null
    specialties?: Array<{ id: string; name: string }>
  }
  schedule?: { id?: string; startTime?: string; stopTime?: string; dayOfWeek?: string } | null
  /** Short ID shown to staff, e.g. QLP2B3 */
  referenceId?: string
  createdAt?: string
  creatorRole?: string | null
  creator?: { id: string; name: string } | null
  cancelledAt?: string | null
  canceller?: { id: string; name: string } | null
  cancellerRole?: string | null
  followUpNote?: string | null
}

export interface PatientHistoryResponse {
  success: boolean
  data: {
    summary: PatientHistorySummary
    appointments: PatientHistoryAppointment[]
    pagination: Pagination
  }
}

// ─── Follow-ups ───────────────────────────────────────────────────────────────
export type FollowUpWhyNot = 'too_late' | 'other_doctor' | 'limit_reached' | 'disabled'

export interface FollowUpQuote {
  fee: number
  fullFee: number
  reason?: 'rule' | 'full'
  label: string
  ruleApplies: boolean
  whyNot: FollowUpWhyNot | null
  lastFreeDate?: string | null
  usedCount?: number
  maxPerVisit?: number | null
}

export interface FollowUpQuoteResponse {
  success: boolean
  data: FollowUpQuote
}

export interface BookFollowUpRequest {
  appointmentDate: string
  doctorScheduleId: string
  doctorId?: string
  note?: string
  fee?: number
  feeOverrideReason?: string
}

// ─── Follow-up rules (clinic settings) ───────────────────────────────────────
export type FollowUpFeeType = 'free' | 'fixed' | 'percent' | 'full'
export interface FollowUpRule {
  enabled: boolean
  feeType: FollowUpFeeType
  feeValue: number | null
  validDays: number
  sameDoctorOnly: boolean
  maxPerVisit: number | null
}
export interface FollowUpSettings { default: FollowUpRule; doctors: Record<string, FollowUpRule> }

// ─── Fee edit permission (switch payments.editFee) ───────────────────────────
export interface FeeEditPerson { userId: string; name: string; role: StaffRole }
/** editors is only filled for managers */
export interface FeeEditSettings { canEditFee: boolean; editors: FeeEditPerson[] }

// ─── Doctor schedules screen (GET /ui/doctor-schedules, date overrides) ──────
export type ScheduleSessionSource = 'weekly' | 'override' | 'one_off'
export type ScheduleDayStatus = 'available' | 'leave' | 'partial_leave' | 'none'
export interface ScheduleSession {
  id: string
  startTime: string            // "HH:mm:ss"
  stopTime: string
  tokenLimit: number
  bookedCount: number
  remainingTokenCount: number
  source: ScheduleSessionSource
  onLeave: boolean
  sessionStatus: 'live' | 'not_started' | 'ended' | null   // only for today
}
export interface ScheduleDayLeave {
  id: string
  isHalfDay: boolean
  session: LeaveSession | null
  status: 'Approved' | 'Pending'
}
export interface ScheduleDay {
  date: string                 // "YYYY-MM-DD"
  dayOfWeek: string            // "Wednesday"
  status: ScheduleDayStatus
  leave: ScheduleDayLeave | null
  sessions: ScheduleSession[]
}
export interface WeeklyScheduleItem {
  id: string
  dayOfWeek: string            // "wednesday"
  startTime: string
  stopTime: string
  tokenLimit: number
}
export interface ScheduleDoctor {
  id: string
  name: string
  profilePicture: string | null
  specialty: { id: string; name: string } | null
  weeklySchedule: WeeklyScheduleItem[]
  days: ScheduleDay[]
}
export interface DoctorSchedulesResponse {
  success: boolean
  data: { startDate: string; endDate: string; doctors: ScheduleDoctor[] }
}
export interface DateScheduleRequest {
  toAdd: { startTime: string; stopTime: string; tokenLimit: number }[]
  toUpdate: { id: string; startTime: string; stopTime: string; tokenLimit: number }[]
  toRemove: string[]
  force: boolean
}
export interface DateScheduleResponse { success: boolean; message?: string; data: ScheduleDay }

// ─── Revenue ─────────────────────────────────────────────────────────────────
// Net = collected − refunded is the headline everywhere. Money counts on the IST
// day it moved (paidAt / refundedAt), not the appointment date.
export interface RevenueMoney { net: number; collected: number; refunded: number; paidCount: number }
export interface DashboardRevenue {
  thisMonth: RevenueMoney & {
    startDate: string; endDate: string
    previousNet: number; previousStartDate: string; previousEndDate: string
    /** null when the previous amount is 0 */
    growthPercentage: number | null
    /** e.g. "vs 1–10 Nov" */
    compareLabel: string
  }
  selectedMonth: RevenueMoney & { month: string; label: string; daily: (RevenueMoney & { date: string })[] }
  /** Last 12 months, oldest first */
  months: (RevenueMoney & { month: string; label: string })[]
  /** YYYY-MM, newest first */
  availableMonths: string[]
}
export type RevenueGroupBy = 'day' | 'week' | 'month'
export interface RevenueTotals extends RevenueMoney {
  avgPerVisit: number | null
  refundedCount: number
  carriedUsed: number
  keptAmount: number; keptCount: number
  movedCount?: number
  pendingCount: number; pendingEstimate: number
}
export interface RevenueAnalytics {
  range: { startDate: string; endDate: string; days: number; groupBy: RevenueGroupBy; label: string }
  previousRange: { startDate: string; endDate: string; label: string }
  totals: RevenueTotals & { openCreditTotal: number }
  previous: RevenueTotals
  /** % change per totals field; null when the previous value is 0 */
  growth: Partial<Record<keyof RevenueTotals, number | null>>
  series: (RevenueMoney & { period: string; label: string })[]
  byMethod: { method: PaymentMethod; collected: number; refunded: number; net: number; count: number }[]
  byDoctor: (RevenueMoney & { id: string; name: string | null; avgPerVisit: number | null; pendingCount: number; pendingEstimate: number })[]
  byCollector: {
    id: string | null; name: string | null; role: StaffRole | null
    collected: number; cash: number; upi: number; card: number
    paymentCount: number; refunded: number
    refundedByMethod: Record<PaymentMethod, number>
    /** Cash taken − cash refunded by this person */
    cashInHand: number
  }[]
  /** Mon first; days = how many of that weekday the range has */
  byWeekday: (RevenueMoney & { weekday: number; name: string; days: number })[]
}
export interface RevenueAnalyticsResponse { success: boolean; data: RevenueAnalytics }

// ─── Unconfirmed bookings ("call me on the day") ─────────────────────────────
// No token number, not in the token limit, queue or estimates until confirmed.
// Feature switch: booking.unconfirmed (opt-in).
export type UnconfirmedStatus = 'open' | 'confirmed' | 'cancelled' | 'expired'
export type UnconfirmedCallResult = 'no_answer' | 'will_call_back' | 'not_coming'
export type UnconfirmedCancelReason = 'not_coming' | 'booked_elsewhere' | 'wrong_entry' | 'other'
export interface UnconfirmedBooking {
  id: string
  status: UnconfirmedStatus
  appointmentDate: string
  note: string | null
  callAttempts: number
  lastCallResult: UnconfirmedCallResult | null
  lastCalledAt: string | null
  patient: { id: string; name: string; phoneNumber: string; gender: string | null; dateOfBirth: string | null; referenceId?: string }
  doctor: { id: string; name: string }
  /** The session as it runs that day (one-day time changes applied) */
  schedule: { id: string; startTime: string; stopTime: string }
  appointment: { id: string; tokenNumber: number; tokenStatus: string } | null
  creator: { id: string; name: string } | null
  createdRole: string
  createdAt: string
  confirmedAt: string | null
  cancelledAt: string | null
  cancelReason: UnconfirmedCancelReason | null
  cancelNote: string | null
  expiredAt: string | null
  /** Still open, but the doctor is on leave or the session was removed that day */
  sessionUnavailable: boolean
  reason: 'leave' | 'session_removed' | null
}
export interface UnconfirmedSummaryRow {
  doctorScheduleId: string
  doctorId: string
  open: number
  confirmed: number
  cancelled: number
  expired: number
}
export interface ConfirmUnconfirmedResponse {
  success: boolean
  data: { unconfirmedBooking: UnconfirmedBooking; appointment: CreatedAppointment }
}
/** The extra object on an unconfirmed row of GET /appointments/medical-center?type=… */
export interface UnconfirmedRowInfo {
  status: UnconfirmedStatus
  note: string | null
  callAttempts: number
  lastCallResult: UnconfirmedCallResult | null
  lastCalledAt: string | null
  sessionUnavailable: boolean
  reason: 'leave' | 'session_removed' | null
  /** Free tokens left in that session that day. Open bookings only */
  freeTokens: number | null
  appointment: { id: string; tokenNumber: number } | null
  confirmedAt: string | null
  cancelReason: UnconfirmedCancelReason | null
  cancelNote: string | null
  expiredAt: string | null
}

// ─── Subscription ────────────────────────────────────────────────────────────
export interface SubscriptionStatus { trialExpiresAt: string; subscriptionStatus: string }

