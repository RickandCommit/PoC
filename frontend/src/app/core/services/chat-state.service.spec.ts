import { TestBed, fakeAsync, tick } from '@angular/core/testing';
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
    mockGateway = new MockConciergeGateway();
    TestBed.configureTestingModule({
      providers: [
        ChatStateService,
        { provide: CHAT_CONCIERGE_GATEWAY, useValue: mockGateway },
      ],
    });
    service = TestBed.inject(ChatStateService);
  });

  it('ripristina la sessione iniziale e gestisce citazioni RAG su malattia (UC2)', fakeAsync(() => {
    service.initSession();
    tick(100);
    expect(service.sessionId()).toBe('mock-session-1');

    service.sendMessage('Come funziona la malattia in azienda?');
    tick(200);

    const last = service.messages()[service.messages().length - 1];
    expect(last.kind).toBe('rag');
    expect(last.citations.length).toBe(1);
    expect(last.citations[0].sourceKind).toBe('company_policy');
  }));

  it('mantiene la stessa Idempotency-Key su outcome_unconfirmed e ottiene replayed=true al retry', fakeAsync(() => {
    service.initSession();
    tick(100);

    service.sendMessage('Vorrei chiedere ferie dal 18 al 21 gennaio');
    tick(200);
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
    tick(200);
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
});
