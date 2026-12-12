import { provideHttpClient } from '@angular/common/http';
import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { provideRouter } from '@angular/router';
import { environment } from '../environments/environment';
import { routes } from './app.routes';
import {
  BACKOFFICE_DOCUMENTS_GATEWAY,
  CHAT_CONCIERGE_GATEWAY,
  CONCIERGE_GATEWAY,
} from './core/gateway/concierge.gateway';
import { HttpConciergeGateway } from './core/gateway/http-concierge.gateway';
import { MockConciergeGateway } from './core/gateway/mock-concierge.gateway';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes),
    provideHttpClient(),
    {
      provide: CONCIERGE_GATEWAY,
      useClass: environment.useMock ? MockConciergeGateway : HttpConciergeGateway,
    },
    {
      provide: CHAT_CONCIERGE_GATEWAY,
      useExisting: CONCIERGE_GATEWAY,
    },
    {
      provide: BACKOFFICE_DOCUMENTS_GATEWAY,
      useExisting: CONCIERGE_GATEWAY,
    },
  ],
};
