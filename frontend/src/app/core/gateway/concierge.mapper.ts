import { HttpErrorResponse } from '@angular/common/http';
import {
  ApiErrorEnvelopeDto,
  AttendanceOverviewDto,
  CitationDto,
  CreateSessionResponseDto,
  CurrentSessionMessageDto,
  CurrentSessionResponseDto,
  LeavePreviewDto,
  LeavePreviewRequestDto,
  LeaveRequestSummaryDto,
  LeaveWarningDto,
  ManagedDocumentDto,
  SendMessageResponseDto,
  SummaryItemDto,
} from '../dto/concierge.dto';
import {
  AttendanceBalancesSection,
  AttendanceOverview,
  AttendanceRequestsSection,
  AttendanceSummarySection,
  ChatMessage,
  ChatSession,
  Citation,
  LeavePreview,
  LeavePreviewInput,
  LeaveRequestSummary,
  LeaveWarning,
  ManagedDocument,
  MAX_LEAVE_NOTES_LENGTH,
  SummaryItem,
} from '../models/concierge.models';

const WARNING_FALLBACKS: Record<string, string> = {
  overlapping_approved: 'La richiesta si sovrappone parzialmente a un\'assenza già approvata.',
  overlapping_pending: 'La richiesta si sovrappone parzialmente a una richiesta in attesa.',
  zero_quantity: 'Il periodo selezionato ricade interamente in giorni non lavorativi (quantità pari a zero).',
};

const ERROR_MESSAGES: Record<string, string> = {
  llm_unavailable: 'Il servizio di risposta automatica non è al momento disponibile. Riprova tra poco.',
  nexum_unavailable: 'I servizi presenze NEXUM non sono al momento raggiungibili. Riprova tra poco.',
  outcome_unconfirmed:
    'Non è stato possibile ricevere conferma definitiva della registrazione. Verifica tra qualche istante o riprova la conferma.',
  preview_mismatch:
    'Nel frattempo i dati o le sovrapposizioni sono cambiati. Controlla il riepilogo aggiornato prima di confermare.',
  duplicate_request: 'Risulta già registrata una richiesta identica per questo periodo.',
  draft_not_confirmable: 'Questa bozza di richiesta è scaduta o già stata chiusa. Avvia una nuova richiesta.',
  policy_denied: 'La richiesta non rispetta le regole di preavviso o di policy del regolamento aziendale.',
  policy_notice_violation:
    'La richiesta non rispetta il preavviso minimo previsto dal regolamento aziendale.',
  validation_failed: 'Alcuni dati della richiesta non sono validi. Controlla date, orari e note.',
  profile_incomplete:
    'Il tuo profilo presenze non è completo su NEXUM. Contatta l\'amministrazione HR.',
  service_not_enabled:
    'L\'integrazione presenze non è abilitata per la tua azienda. Contatta l\'amministratore.',
  file_too_large: 'Il file supera la dimensione massima consentita di 10 MB.',
  unsupported_media_type: 'Formato file non valido: carica esclusivamente documenti PDF.',
  empty_or_unreadable: 'Il file PDF selezionato risulta vuoto o danneggiato.',
  bucket_unknown: 'Il contenitore documentale selezionato non è valido.',
  balances_unavailable: 'I saldi ferie e permessi non sono al momento disponibili su NEXUM.',
  summary_unavailable: 'Il riepilogo delle assenze non è al momento disponibile su NEXUM.',
  forbidden: 'Operazione riservata agli amministratori HR.',
  session_not_found: 'La sessione di chat non è più attiva. Avvia una nuova chat.',
  idempotency_key_required: 'Chiave di conferma mancante. Riprova a confermare la richiesta.',
  idempotency_key_invalid: 'Chiave di conferma non valida. Riprova a confermare la richiesta.',
  internal_error: 'Si è verificato un problema temporaneo durante l\'operazione. Riprova tra poco.',
};

