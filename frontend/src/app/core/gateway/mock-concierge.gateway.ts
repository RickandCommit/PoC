import { Injectable } from '@angular/core';
import { Observable, delay, map, of, throwError } from 'rxjs';
import {
  AttendanceOverview,
  AttendanceQuery,
  BalanceItem,
  ChatMessage,
  ChatSession,
  ConfirmLeaveResult,
  DocumentBucket,
  DocumentStatus,
  LeavePreview,
  LeavePreviewInput,
  LeaveRequestSummary,
  ManagedDocument,
  MAX_LEAVE_NOTES_LENGTH,
  MAX_UPLOAD_SIZE_BYTES,
  PreviewLeaveResult,
  SummaryItem,
  SummaryPeriodBucket,
} from '../models/concierge.models';
import { ConciergeGateway } from './concierge.gateway';

const MOCK_SESSION_STORAGE_KEY = 'nexum-mock-session-v2';
const MOCK_THINKING_DELAY_MS = 1500;

interface IdempotencyRecord {
  draftId: string;
  result: ConfirmLeaveResult;
}

interface PersistedMockState {
  sessionCounter: number;
  messageCounter: number;
  draftCounter: number;
  session: ChatSession;
  drafts: [string, LeavePreview][];
  requests?: LeaveRequestSummary[];
}

/**
 * Implementazione mock deterministica per sviluppo autonomo, unit test
 * e dimostrazione offline dei 3 flussi verticali della TB (API v0.8 + Regolamento Eggon).
 */
@Injectable()
export class MockConciergeGateway implements ConciergeGateway {
  private simulateUnavailable501 = false;
  private simulateMismatchOnNextConfirm = false;
  private simulateUnconfirmedOnNextConfirm = false;

  private sessionCounter = 1;
  private messageCounter = 1;
  private draftCounter = 1;

  private session: ChatSession = {
    sessionId: 'mock-session-1',
    startedAt: new Date().toISOString(),
    messages: [
      {
        id: 'mock-msg-welcome',
        role: 'assistant',
        kind: 'info',
        text: 'Ciao! Sono NEXUM Concierge. Posso aiutarti su regolamenti aziendali (ferie, permessi, malattia), manuale NEXUM, saldi personali e richieste di assenza.',
        createdAt: new Date().toISOString(),
        citations: [],
      },
    ],
  };

  private readonly drafts = new Map<string, LeavePreview>();
  private readonly idempotencyStore = new Map<string, IdempotencyRecord>();
  private requests: LeaveRequestSummary[] = this.createInitialRequests();

  constructor() {
    this.restoreState();
  }

  private documents: ManagedDocument[] = [
    {
      id: 'doc-policy-eggon',
      title: 'Regolamento aziendale EGGON (2025-10-13)',
      bucket: 'company_policy',
      version: 1,
      status: 'ready',
      availability: 'consultable',
      pageCount: 6,
      errorMessage: null,
      createdAt: '2026-12-09T09:00:00Z',
      readyAt: '2026-12-09T09:00:18Z',
    },
    {
      id: 'doc-manual-nexum-stub',
      title: 'Manuale Operativo NEXUM — Modulo Presenze',
      bucket: 'product_manual',
      version: 1,
      status: 'ready',
      availability: 'consultable',
      pageCount: 3,
      errorMessage: null,
      createdAt: '2026-12-09T09:05:00Z',
      readyAt: '2026-12-09T09:05:11Z',
    },
  ];

  setSimulateUnavailable501(enabled: boolean): void {
    this.simulateUnavailable501 = enabled;
  }

  triggerMismatchOnNextConfirm(): void {
    this.simulateMismatchOnNextConfirm = true;
  }

  triggerUnconfirmedOnNextConfirm(): void {
    this.simulateUnconfirmedOnNextConfirm = true;
  }

  createSession(): Observable<ChatSession> {
    this.sessionCounter += 1;
    this.session = {
      sessionId: `mock-session-${this.sessionCounter}`,
      startedAt: new Date().toISOString(),
      messages: [],
    };
    this.drafts.clear();
    this.idempotencyStore.clear();
    this.persistState();
    return of({ ...this.session, messages: [] }).pipe(delay(80));
  }

  getCurrentSession(): Observable<ChatSession> {
    return of({
      sessionId: this.session.sessionId,
      startedAt: this.session.startedAt,
      messages: [...this.session.messages],
    }).pipe(delay(50));
  }

