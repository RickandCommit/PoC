import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { BACKOFFICE_DOCUMENTS_GATEWAY } from '../../core/gateway/concierge.gateway';
import {
  DocumentAvailability,
  DocumentBucket,
  DocumentStatus,
  ManagedDocument,
  MAX_UPLOAD_SIZE_BYTES,
} from '../../core/models/concierge.models';

interface FeedbackBanner {
  type: 'success' | 'error';
  text: string;
}

/**
 * Vista Backoffice HR (/backoffice) stile console operativa Revolut/PayPal
 * per caricamento e monitoraggio PDF nei bucket di conoscenza (UC8, UC9, UC10).
 */
@Component({
  selector: 'app-backoffice-page',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './backoffice-page.component.html',
  styleUrl: './backoffice-page.component.scss',
})
export class BackofficePageComponent implements OnInit {
  private readonly documentsGateway = inject(BACKOFFICE_DOCUMENTS_GATEWAY);
  private readonly destroyRef = inject(DestroyRef);
  private pollTimer: ReturnType<typeof setInterval> | null = null;

  readonly documents = signal<ManagedDocument[]>([]);
  readonly isLoading = signal(false);
  readonly isUploading = signal(false);
  readonly bucketFilter = signal<'all' | DocumentBucket>('all');
  readonly statusFilter = signal<'all' | DocumentStatus>('all');
  readonly uploadBucket = signal<DocumentBucket>('company_policy');
  readonly uploadTitle = signal('');
  readonly selectedFile = signal<File | null>(null);
  readonly feedback = signal<FeedbackBanner | null>(null);

  constructor() {
    this.destroyRef.onDestroy(() => this.stopPolling());
  }

  ngOnInit(): void {
    this.loadDocuments();
  }

  loadDocuments(): void {
    this.isLoading.set(true);
    const filters = this.buildQueryFilters();

    this.documentsGateway
      .listDocuments(filters)
      .pipe(finalize(() => this.isLoading.set(false)))
      .subscribe({
        next: (docs) => {
          this.documents.set(docs);
          this.syncPolling(docs);
        },
        error: (err: { message?: string }) => {
          this.feedback.set({
            type: 'error',
            text: err.message ?? 'Impossibile caricare l\'elenco dei documenti.',
          });
        },
      });
  }

  setBucketFilter(bucket: 'all' | DocumentBucket): void {
    this.bucketFilter.set(bucket);
    this.loadDocuments();
  }

  onStatusFilterChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value as 'all' | DocumentStatus;
    this.statusFilter.set(value);
    this.loadDocuments();
  }

  setUploadBucket(bucket: DocumentBucket): void {
    this.uploadBucket.set(bucket);
  }

  onUploadTitleInput(event: Event): void {
    this.uploadTitle.set((event.target as HTMLInputElement).value);
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files && input.files.length > 0 ? input.files[0] : null;
    this.selectedFile.set(file);
    this.feedback.set(null);
  }

  onUploadSubmit(fileInput: HTMLInputElement): void {
    const file = this.selectedFile();
    const validationError = this.validateSelectedFile(file);
    if (validationError || !file) {
      this.feedback.set({ type: 'error', text: validationError ?? 'Seleziona un file PDF.' });
      return;
    }

    this.isUploading.set(true);
    this.feedback.set(null);

    this.documentsGateway
      .uploadDocument(file, this.uploadBucket(), this.uploadTitle())
      .pipe(finalize(() => this.isUploading.set(false)))
      .subscribe({
        next: (created) => {
          this.handleUploadSuccess(created, fileInput);
        },
        error: (err: { message?: string }) => {
          this.feedback.set({
            type: 'error',
            text: err.message ?? 'Caricamento del documento non riuscito.',
          });
        },
      });
  }

  bucketLabel(bucket: DocumentBucket): string {
    return bucket === 'company_policy' ? 'Regolamento aziendale' : 'Manuale NEXUM';
  }

  statusLabel(status: DocumentStatus): string {
    const labels: Record<DocumentStatus, string> = {
      pending: 'In coda',
      processing: 'In elaborazione',
      ready: 'Indicizzato',
      failed: 'Errore',
    };
    return labels[status];
  }

  statusBadgeClass(status: DocumentStatus): string {
    const classes: Record<DocumentStatus, string> = {
      pending: 'badge-neutral',
      processing: 'badge-warning',
      ready: 'badge-success',
      failed: 'badge-danger',
    };
    return classes[status];
  }

  availabilityLabel(availability: DocumentAvailability): string {
    const labels: Record<DocumentAvailability, string> = {
      consultable: 'Consultabile',
      not_consultable: 'Non consultabile',
      retired: 'Ritirato',
    };
    return labels[availability];
  }

  availabilityBadgeClass(availability: DocumentAvailability): string {
    const classes: Record<DocumentAvailability, string> = {
      consultable: 'badge-success',
      not_consultable: 'badge-neutral',
      retired: 'badge-warning',
    };
    return classes[availability];
  }

  formatDate(iso: string): string {
    return iso.slice(0, 16).replace('T', ' ');
  }

  formatFileSize(bytes: number): string {
    if (bytes < 1024) {
      return `${bytes} B`;
    }
    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(1)} KB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  private buildQueryFilters(): { bucket?: DocumentBucket; status?: DocumentStatus } {
    const bucket = this.bucketFilter();
    const status = this.statusFilter();
    return {
      ...(bucket !== 'all' ? { bucket } : {}),
      ...(status !== 'all' ? { status } : {}),
    };
  }

  private validateSelectedFile(file: File | null): string | null {
    if (!file) {
      return 'Seleziona un file PDF da caricare.';
    }
    const isPdf = file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';
    if (!isPdf) {
      return 'Formato non valido: sono accettati esclusivamente file PDF.';
    }
    if (file.size === 0) {
      return 'Il file selezionato è vuoto.';
    }
    if (file.size > MAX_UPLOAD_SIZE_BYTES) {
      return 'Il file supera il limite massimo di 10 MB.';
    }
    return null;
  }

  private handleUploadSuccess(created: ManagedDocument, fileInput: HTMLInputElement): void {
    this.documents.update((prev) => [created, ...prev]);
    this.selectedFile.set(null);
    this.uploadTitle.set('');
    fileInput.value = '';
    this.feedback.set({
      type: 'success',
      text: `Documento "${created.title}" preso in carico: indicizzazione asincrona avviata.`,
    });
    this.startPolling();
  }

  private syncPolling(docs: ManagedDocument[]): void {
    const hasInFlight = docs.some((d) => d.status === 'pending' || d.status === 'processing');
    if (hasInFlight) {
      this.startPolling();
    } else {
      this.stopPolling();
    }
  }

  private startPolling(): void {
    if (this.pollTimer !== null) {
      return;
    }
    this.pollTimer = setInterval(() => {
      this.documentsGateway.listDocuments(this.buildQueryFilters()).subscribe({
        next: (docs) => {
          this.documents.set(docs);
          this.syncPolling(docs);
        },
        error: () => this.stopPolling(),
      });
    }, 800);
  }

  private stopPolling(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }
}
