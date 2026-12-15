import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { ChatStateService } from './core/services/chat-state.service';
import { RoleService, UserRole } from './core/services/role.service';
import { ThemeService } from './core/services/theme.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
  host: {
    '(document:keydown.escape)': 'closeProfileMenu()',
    '(document:click)': 'onDocumentClick($event)',
  },
})
export class AppComponent {
  readonly themeService = inject(ThemeService);
  readonly roleService = inject(RoleService);
  readonly chatState = inject(ChatStateService);
  private readonly router = inject(Router);

  readonly title = 'NEXUM Concierge';
  readonly profileMenuOpen = signal(false);
  private readonly currentUrl = signal(this.router.url);

  readonly isChatRoute = computed(() => {
    const url = this.currentUrl();
    return url === '' || url === '/' || url.startsWith('/chat');
  });

  constructor() {
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((e) => {
        this.currentUrl.set(e.urlAfterRedirects);
      });
  }

  toggleProfileMenu(): void {
    this.profileMenuOpen.update((open) => !open);
  }

  closeProfileMenu(): void {
    this.profileMenuOpen.set(false);
  }

  onDocumentClick(event: Event): void {
    if (!this.profileMenuOpen()) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (!target?.closest('.profile-box')) {
      this.profileMenuOpen.set(false);
    }
  }

  selectRole(role: UserRole): void {
    this.roleService.setRole(role);
    this.profileMenuOpen.set(false);
    if (role === 'employee' && this.router.url.startsWith('/backoffice')) {
      void this.router.navigate(['/chat']);
    }
  }

  startNewChat(): void {
    this.chatState.startNewSession();
    if (!this.isChatRoute()) {
      void this.router.navigate(['/chat']);
    }
  }
}