  sendMessage(sessionId: string, message: string): Observable<ChatMessage> {
    const trimmed = message.trim();
    const userMsg: ChatMessage = {
      id: this.nextMessageId(),
      role: 'user',
      kind: 'info',
      text: trimmed,
      createdAt: new Date().toISOString(),
      citations: [],
    };
    this.session.messages = [...this.session.messages, userMsg];

    const reply = this.buildAssistantReply(sessionId, trimmed);
    this.session.messages = [...this.session.messages, reply];
    this.persistState();
    return of(reply).pipe(delay(MOCK_THINKING_DELAY_MS));
  }

  getAttendanceOverview(_query?: AttendanceQuery): Observable<AttendanceOverview> {
    void _query;
    const overview = this.buildMockOverview();
    return of(overview).pipe(delay(120));
  }

  previewLeaveRequest(input: LeavePreviewInput): Observable<PreviewLeaveResult> {
    return of(null).pipe(
      delay(120),
      map(() => this.evaluateLeavePreview(input)),
    );
  }

  confirmLeaveRequest(
    draftId: string,
    previewDigest: string,
    idempotencyKey: string,
  ): Observable<ConfirmLeaveResult> {
    return of(null).pipe(
      delay(140),
      map(() => this.resolveConfirmRequest(draftId, previewDigest, idempotencyKey)),
    );
  }

  private resolveConfirmRequest(
    draftId: string,
    previewDigest: string,
    idempotencyKey: string,
  ): ConfirmLeaveResult {
    const existing = this.idempotencyStore.get(idempotencyKey);
    if (existing) {
      return this.replayStoredConfirm(existing, draftId);
    }

    const draft = this.drafts.get(draftId);
    if (!draft) {
      return {
        outcome: 'error',
        code: 'draft_not_confirmable',
        message: 'Questa bozza di richiesta è scaduta o non è più confermabile.',
      };
    }

    if (this.simulateUnconfirmedOnNextConfirm) {
      const res = this.handleSimulatedUnconfirmed(draft, draftId, idempotencyKey);
      this.persistState();
      return res;
    }

    if (this.simulateMismatchOnNextConfirm || draft.previewDigest !== previewDigest) {
      const res = this.buildMismatchPreview(draft, draftId);
      this.persistState();
      return res;
    }

    const created = this.buildCreatedResult(draft, draftId);
    if (created.outcome === 'created') {
      this.recordCreatedRequest(created.request);
    }
    this.idempotencyStore.set(idempotencyKey, { draftId, result: created });
    this.persistState();
    return created;
  }

  private replayStoredConfirm(existing: IdempotencyRecord, draftId: string): ConfirmLeaveResult {
    if (existing.draftId !== draftId) {
      return {
        outcome: 'error',
        code: 'idempotency_key_reused',
        message: 'La chiave di conferma è già stata usata per un\'altra operazione.',
      };
    }
    if (existing.result.outcome === 'created') {
      return { ...existing.result, replayed: true };
    }
    return existing.result;
  }

  private handleSimulatedUnconfirmed(
    draft: LeavePreview,
    draftId: string,
    idempotencyKey: string,
  ): ConfirmLeaveResult {
    this.simulateUnconfirmedOnNextConfirm = false;
    const createdOnServer = this.buildCreatedResult(
      draft,
      draftId,
      'Richiesta registrata su NEXUM (in attesa di approvazione).',
    );
    if (createdOnServer.outcome === 'created') {
      this.recordCreatedRequest(createdOnServer.request);
    }
    // Simula creazione avvenuta su NEXUM ma risposta persa prima di arrivare al client:
    // al retry con la stessa Idempotency-Key tornerà replayed: true!
    this.idempotencyStore.set(idempotencyKey, { draftId, result: createdOnServer });
    return {
      outcome: 'outcome_unconfirmed',
      message:
        'Non è stato possibile ricevere conferma definitiva della registrazione. Riprova per verificare l\'esito senza creare duplicati.',
    };
  }

