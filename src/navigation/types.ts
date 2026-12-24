export type AuthStackParamList = {
  Login: undefined;
  SetPassword: { token: string };
};

export type MainTabParamList = {
  Dashboard: undefined;
  Appointments: undefined;
  Queue: undefined;
  Doctors: undefined;
  Patients: undefined;
};

export type DoctorTabParamList = {
  DoctorDashboard: undefined;
  Queue: undefined;
  Appointments: undefined;
  Patients: undefined;
};

// Screens pushed on top of the tabs, for both managers and doctors.
export type SharedStackParamList = {
  Settings: undefined;
  /** One Settings page, opened from the Settings menu */
  SettingsSection: {
    section: 'profile' | 'photos' | 'followUps' | 'payments' | 'billing';
  };
  Notifications: undefined;
  Leaves: undefined;
  DoctorProfile: { doctorId: string; doctorName?: string };
  PatientHistory: {
    patientId: string;
    patientName?: string;
    patientPhone?: string;
    /** For the details header; whatever the opening screen has */
    patient?: {
      referenceId?: string;
      gender?: string | null;
      dateOfBirth?: string | null;
      deletedAt?: string | null;
    };
  };
  Analytics: undefined;
  // Tabs (navigate() reaches them from a pushed screen too)
  Dashboard: undefined;
  Appointments: undefined;
  Queue: undefined;
  Doctors: undefined;
};

export type ManagerStackParamList = SharedStackParamList & {
  ManagerTabs: undefined;
};

export type DoctorStackParamList = SharedStackParamList & {
  DoctorTabs: undefined;
};

export type RootStackParamList = {
  Auth: undefined;
  SelectProfile: undefined;
  CreateClinic: undefined;
  MainTabs: undefined;
  DoctorTabs: undefined;
  // Doctor sub-screens pushed on stack
  DoctorProfile: { doctorId: string };
  DoctorSchedule: { doctorId: string; doctorName: string };
};
