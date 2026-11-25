import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

export type PortalTheme = 'oscuro' | 'claro';

/** Acentos del picker. `neutro` = gris sin teñir el fondo. */
export type PortalAccent =
  | 'neutro'
  | 'oro'
  | 'azul'
  | 'teal'
  | 'cielo'
  | 'coral'
  | 'verde'
  | 'indigo'
  | 'violeta'
  | 'ambar'
  | 'vino'
  | 'menta';

export interface AccentOption {
  id: PortalAccent;
  label: string;
  swatch: string;
  /** Primer swatch = color neutro. */
  isNeutral?: boolean;
}

const THEME_KEY = 'suma.portal.theme';
const ACCENT_KEY = 'suma.portal.accent';

const ACCENT_HEX: Record<PortalAccent, string> = {
  neutro: '#9aa6b5',
  oro: '#d4af37',
  azul: '#1357a6',
  teal: '#0f9d8a',
  cielo: '#1f7ad4',
  coral: '#e07a5f',
  verde: '#2f9e6a',
  indigo: '#4f46e5',
  violeta: '#8b5cf6',
  ambar: '#d97706',
  vino: '#9f1239',
  menta: '#14b8a6',
};

export const ACCENT_OPTIONS: AccentOption[] = [
  { id: 'neutro', label: 'Neutro', swatch: '#9aa6b5', isNeutral: true },
  { id: 'oro', label: 'Oro', swatch: '#d4af37' },
  { id: 'azul', label: 'Azul', swatch: '#1357a6' },
  { id: 'teal', label: 'Teal', swatch: '#0f9d8a' },
  { id: 'cielo', label: 'Cielo', swatch: '#1f7ad4' },
  { id: 'coral', label: 'Coral', swatch: '#e07a5f' },
  { id: 'verde', label: 'Verde', swatch: '#2f9e6a' },
  { id: 'indigo', label: 'Índigo', swatch: '#4f46e5' },
  { id: 'violeta', label: 'Violeta', swatch: '#8b5cf6' },
  { id: 'ambar', label: 'Ámbar', swatch: '#d97706' },
  { id: 'vino', label: 'Vino', swatch: '#9f1239' },
  { id: 'menta', label: 'Menta', swatch: '#14b8a6' },
];

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly theme$ = new BehaviorSubject<PortalTheme>(this.readStoredTheme());
  private readonly accent$ = new BehaviorSubject<PortalAccent>(this.readStoredAccent());

  constructor() {
    this.applyTheme(this.theme$.value);
    this.applyAccent(this.accent$.value);
  }

  get theme(): PortalTheme {
    return this.theme$.value;
  }

  get accent(): PortalAccent {
    return this.accent$.value;
  }

  get accentHex(): string {
    return ACCENT_HEX[this.accent$.value];
  }

  get accentOptions(): AccentOption[] {
    return ACCENT_OPTIONS;
  }

  get changes$() {
    return this.theme$.asObservable();
  }

  get accentChanges$() {
    return this.accent$.asObservable();
  }

  toggle(): void {
    this.set(this.theme === 'oscuro' ? 'claro' : 'oscuro');
  }

  set(theme: PortalTheme): void {
    this.theme$.next(theme);
    localStorage.setItem(THEME_KEY, theme);
    this.applyTheme(theme);
    this.applyAccent(this.accent$.value);
  }

  setAccent(accent: PortalAccent): void {
    this.accent$.next(accent);
    localStorage.setItem(ACCENT_KEY, accent);
    this.applyAccent(accent);
  }

  private readStoredTheme(): PortalTheme {
    try {
      return localStorage.getItem(THEME_KEY) === 'claro' ? 'claro' : 'oscuro';
    } catch {
      return 'oscuro';
    }
  }

  private readStoredAccent(): PortalAccent {
    try {
      let raw = localStorage.getItem(ACCENT_KEY) || 'neutro';
      // Migrar claves viejas del picker
      if (raw === 'auto' || raw === 'plata') raw = 'neutro';
      if (raw in ACCENT_HEX) return raw as PortalAccent;
      return 'neutro';
    } catch {
      return 'neutro';
    }
  }

  private applyTheme(theme: PortalTheme): void {
    document.documentElement.setAttribute('data-portal-theme', theme);
  }

  private applyAccent(accent: PortalAccent): void {
    const root = document.documentElement;
    root.setAttribute('data-portal-accent', accent);
    const theme = this.theme$.value;
    const hex = ACCENT_HEX[accent];
    root.style.setProperty('--theme-accent', hex);
    root.style.setProperty('--theme-field-outline-focus', hex);
    root.style.setProperty('--theme-field-label-focus', hex);
    root.style.setProperty('--theme-field-caret', hex);
    root.style.setProperty('--theme-link', hex);

    const soft = theme === 'claro' ? 0.12 : 0.18;
    const glow = theme === 'claro' ? 0.22 : 0.34;
    const line = theme === 'claro' ? 0.16 : 0.28;
    root.style.setProperty('--theme-accent-soft', this.hexAlpha(hex, soft));
    root.style.setProperty('--theme-glow', this.hexAlpha(hex, glow));
    root.style.setProperty('--theme-line', this.hexAlpha(hex, line));
  }

  private hexAlpha(hex: string, alpha: number): string {
    const h = hex.replace('#', '');
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    const n = parseInt(full, 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
}
