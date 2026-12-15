import { TestBed } from '@angular/core/testing';
import { RoleService } from './role.service';

describe('RoleService', () => {
  beforeEach(() => {
    sessionStorage.removeItem('nexum-role');
    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    sessionStorage.removeItem('nexum-role');
  });

  it('defaults to Mario Rossi (employee) and exposes isHrAdmin as false', () => {
    const service = TestBed.inject(RoleService);
    expect(service.role()).toBe('employee');
    expect(service.isHrAdmin()).toBeFalse();
    expect(service.activeProfile().name).toBe('Mario Rossi');
    expect(service.activeProfile().roleLabel).toBe('Dipendente');
  });

  it('switches to Elena Conti (hr_admin) and persists on sessionStorage', () => {
    const service = TestBed.inject(RoleService);

    service.setRole('hr_admin');
    expect(service.role()).toBe('hr_admin');
    expect(service.isHrAdmin()).toBeTrue();
    expect(service.activeProfile().name).toBe('Elena Conti');
    expect(service.activeProfile().roleLabel).toBe('Amministratore HR');
    expect(sessionStorage.getItem('nexum-role')).toBe('hr_admin');
  });
});
