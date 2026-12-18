import { Component, input, signal } from '@angular/core';
import { Citation, DocumentBucket } from '../../../core/models/concierge.models';

/**
 * Mostra le fonti documentali citate dall'assistente in un menu a tendina richiudibile.
 */
@Component({
  selector: 'app-citation-list',
  standalone: true,
  templateUrl: './citation-list.component.html',
  styleUrl: './citation-list.component.scss',
})
export class CitationListComponent {
  readonly citations = input.required<Citation[]>();
  readonly isOpen = signal(false);

  toggle(): void {
    this.isOpen.update((open) => !open);
  }

  bucketLabel(bucket: DocumentBucket): string {
    return bucket === 'company_policy' ? 'Regolamento aziendale' : 'Manuale NEXUM';
  }

  formatPages(c: Citation): string {
    return c.pageStart === c.pageEnd ? `pag. ${c.pageStart}` : `pag. ${c.pageStart}–${c.pageEnd}`;
  }
}
