import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AppComponent } from './app.component';
import { CHAT_CONCIERGE_GATEWAY } from './core/gateway/concierge.gateway';
import { MockConciergeGateway } from './core/gateway/mock-concierge.gateway';

describe('AppComponent', () => {
  beforeEach(async () => {
    localStorage.removeItem('nexum-theme');
    sessionStorage.removeItem('nexum-role');
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideRouter([]),
        { provide: CHAT_CONCIERGE_GATEWAY, useClass: MockConciergeGateway },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    localStorage.removeItem('nexum-theme');
    sessionStorage.removeItem('nexum-role');
  });

  it('should render left sidebar with neXum wordmark, Nuova chat, and account trigger in footer', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(fixture.componentInstance).toBeTruthy();

    expect(compiled.querySelector('aside.nexum-sidebar')).not.toBeNull();
    const logo = compiled.querySelector('img.brand-wordmark') as HTMLImageElement;
    expect(logo).not.toBeNull();
    expect(logo.getAttribute('alt')).toBe('neXum');

    const newChatBtn = compiled.querySelector('.new-chat-btn') as HTMLButtonElement;
    expect(newChatBtn).not.toBeNull();
    expect(newChatBtn.textContent).toContain('Nuova chat');

    const footerTrigger = compiled.querySelector('.sidebar-footer .profile-trigger') as HTMLButtonElement;
    expect(footerTrigger).not.toBeNull();
  });

  it('shows Chat link in sidebar for employee and adds Backoffice HR when HR role is selected', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    const initialLinks = Array.from(compiled.querySelectorAll('.sidebar-nav .nav-tab')).map((a) =>
      a.getAttribute('href'),
    );
    expect(initialLinks).toContain('/chat');
    expect(initialLinks).not.toContain('/backoffice');

    const trigger = compiled.querySelector('.sidebar-footer .profile-trigger') as HTMLButtonElement;
    expect(trigger.textContent).toContain('Mario Rossi');
    trigger.click();
    fixture.detectChanges();

    const menu = compiled.querySelector('.profile-dropdown');
    expect(menu).not.toBeNull();
    const options = compiled.querySelectorAll('.profile-option');
    (options[1] as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(trigger.textContent).toContain('Elena Conti');
    const updatedLinks = Array.from(compiled.querySelectorAll('.sidebar-nav .nav-tab')).map((a) =>
      a.getAttribute('href'),
    );
    expect(updatedLinks).toContain('/chat');
    expect(updatedLinks).toContain('/backoffice');
  });

  it('should start in dark mode and toggle to light mode on click', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    const toggleBtn = fixture.nativeElement.querySelector('.theme-icon-btn') as HTMLButtonElement;

    expect(app.themeService.theme()).toBe('dark');
    toggleBtn.click();
    fixture.detectChanges();
    expect(app.themeService.theme()).toBe('light');
    expect(toggleBtn.getAttribute('aria-label')).toBe('Passa al tema scuro');
  });
});
