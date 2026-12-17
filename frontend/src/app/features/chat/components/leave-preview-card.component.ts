import { Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  LeaveOverlap,
  LeavePreview,
  LeavePreviewInput,
  MAX_LEAVE_NOTES_LENGTH,
} from '../../../core/models/concierge.models';

/**
 * Scheda di riepilogo e conferma esplicita pre-invio (UC6, UC6.3).
 * Le ferie (vacation) sono vincolate a giornata intera; i permessi (time_off)
 * possono essere richiesti a ore su singola data o a giornata intera.
 */
@Component({
  selector: 'app-leave-preview-card',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './leave-preview-card.component.html',
  styleUrl: './leave-preview-card.component.scss',
})
export class LeavePreviewCardComponent {
  readonly preview = input.required<LeavePreview>();
  readonly isSubmitting = input(false);
  readonly isRetryPending = input(false);

  readonly confirm = output<void>();
  readonly cancelDraft = output<void>();
  readonly updateDraft = output<LeavePreviewInput>();

  readonly maxNotesLength = MAX_LEAVE_NOTES_LENGTH;
  readonly isEditing = signal(false);
  readonly validationError = signal<string | null>(null);

  readonly editRecordType = signal<'vacation' | 'time_off'>('vacation');
  readonly editAllDay = signal(true);
  readonly editStartDate = signal('');
  readonly editEndDate = signal('');
  readonly editStartTime = signal('09:00');
  readonly editEndTime = signal('13:00');
  readonly editNotes = signal('');

  readonly isVacation = computed(() => this.editRecordType() === 'vacation');
  readonly notesCount = computed(() => this.editNotes().length);
  readonly isNotesOverLimit = computed(() => this.notesCount() > MAX_LEAVE_NOTES_LENGTH);
  readonly estimatedDurationLabel = computed(() => this.computeLiveDurationLabel());
  readonly nonOverlapWarnings = computed(() => {
    const p = this.preview();
    return p.overlaps.length > 0
      ? p.warnings.filter((w) => !w.code.startsWith('overlapping_'))
      : p.warnings;
  });

  recordTypeLabel(type: string): string {
    return type === 'time_off' ? 'Permesso' : 'Ferie';
  }

  overlapStatusLabel(status: string): string {
    const labels: Record<string, string> = {
      pending: 'in attesa',
      approved: 'approvato',
      rejected: 'rifiutato',
    };
    return labels[status] ?? status;
  }

  formatOverlapPeriod(o: LeaveOverlap): string {
    if (o.startDate === o.endDate && o.startTime && o.endTime) {
      return `${o.startDate} · ${o.startTime} – ${o.endTime}`;
    }
    const start = o.startTime ? `${o.startDate} ${o.startTime}` : o.startDate;
    const end = o.endTime ? `${o.endDate} ${o.endTime}` : o.endDate;
    return `${start} – ${end}`;
  }

  statusOnCreateLabel(status: string): string {
    return status === 'approved' ? 'Approvazione automatica' : 'In attesa di approvazione';
  }

  formatPeriod(p: LeavePreview): string {
    if (!p.allDay) {
      return `${p.startDate} · ${p.startTime ?? ''} – ${p.endTime ?? ''}`;
    }
    return p.startDate === p.endDate ? p.startDate : `${p.startDate} – ${p.endDate}`;
  }

  formatQuantity(p: LeavePreview): string {
    const hoursLabel = p.quantity.hours === 1 ? '1 ora' : `${p.quantity.hours} ore`;
    if (p.quantity.days !== null) {
      const daysLabel = p.quantity.days === 1 ? '1 giorno' : `${p.quantity.days} giorni`;
      return `${daysLabel} (${hoursLabel})`;
    }
    return hoursLabel;
  }

  openEdit(): void {
    const p = this.preview();
    const recordType = p.recordType === 'time_off' ? 'time_off' : 'vacation';
    const allDay = recordType === 'vacation' ? true : p.allDay;
    this.editRecordType.set(recordType);
    this.editAllDay.set(allDay);
    this.editStartDate.set(p.startDate);
    this.editEndDate.set(allDay ? p.endDate : p.startDate);
    this.editStartTime.set(p.startTime ?? '09:00');
    this.editEndTime.set(p.endTime ?? '13:00');
    this.editNotes.set(p.notes ?? '');
    this.validationError.set(null);
    this.isEditing.set(true);
  }

