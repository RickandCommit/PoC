import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';

export type UserRole = 'employee' | 'hr_admin';

export interface DemoProfile {
  role: UserRole;
  name: string;
  initials: string;
  roleLabel: string;
}

const ROLE_STORAGE_KEY = 'nexum-role';

const DEMO_PROFILES: readonly DemoProfile[] = [
  { role: 'employee', name: 'Mario Rossi', initials: 'MR', roleLabel: 'Dipendente' },
  { role: 'hr_admin', name: 'Elena Conti', initials: 'EC', roleLabel: 'Amministratore HR' },
];

/**
 * Gestisce il profilo attivo nel PoC (Dipendente vs Amministratore HR)
 * con persistenza per sessione su sessionStorage.
 */
@Injectable({ providedIn: 'root' })
export class RoleService {
  private readonly documentRef = inject(DOCUMENT);
  readonly profiles: readonly DemoProfile[] = DEMO_PROFILES;
  readonly role = signal<UserRole>(this.readInitialRole());
  readonly isHrAdmin = computed(() => this.role() === 'hr_admin');
  readonly activeProfile = computed<DemoProfile>(
    () => this.profiles.find((p) => p.role === this.role()) ?? this.profiles[0],
  );

  setRole(role: UserRole): void {
    this.role.set(role);
    this.persistRole(role);
  }

  private readInitialRole(): UserRole {
    try {
      const saved = this.documentRef.defaultView?.sessionStorage.getItem(ROLE_STORAGE_KEY);
      return saved === 'hr_admin' ? 'hr_admin' : 'employee';
    } catch {
      return 'employee';
    }
  }

  private persistRole(role: UserRole): void {
    try {
      this.documentRef.defaultView?.sessionStorage.setItem(ROLE_STORAGE_KEY, role);
    } catch {
      // Ignora errori di accesso allo storage in contesti ristretti.
    }
  }
}
