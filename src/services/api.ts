import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { EventSourcePolyfill } from 'event-source-polyfill';
import type {
  LoginResponse,
  RegisterResponse,
  AppointmentsResponse,
  ContextsResponse,
  SwitchContextResponse,
  DoctorScheduleResponse,
  DoctorsResponse,
  GetDoctorResponse,
  SpecialtiesResponse,
  MedicalSystemsResponse,
  QualificationsResponse,
  CreateDoctorResponse,
  PatientsResponse,
  QueueSSEData,
  DoctorsListResponse,
  PatientSearchResponse,
  CreateAppointmentRequest,
  CreateAppointmentResponse,
  CreatePatientRequest,
  CreatePatientResponse,
  UpdateScheduleRequest,
  UpdateScheduleResponse,
  UpdateDoctorRequest,
  CreateDoctorRequest,
  PauseScheduleResponse,
  CreateClinicResponse,
  DashboardData,
  ClinicData,
  OpenSessionResponse,
  CloseSessionResponse,
  GetLeavesParams,
  LeavesResponse,
  ApplyLeaveRequest,
  EditLeaveRequest,
  LeaveResponse,
  DeleteLeaveResponse,
  LeaveStatusUpdateResponse,
  ClinicFeaturesResponse,
  PaymentSettingsResponse,
  TokenStatus,
  UpdateStatusOptions,
  UpdateStatusResponse,
  UpdatePaymentRequest,
  UpdatePaymentResponse,
  PatientCreditsResponse,
  RescheduleRequest,
  RescheduleResponse,
  UpdatePatientRequest,
  UpdatePatientResponse,
  PatientHistoryFilter,
  PatientHistoryResponse,
  FollowUpQuoteResponse,
  BookFollowUpRequest,
  AppointmentFilters,
  FeeEditSettings,
  FeeEditPerson,
  FollowUpSettings,
  FollowUpRule,
  ClinicImage,
  ClinicLogo,
  DoctorDisablePreview,
  DoctorClinicStatus,
  DoctorStatusResult,
  DoctorStatusLog,
  DoctorSchedulesResponse,
  DateScheduleRequest,
  DateScheduleResponse,
  RevenueAnalyticsResponse,
  RevenueGroupBy,
  UnconfirmedBooking,
  UnconfirmedStatus,
  UnconfirmedSummaryRow,
  UnconfirmedCallResult,
  UnconfirmedCancelReason,
  ConfirmUnconfirmedResponse,
  SubscriptionStatus,
  PaymentInfo,
} from './types';
import { API_BASE_URL } from '../config';

export * from './types';

export * from './errors';

// ─── Base URL ────────────────────────────────────────────────────────────────
// Set in src/config.ts.
const BASE_URL = API_BASE_URL;

// ─── FEATURE_DISABLED signal ─────────────────────────────────────────────────
// When the server says a feature is switched off, the clinic's feature
// switches are reloaded so the app can hide it (see FeaturesContext).
type Listener = () => void;
const featureDisabledListeners = new Set<Listener>();
export const onFeatureDisabled = (cb: Listener) => {
  featureDisabledListeners.add(cb);
  return () => {
    featureDisabledListeners.delete(cb);
  };
};

const client = axios.create({
  baseURL: BASE_URL,
  headers: { 'Content-Type': 'application/json' },
});

