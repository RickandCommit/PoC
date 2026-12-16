import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AttendanceOverviewDto,
  ConfirmLeaveRequestDto,
  ConfirmLeaveResponseDto,
  CreateSessionResponseDto,
  CurrentSessionResponseDto,
  DocumentsListResponseDto,
  LeavePreviewDto,
  SendMessageRequestDto,
  SendMessageResponseDto,
  UploadDocumentResponseDto,
} from '../dto/concierge.dto';
import {
  AttendanceOverview,
  AttendanceQuery,
  ChatMessage,
  ChatSession,
  ConfirmLeaveResult,
  DocumentBucket,
  DocumentStatus,
  LeavePreviewInput,
  ManagedDocument,
  PreviewLeaveResult,
} from '../models/concierge.models';
import { ConciergeGateway } from './concierge.gateway';
import { RoleService } from '../services/role.service';
import {
  extractApiErrorEnvelope,
  mapApiErrorToUserMessage,
  mapAttendanceOverviewDto,
  mapCitationDto,
  mapCreatedSessionDto,
  mapCurrentSessionDto,
  mapDocumentDto,
  mapLeavePreviewDto,
  mapLeaveRequestSummaryDto,
  mapSendMessageResponseDto,
  toLeavePreviewRequestDto,
} from './concierge.mapper';

@Injectable()
export class HttpConciergeGateway implements ConciergeGateway {
  private readonly http = inject(HttpClient);
  private readonly roleService = inject(RoleService);
  private readonly baseUrl = environment.apiBaseUrl;

  createSession(): Observable<ChatSession> {
    return this.http
      .post<CreateSessionResponseDto>(`${this.baseUrl}/chat/sessions`, {})
      .pipe(
        map(mapCreatedSessionDto),
        catchError((err) => throwError(() => mapApiErrorToUserMessage(err))),
      );
  }

  getCurrentSession(): Observable<ChatSession> {
    return this.http
      .get<CurrentSessionResponseDto>(`${this.baseUrl}/chat/sessions/current`)
      .pipe(
        map(mapCurrentSessionDto),
        catchError((err) => throwError(() => mapApiErrorToUserMessage(err))),
      );
  }

  sendMessage(sessionId: string, message: string): Observable<ChatMessage> {
    const body: SendMessageRequestDto = { session_id: sessionId, message };
    return this.http
      .post<SendMessageResponseDto>(`${this.baseUrl}/chat/messages`, body)
      .pipe(
        map(mapSendMessageResponseDto),
        catchError((err) => throwError(() => mapApiErrorToUserMessage(err))),
      );
  }

  getAttendanceOverview(query?: AttendanceQuery): Observable<AttendanceOverview> {
    const params = buildAttendanceParams(query);
    return this.http
      .get<AttendanceOverviewDto>(`${this.baseUrl}/attendance/overview`, { params })
      .pipe(
        map(mapAttendanceOverviewDto),
        catchError((err) => throwError(() => mapApiErrorToUserMessage(err))),
      );
  }

  previewLeaveRequest(input: LeavePreviewInput): Observable<PreviewLeaveResult> {
    const body = toLeavePreviewRequestDto(input);
    return this.http
      .post<LeavePreviewDto>(`${this.baseUrl}/leave_requests/preview`, body)
      .pipe(
        map((dto): PreviewLeaveResult => ({ outcome: 'preview', preview: mapLeavePreviewDto(dto) })),
        catchError((err) => of(this.mapPreviewError(err))),
      );
  }

  confirmLeaveRequest(
    draftId: string,
    previewDigest: string,
    idempotencyKey: string,
  ): Observable<ConfirmLeaveResult> {
    const headers = new HttpHeaders({ 'Idempotency-Key': idempotencyKey });
    const body: ConfirmLeaveRequestDto = {
      draft_id: draftId,
      preview_digest: previewDigest,
    };

    return this.http
      .post<ConfirmLeaveResponseDto>(`${this.baseUrl}/leave_requests/confirm`, body, { headers })
      .pipe(
        map(
          (dto): ConfirmLeaveResult => ({
            outcome: 'created',
            request: mapLeaveRequestSummaryDto(dto.request),
            replayed: dto.replayed,
            message: dto.message,
          }),
        ),
        catchError((err) => of(this.mapConfirmError(err))),
      );
  }

