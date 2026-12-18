/**
 * Modelli di dominio UI per NEXUM Concierge.
 * Completamente disaccoppiati dai DTO JSON del backend e dal contratto esterno NEXUM.
 */

export const MAX_LEAVE_NOTES_LENGTH = 255;
export const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024;

export type DocumentBucket = 'company_policy' | 'product_manual';

export type ChatMessageKind =
  | 'rag'
  | 'abstention'
  | 'balances'
  | 'leave_preview'
  | 'policy_denied'
  | 'clarification'
  | 'requests'
  | 'info';

export interface Citation {
  documentId: string;
  title: string;
  version: number;
  section: string;
  pageStart: number;
  pageEnd: number;
  sourceKind: DocumentBucket;
  excerpt?: string;
}

export interface BalanceItem {
  type: 'vacation' | 'time_off' | string;
  unit: 'days' | 'hours' | string;
  accrued: number;
  used: number;
  approvedFuture: number;
  pending: number;
  available: number;
}

export interface SummaryPeriodBucket {
  requests: number;
  days: number;
  hoursFullDay: number;
  hoursPartial: number;
  label?: string;
}

export interface SummaryElapsedBucket {
  days: number;
  hoursFullDay: number;
  hoursPartial: number;
  label?: string;
}

export interface SummaryItem {
  recordType: string;
  approvedPast: SummaryPeriodBucket;
  approvedOngoing: {
    requests: number;
    days: number;
    hoursFullDay: number;
    hoursPartial: number;
    elapsed: SummaryElapsedBucket;
    remaining: SummaryElapsedBucket;
  };
  approvedFuture: SummaryPeriodBucket;
  pending: {
    past: { requests: number };
    ongoing: { requests: number };
    future: { requests: number };
  };
  rejected: { requests: number };
}

export interface LeaveQuantity {
  hours: number;
  days: number | null;
}

export interface LeaveRequestSummary {
  id: string;
  recordType: string;
  status: string;
  allDay: boolean;
  startDate: string;
  endDate: string;
  startTime: string | null;
  endTime: string | null;
  quantity: LeaveQuantity;
  notes: string | null;
}

export interface AttendanceBalancesSection {
  available: boolean;
  simulated: boolean;
  referenceDate?: string;
  reason?: string;
  unavailableMessage?: string;
  items: BalanceItem[];
}

export interface AttendanceSummarySection {
  available: boolean;
  simulated: boolean;
  period?: { from: string; to: string };
  reason?: string;
  unavailableMessage?: string;
  items: SummaryItem[];
}

export interface AttendanceRequestsSection {
  available: boolean;
  reason?: string;
  unavailableMessage?: string;
  items: LeaveRequestSummary[];
  pagination: {
    page: number;
    perPage: number;
    totalPages: number;
  };
}

export interface AttendanceOverview {
  asOfDate: string;
  timeZone: string;
  balances: AttendanceBalancesSection;
  summary: AttendanceSummarySection;
  requests: AttendanceRequestsSection;
}

export interface AttendanceQuery {
  year?: number;
  from?: string;
  to?: string;
  page?: number;
  perPage?: number;
  status?: string;
  recordType?: string;
}

export interface LeaveWarning {
  code: string;
  message: string;
}

export interface LeaveOverlap {
  recordType: string;
  status: string;
  startDate: string;
  startTime: string | null;
  endDate: string;
  endTime: string | null;
}

export interface LeavePreview {
  draftId: string;
  recordType: 'vacation' | 'time_off' | string;
  allDay: boolean;
  startDate: string;
  endDate: string;
  startTime: string | null;
  endTime: string | null;
  timeZone: string;
  quantity: LeaveQuantity;
  statusOnCreate: 'pending' | 'approved' | string;
  warnings: LeaveWarning[];
  overlaps: LeaveOverlap[];
  notes: string | null;
  previewDigest: string;
}

export interface LeavePreviewInput {
  sessionId?: string;
  recordType: 'vacation' | 'time_off';
  allDay: boolean;
  startDate: string;
  endDate: string;
  startTime?: string | null;
  endTime?: string | null;
  notes?: string | null;
}

export type PreviewLeaveResult =
  | { outcome: 'preview'; preview: LeavePreview }
  | { outcome: 'policy_denied'; message: string; rule?: string; citation?: Citation }
  | { outcome: 'duplicate_request'; message: string; existingRequest?: LeaveRequestSummary }
  | { outcome: 'validation_error'; message: string; fields?: Record<string, string> }
  | { outcome: 'error'; code: string; message: string };

export type ConfirmLeaveResult =
  | { outcome: 'created'; request: LeaveRequestSummary; replayed: boolean; message: string }
  | { outcome: 'preview_mismatch'; message: string; updatedPreview: LeavePreview }
  | { outcome: 'duplicate_request'; message: string; existingRequest?: LeaveRequestSummary }
  | { outcome: 'outcome_unconfirmed'; message: string }
  | { outcome: 'error'; code: string; message: string };

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  kind: ChatMessageKind;
  text: string;
  createdAt: string;
  citations: Citation[];
  attendance?: AttendanceOverview;
  leavePreview?: LeavePreview;
}

export interface ChatSession {
  sessionId: string;
  startedAt: string;
  messages: ChatMessage[];
}

export type DocumentStatus = 'pending' | 'processing' | 'ready' | 'failed';
export type DocumentAvailability = 'consultable' | 'not_consultable' | 'retired';

export interface ManagedDocument {
  id: string;
  title: string;
  bucket: DocumentBucket;
  version: number;
  status: DocumentStatus;
  availability: DocumentAvailability;
  pageCount: number | null;
  errorMessage: string | null;
  createdAt: string;
  readyAt: string | null;
}
