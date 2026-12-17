import { ComponentFixture, TestBed, discardPeriodicTasks, fakeAsync, tick } from '@angular/core/testing';
import { BACKOFFICE_DOCUMENTS_GATEWAY } from '../../core/gateway/concierge.gateway';
import { MockConciergeGateway } from '../../core/gateway/mock-concierge.gateway';
import { BackofficePageComponent } from './backoffice-page.component';

describe('BackofficePageComponent', () => {
  let fixture: ComponentFixture<BackofficePageComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BackofficePageComponent],
      providers: [{ provide: BACKOFFICE_DOCUMENTS_GATEWAY, useClass: MockConciergeGateway }],
    }).compileComponents();

    fixture = TestBed.createComponent(BackofficePageComponent);
  });

  it('uses distinct badge-manual class for Manuale NEXUM separate from Indicizzato and Regolamento aziendale', fakeAsync(() => {
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const badges = Array.from(host.querySelectorAll('.ledger-table .pill-badge'));

    const manualBadge = badges.find((el) => el.textContent?.trim() === 'Manuale NEXUM');
    const policyBadge = badges.find((el) => el.textContent?.trim() === 'Regolamento aziendale');
    const readyBadges = badges.filter((el) => el.textContent?.trim() === 'Indicizzato');

    expect(manualBadge).toBeDefined();
    expect(manualBadge?.classList.contains('badge-manual')).toBeTrue();
    expect(manualBadge?.classList.contains('badge-success')).toBeFalse();

    expect(policyBadge).toBeDefined();
    expect(policyBadge?.classList.contains('badge-accent')).toBeTrue();

    expect(readyBadges.length).toBeGreaterThan(0);
    for (const badge of readyBadges) {
      expect(badge.classList.contains('badge-success')).toBeTrue();
    }
    discardPeriodicTasks();
  }));
});
