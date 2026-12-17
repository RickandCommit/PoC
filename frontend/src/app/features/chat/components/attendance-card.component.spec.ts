import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AttendanceOverview } from '../../../core/models/concierge.models';
import { AttendanceCardComponent } from './attendance-card.component';

const MOCK_OVERVIEW: AttendanceOverview = {
  asOfDate: '2026-12-15',
  timeZone: 'Europe/Rome',
  balances: {
    available: true,
    simulated: false,
    items: [
      {
        type: 'vacation',
        unit: 'days',
        accrued: 24,
        used: 10,
        approvedFuture: 0,
        pending: 2,
        available: 12,
      },
      {
        type: 'time_off',
        unit: 'hours',
        accrued: 40,
        used: 4,
        approvedFuture: 0,
        pending: 0,
        available: 36,
      },
    ],
  },
  summary: {
    available: true,
    simulated: false,
    period: { from: '2026-01-01', to: '2026-12-31' },
    items: [
      {
        recordType: 'time_off',
        approvedPast: { requests: 1, days: 0, hoursFullDay: 0, hoursPartial: 4 },
        approvedOngoing: {
          requests: 0,
          days: 0,
          hoursFullDay: 0,
          hoursPartial: 0,
          elapsed: { days: 0, hoursFullDay: 0, hoursPartial: 0 },
          remaining: { days: 0, hoursFullDay: 0, hoursPartial: 0 },
        },
        approvedFuture: { requests: 0, days: 0, hoursFullDay: 0, hoursPartial: 0 },
        pending: { past: { requests: 0 }, ongoing: { requests: 0 }, future: { requests: 0 } },
        rejected: { requests: 0 },
      },
    ],
  },
  requests: {
    available: true,
    items: [
      {
        id: 'req-3',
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
    ],
    pagination: { page: 1, perPage: 20, totalPages: 1 },
  },
};

describe('AttendanceCardComponent', () => {
  let fixture: ComponentFixture<AttendanceCardComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AttendanceCardComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(AttendanceCardComponent);
    fixture.componentRef.setInput('overview', MOCK_OVERVIEW);
    fixture.detectChanges();
  });

  it('uses masculine labels for Permessi, hides simulated badge, and aligns quantities cleanly', () => {
    const host = fixture.nativeElement as HTMLElement;
    const text = host.textContent ?? '';

    expect(text).not.toContain('Dati simulati');
    expect(text).toContain('Maturati');
    expect(text).toContain('Usati');
    expect(text).toContain('Approvati trascorsi');
    expect(text).toContain('4 ore');
    expect(text).toContain('Permesso');
    expect(text).not.toContain('0 gg');
  });

  it('caps Richieste recenti to 2 items initially and expands/collapses via toggle button', () => {
    const overviewWithThreeRequests: AttendanceOverview = {
      ...MOCK_OVERVIEW,
      requests: {
        ...MOCK_OVERVIEW.requests,
        items: [
          ...MOCK_OVERVIEW.requests.items,
          {
            id: 'req-4',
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
            id: 'req-5',
            recordType: 'vacation',
            status: 'pending',
            allDay: true,
            startDate: '2026-12-28',
            endDate: '2026-12-29',
            startTime: null,
            endTime: null,
            quantity: { days: 2, hours: 16 },
            notes: 'Ponte di fine anno',
          },
        ],
      },
    };

    fixture.componentRef.setInput('overview', overviewWithThreeRequests);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelectorAll('.activity-row').length).toBe(2);

    const toggleBtn = host.querySelector('.show-more-btn') as HTMLButtonElement;
    expect(toggleBtn).not.toBeNull();
    expect(toggleBtn.textContent?.trim()).toBe('Mostra tutte (3)');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');

    toggleBtn.click();
    fixture.detectChanges();
    expect(host.querySelectorAll('.activity-row').length).toBe(3);
    expect(toggleBtn.textContent?.trim()).toBe('Mostra meno');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');

    toggleBtn.click();
    fixture.detectChanges();
    expect(host.querySelectorAll('.activity-row').length).toBe(2);
    expect(toggleBtn.textContent?.trim()).toBe('Mostra tutte (3)');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
  });

  it('mostra l\'avviso "Dati di prova" solo quando saldi o riepilogo sono simulati', () => {
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-testid="simulated-banner"]')).toBeNull();

    fixture.componentRef.setInput('overview', {
      ...MOCK_OVERVIEW,
      balances: { ...MOCK_OVERVIEW.balances, simulated: true },
    });
    fixture.detectChanges();
    const banner = host.querySelector('[data-testid="simulated-banner"]');
    expect(banner?.textContent).toContain('Dati di prova');

    fixture.componentRef.setInput('overview', {
      ...MOCK_OVERVIEW,
      summary: { ...MOCK_OVERVIEW.summary, simulated: true },
    });
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="simulated-banner"]')).not.toBeNull();
  });
});