// ─── Request interceptor: attach access token ────────────────────────────────
client.interceptors.request.use(async config => {
  const token = await AsyncStorage.getItem('accessToken');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// ─── Session expired signal ──────────────────────────────────────────────────
// Fired only when the server rejects the refresh token itself (the login is
// really over), never for a network error. AppContext logs out on it.
const sessionExpiredListeners = new Set<Listener>();
export const onSessionExpired = (cb: Listener) => {
  sessionExpiredListeners.add(cb);
  return () => {
    sessionExpiredListeners.delete(cb);
  };
};

// ─── Token refresh, one at a time ────────────────────────────────────────────
// The server rotates refresh tokens and treats a second use of the old one as
// theft, ending every session. Screens fire several requests together, so when
// they all get 401 they must share ONE refresh call instead of each sending
// the same refresh token.
let refreshing: Promise<string> | null = null;

const refreshAccessToken = (): Promise<string> => {
  if (!refreshing) {
    refreshing = (async () => {
      const refreshToken = await AsyncStorage.getItem('refreshToken');
      if (!refreshToken) {
        throw Object.assign(new Error('No refresh token'), { expired: true });
      }
      try {
        const { data } = await axios.post(
          `${BASE_URL}/auth/refresh-token`,
          { refreshToken },
          { timeout: 20000 },
        );
        await AsyncStorage.multiSet([
          ['accessToken', data.data.accessToken],
          ['refreshToken', data.data.refreshToken],
        ]);
        return data.data.accessToken as string;
      } catch (e: any) {
        // A 401/403 from the refresh call means the login is over. Anything
        // else (no network, server restarting) keeps the tokens for next time.
        const status = e?.response?.status;
        if (status === 401 || status === 403) e.expired = true;
        throw e;
      }
    })().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
};

/** Refresh ahead of time, e.g. when the app comes back to the foreground. */
export const refreshSessionQuietly = () =>
  refreshAccessToken().then(
    () => true,
    (e: any) => {
      if (e?.expired) sessionExpiredListeners.forEach(cb => cb());
      return false;
    },
  );

// ─── Response interceptor: auto refresh token on 401 ────────────────────────
client.interceptors.response.use(
  res => res,
  async error => {
    if (error.response?.data?.code === 'FEATURE_DISABLED') {
      featureDisabledListeners.forEach(cb => cb());
    }
    const original = error.config;
    const isAuthEndpoint =
      original?.url?.includes('/auth/login') ||
      original?.url?.includes('/auth/refresh-token');

    if (error.response?.status === 401 && original && !original._retry && !isAuthEndpoint) {
      original._retry = true;
      try {
        const access = await refreshAccessToken();
        original.headers.Authorization = `Bearer ${access}`;
        return client(original);
      } catch (e: any) {
        if (e?.expired) {
          await AsyncStorage.multiRemove([
            'accessToken',
            'refreshToken',
            'pendingClinicSetup',
            'selectedRole',
            'selectedClinic',
            'activeDoctor',
            'selectedContextId',
          ]);
          sessionExpiredListeners.forEach(cb => cb());
        }
      }
    }
    return Promise.reject(error);
  },
);

const api = {
  get: <T>(endpoint: string) => client.get<T>(endpoint).then(r => r.data),
  post: <T>(endpoint: string, body: unknown) =>
    client.post<T>(endpoint, body).then(r => r.data),
  put: <T>(endpoint: string, body: unknown) =>
    client.put<T>(endpoint, body).then(r => r.data),
  patch: <T>(endpoint: string, body: unknown) =>
    client.patch<T>(endpoint, body).then(r => r.data),
  delete: <T>(endpoint: string) => client.delete<T>(endpoint).then(r => r.data),
};

// ─── Auth ─────────────────────────────────────────────────────────────────────
export const login = (emailAddress: string, password: string) =>
  api.post<LoginResponse>('/auth/login', { emailAddress, password });

export const register = (
  emailAddress: string,
  role: 'doctor' | 'medical-center-manager',
) => api.post<RegisterResponse>('/auth/register', { emailAddress, role });

export const getContexts = () => api.get<ContextsResponse>('/auth/contexts');

export const switchContext = async (role: string, medicalCenterId: string) => {
  const refreshToken = await AsyncStorage.getItem('refreshToken');
  return api.post<SwitchContextResponse>('/auth/switch-context', {
    role,
    medicalCenterId,
    refreshToken,
  });
};

export const setPassword = (token: string, password: string) =>
  api.post<{ success: boolean }>('/auth/set-password', { token, password });

// ─── Appointments ─────────────────────────────────────────────────────────────
// Filters run on the server, so pagination counts match what's shown. Dates are YYYY-MM-DD.
export const getAppointments = (
  page = 1,
  limit = 20,
  params: AppointmentFilters = {},
) => {
  const query = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (params.paymentStatus) query.set('paymentStatus', params.paymentStatus);
  if (params.refundPending) query.set('refundPending', 'true');
  if (params.openCredit) query.set('openCredit', 'true');
  if (params.moved !== undefined) query.set('moved', String(params.moved));
  if (params.startDate) query.set('startDate', params.startDate);
  if (params.endDate) query.set('endDate', params.endDate);
  if (params.search) query.set('search', params.search);
  if (params.type) query.set('type', params.type);
  if (params.type && params.unconfirmedStatus?.length)
    query.set('unconfirmedStatus', params.unconfirmedStatus.join(','));
  return api.get<AppointmentsResponse>(
    `/appointments/medical-center?${query.toString()}`,
  );
};

export const createAppointment = (body: CreateAppointmentRequest) =>
  api.post<CreateAppointmentResponse>('/appointments', body);

// Allowed: pending → ongoing/skipped/cancelled, ongoing → done/skipped/cancelled,
// skipped → pending/ongoing/cancelled. done and cancelled are final.
// When cancelling a paid token, send the money decision in `options`.
export const updateAppointmentStatus = (
  appointmentId: string,
  tokenStatus: TokenStatus,
  options: UpdateStatusOptions = {},
) =>
  api.patch<UpdateStatusResponse>(`/appointments/${appointmentId}/status`, {
    tokenStatus,
    ...options,
  });

export const updateAppointmentPayment = (
  appointmentId: string,
  body: UpdatePaymentRequest,
) =>
  api.patch<UpdatePaymentResponse>(
    `/appointments/${appointmentId}/payment`,
    body,
  );

export const rescheduleAppointment = (
  appointmentId: string,
  body: RescheduleRequest,
) =>
  api.post<RescheduleResponse>(
    `/appointments/${appointmentId}/reschedule`,
    body,
  );

export const getFollowUpQuote = (
  appointmentId: string,
  date: string,
  doctorId?: string,
) => {
  const query = new URLSearchParams({ date });
  if (doctorId) query.set('doctorId', doctorId);
  return api.get<FollowUpQuoteResponse>(
    `/appointments/${appointmentId}/follow-up-quote?${query.toString()}`,
  );
};

export const bookFollowUp = (appointmentId: string, body: BookFollowUpRequest) =>
  api.post<CreateAppointmentResponse>(
    `/appointments/${appointmentId}/follow-up`,
    body,
  );

/** Unpaid, not cancelled, not a follow-up (400 FOLLOW_UP_FEE: use updateFollowUpFee). */
export const updateAppointmentFee = (
  appointmentId: string,
  fee: number,
  reason?: string,
) =>
  api.patch<{ success: boolean; data: PaymentInfo & { id: string } }>(
    `/appointments/${appointmentId}/fee`,
    { fee, ...(reason ? { reason } : {}) },
  );

/** canEditFee only (403 FEE_EDIT_NOT_ALLOWED), unpaid tokens only */
export const updateFollowUpFee = (
  appointmentId: string,
  fee: number,
  reason?: string,
) =>
  api.patch<{ success: boolean; data: PaymentInfo }>(
    `/appointments/${appointmentId}/follow-up-fee`,
    { fee, ...(reason ? { reason } : {}) },
  );

// ─── Patients ─────────────────────────────────────────────────────────────────
export const getPatients = () => api.get<PatientsResponse>('/patients');

export const searchPatients = (phoneNumber: string) =>
  api.get<PatientSearchResponse>(
    `/patients?phoneNumber=${encodeURIComponent(phoneNumber)}`,
  );

export const createPatient = (body: CreatePatientRequest) =>
  api.post<CreatePatientResponse>('/patients', body);

// Send only the fields that changed. The phone number can't be changed.
export const updatePatient = (patientId: string, body: UpdatePatientRequest) =>
  api.patch<UpdatePatientResponse>(`/patients/${patientId}`, body);

export const getPatientCredits = (patientId: string) =>
  api.get<PatientCreditsResponse>(`/patients/${patientId}/payment-credits`);

export const getPatientAppointments = (
  patientId: string,
  params: {
    filter?: PatientHistoryFilter;
    doctorId?: string;
    page?: number;
    limit?: number;
  } = {},
) => {
  const query = new URLSearchParams({
    filter: params.filter ?? 'all',
    page: String(params.page ?? 1),
    limit: String(params.limit ?? 20),
  });
  if (params.doctorId) query.set('doctorId', params.doctorId);
  return api.get<PatientHistoryResponse>(
    `/patients/${patientId}/appointments?${query.toString()}`,
  );
};

// ─── Doctors ──────────────────────────────────────────────────────────────────
export const getDoctors = (medicalCenterId?: string) =>
  api.get<DoctorsResponse>(
    `/doctors/medical-center${
      medicalCenterId ? `?medicalCenterId=${medicalCenterId}` : ''
    }`,
  );

export const getDoctorsList = (
  params: { search?: string; page?: number; limit?: number } = {},
) => {
  const query = new URLSearchParams();
  if (params.search) query.set('search', params.search);
  if (params.page != null) query.set('page', String(params.page));
  if (params.limit != null) query.set('limit', String(params.limit));
  const qs = query.toString();
  return api.get<DoctorsListResponse>(`/doctors${qs ? `?${qs}` : ''}`);
};

export const getDoctor = (id: string) =>
  api.get<GetDoctorResponse>(`/doctors/${id}`);

export const createDoctor = (body: CreateDoctorRequest | FormData) =>
  body instanceof FormData
    ? client
        .post<CreateDoctorResponse>('/doctors', body, {
          headers: { 'Content-Type': 'multipart/form-data' },
        })
        .then(r => r.data)
    : api.post<CreateDoctorResponse>('/doctors', body);

export const updateDoctor = (
  doctorId: string,
  body: UpdateDoctorRequest | FormData,
) =>
  body instanceof FormData
    ? client
        .patch<CreateDoctorResponse>(`/doctors/${doctorId}`, body, {
          headers: { 'Content-Type': 'multipart/form-data' },
        })
        .then(r => r.data)
    : api.patch<CreateDoctorResponse>(`/doctors/${doctorId}`, body);

// Removes the doctor from the active clinic only.
export const deleteDoctor = (doctorId: string) =>
  client
    .delete<{ success: boolean }>(`/doctors/${doctorId}/medical-center`, {
      data: {},
    })
    .then(r => r.data);

// Disable / enable a doctor in the active clinic (manager only, feature 'doctors.disable')
export const getDoctorDisablePreview = (doctorId: string) =>
  api.get<{ success: boolean; data: DoctorDisablePreview }>(
    `/doctors/${doctorId}/medical-center/disable-preview`,
  );

export const setDoctorClinicStatus = (
  doctorId: string,
  body: { status: DoctorClinicStatus; reason?: string },
) =>
  api.patch<{ success: boolean; data: DoctorStatusResult }>(
    `/doctors/${doctorId}/medical-center/status`,
    body,
  );

export const getDoctorStatusHistory = (doctorId: string) =>
  api.get<{ success: boolean; data: DoctorStatusLog[] }>(
    `/doctors/${doctorId}/medical-center/status-history`,
  );

// ─── Doctor Schedule ──────────────────────────────────────────────────────────
export const getDoctorSchedule = (
  doctorId: string,
  date: string,
  medicalCenterId: string,
) =>
  api.get<DoctorScheduleResponse>(
    `/doctors/${doctorId}/schedule?date=${date}&medicalCenterId=${medicalCenterId}`,
  );

export const updateDoctorSchedule = (
  doctorId: string,
  body: UpdateScheduleRequest,
) => api.post<UpdateScheduleResponse>(`/doctors/${doctorId}/schedule`, body);

// All doctors' sessions for a date range (Doctor Schedules screen).
export const getDoctorSchedules = (params: {
  startDate: string;
  endDate: string;
  medicalCenterId?: string;
  specialtyId?: string;
  doctorId?: string;
  search?: string;
}) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v) query.set(k, v);
  });
  return api.get<DoctorSchedulesResponse>(
    `/ui/doctor-schedules?${query.toString()}`,
  );
};

