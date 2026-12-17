import { Injectable, computed, inject, signal } from '@angular/core';
import { catchError, finalize, of, switchMap, tap } from 'rxjs';
import { CHAT_CONCIERGE_GATEWAY } from '../gateway/concierge.gateway';
import {
  ChatMessage,
  ConfirmLeaveResult,
  LeavePreview,
  LeavePreviewInput,
  MAX_LEAVE_NOTES_LENGTH,
  PreviewLeaveResult,
} from '../models/concierge.models';

const CLOSED_DRAFTS_KEY = 'concierge.closedDraftIds';
const MAX_CLOSED_DRAFTS = 50;

/** Id delle bozze già confermate, annullate o non più confermabili (persistiti per il reload). */
function readClosedDraftIds(): string[] {
  try {
    const raw = localStorage.getItem(CLOSED_DRAFTS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function markDraftClosed(draftId: string): void {
  try {
    const ids = readClosedDraftIds().filter((id) => id !== draftId);
    ids.push(draftId);
    localStorage.setItem(CLOSED_DRAFTS_KEY, JSON.stringify(ids.slice(-MAX_CLOSED_DRAFTS)));
  } catch {
    // storage non disponibile: il ripristino resta best-effort
  }
}

/**
 * Stato reattivo (Angular Signals) della sessione chat e del flusso
 * transazionale Anteprima -> Conferma -> Invio (API NEXUM v0.8).
 */
@Injectable({ providedIn: 'root' })
export class ChatStateService {
  private readonly gateway = inject(CHAT_CONCIERGE_GATEWAY);

  private readonly _sessionId = signal<string | null>(null);
  private readonly _messages = signal<ChatMessage[]>([]);
  private readonly _isLoading = signal(false);
  private readonly _isSubmittingPreview = signal(false);
  private readonly _errorBanner = signal<string | null>(null);
  private readonly _activePreview = signal<LeavePreview | null>(null);
  private readonly _pendingIdempotencyKey = signal<string | null>(null);
  private readonly _lastConfirmResult = signal<ConfirmLeaveResult | null>(null);

  readonly sessionId = this._sessionId.asReadonly();
  readonly messages = this._messages.asReadonly();
  readonly isLoading = this._isLoading.asReadonly();
  readonly isSubmittingPreview = this._isSubmittingPreview.asReadonly();
  readonly errorBanner = this._errorBanner.asReadonly();
  readonly activePreview = this._activePreview.asReadonly();
  readonly pendingIdempotencyKey = this._pendingIdempotencyKey.asReadonly();
  readonly lastConfirmResult = this._lastConfirmResult.asReadonly();
  readonly hasActivePreview = computed(() => this._activePreview() !== null);

  initSession(): void {
    if (this._sessionId()) {
      return;
    }
    this._isLoading.set(true);
    this._errorBanner.set(null);

    this.gateway
      .getCurrentSession()
      .pipe(
        catchError(() => this.gateway.createSession()),
        tap((session) => {
          this._sessionId.set(session.sessionId);
          this._messages.set(session.messages);
          const closedDraftIds = readClosedDraftIds();
          const lastWithPreview = [...session.messages]
            .reverse()
            .find(
              (m) =>
                m.kind === 'leave_preview' &&
                m.leavePreview &&
                !closedDraftIds.includes(m.leavePreview.draftId),
            );
          this._activePreview.set(lastWithPreview?.leavePreview ?? null);
        }),
        finalize(() => this._isLoading.set(false)),
      )
      .subscribe({
        error: (err: { message?: string }) => {
          this._errorBanner.set(err.message ?? 'Impossibile avviare la sessione di chat.');
        },
      });
  }

  startNewSession(): void {
    this._isLoading.set(true);
    this._errorBanner.set(null);
    this._activePreview.set(null);
    this._pendingIdempotencyKey.set(null);
    this._lastConfirmResult.set(null);

    this.gateway
      .createSession()
      .pipe(finalize(() => this._isLoading.set(false)))
      .subscribe({
        next: (session) => {
          this._sessionId.set(session.sessionId);
          this._messages.set(session.messages);
        },
        error: (err: { message?: string }) => {
          this._errorBanner.set(err.message ?? 'Impossibile creare una nuova sessione.');
        },
      });
  }

  sendMessage(rawText: string): void {
    const text = rawText.trim();
    if (!text || this._isLoading()) {
      return;
    }

    const userMsg: ChatMessage = {
      id: `local-user-${Date.now()}`,
      role: 'user',
      kind: 'info',
      text,
      createdAt: new Date().toISOString(),
      citations: [],
    };
    this._messages.update((prev) => [...prev, userMsg]);
    this._isLoading.set(true);
    this._errorBanner.set(null);

    const currentSessionId = this._sessionId();
    const ensureSession$ = currentSessionId
      ? of(currentSessionId)
      : this.gateway.createSession().pipe(
          tap((s) => this._sessionId.set(s.sessionId)),
          switchMap((s) => of(s.sessionId)),
        );

    ensureSession$
      .pipe(
        switchMap((sid) => this.gateway.sendMessage(sid, text)),
        finalize(() => this._isLoading.set(false)),
      )
      .subscribe({
        next: (reply) => {
          this._messages.update((prev) => [...prev, reply]);
          if (reply.kind === 'leave_preview' && reply.leavePreview) {
            this._activePreview.set(reply.leavePreview);
            this._pendingIdempotencyKey.set(null);
            this._lastConfirmResult.set(null);
          }
        },
        error: (err: { message?: string }) => {
          this._errorBanner.set(
            err.message ?? 'Si è verificato un problema durante l\'invio del messaggio.',
          );
        },
      });
  }

  updatePreview(input: LeavePreviewInput, onComplete?: (res: PreviewLeaveResult) => void): void {
    const trimmedNotes = input.notes?.trim() ?? '';
    if (trimmedNotes.length > MAX_LEAVE_NOTES_LENGTH) {
      const validationRes: PreviewLeaveResult = {
        outcome: 'validation_error',
        message: `Le note non possono superare ${MAX_LEAVE_NOTES_LENGTH} caratteri.`,
        fields: { notes: `massimo ${MAX_LEAVE_NOTES_LENGTH} caratteri` },
      };
      this._errorBanner.set(validationRes.message);
      onComplete?.(validationRes);
      return;
    }

    // Qualsiasi modifica dei parametri (anche le sole note) invalida l'eventuale chiave precedente.
    this._pendingIdempotencyKey.set(null);
    this._lastConfirmResult.set(null);
    this._errorBanner.set(null);
    this._isSubmittingPreview.set(true);

    this.gateway
      .previewLeaveRequest({
        ...input,
        sessionId: input.sessionId ?? this._sessionId() ?? undefined,
      })
      .pipe(finalize(() => this._isSubmittingPreview.set(false)))
      .subscribe({
        next: (res) => {
          if (res.outcome === 'preview') {
            const previous = this._activePreview();
            if (previous && previous.draftId !== res.preview.draftId) {
              markDraftClosed(previous.draftId);
            }
            this._activePreview.set(res.preview);
          } else {
            this._errorBanner.set(res.message);
          }
          onComplete?.(res);
        },
        error: (err: { message?: string }) => {
          const fallback: PreviewLeaveResult = {
            outcome: 'error',
            code: 'unexpected_error',
            message: err.message ?? 'Impossibile calcolare l\'anteprima della richiesta.',
          };
          this._errorBanner.set(fallback.message);
          onComplete?.(fallback);
        },
      });
  }

  confirmActivePreview(): void {
    const preview = this._activePreview();
    if (!preview || this._isSubmittingPreview()) {
      return;
    }

    // Se si ritenta dopo outcome_unconfirmed si riusa la STESSA Idempotency-Key.
    const idempotencyKey = this._pendingIdempotencyKey() ?? generateUuidV4();
    this._pendingIdempotencyKey.set(idempotencyKey);
    this._isSubmittingPreview.set(true);
    this._errorBanner.set(null);

    this.gateway
      .confirmLeaveRequest(preview.draftId, preview.previewDigest, idempotencyKey)
      .pipe(finalize(() => this._isSubmittingPreview.set(false)))
      .subscribe({
        next: (res) => {
          this._lastConfirmResult.set(res);

          if (res.outcome === 'created') {
            markDraftClosed(preview.draftId);
            this._activePreview.set(null);
            this._pendingIdempotencyKey.set(null);
            this._messages.update((prev) => [
              ...prev,
              {
                id: `confirm-${Date.now()}`,
                role: 'assistant',
                kind: 'info',
                text: res.message,
                createdAt: new Date().toISOString(),
                citations: [],
              },
            ]);
            return;
          }

          if (res.outcome === 'preview_mismatch') {
            // Mismatch: nuovo riepilogo e obbligo di nuova conferma con NUOVA Idempotency-Key.
            markDraftClosed(preview.draftId);
            this._activePreview.set(res.updatedPreview);
            this._pendingIdempotencyKey.set(null);
            this._errorBanner.set(res.message);
            return;
          }

          if (res.outcome === 'outcome_unconfirmed') {
            // Mantiene _pendingIdempotencyKey invariata per il retry sicuro entro 24h.
            this._errorBanner.set(res.message);
            return;
          }

          this._pendingIdempotencyKey.set(null);
          if (res.outcome === 'error' && res.code === 'draft_not_confirmable') {
            // Bozza già chiusa o scaduta: non va più riproposta (nemmeno dopo un reload).
            markDraftClosed(preview.draftId);
            this._activePreview.set(null);
          }
          this._errorBanner.set(res.message);
        },
        error: (err: { message?: string }) => {
          this._errorBanner.set(err.message ?? 'Errore durante la conferma della richiesta.');
        },
      });
  }

  cancelActivePreview(): void {
    const active = this._activePreview();
    if (!active) {
      return;
    }
    markDraftClosed(active.draftId);
    this._activePreview.set(null);
    this._pendingIdempotencyKey.set(null);
    this._lastConfirmResult.set(null);
    this._errorBanner.set(null);
    this._messages.update((prev) => [
      ...prev,
      {
        id: `cancel-${Date.now()}`,
        role: 'assistant',
        kind: 'info',
        text: 'Richiesta annullata: nessuna operazione è stata inviata a NEXUM.',
        createdAt: new Date().toISOString(),
        citations: [],
      },
    ]);
  }
}

function generateUuidV4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
