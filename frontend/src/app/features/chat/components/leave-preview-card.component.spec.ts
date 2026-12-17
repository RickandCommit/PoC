import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LeavePreview, LeavePreviewInput } from '../../../core/models/concierge.models';
import { LeavePreviewCardComponent } from './leave-preview-card.component';

const MOCK_PREVIEW: LeavePreview = {
  draftId: 'draft-1',
  recordType: 'vacation',
  allDay: true,
  startDate: '2027-02-15',
  endDate: '2027-02-18',
  startTime: null,
  endTime: null,
  timeZone: 'Europe/Rome',
  quantity: { days: 4, hours: 32 },
  statusOnCreate: 'pending',
  warnings: [],
  overlaps: [],
  notes: 'Ferie invernali',
  previewDigest: 'a'.repeat(64),
};

describe('LeavePreviewCardComponent', () => {
  let fixture: ComponentFixture<LeavePreviewCardComponent>;
  let component: LeavePreviewCardComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LeavePreviewCardComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(LeavePreviewCardComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('preview', MOCK_PREVIEW);
    fixture.detectChanges();
  });

  it('locks Ferie to Giornata intera and switches to A ore when Permesso is selected', () => {
    component.openEdit();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const hoursBtn = host.querySelector('#btn-mode-hours') as HTMLButtonElement;
    expect(component.isVacation()).toBeTrue();
    expect(component.editAllDay()).toBeTrue();
    expect(hoursBtn.disabled).toBeTrue();
    expect(host.querySelector('#preview-start-time')).toBeNull();

    const permitBtn = host.querySelector('#btn-type-timeoff') as HTMLButtonElement;
    permitBtn.click();
    fixture.detectChanges();

    expect(component.isVacation()).toBeFalse();
    expect(component.editAllDay()).toBeFalse();
    expect(hoursBtn.disabled).toBeFalse();
    expect(component.editEndDate()).toBe(component.editStartDate());
    expect(host.querySelector('#preview-single-date')).not.toBeNull();
    expect(host.querySelector('#preview-start-time')).not.toBeNull();

    let emitted: LeavePreviewInput | undefined;
    component.updateDraft.subscribe((val) => {
      emitted = val;
    });
    component.submitEdit();
    expect(emitted?.recordType).toBe('time_off');
    expect(emitted?.allDay).toBeFalse();
    expect(emitted?.endDate).toBe('2027-02-15');
  });

  it('deduplicates overlapping warning when overlaps array is already present', () => {
    const previewWithOverlap: LeavePreview = {
      ...MOCK_PREVIEW,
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
          startDate: '2027-02-15',
          startTime: '15:00',
          endDate: '2027-02-15',
          endTime: '17:00',
        },
      ],
    };

    fixture.componentRef.setInput('preview', previewWithOverlap);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const warningBanners = host.querySelectorAll('.notice-warning');
    expect(warningBanners.length).toBe(1);
    expect(warningBanners[0].textContent).toContain('Sovrapposizione rilevata');
    expect(warningBanners[0].textContent).toContain('Permesso (in attesa): 2027-02-15 · 15:00 – 17:00');
  });

  it('mostra solo i giorni (senza ore ipotetiche) nella durata live delle ferie', () => {
    component.openEdit();
    component.editStartDate.set('2027-02-15');
    component.editEndDate.set('2027-02-17');
    expect(component.estimatedDurationLabel()).toBe('3 giorni');
    component.editEndDate.set('2027-02-15');
    expect(component.estimatedDurationLabel()).toBe('1 giorno');
  });

  it('rifiuta un permesso a ore con ora di inizio vuota e non emette l\'aggiornamento', () => {
    component.openEdit();
    component.selectRecordType('time_off');
    component.editStartTime.set('');
    const emitted: LeavePreviewInput[] = [];
    component.updateDraft.subscribe((v) => emitted.push(v));

    component.submitEdit();

    expect(component.validationError()).toContain("ora di inizio");
    expect(emitted.length).toBe(0);
    expect(component.isEditing()).toBeTrue();
  });

  it('lascia aperto il form dopo submitEdit finché il chiamante non chiama closeEdit', () => {
    component.openEdit();
    const emitted: LeavePreviewInput[] = [];
    component.updateDraft.subscribe((v) => emitted.push(v));

    component.submitEdit();
    expect(emitted.length).toBe(1);
    expect(component.isEditing()).toBeTrue();

    component.closeEdit();
    expect(component.isEditing()).toBeFalse();
  });
});