// Change sessions for one date only.
export const updateDoctorScheduleForDate = (
  doctorId: string,
  date: string,
  body: DateScheduleRequest,
) =>
  api.put<DateScheduleResponse>(
    `/doctors/${doctorId}/schedule/date/${date}`,
    body,
  );

// Reset one date back to the regular weekly schedule.
export const resetDoctorScheduleForDate = (
  doctorId: string,
  date: string,
  force = false,
) =>
  api.delete<DateScheduleResponse>(
    `/doctors/${doctorId}/schedule/date/${date}${force ? '?force=true' : ''}`,
  );

// ─── Metadata ─────────────────────────────────────────────────────────────────
export const getSpecialties = () =>
  api.get<SpecialtiesResponse>('/metadata/specialties');

export const getMedicalSystems = () =>
  api.get<MedicalSystemsResponse>('/metadata/medical-systems');

export const getQualifications = () =>
  api.get<QualificationsResponse>('/metadata/qualifications');

// ─── Schedule Pauses ──────────────────────────────────────────────────────────
export const pauseSchedule = (
  scheduleId: string,
  body: { date: string; startTime: string; stopTime: string },
) =>
  api.post<PauseScheduleResponse>(
    `/doctors/schedules/${scheduleId}/pause`,
    body,
  );