export function mapCitationDto(dto: CitationDto): Citation {
  return {
    documentId: dto.document_id,
    title: dto.title,
    version: dto.version,
    section: dto.section,
    pageStart: dto.page_start,
    pageEnd: dto.page_end,
    sourceKind: dto.source_kind,
    excerpt: dto.excerpt,
  };
}

export function mapLeaveRequestSummaryDto(dto: LeaveRequestSummaryDto): LeaveRequestSummary {
  return {
    id: dto.id,
    recordType: dto.record_type,
    status: dto.status,
    allDay: dto.all_day ?? dto.quantity.days !== null,
    startDate: dto.start_date,
    endDate: dto.end_date,
    startTime: dto.start_time ?? null,
    endTime: dto.end_time ?? null,
    quantity: {
      hours: dto.quantity.hours,
      days: dto.quantity.days,
    },
    notes: dto.notes ?? null,
  };
}

export function formatWarningMessage(warning: LeaveWarningDto): LeaveWarning {
  const customMessage = warning.message?.trim();
  const knownFallback = WARNING_FALLBACKS[warning.code];
  return {
    code: warning.code,
    message:
      customMessage && customMessage.length > 0
        ? customMessage
        : (knownFallback ?? 'Segnalazione operativa sulle date selezionate. Verifica il riepilogo.'),
  };
}

export function mapLeavePreviewDto(dto: LeavePreviewDto): LeavePreview {
  const normalizedNotes =
    dto.notes === null ? null : dto.notes.slice(0, MAX_LEAVE_NOTES_LENGTH);

  return {
    draftId: dto.draft_id,
    recordType: dto.record_type,
    allDay: dto.all_day,
    startDate: dto.start_date,
    endDate: dto.end_date,
    startTime: dto.start_time,
    endTime: dto.end_time,
    timeZone: dto.time_zone,
    quantity: {
      hours: dto.quantity.hours,
      days: dto.quantity.days,
    },
    statusOnCreate: dto.status_on_create,
    warnings: (dto.warnings ?? []).map(formatWarningMessage),
    overlaps: (dto.overlaps ?? []).map((overlap) => ({
      recordType: overlap.record_type,
      status: overlap.status,
      startDate: overlap.start_date,
      startTime: overlap.start_time,
      endDate: overlap.end_date,
      endTime: overlap.end_time,
    })),
    notes: normalizedNotes,
    previewDigest: dto.preview_digest,
  };
}

function mapBalancesSection(
  balancesDto: AttendanceOverviewDto['balances'] | undefined,
): AttendanceBalancesSection {
  if (!balancesDto) {
    return { available: false, simulated: false, items: [] };
  }
  const fallbackUnavailable = balancesDto.available
    ? undefined
    : ERROR_MESSAGES['balances_unavailable'];
  return {
    available: Boolean(balancesDto.available),
    simulated: Boolean(balancesDto.simulated),
    referenceDate: balancesDto.reference_date,
    reason: balancesDto.reason,
    unavailableMessage: balancesDto.unavailable_message ?? fallbackUnavailable,
    items: (balancesDto.items ?? []).map((item) => ({
      type: item.type,
      unit: item.unit,
      accrued: item.accrued,
      used: item.used,
      approvedFuture: item.approved_future,
      pending: item.pending,
      available: item.available,
    })),
  };
}

