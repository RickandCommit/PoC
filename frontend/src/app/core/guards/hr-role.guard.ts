import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { RoleService } from '../services/role.service';

/**
 * Impedisce l'accesso al Backoffice documentale se il profilo attivo è Dipendente.
 */
export const hrRoleGuard: CanActivateFn = () => {
  const roleService = inject(RoleService);
  if (roleService.isHrAdmin()) {
    return true;
  }
  return inject(Router).createUrlTree(['/chat']);
};