export const cancelSchedulePause = (pauseId: string) =>
  api.patch<PauseScheduleResponse>(
    `/doctors/schedules/pauses/${pauseId}/cancel`,
    {},
  );

// ─── Queue Session ────────────────────────────────────────────────────────────
export const openQueueSession = (doctorScheduleId: string) =>
  api.post<OpenSessionResponse>(
    `/doctors/schedules/${doctorScheduleId}/session`,
    {},
  );

export const closeQueueSession = (doctorScheduleId: string) =>
  api.patch<CloseSessionResponse>(
    `/doctors/schedules/${doctorScheduleId}/session`,
    {},
  );

// ─── Leave Management ─────────────────────────────────────────────────────────
export const getLeaves = (params: GetLeavesParams = {}) => {
  const query = new URLSearchParams();
  if (params.status) query.set('status', params.status);
  if (params.search) query.set('search', params.search);
  if (params.doctorId) query.set('doctorId', params.doctorId);
  if (params.page != null) query.set('page', String(params.page));
  if (params.limit != null) query.set('limit', String(params.limit));
  const qs = query.toString();
  return api.get<LeavesResponse>(`/leaves${qs ? `?${qs}` : ''}`);
};

export const applyLeave = (body: ApplyLeaveRequest) =>
  api.post<LeaveResponse>('/leaves', body);