  private buildMismatchPreview(draft: LeavePreview, draftId: string): ConfirmLeaveResult {
    this.simulateMismatchOnNextConfirm = false;
    const updated: LeavePreview = {
      ...draft,
      previewDigest: `${draft.previewDigest.slice(0, 56)}deadbeef`,
      warnings: [
        ...draft.warnings,
        {
          code: 'overlapping_pending',
          message: 'Nel frattempo è stata inserita una richiesta parzialmente sovrapposta.',
        },
      ],
      overlaps: [
        ...draft.overlaps,
        {
          recordType: 'time_off',
          status: 'pending',
          startDate: draft.startDate,
          startTime: '14:00',
          endDate: draft.startDate,
          endTime: '16:00',
        },
      ],
    };
    this.drafts.set(draftId, updated);
    return {
      outcome: 'preview_mismatch',
      message:
        'I dati o le sovrapposizioni sono cambiati rispetto all\'ultimo riepilogo. Verifica i nuovi dettagli e conferma di nuovo.',
      updatedPreview: updated,
    };
  }

  private buildCreatedResult(
    draft: LeavePreview,
    draftId: string,
    customMessage?: string,
  ): ConfirmLeaveResult {
    const defaultMessage =
      draft.statusOnCreate === 'approved'
        ? 'Richiesta registrata e approvata automaticamente secondo le impostazioni aziendali.'
        : 'Richiesta registrata su NEXUM: in attesa di approvazione.';

    return {
      outcome: 'created',
      replayed: false,
      message: customMessage ?? defaultMessage,
      request: {
        id: `req-${draftId}`,
        recordType: draft.recordType,
        status: draft.statusOnCreate,
        allDay: draft.allDay,
        startDate: draft.startDate,
        endDate: draft.endDate,
        startTime: draft.startTime,
        endTime: draft.endTime,
        quantity: { ...draft.quantity },
        notes: draft.notes,
      },
    };
  }

  listDocuments(filters?: {
    bucket?: DocumentBucket;
    status?: DocumentStatus;
  }): Observable<ManagedDocument[]> {
    const filtered = this.documents.filter((doc) => {
      if (filters?.bucket && doc.bucket !== filters.bucket) {
        return false;
      }
      if (filters?.status && doc.status !== filters.status) {
        return false;
      }
      return true;
    });
    return of([...filtered]).pipe(delay(80));
  }

  uploadDocument(
    file: File,
    bucket: DocumentBucket,
    title?: string,
  ): Observable<ManagedDocument> {
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      return throwError(() => ({
        code: 'unsupported_media_type',
        message: 'Formato file non valido: carica esclusivamente documenti PDF.',
      }));
    }
    if (file.size === 0) {
      return throwError(() => ({
        code: 'empty_or_unreadable',
        message: 'Il file PDF selezionato risulta vuoto o danneggiato.',
      }));
    }
    if (file.size > MAX_UPLOAD_SIZE_BYTES) {
      return throwError(() => ({
        code: 'file_too_large',
        message: 'Il file supera la dimensione massima consentita di 10 MB.',
      }));
    }

    const docId = `doc-${Date.now()}`;
    const newDoc: ManagedDocument = {
      id: docId,
      title: title?.trim() || file.name.replace(/\.pdf$/i, ''),
      bucket,
      version: 1,
      status: 'pending',
      availability: 'not_consultable',
      pageCount: null,
      errorMessage: null,
      createdAt: new Date().toISOString(),
      readyAt: null,
    };
    this.documents = [newDoc, ...this.documents];

    // Simula avanzamento asincrono Solid Queue -> Docling Serve -> ready
    setTimeout(() => {
      this.documents = this.documents.map((d) =>
        d.id === docId ? { ...d, status: 'processing' } : d,
      );
    }, 600);
    setTimeout(() => {
      const corrupted = file.name.toLowerCase().includes('corrotto');
      this.documents = this.documents.map((d) =>
        d.id === docId
          ? corrupted
            ? {
                ...d,
                status: 'failed',
                availability: 'not_consultable',
                errorMessage: 'Impossibile estrarre testo dal PDF (file protetto o danneggiato).',
              }
            : {
                ...d,
                status: 'ready',
                availability: 'consultable',
                pageCount: 6,
                readyAt: new Date().toISOString(),
              }
          : d,
      );
    }, 1800);

