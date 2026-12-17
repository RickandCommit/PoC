import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { AttendanceOverviewDto, LeavePreviewDto, ManagedDocumentDto } from '../dto/concierge.dto';
import {
  AttendanceOverview,
  ChatSession,
  ConfirmLeaveResult,
  ManagedDocument,
  MAX_LEAVE_NOTES_LENGTH,
  PreviewLeaveResult,
} from '../models/concierge.models';
import { RoleService } from '../services/role.service';
import { ConciergeGateway } from './concierge.gateway';
import { HttpConciergeGateway } from './http-concierge.gateway';
import { MockConciergeGateway } from './mock-concierge.gateway';

const BASE_URL = environment.apiBaseUrl;

function buildPreviewDto(overrides: Partial<LeavePreviewDto> = {}): LeavePreviewDto {
  return {
    draft_id: 'draft-101',
    record_type: 'vacation',
    all_day: true,
    start_date: '2027-03-08',
    end_date: '2027-03-09',
    start_time: null,
    end_time: null,
    time_zone: 'Europe/Rome',
    quantity: { days: 2, hours: 16 },
    status_on_create: 'pending',
    warnings: [],
    overlaps: [],
    notes: 'Settimana bianca',
    preview_digest: 'a'.repeat(64),
    ...overrides,
  };
}

function buildOverviewDto(overrides: Partial<AttendanceOverviewDto> = {}): AttendanceOverviewDto {
  return {
    as_of_date: '2026-12-16',
    time_zone: 'Europe/Rome',
    balances: {
      available: true,
      simulated: true,
      reference_date: '2026-12-16',
      items: [
        {
          type: 'vacation',
          unit: 'days',
          accrued: 24,
          used: 10,
          approved_future: 2,
          pending: 1,
          available: 11,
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
          approved_past: { requests: 2, days: 5, hours_full_day: 40, hours_partial: 0 },
          approved_ongoing: {
            requests: 1,
            days: 2,
            hours_full_day: 16,
            hours_partial: 0,
            elapsed: { days: 1, hours_full_day: 8, hours_partial: 0 },
            remaining: { days: 1, hours_full_day: 8, hours_partial: 0 },
          },
          approved_future: { requests: 0, days: 0, hours_full_day: 0, hours_partial: 0 },
          pending: { past: { requests: 0 }, ongoing: { requests: 0 }, future: { requests: 1 } },
          rejected: { requests: 0 },
        },
      ],
    },
    requests: {
      available: true,
      items: [
        {
          id: 'req-1',
          record_type: 'vacation',
          status: 'pending',
          all_day: true,
          start_date: '2027-03-08',
          end_date: '2027-03-09',
          start_time: null,
          end_time: null,
          quantity: { hours: 16, days: 2 },
          notes: 'Ponte di marzo',
        },
      ],
      pagination: { page: 1, per_page: 10, total_pages: 1 },
    },
    ...overrides,
  };
}

function buildDocumentDto(overrides: Partial<ManagedDocumentDto> = {}): ManagedDocumentDto {
  return {
    id: 'doc-1',
    title: 'Regolamento aziendale EGGON',
    bucket: 'company_policy',
    version: 1,
    status: 'ready',
    availability: 'consultable',
    page_count: 6,
    error_message: null,
    created_at: '2026-12-15T10:00:00Z',
    ready_at: '2026-12-15T10:00:12Z',
    ...overrides,
  };
}

function futureMondayIso(minDaysAhead = 45): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + minDaysAhead);
  while (date.getUTCDay() !== 1) {
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return date.toISOString().slice(0, 10);
}

