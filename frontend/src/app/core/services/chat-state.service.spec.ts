import { Injector } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { of } from 'rxjs';
import { ChatMessage, LeavePreview } from '../models/concierge.models';
import { CHAT_CONCIERGE_GATEWAY } from '../gateway/concierge.gateway';
import { MockConciergeGateway } from '../gateway/mock-concierge.gateway';
import { ChatStateService } from './chat-state.service';

function addDaysIso(daysFromToday: number): string {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + daysFromToday);
  return date.toISOString().slice(0, 10);
}

describe('ChatStateService (via CHAT_CONCIERGE_GATEWAY)', () => {
  let service: ChatStateService;
  let mockGateway: MockConciergeGateway;

  beforeEach(() => {
    sessionStorage.removeItem('nexum-mock-session-v2');
    localStorage.removeItem('concierge.closedDraftIds');
    mockGateway = new MockConciergeGateway();
    TestBed.configureTestingModule({
      providers: [
        ChatStateService,
        { provide: CHAT_CONCIERGE_GATEWAY, useValue: mockGateway },
      ],
    });
    service = TestBed.inject(ChatStateService);
  });

  afterEach(() => {
    sessionStorage.removeItem('nexum-mock-session-v2');
    localStorage.removeItem('concierge.closedDraftIds');
  });

  it('ripristina la sessione iniziale e gestisce citazioni RAG su malattia (UC2)', fakeAsync(() => {
    service.initSession();
    tick(100);
    expect(service.sessionId()).toBe('mock-session-1');

    service.sendMessage('Come funziona la malattia in azienda?');
    tick(1600);

    const last = service.messages()[service.messages().length - 1];
    expect(last.kind).toBe('rag');
    expect(last.citations.length).toBe(1);
    expect(last.citations[0].sourceKind).toBe('company_policy');
  }));

  it('mantiene la stessa Idempotency-Key su outcome_unconfirmed e ottiene replayed=true al retry', fakeAsync(() => {
    service.initSession();
    tick(100);

    service.sendMessage('Vorrei chiedere ferie dal 18 al 21 gennaio');
    tick(1600);
    expect(service.activePreview()).not.toBeNull();

    mockGateway.triggerUnconfirmedOnNextConfirm();
    service.confirmActivePreview();
    tick(200);

    const firstKey = service.pendingIdempotencyKey();
    expect(firstKey).toBeTruthy();
    expect(service.lastConfirmResult()?.outcome).toBe('outcome_unconfirmed');
    expect(service.activePreview()).not.toBeNull();

    service.confirmActivePreview();
    tick(200);

    expect(service.lastConfirmResult()?.outcome).toBe('created');
    if (service.lastConfirmResult()?.outcome === 'created') {
      expect((service.lastConfirmResult() as { outcome: 'created'; replayed: boolean }).replayed).toBeTrue();
    }
    expect(service.activePreview()).toBeNull();
    expect(service.pendingIdempotencyKey()).toBeNull();
  }));

  it('azzera la Idempotency-Key su preview_mismatch e richiede nuova conferma', fakeAsync(() => {
    service.initSession();
    tick(100);

    service.sendMessage('Richiedi ferie');
    tick(1600);
    const oldDigest = service.activePreview()?.previewDigest;

    mockGateway.triggerMismatchOnNextConfirm();
    service.confirmActivePreview();
    tick(200);

    expect(service.lastConfirmResult()?.outcome).toBe('preview_mismatch');
    expect(service.pendingIdempotencyKey()).toBeNull();
    expect(service.activePreview()?.previewDigest).not.toBe(oldDigest);
  }));

  it('rifiuta note oltre 255 caratteri in updatePreview', fakeAsync(() => {
    service.initSession();
    tick(100);

    let outcome = '';
    service.updatePreview(
      {
        recordType: 'vacation',
        allDay: true,
        startDate: '2027-02-10',
        endDate: '2027-02-11',
        notes: 'a'.repeat(260),
      },
      (res) => {
        outcome = res.outcome;
      },
    );

    expect(outcome).toBe('validation_error');
  }));

  it('accetta note al limite esatto di 255 caratteri e rifiuta 256 caratteri', fakeAsync(() => {
    service.initSession();
    tick(100);

    let validOutcome = '';
    service.updatePreview(
      {
        recordType: 'vacation',
        allDay: true,
        startDate: addDaysIso(10),
        endDate: addDaysIso(11),
        notes: 'a'.repeat(255),
      },
      (res) => {
        validOutcome = res.outcome;
      },
    );
    tick(150);
    expect(validOutcome).toBe('preview');

    let overflowOutcome = '';
    service.updatePreview(
      {
        recordType: 'vacation',
        allDay: true,
        startDate: addDaysIso(10),
        endDate: addDaysIso(11),
        notes: 'a'.repeat(256),
      },
      (res) => {
        overflowOutcome = res.outcome;
      },
    );
    expect(overflowOutcome).toBe('validation_error');
  }));

  it('applica la soglia preavviso 7 gg per ferie di esattamente 2 giorni e 30 gg per ferie di 3 giorni', fakeAsync(() => {
    service.initSession();
    tick(100);

    let twoDaysOutcome = '';
    service.updatePreview(
      {
        recordType: 'vacation',
        allDay: true,
        startDate: addDaysIso(10),
        endDate: addDaysIso(11),
      },
      (res) => {
        twoDaysOutcome = res.outcome;
      },
    );
    tick(150);
    expect(twoDaysOutcome).toBe('preview');

    let threeDaysOutcome = '';
    service.updatePreview(
      {
        recordType: 'vacation',
        allDay: true,
        startDate: addDaysIso(10),
        endDate: addDaysIso(12),
      },
      (res) => {
        threeDaysOutcome = res.outcome;
      },
    );
    tick(150);
    expect(threeDaysOutcome).toBe('policy_denied');
  }));

  it('vincola le ferie a giornata intera e calcola le ore reali per i permessi a ore', fakeAsync(() => {
    service.initSession();
    tick(100);

    let invalidVacationOutcome = '';
    service.updatePreview(
      {
        recordType: 'vacation',
        allDay: false,
        startDate: addDaysIso(12),
        endDate: addDaysIso(12),
        startTime: '09:00',
        endTime: '12:00',
      },
      (res) => {
        invalidVacationOutcome = res.outcome;
      },
    );
    tick(150);
    expect(invalidVacationOutcome).toBe('validation_error');

    let permitOutcome = '';
    service.updatePreview(
      {
        recordType: 'time_off',
        allDay: false,
        startDate: addDaysIso(12),
        endDate: addDaysIso(12),
        startTime: '09:00',
        endTime: '11:30',
      },
      (res) => {
        permitOutcome = res.outcome;
      },
    );
    tick(150);
    expect(permitOutcome).toBe('preview');
    expect(service.activePreview()?.quantity).toEqual({ days: null, hours: 2.5 });
  }));

  it('aggiorna saldi e richieste registrate dopo la conferma di una richiesta di ferie', fakeAsync(() => {
    service.initSession();
    tick(100);

    service.sendMessage('Richiedi ferie dal 15 al 18 febbraio 2027');
    tick(1600);
    expect(service.activePreview()).not.toBeNull();

    service.confirmActivePreview();
    tick(200);

    let updatedAvailable: number | undefined;
    let totalRequests = 0;
    mockGateway.getAttendanceOverview().subscribe((overview) => {
      updatedAvailable = overview.balances.items.find((i) => i.type === 'vacation')?.available;
      totalRequests = overview.requests.items.length;
    });
    tick(150);

    expect(updatedAvailable).toBe(10);
    expect(totalRequests).toBe(3);
  }));

  it('non riapre al reload una bozza già confermata o annullata', fakeAsync(() => {
    service.initSession();
    tick(100);
    service.sendMessage('Richiedi ferie dal 15 al 18 febbraio 2027');
    tick(1600);
    const draftId = service.activePreview()?.draftId;
    expect(draftId).toBeTruthy();

    service.cancelActivePreview();
    expect(JSON.parse(localStorage.getItem('concierge.closedDraftIds') ?? '[]')).toContain(draftId);

    const preview = { draftId } as LeavePreview;
    const stubMessages = [
      { id: 'm1', role: 'assistant', kind: 'leave_preview', text: '', createdAt: '', citations: [], leavePreview: preview },
    ] as ChatMessage[];
    const reloaded = Injector.create({
      providers: [
        {
          provide: CHAT_CONCIERGE_GATEWAY,
          useValue: {
            getCurrentSession: () => of({ sessionId: 's', startedAt: '', messages: stubMessages }),
          },
        },
        { provide: ChatStateService, useClass: ChatStateService },
      ],
    }).get(ChatStateService);
    reloaded.initSession();
    tick(10);
    expect(reloaded.activePreview()).toBeNull();
  }));
});