export const editLeave = (leaveId: string, body: EditLeaveRequest) =>
  api.put<LeaveResponse>(`/leaves/${leaveId}`, body);

export const deleteLeave = (leaveId: string) =>
  api.delete<DeleteLeaveResponse>(`/leaves/${leaveId}`);

export const cancelLeave = (leaveId: string) =>
  api.patch<LeaveStatusUpdateResponse>(`/leaves/${leaveId}/cancel`, {});

export const approveLeave = (leaveId: string) =>
  api.patch<LeaveStatusUpdateResponse>(`/leaves/${leaveId}/approve`, {});

export const rejectLeave = (leaveId: string, rejectionReason?: string) =>
  api.patch<LeaveStatusUpdateResponse>(
    `/leaves/${leaveId}/reject`,
    rejectionReason ? { rejectionReason } : {},
  );

// ─── Clinic ───────────────────────────────────────────────────────────────────
export const createClinic = (body: FormData) =>
  client
    .post<CreateClinicResponse>('/clinics', body, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    .then(r => r.data);

// A key missing from `features` counts as ON (see FeaturesContext).
export const getClinicFeatures = () =>
  api.get<ClinicFeaturesResponse>('/clinics/me/features');

export const getPaymentSettings = () =>
  api.get<PaymentSettingsResponse>('/clinics/me/payment-settings');

export const updateClinic = (body: FormData) =>
  client
    .patch<{ success: boolean; data: ClinicData }>('/clinics/me', body, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    .then(r => r.data);

// ─── Fee edit permission (switch payments.editFee) ──────────────────────────
// Always 200; canEditFee is for the signed-in user.
export const getFeeEditSettings = () =>
  api.get<{ success: boolean; data: FeeEditSettings }>(
    '/clinics/me/fee-edit-settings',
  );

/** Manager only. Replaces the whole list. 400 INVALID_EDITOR comes with invalidUserIds */
export const updateFeeEditSettings = (editorUserIds: string[]) =>
  api.put<{ success: boolean; data: FeeEditSettings }>(
    '/clinics/me/fee-edit-settings',
    { editorUserIds },
  );

/** Manager only: the staff and doctors who can be picked */
export const getFeeEditPeople = () =>
  api.get<{ success: boolean; data: FeeEditPerson[] }>(
    '/clinics/me/fee-edit-settings/people',
  );

// ─── Follow-up rules ─────────────────────────────────────────────────────────
export const getFollowUpSettings = () =>
  api.get<{ success: boolean; data: FollowUpSettings }>(
    '/clinics/me/follow-up-settings',
  );

/** Manager only. doctors is merged; { [id]: null } removes that doctor's rule */
export const updateFollowUpSettings = (body: {
  default?: FollowUpRule;
  doctors?: Record<string, FollowUpRule | null>;
}) =>
  api.put<{ success: boolean; data: FollowUpSettings }>(
    '/clinics/me/follow-up-settings',
    body,
  );

// ─── Clinic photos and logo ──────────────────────────────────────────────────
/** A local file picked on the device, as React Native's FormData expects it. */
export interface UploadFile {
  uri: string;
  name: string;
  type: string;
}

const uploadProgress =
  (onProgress?: (pct: number) => void) =>
  (e: { loaded: number; total?: number }) => {
    if (onProgress && e.total) onProgress(Math.round((e.loaded / e.total) * 100));
  };

// Errors: { success: false, code, message } with code PHOTO_LIMIT,
// INVALID_FILE_TYPE, FILE_TOO_LARGE, INVALID_ORDER, FEATURE_DISABLED or NOT_FOUND.
export const getClinicImages = () =>
  api.get<{ success: boolean; data: ClinicImage[] }>('/clinics/me/images');

/** One file per request; onProgress gets 0–100. Manager only. */
export const uploadClinicImage = (
  file: UploadFile,
  onProgress?: (pct: number) => void,
) => {
  const fd = new FormData();
  fd.append('image', file as unknown as Blob);
  return client
    .post<{ success: boolean; data: ClinicImage }>('/clinics/me/images', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: uploadProgress(onProgress),
    })
    .then(r => r.data);
};

export const deleteClinicImage = (imageId: string) =>
  api.delete<{ success: boolean }>(`/clinics/me/images/${imageId}`);

/** Send every id, in the new order. The first becomes the cover. */
export const reorderClinicImages = (ids: string[]) =>
  api.patch<{ success: boolean; data?: ClinicImage[] }>(
    '/clinics/me/images/order',
    { ids },
  );

export const getClinicLogo = () =>
  api.get<{ success: boolean; data: ClinicLogo | null }>('/clinics/me/logo');

/** Replaces the current logo. Manager only. */
export const uploadClinicLogo = (
  file: UploadFile,
  onProgress?: (pct: number) => void,
) => {
  const fd = new FormData();
  fd.append('logo', file as unknown as Blob);
  return client
    .put<{ success: boolean; data: ClinicLogo }>('/clinics/me/logo', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: uploadProgress(onProgress),
    })
    .then(r => r.data);
};

