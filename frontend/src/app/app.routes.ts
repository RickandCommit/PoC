import { Routes } from '@angular/router';
import { hrRoleGuard } from './core/guards/hr-role.guard';

export const routes: Routes = [
  { path: '', redirectTo: 'chat', pathMatch: 'full' },
  {
    path: 'chat',
    loadComponent: () =>
      import('./features/chat/chat-page.component').then((m) => m.ChatPageComponent),
  },
  {
    path: 'backoffice',
    canActivate: [hrRoleGuard],
    loadComponent: () =>
      import('./features/backoffice/backoffice-page.component').then(
        (m) => m.BackofficePageComponent,
      ),
  },
  { path: '**', redirectTo: 'chat' },
];
