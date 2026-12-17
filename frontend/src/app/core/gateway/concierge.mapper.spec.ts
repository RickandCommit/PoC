import { HttpErrorResponse } from '@angular/common/http';
import {
  formatWarningMessage,
  mapApiErrorToUserMessage,
  mapAttendanceOverviewDto,
  mapLeavePreviewDto,
  toLeavePreviewRequestDto,
} from './concierge.mapper';

describe('concierge.mapper', () => {
  it('mappa overview mantenendo terminologia approvate già trascorse / fino a ieri e flag simulated', () => {
    const mapped = mapAttendanceOverviewDto({
      as_of_date: '2026-12-12',
      time_zone: 'Europe/Rome',
      balances: {
        available: true,
        simulated: true,
        reference_date: '2026-12-12',
        items: [
          {
            type: 'vacation',
            unit: 'days',
            accrued: 24,
            used: 12,
            approved_future: 2,
            pending: 1,
            available: 9,
          },
        ],
      },
      summary: {
        available: true,
        simulated: true,
        period: { from: '2026-01-01', to: '2026-12-31' },
        items: [
          {
            record_type: 'vacation',
            approved_past: {
              requests: 2,
              days: 5,
              hours_full_day: 40,
              hours_partial: 0,
            },
            approved_ongoing: {
              requests: 1,
              days: 3,
              hours_full_day: 24,
              hours_partial: 0,
              elapsed: { days: 1, hours_full_day: 8, hours_partial: 0 },
              remaining: { days: 2, hours_full_day: 16, hours_partial: 0 },
            },
            approved_future: { requests: 0, days: 0, hours_full_day: 0, hours_partial: 0 },
            pending: { past: { requests: 0 }, ongoing: { requests: 0 }, future: { requests: 1 } },
            rejected: { requests: 0 },
          },
        ],
      },
    });

    expect(mapped.balances.simulated).toBeTrue();
    expect(mapped.summary.items[0].approvedPast.label).toBe('approvate già trascorse');
    expect(mapped.summary.items[0].approvedOngoing.elapsed.label).toBe('fino a ieri');
  });

  it('gestisce warning sconosciuti in modo forward-compatible', () => {
    const known = formatWarningMessage({ code: 'zero_quantity' });
    const unknown = formatWarningMessage({ code: 'new_future_warning_2027' });

    expect(known.message).toContain('non lavorativi');
    expect(unknown.code).toBe('new_future_warning_2027');
    expect(unknown.message.length).toBeGreaterThan(10);
  });

  it('tronca le note al limite API v0.8 di 255 caratteri sia in request sia in preview', () => {
    const longNote = 'x'.repeat(300);
    const reqDto = toLeavePreviewRequestDto({
      recordType: 'vacation',
      allDay: true,
      startDate: '2027-02-01',
      endDate: '2027-02-02',
      notes: longNote,
    });
    const preview = mapLeavePreviewDto({
      draft_id: 'd1',
      record_type: 'vacation',
      all_day: true,
      start_date: '2027-02-01',
      end_date: '2027-02-02',
      start_time: null,
      end_time: null,
      time_zone: 'Europe/Rome',
      quantity: { days: 2, hours: 16 },
      status_on_create: 'pending',
      notes: longNote,
      preview_digest: 'a'.repeat(64),
    });

    expect(reqDto.notes?.length).toBe(255);
    expect(preview.notes?.length).toBe(255);
  });

  it('normalizza gli errori HTTP senza esporre codici HTTP numerici o stack trace all utente', () => {
    const err503 = new HttpErrorResponse({
      status: 503,
      error: {
        error: {
          code: 'outcome_unconfirmed',
          message: 'HTTP 503 timeout upstream stacktrace',
        },
      },
    });
    const mapped = mapApiErrorToUserMessage(err503);

    expect(mapped.code).toBe('outcome_unconfirmed');
    expect(mapped.message).not.toMatch(/\b(409|422|500|501|503)\b/);
    expect(mapped.message.toLowerCase()).not.toContain('stacktrace');
  });

  it('mappa forbidden, session_not_found e idempotency_key_required con messaggi sicuri', () => {
    const cases: { code: string; expectedSubstring: string }[] = [
      { code: 'forbidden', expectedSubstring: 'amministratori HR' },
      { code: 'session_not_found', expectedSubstring: 'sessione di chat' },
      { code: 'idempotency_key_required', expectedSubstring: 'Chiave di conferma' },
    ];

    for (const testCase of cases) {
      const mapped = mapApiErrorToUserMessage(
        new HttpErrorResponse({
          status: 400,
          error: { error: { code: testCase.code, message: 'HTTP 403 raw detail' } },
        }),
      );
      expect(mapped.code).toBe(testCase.code);
      expect(mapped.message).toContain(testCase.expectedSubstring);
      expect(mapped.message).not.toMatch(/\b(400|403|404)\b/);
    }
  });

  it('preferisce il messaggio italiano del backend e usa il testo statico solo come ripiego', () => {
    const withBackendMessage = mapApiErrorToUserMessage(
      new HttpErrorResponse({
        status: 409,
        error: { error: { code: 'draft_not_confirmable', message: 'Questa bozza è già stata inviata.' } },
      }),
    );
    expect(withBackendMessage.message).toBe('Questa bozza è già stata inviata.');

    const technical = mapApiErrorToUserMessage(
      new HttpErrorResponse({
        status: 409,
        error: { error: { code: 'draft_not_confirmable', message: 'HTTP 409 conflict' } },
      }),
    );
    expect(technical.message).toContain('bozza di richiesta');

    const empty = mapApiErrorToUserMessage(
      new HttpErrorResponse({ status: 500, error: { error: { code: 'codice_nuovo' } } }),
    );
    expect(empty.message).toBe('Operazione non completata. Riprova tra poco.');
  });
});
