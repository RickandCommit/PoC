import {
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ChatMessageKind, LeavePreviewInput } from '../../core/models/concierge.models';
import { ChatStateService } from '../../core/services/chat-state.service';
import { AttendanceCardComponent } from './components/attendance-card.component';
import { CitationListComponent } from './components/citation-list.component';
import { LeavePreviewCardComponent } from './components/leave-preview-card.component';

interface QuickPrompt {
  label: string;
  text: string;
}

const SCROLL_DOWN_THRESHOLD_PX = 96;
const AUTO_SCROLL_LOCK_MS = 450;

/**
 * Vista principale della chat operativa del Dipendente (/chat).
 * Layout full-viewport senza doppio scroll, indicatore "Sto pensando..." e solo controllo "Vai giù".
 */
@Component({
  selector: 'app-chat-page',
  standalone: true,
  imports: [FormsModule, CitationListComponent, AttendanceCardComponent, LeavePreviewCardComponent],
  templateUrl: './chat-page.component.html',
  styleUrl: './chat-page.component.scss',
  host: {
    '(window:resize)': 'updateScrollDownControl()',
  },
})
export class ChatPageComponent implements OnInit {
  @ViewChild('streamContainer') private streamContainer?: ElementRef<HTMLDivElement>;

  readonly state = inject(ChatStateService);
  private readonly destroyRef = inject(DestroyRef);

  readonly draftMessage = signal('');
  readonly showScrollDown = signal(false);
  readonly canSend = computed(() => this.draftMessage().trim().length > 0 && !this.state.isLoading());

  readonly quickPrompts: QuickPrompt[] = [
    {
      label: 'Preavviso ferie',
      text: 'Quanti giorni di preavviso servono per le ferie?',
    },
    {
      label: 'Regola malattia',
      text: 'Cosa prevede il regolamento in caso di malattia?',
    },
    {
      label: 'Manuale NEXUM',
      text: 'Come consulto le mie richieste nel manuale NEXUM?',
    },
    {
      label: 'Saldi e riepilogo',
      text: 'Mostrami saldi e riepilogo ferie',
    },
    {
      label: 'Richiedi ferie',
      text: 'Richiedi ferie dal 15 al 18 febbraio 2027',
    },
    {
      label: 'Permesso a ore',
      text: 'Richiedi permesso il 16 febbraio 2027 dalle 09:00 alle 12:00',
    },
    {
      label: 'Rimborso mensa',
      text: 'Qual è il bonus mensa aziendale?',
    },
  ];

  private hasInitialScrolled = false;
  private isAutoScrolling = false;
  private autoScrollTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    this.destroyRef.onDestroy(() => {
      if (this.autoScrollTimer) {
        clearTimeout(this.autoScrollTimer);
      }
    });

    effect(() => {
      const count = this.state.messages().length;
      const loading = this.state.isLoading();
      const preview = this.state.activePreview();
      if (count > 0 || loading || preview !== null) {
        const smooth = this.hasInitialScrolled;
        this.hasInitialScrolled = true;
        this.scheduleScrollToBottom(smooth);
      }
    });
  }

  ngOnInit(): void {
    this.state.initSession();
  }

  onUpdateDraft(input: LeavePreviewInput, card: LeavePreviewCardComponent): void {
    this.state.updatePreview(input, (result) => {
      if (result.outcome === 'preview') {
        card.closeEdit();
      }
    });
  }

  onDraftInput(event: Event): void {
    this.draftMessage.set((event.target as HTMLInputElement).value);
  }

  onSubmit(): void {
    if (!this.canSend()) {
      return;
    }
    const text = this.draftMessage();
    this.draftMessage.set('');
    this.state.sendMessage(text);
  }

  sendQuickPrompt(promptText: string): void {
    if (this.state.isLoading()) {
      return;
    }
    this.state.sendMessage(promptText);
  }

  onStreamScroll(): void {
    if (this.isAutoScrolling) {
      return;
    }
    this.updateScrollDownControl();
  }

  scrollToLatest(): void {
    this.scrollStreamToBottom(true);
  }

  updateScrollDownControl(): void {
    if (this.isAutoScrolling) {
      this.showScrollDown.set(false);
      return;
    }
    const el = this.streamContainer?.nativeElement;
    if (!el) {
      return;
    }
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const isScrollable = el.scrollHeight > el.clientHeight + 32;
    this.showScrollDown.set(isScrollable && distanceFromBottom > SCROLL_DOWN_THRESHOLD_PX);
  }

  kindLabel(kind: ChatMessageKind): string {
    const labels: Record<ChatMessageKind, string> = {
      rag: 'Documentale',
      abstention: 'Astensione',
      balances: 'Saldi NEXUM',
      leave_preview: 'Anteprima',
      policy_denied: 'Regola aziendale',
      clarification: 'Chiarimento',
      requests: 'Richieste',
      info: 'Assistente',
    };
    return labels[kind];
  }

  kindBadgeClass(kind: ChatMessageKind): string {
    const classes: Record<ChatMessageKind, string> = {
      rag: 'badge-accent',
      abstention: 'badge-neutral',
      balances: 'badge-success',
      leave_preview: 'badge-accent',
      policy_denied: 'badge-danger',
      clarification: 'badge-warning',
      requests: 'badge-success',
      info: 'badge-neutral',
    };
    return classes[kind];
  }

  private scheduleScrollToBottom(smooth: boolean): void {
    const run = (): void => this.scrollStreamToBottom(smooth);
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => requestAnimationFrame(run));
      return;
    }
    queueMicrotask(run);
  }

  private scrollStreamToBottom(smooth: boolean): void {
    const el = this.streamContainer?.nativeElement;
    if (!el) {
      return;
    }
    this.showScrollDown.set(false);
    const reducedMotion =
      typeof globalThis.matchMedia === 'function' &&
      globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (smooth && !reducedMotion && typeof el.scrollTo === 'function') {
      this.lockAutoScroll();
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      return;
    }
    el.scrollTop = el.scrollHeight;
    this.updateScrollDownControl();
  }

  private lockAutoScroll(): void {
    this.isAutoScrolling = true;
    if (this.autoScrollTimer) {
      clearTimeout(this.autoScrollTimer);
    }
    this.autoScrollTimer = setTimeout(() => {
      this.isAutoScrolling = false;
      this.updateScrollDownControl();
    }, AUTO_SCROLL_LOCK_MS);
  }
}