  listDocuments(filters?: {
    bucket?: DocumentBucket;
    status?: DocumentStatus;
  }): Observable<ManagedDocument[]> {
    let params = new HttpParams();
    if (filters?.bucket) {
      params = params.set('bucket', filters.bucket);
    }
    if (filters?.status) {
      params = params.set('status', filters.status);
    }

    return this.http
      .get<DocumentsListResponseDto>(`${this.baseUrl}/backoffice/documents`, {
        params,
        headers: this.buildBackofficeHeaders(),
      })
      .pipe(
        map((dto) => dto.documents.map(mapDocumentDto)),
        catchError((err) => throwError(() => mapApiErrorToUserMessage(err))),
      );
  }

  uploadDocument(
    file: File,
    bucket: DocumentBucket,
    title?: string,
  ): Observable<ManagedDocument> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('bucket', bucket);
    if (title && title.trim().length > 0) {
      formData.append('title', title.trim());
    }

    return this.http
      .post<UploadDocumentResponseDto>(`${this.baseUrl}/backoffice/documents`, formData, {
        headers: this.buildBackofficeHeaders(),
      })
      .pipe(
        map((dto) => mapDocumentDto(dto.document)),
        catchError((err) => throwError(() => mapApiErrorToUserMessage(err))),
      );
  }

  private buildBackofficeHeaders(): HttpHeaders {
    return new HttpHeaders({
      'X-User-Role': this.roleService.isHrAdmin() ? 'admin' : 'employee',
    });
  }

  private mapPreviewError(err: unknown): PreviewLeaveResult {
    const envelope = extractApiErrorEnvelope(err);
    const normalized = mapApiErrorToUserMessage(err);
    if (!envelope) {
      return { outcome: 'error', code: normalized.code, message: normalized.message };
    }

    if (envelope.code === 'policy_denied' || envelope.code === 'policy_notice_violation') {
      return {
        outcome: 'policy_denied',
        message: normalized.message,
        rule: envelope.rule,
        citation: envelope.citation ? mapCitationDto(envelope.citation) : undefined,
      };
    }

    if (envelope.code === 'duplicate_request') {
      return {
        outcome: 'duplicate_request',
        message: normalized.message,
        existingRequest: envelope.existing_request
          ? mapLeaveRequestSummaryDto(envelope.existing_request)
          : undefined,
      };
    }

    if (envelope.code === 'validation_failed') {
      return { outcome: 'validation_error', message: normalized.message, fields: envelope.fields };
    }

    return { outcome: 'error', code: normalized.code, message: normalized.message };
  }

  private mapConfirmError(err: unknown): ConfirmLeaveResult {
    const envelope = extractApiErrorEnvelope(err);
    const normalized = mapApiErrorToUserMessage(err);

    if (!envelope) {
      return normalized.code === 'network_error'
        ? {
            outcome: 'outcome_unconfirmed',
            message:
              'Connessione interrotta durante la conferma. Riprova per verificare se la richiesta è già stata registrata.',
          }
        : { outcome: 'error', code: normalized.code, message: normalized.message };
    }

    if (envelope.code === 'preview_mismatch' && envelope.updated_preview) {
      return {
        outcome: 'preview_mismatch',
        message: normalized.message,
        updatedPreview: mapLeavePreviewDto(envelope.updated_preview),
      };
    }

    if (envelope.code === 'duplicate_request') {
      return {
        outcome: 'duplicate_request',
        message: normalized.message,
        existingRequest: envelope.existing_request
          ? mapLeaveRequestSummaryDto(envelope.existing_request)
          : undefined,
      };
    }

    if (envelope.code === 'outcome_unconfirmed') {
      return { outcome: 'outcome_unconfirmed', message: normalized.message };
    }

    return { outcome: 'error', code: normalized.code, message: normalized.message };
  }
}

function buildAttendanceParams(query?: AttendanceQuery): HttpParams {
  let params = new HttpParams();
  if (!query) {
    return params;
  }
  const entries: [string, string | number | undefined][] = [
    ['year', query.year],
    ['from', query.from],
    ['to', query.to],
    ['page', query.page],
    ['per_page', query.perPage],
    ['status', query.status],
    ['record_type', query.recordType],
  ];
  for (const [key, value] of entries) {
    if (value !== undefined && value !== '') {
      params = params.set(key, String(value));
    }
  }
  return params;
}
