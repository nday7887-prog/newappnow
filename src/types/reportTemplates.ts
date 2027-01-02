export type BuiltInReportTemplateId =
  | 'standard_workshop'
  | 'meeting_minutes'
  | 'mission_report'
  | 'invitation_letter'
  | 'individual_report'
  | 'periodic_summary';

export type ReportTemplateFieldType = 'text' | 'textarea' | 'list' | 'date' | 'table';

export interface ReportTemplateField {
  id: string;
  label: string;
  type: ReportTemplateFieldType;
  placeholder?: string;
  tableColumns?: string[];
  helperText?: string;
}

export interface ReportTemplateSchema {
  id: string;
  name: string;
  description: string;
  isBuiltIn: boolean;
  docTitle: string;
  subtitlePrefix: string;
  showNationHeader: boolean;
  showInstitutionHeader: boolean;
  includeComposition: boolean;
  includePhotos: boolean;
  showLeftSignature: boolean;
  leftSigHeader: string;
  leftSigTitle: string;
  leftSigFooter: string;
  rightSigTitle: string;
  rightSigFooter: string;
  fields: ReportTemplateField[];
  updatedAtMs: number;
}

export type CustomTableRow = Record<string, string>;

export interface TemplateFieldValueMap {
  [fieldId: string]: string | CustomTableRow[];
}

export interface IndividualReportRows {
  implemented: Array<{ id: string; date: string; activity: string; result: string }>;
  nextActions: Array<{ id: string; date: string; activity: string; result: string }>;
  suggestions: Array<{ id: string; date: string; activity: string; result: string }>;
}

export interface MeetingMinutesData {
  topic: string;
  openingDateTimeLocation: string;
  meetingSubject: string;
  presidedBy: string;
  attendees: string;
  autoSyncAttendees?: boolean;
  leaderLine: string;
  leaderRole: string;
  absentees: Array<{ id: string; name: string; role: string; reason: string }>;
  agenda: string;
  discussion: string;
  decisions: string;
  closingLine: string;
  datePlace: string;
  leftSigTitle: string;
  rightSigTitle: string;
}

export interface MissionReportData {
  topic: string;
  missionRefOrg: string;
  missionRefDate: string;
  delegationLeader: string;
  location: string;
  duration: string;
  startDate: string;
  outcomes: string;
  closingRecipient: string;
  datePlace: string;
  leftSigTitle: string;
  rightSigTitle: string;
}

export type InvitationOutputMode = 'letters' | 'envelopes' | 'both';
export type InvitationEnvelopeSize = 'dl' | 'c5' | 'a4_fold';

export interface InvitationRecipient {
  id: string;
  prefix: string;
  fullName: string;
  role: string;
  organization: string;
  addressOrPhone: string;
  selected: boolean;
}

export interface InvitationLetterData {
  institutionHeader: string;
  inviterTitle: string;
  inviteePrefix?: string;
  inviteeName: string;
  inviteeRole: string;
  purpose: string;
  agenda: string;
  dateTime: string;
  venueAddress: string;
  datePlace: string;
  signatureFooter: string;
  recipients?: InvitationRecipient[];
  outputMode?: InvitationOutputMode;
  envelopeSize?: InvitationEnvelopeSize;
  envelopeSalutation?: string;
  envelopeSenderText?: string;
}

export interface IndividualReportData {
  periodMonth: string;
  periodYear: string;
  staffName: string;
  staffRole: string;
  rows: IndividualReportRows;
  datePlace: string;
  signatureFooter: string;
}

export interface PeriodicSummaryData {
  institutionHeader: string;
  periodLabel: string;
  yearLabel: string;
  specializedActivities: string;
  generalActivities: string;
  actionPlan: string;
  suggestions: string;
  datePlace: string;
  leftSigTitle: string;
  rightSigTitle: string;
}

export interface SessionReportTemplatesState {
  activeTemplateId: string;
  meetingMinutes: MeetingMinutesData;
  missionReport: MissionReportData;
  invitationLetter: InvitationLetterData;
  individualReport: IndividualReportData;
  periodicSummary: PeriodicSummaryData;
  customDataByTemplateId: Record<string, TemplateFieldValueMap>;
}