/** Always succeeds, even when there's no logo. */
export const deleteClinicLogo = () =>
  api.delete<{ success: boolean }>('/clinics/me/logo');

// ─── Dashboard ────────────────────────────────────────────────────────────────
// revenueMonth (YYYY-MM) only changes revenue.selectedMonth; a future month is a 400.
export const getDashboard = (medicalCenterId: string, revenueMonth?: string) =>
  api.get<{ success: boolean; data: DashboardData }>(
    `/ui/dashboard?medicalCenterId=${medicalCenterId}${
      revenueMonth ? `&revenueMonth=${revenueMonth}` : ''
    }`,
  );

// ─── Analytics ───────────────────────────────────────────────────────────────
// Defaults: 1st of this month → today. Max 366 days; 403 without payment access.
export const getRevenueAnalytics = (
  params: {
    startDate?: string;
    endDate?: string;
    groupBy?: RevenueGroupBy;
    doctorId?: string;
  } = {},
) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v) query.set(k, v);
  });
  return api.get<RevenueAnalyticsResponse>(
    `/analytics/revenue?${query.toString()}`,
  );
};

// ─── Unconfirmed bookings ("call me on the day") ─────────────────────────────
// Only call these when isOn('booking.unconfirmed'); otherwise every one is a 403.
export const createUnconfirmedBooking = (body: {
  patientId: string;
  doctorScheduleId: string;
  appointmentDate: string;
  note?: string;
}) =>
  api.post<{ success: boolean; data: UnconfirmedBooking }>(
    '/unconfirmed-bookings',
    body,
  );

