import type { PaymentInfo, TokenLinks } from '../../services/types';

/** The parts of a token the action sheets need. Queue and list rows both fit. */
export interface TokenRef extends PaymentInfo, TokenLinks {
  id: string;
  tokenNumber: number;
  tokenStatus: string;
  appointmentDate?: string;
  patient: {
    id?: string;
    name: string;
    phoneNumber?: string;
    gender?: string | null;
    dateOfBirth?: string | null;
  };
  doctorId?: string;
  doctorName?: string;
  /** Who booked it; app bookings can't be edited by the clinic */
  creatorRole?: string | null;
}