function mapSummaryItem(item: SummaryItemDto): SummaryItem {
  return {
    recordType: item.record_type,
    approvedPast: {
      requests: item.approved_past.requests,
      days: item.approved_past.days,
      hoursFullDay: item.approved_past.hours_full_day,
      hoursPartial: item.approved_past.hours_partial,
      label: item.approved_past.label ?? 'approvate già trascorse',
    },
    approvedOngoing: {
      requests: item.approved_ongoing.requests,
      days: item.approved_ongoing.days,
      hoursFullDay: item.approved_ongoing.hours_full_day,
      hoursPartial: item.approved_ongoing.hours_partial,
      elapsed: {
        days: item.approved_ongoing.elapsed.days,
        hoursFullDay: item.approved_ongoing.elapsed.hours_full_day,
        hoursPartial: item.approved_ongoing.elapsed.hours_partial,
        label: item.approved_ongoing.elapsed.label ?? 'fino a ieri',
      },
      remaining: {
        days: item.approved_ongoing.remaining.days,
        hoursFullDay: item.approved_ongoing.remaining.hours_full_day,
        hoursPartial: item.approved_ongoing.remaining.hours_partial,
        label: item.approved_ongoing.remaining.label,
      },
    },
    approvedFuture: {
      requests: item.approved_future.requests,
      days: item.approved_future.days,
      hoursFullDay: item.approved_future.hours_full_day,
      hoursPartial: item.approved_future.hours_partial,
      label: item.approved_future.label,
    },
    pending: {
      past: { requests: item.pending.past.requests },
      ongoing: { requests: item.pending.ongoing.requests },
      future: { requests: item.pending.future.requests },
    },
    rejected: { requests: item.rejected.requests },
  };
}

function mapSummarySection(
  summaryDto: AttendanceOverviewDto['summary'] | undefined,
): AttendanceSummarySection {
  if (!summaryDto) {
    return { available: false, simulated: false, items: [] };
  }
  const fallbackUnavailable = summaryDto.available
    ? undefined
    : ERROR_MESSAGES['summary_unavailable'];
  return {
    available: Boolean(summaryDto.available),
    simulated: Boolean(summaryDto.simulated),
    period: summaryDto.period,
    reason: summaryDto.reason,
    unavailableMessage: summaryDto.unavailable_message ?? fallbackUnavailable,
    items: (summaryDto.items ?? []).map(mapSummaryItem),
  };
}

function mapRequestsSection(
  requestsDto: AttendanceOverviewDto['requests'] | undefined,
): AttendanceRequestsSection {
  if (!requestsDto) {
    return {
      available: true,
      items: [],
      pagination: { page: 1, perPage: 20, totalPages: 1 },
    };
  }
  const pagination = requestsDto.pagination ?? { page: 1, per_page: 20, total_pages: 1 };
  return {
    available: requestsDto.available !== false,
    reason: requestsDto.reason,
    unavailableMessage: requestsDto.unavailable_message,
    items: (requestsDto.items ?? []).map(mapLeaveRequestSummaryDto),
    pagination: {
      page: pagination.page,
      perPage: pagination.per_page,
      totalPages: pagination.total_pages,
    },
  };
}

export function mapAttendanceOverviewDto(dto: AttendanceOverviewDto): AttendanceOverview {
  return {
    asOfDate: dto.as_of_date,
    timeZone: dto.time_zone,
    balances: mapBalancesSection(dto.balances),
    summary: mapSummarySection(dto.summary),
    requests: mapRequestsSection(dto.requests),
  };
}

function mergeOverviewParts(
  balances: AttendanceOverviewDto | null | undefined,
  summary: AttendanceOverviewDto['summary'] | null | undefined,
): AttendanceOverview | undefined {
  if (!balances && !summary) {
    return undefined;
  }
  if (balances) {
    const merged: AttendanceOverviewDto = summary
      ? { ...balances, summary: balances.summary ?? summary }
      : balances;
    return mapAttendanceOverviewDto(merged);
  }
  return mapAttendanceOverviewDto({
    as_of_date: new Date().toISOString().slice(0, 10),
    time_zone: 'Europe/Rome',
    summary: summary ?? undefined,
  });
}

export function mapSessionMessageDto(dto: CurrentSessionMessageDto): ChatMessage {
  return {
    id: dto.message_id,
    role: dto.role,
    kind: dto.kind,
    text: dto.reply,
    createdAt: dto.created_at ?? new Date().toISOString(),
    citations: (dto.citations ?? []).map(mapCitationDto),
    attendance: mergeOverviewParts(dto.balances, dto.summary),
    leavePreview: dto.leave_preview ? mapLeavePreviewDto(dto.leave_preview) : undefined,
  };
}