  closeEdit(): void {
    this.validationError.set(null);
    this.isEditing.set(false);
  }

  selectRecordType(nextType: 'vacation' | 'time_off'): void {
    if (this.editRecordType() === nextType) {
      return;
    }
    this.editRecordType.set(nextType);
    this.validationError.set(null);

    if (nextType === 'vacation') {
      this.editAllDay.set(true);
      if (this.editEndDate() < this.editStartDate()) {
        this.editEndDate.set(this.editStartDate());
      }
      return;
    }

    this.editAllDay.set(false);
    this.editEndDate.set(this.editStartDate());
  }

  setAllDayMode(allDay: boolean): void {
    if (this.isVacation() && !allDay) {
      return;
    }
    this.editAllDay.set(allDay);
    this.validationError.set(null);
    if (!allDay) {
      this.editEndDate.set(this.editStartDate());
    }
  }

  onTextInput(
    field: 'startDate' | 'endDate' | 'startTime' | 'endTime' | 'notes',
    event: Event,
  ): void {
    const value = (event.target as HTMLInputElement | HTMLTextAreaElement).value;
    if (field === 'startDate') {
      this.editStartDate.set(value);
      if (!this.editAllDay() || this.editEndDate() < value) {
        this.editEndDate.set(value);
      }
      return;
    }
    const setters: Record<'endDate' | 'startTime' | 'endTime' | 'notes', (v: string) => void> = {
      endDate: (v) => this.editEndDate.set(v),
      startTime: (v) => this.editStartTime.set(v),
      endTime: (v) => this.editEndTime.set(v),
      notes: (v) => this.editNotes.set(v),
    };
    setters[field](value);
  }

  submitEdit(): void {
    const allDay = this.isVacation() ? true : this.editAllDay();
    const startDate = this.editStartDate();
    const endDate = allDay ? this.editEndDate() : startDate;

    const err = this.validateEditForm(allDay, startDate, endDate);
    if (err) {
      this.validationError.set(err);
      return;
    }

    const notes = this.editNotes().trim();
    this.validationError.set(null);
    // Il form resta aperto: lo chiude il chiamante solo se l'anteprima viene calcolata (closeEdit()).
    this.updateDraft.emit({
      recordType: this.editRecordType(),
      allDay,
      startDate,
      endDate,
      startTime: allDay ? null : this.editStartTime(),
      endTime: allDay ? null : this.editEndTime(),
      notes: notes.length > 0 ? notes : null,
    });
  }

  private validateEditForm(allDay: boolean, start: string, end: string): string | null {
    if (!start || !end || end < start) {
      return 'La data di fine deve essere uguale o successiva alla data di inizio.';
    }
    if (this.editNotes().trim().length > MAX_LEAVE_NOTES_LENGTH) {
      return `Le note non possono superare ${MAX_LEAVE_NOTES_LENGTH} caratteri.`;
    }
    if (!allDay && (!this.editStartTime() || !this.editEndTime())) {
      return "Inserisci l'ora di inizio e l'ora di fine.";
    }
    if (!allDay && this.editEndTime() <= this.editStartTime()) {
      return "L'ora di fine deve essere successiva all'ora di inizio.";
    }
    return null;
  }

  private computeLiveDurationLabel(): string {
    if (this.editAllDay()) {
      return this.computeFullDayLabel();
    }
    return this.computeHourlyLabel();
  }

  private computeFullDayLabel(): string {
    const start = new Date(`${this.editStartDate()}T00:00:00Z`);
    const end = new Date(`${this.editEndDate()}T00:00:00Z`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
      return 'Date da verificare';
    }
    // Solo giorni di calendario: le ore effettive le calcola NEXUM nell'anteprima.
    const days = Math.floor((end.getTime() - start.getTime()) / 86_400_000) + 1;
    return days === 1 ? '1 giorno' : `${days} giorni`;
  }

  private computeHourlyLabel(): string {
    const [sh, sm] = this.editStartTime().split(':').map(Number);
    const [eh, em] = this.editEndTime().split(':').map(Number);
    const diff = eh * 60 + em - (sh * 60 + sm);
    if (Number.isNaN(diff) || diff <= 0) {
      return 'Orario da verificare';
    }
    const hours = Math.round((diff / 60) * 100) / 100;
    return hours === 1 ? '1 ora' : `${hours} ore`;
  }
}