    return of(newDoc).pipe(delay(120));
  }

  private buildAssistantReply(sessionId: string, rawText: string): ChatMessage {
    const q = rawText.toLowerCase();
    const handlers: ((query: string) => ChatMessage | null)[] = [
      (txt) => (txt.includes('malattia') ? this.replyMalattiaRag() : null),
      (txt) => (this.isManualQuery(txt) ? this.replyManualeRag() : null),
      (txt) => (this.isNoticeQuery(txt) ? this.replyPreavvisoRag() : null),
      (txt) => (this.isBalancesQuery(txt) ? this.replyBalances() : null),
      (txt) => (this.isPolicyDeniedQuery(txt) ? this.replyPolicyDenied() : null),
      (txt) => (this.isLeaveRequestQuery(txt) ? this.replyLeavePreview(sessionId, txt) : null),
      (txt) => (this.isClarificationQuery(txt) ? this.replyClarification() : null),
    ];

    for (const match of handlers) {
      const reply = match(q);
      if (reply) {
        return reply;
      }
    }

    return {
      id: this.nextMessageId(),
      role: 'assistant',
      kind: 'abstention',
      text: 'Non ho trovato informazioni verificabili nei documenti aziendali o nei manuali caricati per rispondere a questa domanda. Posso aiutarti su ferie, permessi, malattia o sull\'uso di NEXUM.',
      createdAt: new Date().toISOString(),
      citations: [],
    };
  }

  private isManualQuery(q: string): boolean {
    return q.includes('manuale') || q.includes('timbra') || q.includes('come si usa nexum');
  }

  private isNoticeQuery(q: string): boolean {
    return q.includes('preavviso') || q.includes('ritardo') || (q.includes('permesso') && q.includes('quanti'));
  }

  private isBalancesQuery(q: string): boolean {
    return q.includes('saldo') || q.includes('saldi') || q.includes('riepilogo') || q.includes('quante ferie');
  }

  private isPolicyDeniedQuery(q: string): boolean {
    return q.includes('domani') || q.includes('tra 2 giorni') || q.includes('preavviso insufficiente');
  }

  private isLeaveRequestQuery(q: string): boolean {
    return (
      q.includes('chiedi ferie') ||
      q.includes('richiedi') ||
      q.includes('ferie') ||
      q.includes('permesso')
    );
  }

  private isClarificationQuery(q: string): boolean {
    return q.includes('senza anno') || q.includes('prossimo mese');
  }

  private replyMalattiaRag(): ChatMessage {
    return {
      id: this.nextMessageId(),
      role: 'assistant',
      kind: 'rag',
      text: 'In caso di malattia devi avvisare tempestivamente il tuo responsabile e l\'amministrazione e trasmettere il certificato medico. Nota: tramite chat posso fornirti le regole informative del regolamento, mentre le richieste operative restano limitate a ferie e permessi.',
      createdAt: new Date().toISOString(),
      citations: [
        {
          documentId: 'doc-policy-eggon',
          title: 'Regolamento aziendale EGGON',
          version: 1,
          section: 'Malattia e giustificazione assenze',
          pageStart: 5,
          pageEnd: 5,
          sourceKind: 'company_policy',
          excerpt: 'Comunicazione immediata a responsabile e amministrazione con certificato medico.',
        },
      ],
    };
  }

  private replyManualeRag(): ChatMessage {
    return {
      id: this.nextMessageId(),
      role: 'assistant',
      kind: 'rag',
      text: 'Nel manuale operativo NEXUM (sezione Presenze), per consultare le richieste già inviate apri la sezione "Presenze → Elenco richieste" e filtra per periodo o stato.',
      createdAt: new Date().toISOString(),
      citations: [
        {
          documentId: 'doc-manual-nexum-stub',
          title: 'Manuale Operativo NEXUM — Modulo Presenze',
          version: 1,
          section: 'Consultazione richieste',
          pageStart: 2,
          pageEnd: 2,
          sourceKind: 'product_manual',
        },
      ],
    };
  }

  private replyPreavvisoRag(): ChatMessage {
    return {
      id: this.nextMessageId(),
      role: 'assistant',
      kind: 'rag',
      text: 'Secondo il regolamento aziendale Eggon: servono almeno 7 giorni solari di preavviso per ferie fino a 2 giorni (inclusi 2 giorni esatti) e per i permessi a ore, mentre per ferie superiori a 2 giorni servono almeno 30 giorni solari di preavviso.',
      createdAt: new Date().toISOString(),
      citations: [
        {
          documentId: 'doc-policy-eggon',
          title: 'Regolamento aziendale EGGON',
          version: 1,
          section: 'Ferie e permessi',
          pageStart: 5,
          pageEnd: 5,
          sourceKind: 'company_policy',
          excerpt: 'Preavviso minimo 7 gg solari (≤ 2 gg e permessi) / 30 gg solari (> 2 gg).',
        },
      ],
    };
  }

  private replyBalances(): ChatMessage {
    const overview = this.buildMockOverview();
    return {
      id: this.nextMessageId(),
      role: 'assistant',
      kind: 'balances',
      text: overview.balances.available
        ? 'Ecco la tua situazione aggiornata di saldi, riepilogo e richieste registrate su NEXUM.'
        : 'Al momento il servizio saldi e riepilogo di NEXUM non è disponibile; l\'elenco delle richieste resta consultabile.',
      createdAt: new Date().toISOString(),
      citations: [],
      attendance: overview,
    };
  }

  private replyPolicyDenied(): ChatMessage {
    return {
      id: this.nextMessageId(),
      role: 'assistant',
      kind: 'policy_denied',
      text: 'Non posso preparare la richiesta: per i permessi e le ferie fino a 2 giorni è richiesto un preavviso minimo di 7 giorni solari.',
      createdAt: new Date().toISOString(),
      citations: [
        {
          documentId: 'doc-policy-eggon',
          title: 'Regolamento aziendale EGGON',
          version: 1,
          section: 'Ferie e permessi',
          pageStart: 5,
          pageEnd: 5,
          sourceKind: 'company_policy',
        },
      ],
    };
  }

  private replyLeavePreview(sessionId: string, q: string): ChatMessage | null {
    const isPermit = q.includes('permesso');
    const evaluated = this.evaluateLeavePreview(
      isPermit
        ? {
            sessionId,
            recordType: 'time_off',
            allDay: false,
            startDate: '2027-02-16',
            endDate: '2027-02-16',
            startTime: '09:00',
            endTime: '12:00',
            notes: 'Permesso personale a ore',
          }
        : {
            sessionId,
            recordType: 'vacation',
            allDay: true,
            startDate: '2027-02-15',
            endDate: '2027-02-18',
            notes: q.includes('festivo') ? 'Richiesta su festività di prova' : 'Settimana ferie pianificata',
          },
    );
    if (evaluated.outcome !== 'preview') {
      return null;
    }

    const preview = q.includes('festivo')
      ? {
          ...evaluated.preview,
          quantity: { hours: 0, days: 0 },
          warnings: [
            {
              code: 'zero_quantity',
              message:
                'Il periodo selezionato ricade interamente in giorni non lavorativi (quantità pari a zero).',
            },
          ],
        }
      : evaluated.preview;

    this.drafts.set(preview.draftId, preview);
    return {
      id: this.nextMessageId(),
      role: 'assistant',
      kind: 'leave_preview',
      text: 'Ho preparato l\'anteprima tramite NEXUM. Controlla periodo, quantità, stato previsto ed eventuali segnalazioni prima di confermare.',
      createdAt: new Date().toISOString(),
      citations: [],
      leavePreview: preview,
    };
  }

  private replyClarification(): ChatMessage {
    return {
      id: this.nextMessageId(),
      role: 'assistant',
      kind: 'clarification',
      text: 'Per preparare l\'anteprima ho bisogno di qualche dettaglio in più: puoi indicare le date esatte (giorno, mese e anno) e se si tratta di ferie a giornata intera o di un permesso a ore?',
      createdAt: new Date().toISOString(),
      citations: [],
    };
  }

  private evaluateLeavePreview(input: LeavePreviewInput): PreviewLeaveResult {
    const trimmedNotes = input.notes?.trim() ?? '';
    const validationError = this.validateLeaveInput(input, trimmedNotes);
    if (validationError) {
      return validationError;
    }

    const { noticeDays, calendarDays } = this.computeCalendarSpan(input.startDate, input.endDate);
    const noticeError = this.checkNoticeRule(input.recordType, noticeDays, calendarDays);
    if (noticeError) {
      return noticeError;
    }

    const preview = this.buildDraftPreview(input, trimmedNotes, calendarDays);
    this.drafts.set(preview.draftId, preview);
    this.persistState();
    return { outcome: 'preview', preview };
  }

  private validateLeaveInput(
    input: LeavePreviewInput,
    trimmedNotes: string,
  ): PreviewLeaveResult | null {
    if (trimmedNotes.length > MAX_LEAVE_NOTES_LENGTH) {
      return {
        outcome: 'validation_error',
        message: `Le note non possono superare ${MAX_LEAVE_NOTES_LENGTH} caratteri.`,
        fields: { notes: `massimo ${MAX_LEAVE_NOTES_LENGTH} caratteri` },
      };
    }

    if (input.recordType === 'vacation' && !input.allDay) {
      return {
        outcome: 'validation_error',
        message: 'Le richieste di ferie possono essere inserite solo a giornata intera.',
        fields: { all_day: 'obbligatoria per ferie' },
      };
    }

    const start = new Date(`${input.startDate}T00:00:00Z`);
    const end = new Date(`${input.endDate}T00:00:00Z`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
      return {
        outcome: 'validation_error',
        message: 'La data finale deve essere uguale o successiva alla data iniziale.',
        fields: { end_date: 'non valida rispetto alla data iniziale' },
      };
    }

    return input.allDay ? null : this.validatePartialDayInput(input);
  }

  private validatePartialDayInput(input: LeavePreviewInput): PreviewLeaveResult | null {
    if (input.startDate !== input.endDate) {
      return {
        outcome: 'validation_error',
        message: 'Un permesso a ore deve riferirsi a una singola giornata.',
        fields: { end_date: 'deve coincidere con la data del permesso' },
      };
    }
    const hours = this.computeHoursSpan(input.startTime ?? '09:00', input.endTime ?? '13:00');
    if (hours <= 0) {
      return {
        outcome: 'validation_error',
        message: "L'ora di fine deve essere successiva all'ora di inizio.",
        fields: { time_end: "deve essere successiva all'ora di inizio" },
      };
    }
    return null;
  }

  private computeHoursSpan(startTime: string, endTime: string): number {
    const [sh, sm] = startTime.split(':').map(Number);
    const [eh, em] = endTime.split(':').map(Number);
    if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) {
      return 0;
    }
    const diffMinutes = eh * 60 + em - (sh * 60 + sm);
    return Math.round((diffMinutes / 60) * 100) / 100;
  }

  private computeCalendarSpan(
    startDate: string,
    endDate: string,
  ): { noticeDays: number; calendarDays: number } {
    const start = new Date(`${startDate}T00:00:00Z`);
    const end = new Date(`${endDate}T00:00:00Z`);
    const todayUtc = new Date();
    todayUtc.setUTCHours(0, 0, 0, 0);
    const msPerDay = 86_400_000;
    return {
      noticeDays: Math.floor((start.getTime() - todayUtc.getTime()) / msPerDay),
      calendarDays: Math.floor((end.getTime() - start.getTime()) / msPerDay) + 1,
    };
  }

  private checkNoticeRule(
    recordType: 'vacation' | 'time_off',
    noticeDays: number,
    calendarDays: number,
  ): PreviewLeaveResult | null {
    const requiredNoticeDays = recordType === 'time_off' || calendarDays <= 2 ? 7 : 30;
    if (noticeDays >= requiredNoticeDays) {
      return null;
    }

    return {
      outcome: 'policy_denied',
      message: `Preavviso insufficiente: sono richiesti almeno ${requiredNoticeDays} giorni solari di anticipo (rilevati ${Math.max(noticeDays, 0)} giorni).`,
      rule: `${requiredNoticeDays} giorni solari`,
      citation: {
        documentId: 'doc-policy-eggon',
        title: 'Regolamento aziendale EGGON',
        version: 1,
        section: 'Ferie e permessi',
        pageStart: 5,
        pageEnd: 5,
        sourceKind: 'company_policy',
      },
    };
  }

  private buildDraftPreview(
    input: LeavePreviewInput,
    trimmedNotes: string,
    calendarDays: number,
  ): LeavePreview {
    const draftId = `draft-${this.draftCounter++}`;
    const times = this.resolvePreviewTimes(input, calendarDays);
    const overlapData = this.buildOverlapState(input, calendarDays);
    return {
      draftId,
      recordType: input.recordType,
      allDay: input.allDay,
      startDate: input.startDate,
      endDate: times.endDate,
      startTime: times.startTime,
      endTime: times.endTime,
      timeZone: 'Europe/Rome',
      quantity: times.quantity,
      statusOnCreate: 'pending',
      warnings: overlapData.warnings,
      overlaps: overlapData.overlaps,
      notes: trimmedNotes.length > 0 ? trimmedNotes : null,
      previewDigest: draftId.padEnd(64, 'a'),
    };
  }

  private resolvePreviewTimes(
    input: LeavePreviewInput,
    calendarDays: number,
  ): {
    endDate: string;
    startTime: string | null;
    endTime: string | null;
    quantity: { days: number | null; hours: number };
  } {
    if (input.allDay) {
      return {
        endDate: input.endDate,
        startTime: null,
        endTime: null,
        quantity: { days: calendarDays, hours: calendarDays * 8 },
      };
    }
    const startTime = input.startTime ?? '09:00';
    const endTime = input.endTime ?? '13:00';
    return {
      endDate: input.startDate,
      startTime,
      endTime,
      quantity: { days: null, hours: this.computeHoursSpan(startTime, endTime) },
    };
  }

  private buildOverlapState(
    input: LeavePreviewInput,
    calendarDays: number,
  ): Pick<LeavePreview, 'warnings' | 'overlaps'> {
    if (!input.allDay || calendarDays < 4) {
      return { warnings: [], overlaps: [] };
    }
    return {
      warnings: [
        {
          code: 'overlapping_pending',
          message: 'La richiesta si sovrappone parzialmente a un permesso in attesa.',
        },
      ],
      overlaps: [
        {
          recordType: 'time_off',
          status: 'pending',
          startDate: input.startDate,
          startTime: '15:00',
          endDate: input.startDate,
          endTime: '17:00',
        },
      ],
    };
  }

  private recordCreatedRequest(request: LeaveRequestSummary): void {
    if (!this.requests.some((r) => r.id === request.id)) {
      this.requests = [request, ...this.requests];
    }
  }

  private buildMockOverview(): AttendanceOverview {
    const today = new Date().toISOString().slice(0, 10);
    if (this.simulateUnavailable501) {
      return {
        asOfDate: today,
        timeZone: 'Europe/Rome',
        balances: {
          available: false,
          simulated: false,
          reason: 'balances_unavailable',
          unavailableMessage: 'I saldi ferie e permessi non sono al momento disponibili su NEXUM.',
          items: [],
        },
        summary: {
          available: false,
          simulated: false,
          reason: 'summary_unavailable',
          unavailableMessage: 'Il riepilogo delle assenze non è al momento disponibile su NEXUM.',
          items: [],
        },
        requests: {
          available: true,
          items: [],
          pagination: { page: 1, perPage: 20, totalPages: 1 },
        },
      };
    }

    const periodTo = this.resolveSummaryEndDate();
    return {
      asOfDate: today,
      timeZone: 'Europe/Rome',
      balances: {
        available: true,
        simulated: false,
        referenceDate: today,
        items: [
          this.computeBalanceItem('vacation', 'days', 24, today),
          this.computeBalanceItem('time_off', 'hours', 40, today),
        ],
      },
      summary: {
        available: true,
        simulated: false,
        period: { from: '2026-01-01', to: periodTo },
        items: [
          this.computeSummaryItem('vacation', today),
          this.computeSummaryItem('time_off', today),
        ],
      },
      requests: {
        available: true,
        items: [...this.requests],
        pagination: { page: 1, perPage: 20, totalPages: 1 },
      },
    };
  }

  private resolveSummaryEndDate(): string {
    let maxYear = 2026;
    for (const r of this.requests) {
      const yr = Number(r.endDate.slice(0, 4));
      if (!Number.isNaN(yr) && yr > maxYear) {
        maxYear = yr;
      }
    }
    return `${maxYear}-12-31`;
  }

  private computeBalanceItem(
    type: 'vacation' | 'time_off',
    unit: 'days' | 'hours',
    accrued: number,
    today: string,
  ): BalanceItem {
    const matching = this.requests.filter((r) => r.recordType === type);
    const used = this.sumUnit(
      matching.filter((r) => r.status === 'approved' && r.endDate < today),
      unit,
    );
    const approvedFuture = this.sumUnit(
      matching.filter((r) => r.status === 'approved' && r.endDate >= today),
      unit,
    );
    const pending = this.sumUnit(
      matching.filter((r) => r.status === 'pending'),
      unit,
    );
    return {
      type,
      unit,
      accrued,
      used,
      approvedFuture,
      pending,
      available: Math.max(0, accrued - used - approvedFuture - pending),
    };
  }

  private sumUnit(items: LeaveRequestSummary[], unit: 'days' | 'hours'): number {
    return items.reduce((acc, r) => {
      const value = unit === 'days' ? (r.quantity.days ?? 0) : r.quantity.hours;
      return acc + value;
    }, 0);
  }

  private computeSummaryItem(type: 'vacation' | 'time_off', today: string): SummaryItem {
    const matching = this.requests.filter((r) => r.recordType === type);
    const past = matching.filter((r) => r.status === 'approved' && r.endDate < today);
    const ongoing = matching.filter(
      (r) => r.status === 'approved' && r.startDate <= today && r.endDate >= today,
    );
    const future = matching.filter((r) => r.status === 'approved' && r.startDate > today);
    return {
      recordType: type,
      approvedPast: this.toSummaryBucket(past),
      approvedOngoing: {
        ...this.toSummaryBucket(ongoing),
        elapsed: { days: 0, hoursFullDay: 0, hoursPartial: 0 },
        remaining: { days: 0, hoursFullDay: 0, hoursPartial: 0 },
      },
      approvedFuture: this.toSummaryBucket(future),
      pending: {
        past: { requests: matching.filter((r) => r.status === 'pending' && r.endDate < today).length },
        ongoing: {
          requests: matching.filter(
            (r) => r.status === 'pending' && r.startDate <= today && r.endDate >= today,
          ).length,
        },
        future: {
          requests: matching.filter((r) => r.status === 'pending' && r.startDate > today).length,
        },
      },
      rejected: { requests: matching.filter((r) => r.status === 'rejected').length },
    };
  }

  private toSummaryBucket(items: LeaveRequestSummary[]): SummaryPeriodBucket {
    return items.reduce<SummaryPeriodBucket>(
      (acc, r) => ({
        requests: acc.requests + 1,
        days: acc.days + (r.quantity.days ?? 0),
        hoursFullDay: acc.hoursFullDay + (r.allDay ? r.quantity.hours : 0),
        hoursPartial: acc.hoursPartial + (r.allDay ? 0 : r.quantity.hours),
      }),
      { requests: 0, days: 0, hoursFullDay: 0, hoursPartial: 0 },
    );
  }

  private createInitialRequests(): LeaveRequestSummary[] {
    return [
      {
        id: 'req-mock-1',
        recordType: 'vacation',
        status: 'approved',
        allDay: true,
        startDate: '2026-08-10',
        endDate: '2026-08-21',
        startTime: null,
        endTime: null,
        quantity: { days: 10, hours: 80 },
        notes: 'Ferie estive',
      },
      {
        id: 'req-mock-2',
        recordType: 'time_off',
        status: 'approved',
        allDay: false,
        startDate: '2026-11-12',
        endDate: '2026-11-12',
        startTime: '14:00',
        endTime: '18:00',
        quantity: { days: null, hours: 4 },
        notes: 'Visita medica',
      },
    ];
  }

  private nextMessageId(): string {
    this.messageCounter += 1;
    return `mock-msg-${this.messageCounter}`;
  }

  private restoreState(): void {
    try {
      const raw = globalThis.sessionStorage?.getItem(MOCK_SESSION_STORAGE_KEY);
      if (!raw) {
        return;
      }
      const parsed = JSON.parse(raw) as Partial<PersistedMockState>;
      if (!parsed.session?.sessionId || !Array.isArray(parsed.session.messages)) {
        return;
      }
      this.session = parsed.session;
      this.sessionCounter = typeof parsed.sessionCounter === 'number' ? parsed.sessionCounter : 1;
      this.messageCounter = typeof parsed.messageCounter === 'number' ? parsed.messageCounter : 1;
      this.draftCounter = typeof parsed.draftCounter === 'number' ? parsed.draftCounter : 1;
      this.restoreDrafts(parsed.drafts);
      this.restoreRequests(parsed.requests);
    } catch {
      // Storage non disponibile o corrotto: mantieni stato iniziale.
    }
  }

  private restoreRequests(items?: LeaveRequestSummary[]): void {
    if (Array.isArray(items) && items.length > 0) {
      this.requests = items;
    }
  }

  private restoreDrafts(entries?: [string, LeavePreview][]): void {
    if (!Array.isArray(entries)) {
      return;
    }
    this.drafts.clear();
    for (const [key, value] of entries) {
      if (typeof key === 'string' && value?.draftId) {
        this.drafts.set(key, value);
      }
    }
  }

  private persistState(): void {
    try {
      const payload: PersistedMockState = {
        sessionCounter: this.sessionCounter,
        messageCounter: this.messageCounter,
        draftCounter: this.draftCounter,
        session: this.session,
        drafts: Array.from(this.drafts.entries()),
        requests: this.requests,
      };
      globalThis.sessionStorage?.setItem(MOCK_SESSION_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignora errori di quota o storage non disponibile.
    }
  }
}