describe('HttpConciergeGateway', () => {
  let gateway: HttpConciergeGateway;
  let httpTesting: HttpTestingController;
  let roleService: RoleService;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), HttpConciergeGateway],
    });
    gateway = TestBed.inject(HttpConciergeGateway);
    httpTesting = TestBed.inject(HttpTestingController);
    roleService = TestBed.inject(RoleService);
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('crea una sessione chat via POST /chat/sessions', () => {
    let result: ChatSession | undefined;
    gateway.createSession().subscribe((session) => (result = session));

    const req = httpTesting.expectOne(`${BASE_URL}/chat/sessions`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({});
    req.flush(
      { session_id: 'sess-new', started_at: '2026-12-16T09:00:00Z' },
      { status: 201, statusText: 'Created' },
    );

    expect(result).toEqual({
      sessionId: 'sess-new',
      startedAt: '2026-12-16T09:00:00Z',
      messages: [],
    });
  });

  it('recupera la sessione corrente via GET /chat/sessions/current mappando citazioni, saldi e anteprima', () => {
    let result: ChatSession | undefined;
    gateway.getCurrentSession().subscribe((session) => (result = session));

    const req = httpTesting.expectOne(`${BASE_URL}/chat/sessions/current`);
    expect(req.request.method).toBe('GET');
    req.flush({
      session_id: 'sess-cur',
      started_at: '2026-12-16T08:00:00Z',
      messages: [
        {
          message_id: 'm1',
          role: 'assistant',
          kind: 'leave_preview',
          reply: 'Ho preparato la bozza della richiesta.',
          created_at: '2026-12-16T08:01:00Z',
          citations: [
            {
              document_id: 'doc-1',
              title: 'Regolamento aziendale EGGON',
              version: 1,
              section: 'Ferie e Permessi',
              page_start: 5,
              page_end: 5,
              source_kind: 'company_policy',
              excerpt: 'Preavviso minimo 7 giorni solari.',
            },
          ],
          balances: buildOverviewDto(),
          summary: buildOverviewDto().summary,
          leave_preview: buildPreviewDto(),
        },
      ],
    });

    expect(result?.sessionId).toBe('sess-cur');
    expect(result?.messages.length).toBe(1);
    expect(result?.messages[0].citations[0].sourceKind).toBe('company_policy');
    expect(result?.messages[0].attendance?.balances.items[0].available).toBe(11);
    expect(result?.messages[0].leavePreview?.draftId).toBe('draft-101');
  });

  it('invia un messaggio via POST /chat/messages e normalizza errori 404/503', () => {
    let replyText = '';
    gateway.sendMessage('sess-1', 'Quanti giorni di preavviso servono?').subscribe((msg) => {
      replyText = msg.text;
    });

    const reqOk = httpTesting.expectOne(`${BASE_URL}/chat/messages`);
    expect(reqOk.request.method).toBe('POST');
    expect(reqOk.request.body).toEqual({
      session_id: 'sess-1',
      message: 'Quanti giorni di preavviso servono?',
    });
    reqOk.flush({
      session_id: 'sess-1',
      message_id: 'msg-2',
      kind: 'info',
      reply: 'Servono almeno 7 giorni solari.',
      citations: [],
    });
    expect(replyText).toBe('Servono almeno 7 giorni solari.');

    let err404: { code: string; message: string } | undefined;
    gateway.sendMessage('missing', 'ciao').subscribe({ error: (err) => (err404 = err) });
    const req404 = httpTesting.expectOne(`${BASE_URL}/chat/messages`);
    req404.flush(
      { error: { code: 'session_not_found', message: 'HTTP 404 Not Found' } },
      { status: 404, statusText: 'Not Found' },
    );
    expect(err404?.code).toBe('session_not_found');
    expect(err404?.message).toContain('sessione di chat');
    expect(err404?.message).not.toContain('404');

    let err503: { code: string; message: string } | undefined;
    gateway.sendMessage('sess-1', 'ciao').subscribe({ error: (err) => (err503 = err) });
    const req503 = httpTesting.expectOne(`${BASE_URL}/chat/messages`);
    req503.flush(
      { error: { code: 'llm_unavailable', message: 'Il servizio di risposta automatica è momentaneamente fermo.' } },
      { status: 503, statusText: 'Service Unavailable' },
    );
    expect(err503?.code).toBe('llm_unavailable');
    expect(err503?.message).toContain('risposta automatica');
  });

  it('recupera /attendance/overview con query snake_case e gestisce sezioni 501 degraded', () => {
    let overview: AttendanceOverview | undefined;
    gateway
      .getAttendanceOverview({
        year: 2026,
        from: '2026-01-01',
        to: '2026-12-31',
        page: 2,
        perPage: 5,
        status: 'pending',
        recordType: 'vacation',
      })
      .subscribe((res) => (overview = res));

    const req = httpTesting.expectOne((r) => r.url === `${BASE_URL}/attendance/overview`);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('year')).toBe('2026');
    expect(req.request.params.get('per_page')).toBe('5');
    expect(req.request.params.get('record_type')).toBe('vacation');
    expect(req.request.params.get('status')).toBe('pending');
    req.flush(
      buildOverviewDto({
        balances: {
          available: false,
          reason: 'not_supported_in_production',
          unavailable_message: 'Saldi non disponibili in produzione su NEXUM.',
        },
      }),
    );

    expect(overview?.balances.available).toBeFalse();
    expect(overview?.balances.reason).toBe('not_supported_in_production');
    expect(overview?.summary.items[0].approvedPast.label).toBe('approvate già trascorse');
    expect(overview?.requests.items[0].allDay).toBeTrue();
  });

  it('invia anteprima /leave_requests/preview troncando le note a 255 caratteri e gestisce 422/409', () => {
    let previewRes: PreviewLeaveResult | undefined;
    gateway
      .previewLeaveRequest({
        sessionId: 'sess-1',
        recordType: 'vacation',
        allDay: true,
        startDate: '2027-03-08',
        endDate: '2027-03-09',
        notes: 'n'.repeat(300),
      })
      .subscribe((res) => (previewRes = res));

    const reqOk = httpTesting.expectOne(`${BASE_URL}/leave_requests/preview`);
    expect(reqOk.request.method).toBe('POST');
    expect(reqOk.request.body.notes.length).toBe(MAX_LEAVE_NOTES_LENGTH);
    reqOk.flush(buildPreviewDto());
    expect(previewRes?.outcome).toBe('preview');

    let policyDenied: PreviewLeaveResult | undefined;
    gateway
      .previewLeaveRequest({
        recordType: 'vacation',
        allDay: true,
        startDate: '2026-12-17',
        endDate: '2026-12-17',
      })
      .subscribe((res) => (policyDenied = res));

    const req422 = httpTesting.expectOne(`${BASE_URL}/leave_requests/preview`);
    req422.flush(
      {
        error: {
          code: 'policy_denied',
          message: 'Preavviso insufficiente.',
          rule: 'notice_lt_7_days',
          citation: {
            document_id: 'doc-1',
            title: 'Regolamento aziendale EGGON',
            version: 1,
            section: 'Ferie e Permessi',
            page_start: 5,
            page_end: 5,
            source_kind: 'company_policy',
          },
        },
      },
      { status: 422, statusText: 'Unprocessable Content' },
    );
    expect(policyDenied?.outcome).toBe('policy_denied');
    if (policyDenied?.outcome === 'policy_denied') {
      expect(policyDenied.rule).toBe('notice_lt_7_days');
      expect(policyDenied.citation?.pageStart).toBe(5);
    }

    let dupRes: PreviewLeaveResult | undefined;
    gateway
      .previewLeaveRequest({
        recordType: 'vacation',
        allDay: true,
        startDate: '2027-03-08',
        endDate: '2027-03-09',
      })
      .subscribe((res) => (dupRes = res));

    const reqDup = httpTesting.expectOne(`${BASE_URL}/leave_requests/preview`);
    reqDup.flush(
      {
        error: {
          code: 'duplicate_request',
          message: 'Richiesta duplicata',
          existing_request: {
            id: 'req-existing',
            record_type: 'vacation',
            status: 'pending',
            start_date: '2027-03-08',
            end_date: '2027-03-09',
            quantity: { hours: 16, days: 2 },
          },
        },
      },
      { status: 409, statusText: 'Conflict' },
    );
    expect(dupRes?.outcome).toBe('duplicate_request');

    let valRes: PreviewLeaveResult | undefined;
    gateway
      .previewLeaveRequest({
        recordType: 'time_off',
        allDay: false,
        startDate: '2027-03-08',
        endDate: '2027-03-08',
        startTime: '12:00',
        endTime: '10:00',
      })
      .subscribe((res) => (valRes = res));

    const reqVal = httpTesting.expectOne(`${BASE_URL}/leave_requests/preview`);
    reqVal.flush(
      {
        error: {
          code: 'validation_failed',
          message: 'Intervallo non valido',
          fields: { end_time: 'deve essere successiva all orario iniziale' },
        },
      },
      { status: 422, statusText: 'Unprocessable Content' },
    );
    expect(valRes?.outcome).toBe('validation_error');

    let incompleteRes: PreviewLeaveResult | undefined;
    gateway
      .previewLeaveRequest({
        recordType: 'vacation',
        allDay: true,
        startDate: '2027-03-08',
        endDate: '2027-03-09',
      })
      .subscribe((res) => (incompleteRes = res));

    const reqIncomplete = httpTesting.expectOne(`${BASE_URL}/leave_requests/preview`);
    reqIncomplete.flush(
      { error: { code: 'profile_incomplete', message: 'Profilo incompleto' } },
      { status: 422, statusText: 'Unprocessable Content' },
    );
    expect(incompleteRes?.outcome).toBe('error');
  });

  it('conferma via POST /leave_requests/confirm con Idempotency-Key e gestisce replay, 409 mismatch, 503 e rete', () => {
    let createdRes: ConfirmLeaveResult | undefined;
    gateway.confirmLeaveRequest('draft-101', 'a'.repeat(64), 'idem-1').subscribe((res) => {
      createdRes = res;
    });

    const reqOk = httpTesting.expectOne(`${BASE_URL}/leave_requests/confirm`);
    expect(reqOk.request.method).toBe('POST');
    expect(reqOk.request.headers.get('Idempotency-Key')).toBe('idem-1');
    expect(reqOk.request.body).toEqual({ draft_id: 'draft-101', preview_digest: 'a'.repeat(64) });
    reqOk.flush(
      {
        request: {
          id: 'req-created',
          record_type: 'vacation',
          status: 'pending',
          all_day: true,
          start_date: '2027-03-08',
          end_date: '2027-03-09',
          quantity: { hours: 16, days: 2 },
        },
        replayed: true,
        message: 'Richiesta già registrata (replay idempotente).',
      },
      { status: 201, statusText: 'Created' },
    );
    expect(createdRes?.outcome).toBe('created');
    if (createdRes?.outcome === 'created') {
      expect(createdRes.replayed).toBeTrue();
    }

    let mismatchRes: ConfirmLeaveResult | undefined;
    gateway.confirmLeaveRequest('draft-101', 'old', 'idem-2').subscribe((res) => {
      mismatchRes = res;
    });
    const req409 = httpTesting.expectOne(`${BASE_URL}/leave_requests/confirm`);
    req409.flush(
      {
        error: {
          code: 'preview_mismatch',
          message: 'Dati cambiati',
          updated_preview: buildPreviewDto({ preview_digest: 'b'.repeat(64) }),
        },
      },
      { status: 409, statusText: 'Conflict' },
    );
    expect(mismatchRes?.outcome).toBe('preview_mismatch');
    if (mismatchRes?.outcome === 'preview_mismatch') {
      expect(mismatchRes.updatedPreview.previewDigest).toBe('b'.repeat(64));
    }

    let unconfirmedRes: ConfirmLeaveResult | undefined;
    gateway.confirmLeaveRequest('draft-101', 'b'.repeat(64), 'idem-3').subscribe((res) => {
      unconfirmedRes = res;
    });
    const req503 = httpTesting.expectOne(`${BASE_URL}/leave_requests/confirm`);
    req503.flush(
      { error: { code: 'outcome_unconfirmed', message: 'Timeout NEXUM' } },
      { status: 503, statusText: 'Service Unavailable' },
    );
    expect(unconfirmedRes?.outcome).toBe('outcome_unconfirmed');

    let netRes: ConfirmLeaveResult | undefined;
    gateway.confirmLeaveRequest('draft-101', 'b'.repeat(64), 'idem-4').subscribe((res) => {
      netRes = res;
    });
    const reqNet = httpTesting.expectOne(`${BASE_URL}/leave_requests/confirm`);
    reqNet.error(new ProgressEvent('error'));
    expect(netRes?.outcome).toBe('outcome_unconfirmed');
  });

  it('invia X-User-Role su /backoffice/documents (admin vs employee) e mappa 403 forbidden', () => {
    roleService.setRole('hr_admin');
    let docs: ManagedDocument[] = [];
    gateway
      .listDocuments({ bucket: 'company_policy', status: 'ready' })
      .subscribe((res) => (docs = res));

    const reqAdmin = httpTesting.expectOne((r) => r.url === `${BASE_URL}/backoffice/documents`);
    expect(reqAdmin.request.method).toBe('GET');
    expect(reqAdmin.request.headers.get('X-User-Role')).toBe('admin');
    expect(reqAdmin.request.params.get('bucket')).toBe('company_policy');
    expect(reqAdmin.request.params.get('status')).toBe('ready');
    reqAdmin.flush({ documents: [buildDocumentDto()] });
    expect(docs.length).toBe(1);
    expect(docs[0].bucket).toBe('company_policy');

    roleService.setRole('employee');
    let err403: { code: string; message: string } | undefined;
    gateway.listDocuments().subscribe({ error: (err) => (err403 = err) });

    const reqEmployee = httpTesting.expectOne(`${BASE_URL}/backoffice/documents`);
    expect(reqEmployee.request.headers.get('X-User-Role')).toBe('employee');
    reqEmployee.flush(
      { error: { code: 'forbidden', message: 'HTTP 403 Forbidden' } },
      { status: 403, statusText: 'Forbidden' },
    );
    expect(err403?.code).toBe('forbidden');
    expect(err403?.message).toContain('amministratori HR');
  });

  it('carica documenti PDF via multipart POST /backoffice/documents con X-User-Role e gestisce 413/415/422', () => {
    roleService.setRole('hr_admin');
    const pdf = new File(['%PDF-1.4'], 'regolamento.pdf', { type: 'application/pdf' });
    let uploaded: ManagedDocument | undefined;
    gateway.uploadDocument(pdf, 'company_policy', '  Regolamento 2026  ').subscribe((doc) => {
      uploaded = doc;
    });

    const reqOk = httpTesting.expectOne(`${BASE_URL}/backoffice/documents`);
    expect(reqOk.request.method).toBe('POST');
    expect(reqOk.request.headers.get('X-User-Role')).toBe('admin');
    expect(reqOk.request.headers.has('Content-Type')).toBeFalse();
    expect(reqOk.request.body instanceof FormData).toBeTrue();
    const formData = reqOk.request.body as FormData;
    expect(formData.get('bucket')).toBe('company_policy');
    expect(formData.get('title')).toBe('Regolamento 2026');
    expect((formData.get('file') as File).name).toBe('regolamento.pdf');
    reqOk.flush(
      { document: buildDocumentDto({ status: 'pending', availability: 'not_consultable' }) },
      { status: 202, statusText: 'Accepted' },
    );
    expect(uploaded?.status).toBe('pending');
    expect(uploaded?.availability).toBe('not_consultable');

    const errorCodes: [number, string][] = [
      [413, 'file_too_large'],
      [415, 'unsupported_media_type'],
      [422, 'bucket_unknown'],
    ];
    for (const [status, code] of errorCodes) {
      let caught: { code: string; message: string } | undefined;
      gateway.uploadDocument(pdf, 'company_policy').subscribe({ error: (e) => (caught = e) });
      const reqErr = httpTesting.expectOne(`${BASE_URL}/backoffice/documents`);
      reqErr.flush({ error: { code, message: `Error ${status}` } }, { status, statusText: 'Err' });
      expect(caught?.code).toBe(code);
      expect(caught?.message).not.toContain(String(status));
    }
  });
});

