export type Gender = 'ប្រុស' | 'ស្រី';

export type GenderFilter = 'ALL' | Gender;

export interface AttendanceEntry {
  id: string;
  sessionId: string;
  sessionOwnerId: string;
  submittedBy: string;
  fullName: string;
  gender: Gender;
  role: string;
  phone: string;
  signature: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AppendixPhoto {
  id: string;
  sessionId: string;
  ownerId: string;
  dataUrl: string;
  caption: string;
  createdAtMs: number;
}

export interface SessionMeta {
  id: string;
  ownerId: string;
  title: string;
  date: string;
  organizerName: string;
  organizerRole: string;
  organizerSignature: string;
  meetingReport: string;
  isPublicCheckIn: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AttendanceStats {
  total: number;
  male: number;
  female: number;
}

export interface RoleSummary {
  role: string;
  total: number;
  male: number;
  female: number;
}

export interface ToastMessage {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}
