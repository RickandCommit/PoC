import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CHAT_CONCIERGE_GATEWAY } from '../../core/gateway/concierge.gateway';
import { MockConciergeGateway } from '../../core/gateway/mock-concierge.gateway';
import { ChatPageComponent } from './chat-page.component';

describe('ChatPageComponent', () => {
  let fixture: ComponentFixture<ChatPageComponent>;
  let component: ChatPageComponent;

  beforeEach(async () => {
    sessionStorage.removeItem('nexum-mock-session-v2');
    await TestBed.configureTestingModule({
      imports: [ChatPageComponent],
      providers: [{ provide: CHAT_CONCIERGE_GATEWAY, useClass: MockConciergeGateway }],
    }).compileComponents();

    fixture = TestBed.createComponent(ChatPageComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    sessionStorage.removeItem('nexum-mock-session-v2');
  });

  it('renders quick prompt speech bubbles and shows only Vai in fondo alla chat button when scrolled up', () => {
    const host = fixture.nativeElement as HTMLElement;
    const bubbles = host.querySelectorAll('.prompt-bubble');
    expect(bubbles.length).toBe(component.quickPrompts.length);

    const stream = host.querySelector('.chat-stream') as HTMLDivElement;
    Object.defineProperty(stream, 'scrollHeight', { value: 1200, configurable: true });
    Object.defineProperty(stream, 'clientHeight', { value: 400, configurable: true });
    Object.defineProperty(stream, 'scrollTop', { value: 220, writable: true, configurable: true });

    component.updateScrollDownControl();
    fixture.detectChanges();

    expect(component.showScrollDown()).toBeTrue();
    const scrollButtons = host.querySelectorAll('.scroll-fab');
    expect(scrollButtons.length).toBe(1);
    expect(scrollButtons[0].getAttribute('aria-label')).toBe('Vai in fondo alla chat');

    const spy = spyOn(stream, 'scrollTo').and.callFake((opts?: ScrollToOptions | number) => {
      if (typeof opts === 'object' && opts !== null && typeof opts.top === 'number') {
        stream.scrollTop = opts.top;
      }
    });

    component.scrollToLatest();
    fixture.detectChanges();
    expect(spy).toHaveBeenCalled();
    expect(stream.scrollTop).toBe(1200);
    expect(component.showScrollDown()).toBeFalse();
    expect(host.querySelectorAll('.scroll-fab').length).toBe(0);
  });
});
