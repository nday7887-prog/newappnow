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
  reportTitle: string;
  date: string;
  organizerName: string;
  organizerRole: string;
  organizerSignature: string;
  meetingReport: string;
  institutionHeader: string;
  reportLocation: string;
  reportReference: string;
  reportIntro: string;
  reportObjectives: string;
  reportProcess: string;
  reportStrengths: string;
  reportImprovements: string;
  reportChallenges: string;
  reportSolutions: string;
  reportSuggestions: string;
  reportNextSteps: string;
  reportConclusion: string;
  reportLunarDate: string;
  reportSolarDate: string;
  reportApprovalTitle: string;
  reportApprovalName: string;
  reportApprovalSignature: string;
  reportReporterLabel: string;
  reportEnglishJson?: string;
  isPublicCheckIn: boolean;
  allowParticipantViewList?: boolean;
  checkInOpenAtMs?: number;
  checkInCloseAtMs?: number;
  viewListOpenAtMs?: number;
  viewListCloseAtMs?: number;
  isDeleted?: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export type AdminRequestStatus = 'pending' | 'approved' | 'rejected';

export interface AdminAccessRequest {
  uid: string;
  email: string;
  displayName: string;
  organization: string;
  note: string;
  status: AdminRequestStatus;
  reviewedBy?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AdminAccount {
  uid: string;
  email: string;
  displayName: string;
  organization: string;
  approved: boolean;
  approvedBy: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SessionListItem {
  id: string;
  title: string;
  date: string;
  updatedAtMs: number;
  isDeleted?: boolean;
  deletedAtMs?: number;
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

export type AppLanguage = 'km' | 'en';

export type ReportLanguage = AppLanguage;

export type ExportScope = 'attendance' | 'report' | 'both';

export type RoleSortMode = 'count_desc' | 'alpha_asc' | 'hierarchy' | 'custom';

export interface RoleSortConfig {
  mode: RoleSortMode;
  customOrder: string[];
}

export interface PdfExportOptions {
  manualBreakKeys?: string[];
  scalePercent?: number;
  photoHeightPx?: number;
}

export interface ToastMessage {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}
