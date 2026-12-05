export type Specialty = { id: number; nameEn: string; nameSi: string; nameTa: string; icon?: string | null; _count?: { doctors: number } };

export type FreeNo = { no: number; time: string };
export type SessionAvailability = {
  sessionId: number;
  date: string;
  startTime: string;
  endTime: string;
  roomNo: string | null;
  maxPatients: number;
  bookedCount: number;
  freeSlots: number;
  nextNo: number | null;
  nextEstimatedTime: string | null;
  freeNumbers: FreeNo[];
  status: string;
  label: 'available' | 'few_left' | 'full' | 'past' | 'cancelled' | 'closed' | string;
};

export type PublicDoctor = {
  id: number;
  title: string;
  fullName: string;
  gender?: string;
  photoUrl: string | null;
  qualifications: string;
  experienceYears: number | null;
  languagesSpoken: string[];
  bioEn?: string | null;
  bioSi?: string | null;
  bioTa?: string | null;
  specialty: Specialty;
  price: number;
  todayLabel: 'available' | 'few_left' | 'full' | 'on_leave' | 'not_today';
  nextSession: SessionAvailability | null;
  todaySessions: SessionAvailability[];
  sessions?: SessionAvailability[];
  schedule?: { dayOfWeek: number; startTime: string; endTime: string; roomNo: string | null }[];
};

export type Patient = {
  id: number;
  fullName: string;
  phone: string;
  email?: string | null;
  nic?: string | null;
  dateOfBirth?: string | null;
  gender?: 'MALE' | 'FEMALE' | 'OTHER' | null;
  preferredLanguage: 'si' | 'en' | 'ta';
  bloodGroup?: string | null;
  allergies?: string | null;
  address?: string | null;
};

export type Appointment = {
  id: number;
  referenceNo: string;
  appointmentNo: number | null;
  date: string;
  time: string | null;
  sessionStart: string | null;
  roomNo: string | null;
  status: 'BOOKED' | 'CHECKED_IN' | 'IN_CONSULTATION' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';
  bookingChannel: string;
  price: number;
  paymentStatus: 'PAID' | 'UNPAID' | 'REFUNDED';
  createdAt: string;
  patient: Patient;
  doctor: { id: number; title: string; fullName: string; specialty: Specialty; avgConsultMins?: number } | null;
  sessionId: number | null;
  sessionStatus: string | null;
  currentNo: number | null;
  service: { id: number; name: string; nameSi?: string | null; nameTa?: string | null; category: string } | null;
  bookedBy?: { id: number; fullName: string; role: string } | null;
  payments?: { id: number; receiptNo: string; status: string; amount: string | number }[];
  cancelReason?: string | null;
};

export type Service = {
  id: number;
  name: string;
  nameSi?: string | null;
  nameTa?: string | null;
  description?: string | null;
  category: 'LAB' | 'SCAN' | 'PROCEDURE' | 'OTHER';
  price: number;
  durationMin: number;
  isOnlineBookable: boolean;
  needsDoctor: boolean;
  preparation?: string | null;
};

export type Role = 'ADMIN' | 'DOCTOR' | 'CASHIER' | 'RECEPTIONIST';
export type StaffUser = { id: number; fullName: string; email: string; role: Role; phone?: string | null; doctor?: { id: number; title: string; fullName: string; photoUrl: string | null } | null };

export type ChatCard =
  | { type: 'quick_replies'; groups: { label?: string; options: string[]; multi?: boolean }[] }
  | { type: 'doctors'; doctors: DoctorCard[]; focusDate?: string }
  | { type: 'booking_proposal'; sessionId: number; appointmentNo: number; time: string; doctor: DoctorCard; session: SessionAvailability; price: number; needsDetails: boolean; patient?: { fullName: string; phone: string } }
  | { type: 'booking_confirmed'; appointment: Appointment }
  | { type: 'opd'; waitMins: number; nowServing: string[]; waitingCount: number }
  | { type: 'queue_token'; result: TokenResult }
  | { type: 'services'; services: { id: number; name: string; price: number; category: string; needsDoctor: boolean }[] }
  | { type: 'my_bookings'; bookings: Appointment[] }
  | { type: 'emergency' }
  | { type: 'handover' };

export type DoctorCard = {
  id: number;
  name: string;
  specialty: Specialty;
  qualifications: string;
  photoUrl: string | null;
  languages: string[];
  roomNo: string | null;
  price: number;
  sessions: SessionAvailability[];
};

export type ChatMessage = { id: number; sender: 'PATIENT' | 'BOT' | 'STAFF'; messageText: string; cards?: ChatCard[] | null; createdAt: string };

export type TokenResult = { token: string; status: 'WAITING' | 'IN_CONSULTATION' | 'NOT_FOUND' | 'CLOSED'; position?: number; predictedWaitMins?: number; nowServing?: string[] };

export type QueueStats = {
  waitingCount: number;
  servingCount: number;
  completedCount: number;
  total: number;
  avgConsultMins: number;
  avgActualWaitMins: number | null;
  newArrivalWaitMins: number;
  predictionSource: 'ml' | 'fallback';
  modelVersion: string | null;
  lastToken: string | null;
};
export type OpdSessionInfo = { id: number; date: string; shift: string; department: string; roomNo: string | null; status: string; doctorsOnDuty: number; tokenPrefix: string; doctor?: { id: number; title: string; fullName: string } | null };
export type PublicQueue = { open?: boolean; session: OpdSessionInfo; nowServing: string[]; waiting: { token: string; position: number; predictedWaitMins: number }[]; stats: QueueStats; updatedAt: string };
