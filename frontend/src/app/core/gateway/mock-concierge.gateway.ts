import { Injectable } from '@angular/core';
import { Observable, delay, map, of, throwError } from 'rxjs';
import {
  AttendanceOverview,
  AttendanceQuery,
  ChatMessage,
  ChatSession,
  ConfirmLeaveResult,
  DocumentBucket,
  DocumentStatus,
  LeavePreview,
  LeavePreviewInput,
  ManagedDocument,
  MAX_LEAVE_NOTES_LENGTH,
  MAX_UPLOAD_SIZE_BYTES,
  PreviewLeaveResult,
} from '../models/concierge.models';
import { ConciergeGateway } from './concierge.gateway';

interface IdempotencyRecord {
  draftId: string;
  result: ConfirmLeaveResult;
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
      title: 'Manuale Operativo NEXUM — Modulo Presenze (Stub)',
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
    return of(reply).pipe(delay(160));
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
      return this.handleSimulatedUnconfirmed(draft, draftId, idempotencyKey);
    }

    if (this.simulateMismatchOnNextConfirm || draft.previewDigest !== previewDigest) {
      return this.buildMismatchPreview(draft, draftId);
    }

    const created = this.buildCreatedResult(draft, draftId);
    this.idempotencyStore.set(idempotencyKey, { draftId, result: created });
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
    return q.includes('chiedi ferie') || q.includes('richiedi') || q.includes('ferie');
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
        ? 'Ecco i tuoi saldi e il riepilogo assenze recuperati da NEXUM. Nota: i valori dell\'ambiente di test sono contrassegnati come dati simulati.'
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
    const evaluated = this.evaluateLeavePreview({
      sessionId,
      recordType: 'vacation',
      allDay: true,
      startDate: '2027-01-18',
      endDate: '2027-01-21',
      notes: q.includes('festivo') ? 'Richiesta su festività di prova' : 'Settimana ferie pianificata',
    });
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

    const start = new Date(`${input.startDate}T00:00:00Z`);
    const end = new Date(`${input.endDate}T00:00:00Z`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
      return {
        outcome: 'validation_error',
        message: 'La data finale deve essere uguale o successiva alla data iniziale.',
        fields: { end_date: 'non valida rispetto alla data iniziale' },
      };
    }
    return null;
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
    const hasOverlap = calendarDays >= 4;
    return {
      draftId,
      recordType: input.recordType,
      allDay: input.allDay,
      startDate: input.startDate,
      endDate: input.endDate,
      startTime: input.allDay ? null : (input.startTime ?? '09:00'),
      endTime: input.allDay ? null : (input.endTime ?? '13:00'),
      timeZone: 'Europe/Rome',
      quantity: input.allDay ? { days: calendarDays, hours: calendarDays * 8 } : { days: null, hours: 4 },
      statusOnCreate: input.recordType === 'time_off' ? 'approved' : 'pending',
      warnings: hasOverlap
        ? [
            {
              code: 'overlapping_pending',
              message: 'La richiesta si sovrappone parzialmente a un permesso in attesa.',
            },
          ]
        : [],
      overlaps: hasOverlap
        ? [
            {
              recordType: 'time_off',
              status: 'pending',
              startDate: input.startDate,
              startTime: '15:00',
              endDate: input.startDate,
              endTime: '17:00',
            },
          ]
        : [],
      notes: trimmedNotes.length > 0 ? trimmedNotes : null,
      previewDigest: draftId.padEnd(64, 'a'),
    };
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

    return {
      asOfDate: today,
      timeZone: 'Europe/Rome',
      balances: {
        available: true,
        simulated: true,
        referenceDate: today,
        items: [
          {
            type: 'vacation',
            unit: 'days',
            accrued: 24,
            used: 12,
            approvedFuture: 2,
            pending: 2,
            available: 8,
          },
          {
            type: 'time_off',
            unit: 'hours',
            accrued: 40,
            used: 16,
            approvedFuture: 0,
            pending: 2,
            available: 22,
          },
        ],
      },
      summary: {
        available: true,
        simulated: true,
        period: { from: '2026-01-01', to: '2026-12-31' },
        items: [
          {
            recordType: 'vacation',
            approvedPast: {
              requests: 2,
              days: 7,
              hoursFullDay: 56,
              hoursPartial: 0,
              label: 'Ferie approvate già trascorse',
            },
            approvedOngoing: {
              requests: 1,
              days: 3,
              hoursFullDay: 24,
              hoursPartial: 0,
              elapsed: {
                days: 1,
                hoursFullDay: 8,
                hoursPartial: 0,
                label: 'fino a ieri',
              },
              remaining: {
                days: 2,
                hoursFullDay: 16,
                hoursPartial: 0,
              },
            },
            approvedFuture: {
              requests: 1,
              days: 2,
              hoursFullDay: 16,
              hoursPartial: 0,
            },
            pending: { past: { requests: 0 }, ongoing: { requests: 0 }, future: { requests: 1 } },
            rejected: { requests: 1 },
          },
        ],
      },
      requests: {
        available: true,
        items: [
          {
            id: 'req-mock-1',
            recordType: 'vacation',
            status: 'pending',
            allDay: true,
            startDate: '2027-01-04',
            endDate: '2027-01-05',
            startTime: null,
            endTime: null,
            quantity: { days: 2, hours: 16 },
            notes: 'Ponte inizio anno',
          },
        ],
        pagination: { page: 1, perPage: 20, totalPages: 1 },
      },
    };
  }

  private nextMessageId(): string {
    this.messageCounter += 1;
    return `mock-msg-${this.messageCounter}`;
  }
}