export const getUnconfirmedBookings = (params: {
  date: string;
  doctorScheduleId?: string;
  doctorId?: string;
  status?: UnconfirmedStatus[];
}) => {
  const query = new URLSearchParams({ date: params.date });
  if (params.doctorScheduleId)
    query.set('doctorScheduleId', params.doctorScheduleId);
  if (params.doctorId) query.set('doctorId', params.doctorId);
  if (params.status?.length) query.set('status', params.status.join(','));
  return api.get<{ success: boolean; data: UnconfirmedBooking[] }>(
    `/unconfirmed-bookings?${query.toString()}`,
  );
};

/** One row per session that has any; a missing session means 0 */
export const getUnconfirmedSummary = (date: string) =>
  api.get<{ success: boolean; data: UnconfirmedSummaryRow[] }>(
    `/unconfirmed-bookings/summary?date=${date}`,
  );

/** Creates a real token exactly like POST /appointments. SESSION_FULL when there's no free token */
export const confirmUnconfirmedBooking = (id: string, note?: string) =>
  api.post<ConfirmUnconfirmedResponse>(
    `/unconfirmed-bookings/${id}/confirm`,
    note ? { note } : {},
  );

export const logUnconfirmedCall = (id: string, result: UnconfirmedCallResult) =>
  api.post<{ success: boolean; data: UnconfirmedBooking }>(
    `/unconfirmed-bookings/${id}/calls`,
    { result },
  );

export const updateUnconfirmedBooking = (
  id: string,
  body: { doctorScheduleId?: string; appointmentDate?: string; note?: string | null },
) =>
  api.patch<{ success: boolean; data: UnconfirmedBooking }>(
    `/unconfirmed-bookings/${id}`,
    body,
  );

export const cancelUnconfirmedBooking = (
  id: string,
  reason: UnconfirmedCancelReason,
  note?: string,
) =>
  api.post<{ success: boolean; data: UnconfirmedBooking }>(
    `/unconfirmed-bookings/${id}/cancel`,
    { reason, ...(note ? { note } : {}) },
  );

// ─── Subscription ─────────────────────────────────────────────────────────────
export const createSubscriptionCheckout = (plan: 'monthly' | 'annually') =>
  api.post<{ success: boolean; data: { checkoutUrl: string } }>(
    '/subscriptions/checkout',
    { plan },
  );

export const getSubscriptionStatus = () =>
  api.get<{ success: boolean; data: SubscriptionStatus }>(
    '/subscriptions/status',
  );

// ─── Devices ──────────────────────────────────────────────────────────────────
export const registerDeviceToken = (
  token: string,
  platform: 'ios' | 'android',
): Promise<{ success: boolean }> => api.post('/devices', { token, platform });

export const unregisterDeviceToken = (
  token: string,
): Promise<{ success: boolean }> =>
  api.delete(`/devices/${encodeURIComponent(token)}`);

// ─── SSE Queue ────────────────────────────────────────────────────────────────
export const createSSE = async (
  endpoint: string,
  onMessage: (data: unknown) => void,
  onError?: (e: Event) => void,
): Promise<EventSource> => {
  const token = await AsyncStorage.getItem('accessToken');
  const base = BASE_URL.replace(/\/$/, '');
  const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${base}${path}`;
  try {
    const es = new EventSourcePolyfill(url, {
      headers: { Authorization: `Bearer ${token}` },
    }) as unknown as EventSource;
    es.onmessage = e => {
      try {
        onMessage(JSON.parse((e as MessageEvent).data));
      } catch {
        onMessage((e as MessageEvent).data);
      }
    };
    if (onError) es.onerror = onError;
    return es;
  } catch (err) {
    if (onError) onError(err as unknown as Event);
    return {
      close: () => {},
    } as unknown as EventSource;
  }
};

export const subscribeQueue = async (
  doctorScheduleId: string,
  onData: (data: QueueSSEData) => void,
  onError?: (e: Event) => void,
): Promise<EventSource> =>
  createSSE(
    `/appointments/queue?doctorScheduleId=${doctorScheduleId}`,
    onData as (d: unknown) => void,
    onError,
  );
