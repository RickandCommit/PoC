import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';

export type ThemeMode = 'dark' | 'light';

const STORAGE_KEY = 'nexum-theme';

/**
 * Gestisce il tema dell'applicazione (Dark Mode nera predefinita + modalita chiara)
 * con persistenza su localStorage e aggiornamento immediato su `<html>`.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly documentRef = inject(DOCUMENT);
  readonly theme = signal<ThemeMode>(this.readInitialTheme());
  readonly isDark = computed(() => this.theme() === 'dark');

  constructor() {
    this.applyTheme(this.theme());
  }

  setTheme(mode: ThemeMode): void {
    this.theme.set(mode);
    this.applyTheme(mode);
    this.persistTheme(mode);
  }

  toggleTheme(): void {
    this.setTheme(this.theme() === 'dark' ? 'light' : 'dark');
  }

  private readInitialTheme(): ThemeMode {
    try {
      const saved = this.documentRef.defaultView?.localStorage.getItem(STORAGE_KEY);
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  }

  private applyTheme(mode: ThemeMode): void {
    const root = this.documentRef.documentElement;
    root.setAttribute('data-theme', mode);
    root.style.colorScheme = mode;
    const themeColorMeta = this.documentRef.querySelector('meta[name="theme-color"]');
    themeColorMeta?.setAttribute('content', mode === 'dark' ? '#0a0a0a' : '#ffffff');
  }

  private persistTheme(mode: ThemeMode): void {
    try {
      this.documentRef.defaultView?.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // Storage non disponibile (es. modalita privata ristretta): ignora senza bloccare la UI.
    }
  }
}
