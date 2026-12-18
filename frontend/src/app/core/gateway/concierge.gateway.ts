import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';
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

/**
 * Porta dedicata alla chat operativa del Dipendente (ISP - SOLID).
 * I componenti chat e ChatStateService dipendono esclusivamente da questo contratto.
 */
export interface ChatConciergeGateway {
  createSession(): Observable<ChatSession>;
  getCurrentSession(): Observable<ChatSession>;
  sendMessage(sessionId: string, message: string): Observable<ChatMessage>;
  getAttendanceOverview(query?: AttendanceQuery): Observable<AttendanceOverview>;
  previewLeaveRequest(input: LeavePreviewInput): Observable<PreviewLeaveResult>;
  confirmLeaveRequest(
    draftId: string,
    previewDigest: string,
    idempotencyKey: string,
  ): Observable<ConfirmLeaveResult>;
}

/**
 * Porta dedicata alla gestione documentale HR nel Backoffice (ISP - SOLID).
 */
export interface BackofficeDocumentsGateway {
  listDocuments(filters?: {
    bucket?: DocumentBucket;
    status?: DocumentStatus;
  }): Observable<ManagedDocument[]>;
  uploadDocument(
    file: File,
    bucket: DocumentBucket,
    title?: string,
  ): Observable<ManagedDocument>;
}

/**
 * Contratto combinato implementato dagli adapter completi (Http / Mock).
 */
export interface ConciergeGateway extends ChatConciergeGateway, BackofficeDocumentsGateway {}

export const CONCIERGE_GATEWAY = new InjectionToken<ConciergeGateway>('CONCIERGE_GATEWAY');
export const CHAT_CONCIERGE_GATEWAY = new InjectionToken<ChatConciergeGateway>(
  'CHAT_CONCIERGE_GATEWAY',
);
export const BACKOFFICE_DOCUMENTS_GATEWAY = new InjectionToken<BackofficeDocumentsGateway>(
  'BACKOFFICE_DOCUMENTS_GATEWAY',
);
