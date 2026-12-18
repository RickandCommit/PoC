import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Citation } from '../../../core/models/concierge.models';
import { CitationListComponent } from './citation-list.component';

const MOCK_CITATIONS: Citation[] = [
  {
    documentId: 'doc-policy-eggon',
    title: 'Regolamento aziendale EGGON',
    version: 1,
    section: 'Ferie e permessi',
    pageStart: 5,
    pageEnd: 5,
    sourceKind: 'company_policy',
    excerpt: 'Preavviso minimo 7 gg solari.',
  },
];

describe('CitationListComponent', () => {
  let fixture: ComponentFixture<CitationListComponent>;
  let component: CitationListComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CitationListComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(CitationListComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('citations', MOCK_CITATIONS);
    fixture.detectChanges();
  });

  it('starts collapsed and toggles citation list dropdown on click', () => {
    const host = fixture.nativeElement as HTMLElement;
    const toggle = host.querySelector('.citation-toggle') as HTMLButtonElement;

    expect(component.isOpen()).toBeFalse();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.textContent).toContain('Fonti consultate (1)');
    expect(host.querySelector('.citation-list')).toBeNull();

    toggle.click();
    fixture.detectChanges();

    expect(component.isOpen()).toBeTrue();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(host.querySelectorAll('.citation-row').length).toBe(1);

    toggle.click();
    fixture.detectChanges();
    expect(component.isOpen()).toBeFalse();
    expect(host.querySelector('.citation-list')).toBeNull();
  });
});