describe('ConciergeGateway contract (LSP)', () => {
  it('MockConciergeGateway soddisfa le invarianti di dominio del contratto', fakeAsync(() => {
    sessionStorage.clear();
    const mock = TestBed.configureTestingModule({
      providers: [MockConciergeGateway],
    }).inject(MockConciergeGateway) as ConciergeGateway;

    let session: ChatSession | undefined;
    mock.createSession().subscribe((s) => (session = s));
    tick(200);
    expect(session?.sessionId).toBeTruthy();

    let messageText = '';
    mock.sendMessage(session!.sessionId, 'Quanti giorni di preavviso?').subscribe((m) => {
      messageText = m.text;
    });
    tick(2000);
    expect(messageText.length).toBeGreaterThan(0);

    let overview: AttendanceOverview | undefined;
    mock.getAttendanceOverview().subscribe((o) => (overview = o));
    tick(200);
    expect(overview?.asOfDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(overview?.balances.items.length).toBeGreaterThan(0);

    const start = futureMondayIso(45);
    let previewRes: PreviewLeaveResult | undefined;
    mock
      .previewLeaveRequest({
        sessionId: session!.sessionId,
        recordType: 'vacation',
        allDay: true,
        startDate: start,
        endDate: start,
        notes: 'Contratto LSP',
      })
      .subscribe((r) => (previewRes = r));
    tick(200);
    expect(previewRes?.outcome).toBe('preview');

    if (previewRes?.outcome === 'preview') {
      let confirmRes: ConfirmLeaveResult | undefined;
      mock
        .confirmLeaveRequest(
          previewRes.preview.draftId,
          previewRes.preview.previewDigest,
          'lsp-idem-1',
        )
        .subscribe((r) => (confirmRes = r));
      tick(200);
      expect(confirmRes?.outcome).toBe('created');
    }

    let docs: ManagedDocument[] = [];
    mock.listDocuments().subscribe((d) => (docs = d));
    tick(200);
    expect(docs.length).toBeGreaterThan(0);
  }));

  it('HttpConciergeGateway soddisfa le stesse invarianti di dominio del contratto', () => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), HttpConciergeGateway, RoleService],
    });
    const httpTesting = TestBed.inject(HttpTestingController);
    const roleService = TestBed.inject(RoleService);
    roleService.setRole('hr_admin');
    const gateway: ConciergeGateway = TestBed.inject(HttpConciergeGateway);

    let session: ChatSession | undefined;
    gateway.createSession().subscribe((s) => (session = s));
    httpTesting
      .expectOne(`${BASE_URL}/chat/sessions`)
      .flush({ session_id: 's-lsp', started_at: '2026-12-16T10:00:00Z' });
    expect(session?.sessionId).toBe('s-lsp');

    let messageText = '';
    gateway.sendMessage('s-lsp', 'Quanti giorni di preavviso?').subscribe((m) => {
      messageText = m.text;
    });
    httpTesting.expectOne(`${BASE_URL}/chat/messages`).flush({
      session_id: 's-lsp',
      message_id: 'm-lsp',
      kind: 'info',
      reply: '7 giorni solari.',
      citations: [],
    });
    expect(messageText.length).toBeGreaterThan(0);

    let overview: AttendanceOverview | undefined;
    gateway.getAttendanceOverview().subscribe((o) => (overview = o));
    httpTesting.expectOne(`${BASE_URL}/attendance/overview`).flush(buildOverviewDto());
    expect(overview?.asOfDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(overview?.balances.items.length).toBeGreaterThan(0);

    let previewRes: PreviewLeaveResult | undefined;
    gateway
      .previewLeaveRequest({
        sessionId: 's-lsp',
        recordType: 'vacation',
        allDay: true,
        startDate: '2027-03-08',
        endDate: '2027-03-09',
      })
      .subscribe((r) => (previewRes = r));
    httpTesting.expectOne(`${BASE_URL}/leave_requests/preview`).flush(buildPreviewDto());
    expect(previewRes?.outcome).toBe('preview');

    if (previewRes?.outcome === 'preview') {
      let confirmRes: ConfirmLeaveResult | undefined;
      gateway
        .confirmLeaveRequest(
          previewRes.preview.draftId,
          previewRes.preview.previewDigest,
          'lsp-idem-2',
        )
        .subscribe((r) => (confirmRes = r));
      httpTesting.expectOne(`${BASE_URL}/leave_requests/confirm`).flush({
        request: {
          id: 'req-lsp',
          record_type: 'vacation',
          status: 'pending',
          all_day: true,
          start_date: '2027-03-08',
          end_date: '2027-03-09',
          quantity: { hours: 16, days: 2 },
        },
        replayed: false,
        message: 'Richiesta registrata.',
      });
      expect(confirmRes?.outcome).toBe('created');
    }

    let docs: ManagedDocument[] = [];
    gateway.listDocuments().subscribe((d) => (docs = d));
    httpTesting.expectOne(`${BASE_URL}/backoffice/documents`).flush({
      documents: [buildDocumentDto()],
    });
    expect(docs.length).toBeGreaterThan(0);

    httpTesting.verify();
  });
});
