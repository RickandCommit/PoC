import { Component, computed, input, signal } from '@angular/core';
import {
  AttendanceOverview,
  LeaveRequestSummary,
  SummaryItem,
} from '../../../core/models/concierge.models';

const MAX_VISIBLE_REQUESTS = 2;

/**
 * Scheda di consultazione saldi, riepilogo e richieste NEXUM (UC4, UC4.2, UC5).
 * Rispetta le regole v0.8: distinzione tra richieste già trascorse e fino a ieri,
 * nessuna conversione arbitraria ore <-> giorni e gestione esplicita del 501.
 */
@Component({
  selector: 'app-attendance-card',
  standalone: true,
  templateUrl: './attendance-card.component.html',
  styleUrl: './attendance-card.component.scss',
})
export class AttendanceCardComponent {
  readonly overview = input.required<AttendanceOverview>();
  readonly showAllRequests = signal(false);
  readonly visibleRequests = computed(() => {
    const items = this.overview().requests.items;
    return this.showAllRequests() ? items : items.slice(0, MAX_VISIBLE_REQUESTS);
  });
  readonly hasMoreRequests = computed(
    () => this.overview().requests.items.length > MAX_VISIBLE_REQUESTS,
  );

  toggleShowAllRequests(): void {
    this.showAllRequests.update((open) => !open);
  }

  recordTypeLabel(type: string): string {
    const labels: Record<string, string> = {
      vacation: 'Ferie',
      time_off: 'Permessi',
      sick_leave: 'Malattia',
      overtime: 'Straordinari',
    };
    return labels[type] ?? type;
  }

  requestTypeLabel(type: string): string {
    const labels: Record<string, string> = {
      vacation: 'Ferie',
      time_off: 'Permesso',
      sick_leave: 'Malattia',
      overtime: 'Straordinario',
    };
    return labels[type] ?? type;
  }

  balanceLabels(type: string): {
    accrued: string;
    used: string;
    future: string;
    pending: string;
  } {
    if (type === 'time_off') {
      return {
        accrued: 'Maturati',
        used: 'Usati',
        future: 'Futuri approvati',
        pending: 'In attesa',
      };
    }
    return {
      accrued: 'Maturate',
      used: 'Usate',
      future: 'Future approvate',
      pending: 'In attesa',
    };
  }

  summaryLabels(type: string): {
    past: string;
    future: string;
    pending: string;
    rejected: string;
  } {
    if (type === 'time_off') {
      return {
        past: 'Approvati trascorsi',
        future: 'Approvati futuri',
        pending: 'Richieste in attesa',
        rejected: 'Richieste rifiutate',
      };
    }
    return {
      past: 'Approvate trascorse',
      future: 'Approvate future',
      pending: 'Richieste in attesa',
      rejected: 'Richieste rifiutate',
    };
  }

  formatUnitValue(value: number, unit: string): string {
    if (unit === 'days') {
      return value === 1 ? '1 giorno' : `${value} giorni`;
    }
    return value === 1 ? '1 ora' : `${value} ore`;
  }

  statusLabel(status: string): string {
    const labels: Record<string, string> = {
      approved: 'Approvata',
      pending: 'In attesa',
      rejected: 'Rifiutata',
    };
    return labels[status] ?? status;
  }

  statusBadgeClass(status: string): string {
    const map: Record<string, string> = {
      approved: 'badge-success',
      pending: 'badge-warning',
      rejected: 'badge-danger',
    };
    return map[status] ?? 'badge-neutral';
  }

  formatPeriod(req: LeaveRequestSummary): string {
    if (req.allDay) {
      return req.startDate === req.endDate ? req.startDate : `${req.startDate} – ${req.endDate}`;
    }
    const startT = req.startTime ?? '--:--';
    const endT = req.endTime ?? '--:--';
    return req.startDate === req.endDate
      ? `${req.startDate} · ${startT} – ${endT}`
      : `${req.startDate} ${startT} – ${req.endDate} ${endT}`;
  }

  formatQuantity(req: LeaveRequestSummary): string {
    if (req.quantity.days !== null) {
      return this.formatUnitValue(req.quantity.days, 'days');
    }
    return this.formatUnitValue(req.quantity.hours, 'hours');
  }

  formatSummaryBucket(
    bucket: {
      requests: number;
      days: number;
      hoursFullDay: number;
      hoursPartial: number;
    },
    type: string,
  ): string {
    if (type === 'vacation') {
      return bucket.requests === 0 ? '0 giorni' : this.formatUnitValue(bucket.days, 'days');
    }
    const totalHours = bucket.hoursFullDay + bucket.hoursPartial;
    return bucket.requests === 0 ? '0 ore' : this.formatUnitValue(totalHours, 'hours');
  }

  formatOngoingPart(part: {
    days: number;
    hoursFullDay: number;
    hoursPartial: number;
  }): string {
    const hoursLabel = this.formatUnitValue(part.hoursFullDay + part.hoursPartial, 'hours');
    return part.days > 0 ? this.formatUnitValue(part.days, 'days') : hoursLabel;
  }

  pendingCount(item: SummaryItem): number {
    return item.pending.past.requests + item.pending.ongoing.requests + item.pending.future.requests;
  }
}