export function mapSendMessageResponseDto(dto: SendMessageResponseDto): ChatMessage {
  return {
    id: dto.message_id,
    role: 'assistant',
    kind: dto.kind,
    text: dto.reply,
    createdAt: dto.created_at ?? new Date().toISOString(),
    citations: (dto.citations ?? []).map(mapCitationDto),
    attendance: mergeOverviewParts(dto.balances, dto.summary),
    leavePreview: dto.leave_preview ? mapLeavePreviewDto(dto.leave_preview) : undefined,
  };
}

export function mapCreatedSessionDto(dto: CreateSessionResponseDto): ChatSession {
  return {
    sessionId: dto.session_id,
    startedAt: dto.started_at,
    messages: [],
  };
}

export function mapCurrentSessionDto(dto: CurrentSessionResponseDto): ChatSession {
  return {
    sessionId: dto.session_id,
    startedAt: dto.started_at ?? new Date().toISOString(),
    messages: dto.messages.map(mapSessionMessageDto),
  };
}

export function toLeavePreviewRequestDto(input: LeavePreviewInput): LeavePreviewRequestDto {
  const trimmedNotes = input.notes?.trim() ?? '';
  return {
    session_id: input.sessionId,
    record_type: input.recordType,
    all_day: input.allDay,
    start_date: input.startDate,
    end_date: input.endDate,
    start_time: input.allDay ? null : (input.startTime ?? null),
    end_time: input.allDay ? null : (input.endTime ?? null),
    notes: trimmedNotes.length > 0 ? trimmedNotes.slice(0, MAX_LEAVE_NOTES_LENGTH) : null,
  };
}

export function mapDocumentDto(dto: ManagedDocumentDto): ManagedDocument {
  return {
    id: dto.id,
    title: dto.title,
    bucket: dto.bucket,
    version: dto.version,
    status: dto.status,
    availability: dto.availability,
    pageCount: dto.page_count,
    errorMessage: dto.error_message,
    createdAt: dto.created_at,
    readyAt: dto.ready_at,
  };
}

export function extractApiErrorEnvelope(err: unknown): ApiErrorEnvelopeDto['error'] | null {
  if (!(err instanceof HttpErrorResponse) || !err.error || typeof err.error !== 'object') {
    return null;
  }
  const maybeEnvelope = err.error as Partial<ApiErrorEnvelopeDto>;
  if (maybeEnvelope.error && typeof maybeEnvelope.error.code === 'string') {
    return maybeEnvelope.error;
  }
  return null;
}

/**
 * Converte qualsiasi errore HTTP/rete in un messaggio italiano non tecnico
 * (mai codici di stato HTTP, payload JSON o stack trace esposti all'utente).
 */
export function mapApiErrorToUserMessage(err: unknown): { code: string; message: string } {
  const envelope = extractApiErrorEnvelope(err);
  if (envelope) {
    // Il backend risponde già con messaggi italiani non tecnici: hanno la precedenza.
    // I testi statici restano come ripiego quando il messaggio manca o sembra tecnico.
    const backendMessage = cleanBackendMessage(envelope.message);
    return {
      code: envelope.code,
      message:
        backendMessage ??
        ERROR_MESSAGES[envelope.code] ??
        'Operazione non completata. Riprova tra poco.',
    };
  }

  if (err instanceof HttpErrorResponse && err.status === 0) {
    return {
      code: 'network_error',
      message: 'Impossibile contattare il server del Concierge. Verifica la connessione e riprova.',
    };
  }

  return {
    code: 'unexpected_error',
    message: 'Si è verificato un problema temporaneo durante l\'operazione. Riprova tra poco.',
  };
}

/** Restituisce il messaggio del backend se utilizzabile, altrimenti null (vuoto o tecnico). */
function cleanBackendMessage(raw: string | undefined): string | null {
  const trimmed = raw?.trim() ?? '';
  if (trimmed.length === 0) {
    return null;
  }
  const looksTechnical =
    /\b(400|401|403|404|409|413|415|422|429|500|501|502|503|504)\b/.test(trimmed) ||
    /\{.*\}|exception|stacktrace/i.test(trimmed);
  return looksTechnical ? null : trimmed;
}
