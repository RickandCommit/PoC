import {
  ChatMessageKind,
  DocumentAvailability,
  DocumentBucket,
  DocumentStatus,
} from '../models/concierge.models';

/**
 * Contratti DTO snake_case allineati ai 7 endpoint interni /api/v1/...
 * definiti in docs/architettura_poc.md (§4) e API NEXUM v0.8.
 */

export interface ApiErrorDetailDto {
  code: string;
  message: string;
  fields?: Record<string, string>;
  rule?: string;
  citation?: CitationDto;
  existing_request?: LeaveRequestSummaryDto;
  updated_preview?: LeavePreviewDto;
}

export interface ApiErrorEnvelopeDto {
  error: ApiErrorDetailDto;
}

export interface CitationDto {
  document_id: string;
  title: string;
  version: number;
  section: string;
  page_start: number;
  page_end: number;
  source_kind: DocumentBucket;
  excerpt?: string;
}

export interface BalanceItemDto {
  type: string;
  unit: string;
  accrued: number;
  used: number;
  approved_future: number;
  pending: number;
  available: number;
}

export interface SummaryPeriodBucketDto {
  requests: number;
  days: number;
  hours_full_day: number;
  hours_partial: number;
  label?: string;
}

export interface SummaryElapsedBucketDto {
  days: number;
  hours_full_day: number;
  hours_partial: number;
  label?: string;
}

export interface SummaryItemDto {
  record_type: string;
  approved_past: SummaryPeriodBucketDto;
  approved_ongoing: {
    requests: number;
    days: number;
    hours_full_day: number;
    hours_partial: number;
    elapsed: SummaryElapsedBucketDto;
    remaining: SummaryElapsedBucketDto;
  };
  approved_future: SummaryPeriodBucketDto;
  pending: {
    past: { requests: number };
    ongoing: { requests: number };
    future: { requests: number };
  };
  rejected: { requests: number };
}

export interface LeaveRequestSummaryDto {
  id: string;
  record_type: string;
  status: string;
  all_day?: boolean;
  start_date: string;
  end_date: string;
  start_time?: string | null;
  end_time?: string | null;
  quantity: {
    hours: number;
    days: number | null;
  };
  notes?: string | null;
}

export interface AttendanceOverviewDto {
  as_of_date: string;
  time_zone: string;
  balances?: {
    available: boolean;
    simulated?: boolean;
    reference_date?: string;
    reason?: string;
    unavailable_message?: string;
    items?: BalanceItemDto[];
  };
  summary?: {
    available: boolean;
    simulated?: boolean;
    period?: { from: string; to: string };
    reason?: string;
    unavailable_message?: string;
    items?: SummaryItemDto[];
  };
  requests?: {
    available?: boolean;
    reason?: string;
    unavailable_message?: string;
    items?: LeaveRequestSummaryDto[];
    pagination?: {
      page: number;
      per_page: number;
      total_pages: number;
    };
  };
}

export interface LeaveWarningDto {
  code: string;
  message?: string;
}

export interface LeaveOverlapDto {
  record_type: string;
  status: string;
  start_date: string;
  start_time: string | null;
  end_date: string;
  end_time: string | null;
}

export interface LeavePreviewDto {
  draft_id: string;
  record_type: string;
  all_day: boolean;
  start_date: string;
  end_date: string;
  start_time: string | null;
  end_time: string | null;
  time_zone: string;
  quantity: {
    hours: number;
    days: number | null;
  };
  status_on_create: string;
  warnings?: LeaveWarningDto[];
  overlaps?: LeaveOverlapDto[];
  notes: string | null;
  preview_digest: string;
}

export interface LeavePreviewRequestDto {
  session_id?: string;
  record_type: 'vacation' | 'time_off';
  all_day: boolean;
  start_date: string;
  end_date: string;
  start_time?: string | null;
  end_time?: string | null;
  notes?: string | null;
}

export interface CreateSessionResponseDto {
  session_id: string;
  started_at: string;
}

export interface CurrentSessionMessageDto {
  message_id: string;
  role: 'user' | 'assistant';
  kind: ChatMessageKind;
  reply: string;
  created_at?: string;
  citations?: CitationDto[];
  balances?: AttendanceOverviewDto | null;
  summary?: AttendanceOverviewDto['summary'] | null;
  leave_preview?: LeavePreviewDto | null;
}

export interface CurrentSessionResponseDto {
  session_id: string;
  started_at?: string;
  messages: CurrentSessionMessageDto[];
}

export interface SendMessageRequestDto {
  session_id: string;
  message: string;
}

export interface SendMessageResponseDto {
  session_id: string;
  message_id: string;
  kind: ChatMessageKind;
  reply: string;
  created_at?: string;
  citations?: CitationDto[];
  balances?: AttendanceOverviewDto | null;
  summary?: AttendanceOverviewDto['summary'] | null;
  leave_preview?: LeavePreviewDto | null;
}

export interface ConfirmLeaveRequestDto {
  draft_id: string;
  preview_digest: string;
}

export interface ConfirmLeaveResponseDto {
  request: LeaveRequestSummaryDto;
  replayed: boolean;
  message: string;
}

export interface ManagedDocumentDto {
  id: string;
  title: string;
  bucket: DocumentBucket;
  version: number;
  status: DocumentStatus;
  availability: DocumentAvailability;
  page_count: number | null;
  error_message: string | null;
  created_at: string;
  ready_at: string | null;
}

export interface DocumentsListResponseDto {
  documents: ManagedDocumentDto[];
}

export interface UploadDocumentResponseDto {
  document: ManagedDocumentDto;
}
