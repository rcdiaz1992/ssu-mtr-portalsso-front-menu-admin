import { AfterViewInit, Component, ElementRef, HostListener, OnDestroy, ViewChild } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { NavigationEnd, Router } from '@angular/router';
import { filter, Subscription } from 'rxjs';
import { SsoAuthService } from '../../services/sso-auth.service';
import { AccentOption, PortalAccent, ThemeService } from '../../services/theme.service';

/** V2 = login nuevo · V1 = portal SUMA anterior (indexOce) en iframe. */
type PortalEdition = 'v1' | 'v2';

@Component({
    selector: 'app-login-shell',
    templateUrl: './login-shell.page.html',
    styleUrls: ['./login-shell.page.scss'],
    standalone: false
})
export class LoginShellPage implements AfterViewInit, OnDestroy {
  @ViewChild('particlesHost') particlesHost?: ElementRef<HTMLElement>;

  fullBleed = false;
  portalEdition: PortalEdition = 'v2';
  accentPanelOpen = false;
  readonly legacyOceUrl: SafeResourceUrl;
  private mapTick = Date.now();

  private routeSub?: Subscription;
  private themeSub?: Subscription;
  private accentSub?: Subscription;
  private mapReplayTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private themeSvc: ThemeService,
    private router: Router,
    private sanitizer: DomSanitizer,
    private sso: SsoAuthService
  ) {
    this.legacyOceUrl = this.sanitizer.bypassSecurityTrustResourceUrl(
      this.sso.legacyIndexOceUrl()
    );
    this.updateBleed(this.router.url);
    this.routeSub = this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => this.updateBleed(e.urlAfterRedirects || e.url));
    const remount = () => {
      if (this.portalEdition !== 'v2') return;
      queueMicrotask(() => void this.mountEffects());
      setTimeout(() => void this.mountEffects(), 160);
    };
    this.themeSub = this.themeSvc.changes$.subscribe(remount);
    this.accentSub = this.themeSvc.accentChanges$.subscribe(remount);
  }

  /** Bolivia + wordmark SUMA con stroke animation (reinicio periódico). */
  get boliviaSvgSrc(): string {
    return `assets/img/bolivia-departments-outline.svg?v=stroke&t=${this.mapTick}`;
  }

  get sumaSvgSrc(): string {
    return `assets/img/suma-wordmark.svg?v=sg-tight&t=${this.mapTick}`;
  }

  get particleColor(): string {
    return this.accentHex;
  }

  get particleLink(): string {
    return this.theme === 'oscuro' ? '#6b7280' : '#1f7ad4';
  }

  setPortalEdition(edition: PortalEdition): void {
    if (this.portalEdition === edition) return;
    this.portalEdition = edition;
    if (edition === 'v1') {
      this.stopMapReplay();
    } else {
      queueMicrotask(() => void this.mountEffects());
      setTimeout(() => void this.mountEffects(), 200);
    }
  }

  get theme() {
    return this.themeSvc.theme;
  }

  get accent(): PortalAccent {
    return this.themeSvc.accent;
  }

  get accentHex(): string {
    return this.themeSvc.accentHex;
  }

  get accentOptions(): AccentOption[] {
    return this.themeSvc.accentOptions;
  }

  get accentLabel(): string {
    return this.accentOptions.find((o) => o.id === this.accent)?.label || 'Acento';
  }

  @HostListener('document:click')
  onDocClick(): void {
    if (this.accentPanelOpen) this.accentPanelOpen = false;
  }

  toggleTheme(): void {
    this.accentPanelOpen = false;
    this.themeSvc.toggle();
  }

  toggleAccentPanel(ev: Event): void {
    ev.stopPropagation();
    this.accentPanelOpen = !this.accentPanelOpen;
  }

  keepAccentPanel(ev: Event): void {
    ev.stopPropagation();
  }

  setAccent(id: PortalAccent, ev?: Event): void {
    ev?.stopPropagation();
    this.themeSvc.setAccent(id);
  }

  ngAfterViewInit(): void {
    queueMicrotask(() => void this.mountEffects());
    setTimeout(() => void this.mountEffects(), 120);
    setTimeout(() => void this.mountEffects(), 400);
  }

  ngOnDestroy(): void {
    this.stopMapReplay();
    this.routeSub?.unsubscribe();
    this.themeSub?.unsubscribe();
    this.accentSub?.unsubscribe();
  }

  private startMapReplay(): void {
    this.stopMapReplay();
    this.mapReplayTimer = setInterval(() => {
      this.mapTick = Date.now();
    }, 8500);
  }

  private stopMapReplay(): void {
    if (this.mapReplayTimer) {
      clearInterval(this.mapReplayTimer);
      this.mapReplayTimer = null;
    }
  }

  private updateBleed(url: string): void {
    const next =
      /\/login\/olvidar-clave/.test(url) ||
      /\/login\/reset\//.test(url) ||
      /\/login\/registro\/(habituales|otros|orf)/.test(url);
    const changed = next !== this.fullBleed;
    this.fullBleed = next;
    if (changed) {
      queueMicrotask(() => void this.mountEffects());
    }
  }

  private async mountEffects(): Promise<void> {
    if (this.portalEdition === 'v1') return;
    this.startMapReplay();
    const host =
      this.particlesHost?.nativeElement ||
      document.querySelector<HTMLElement>('.auth-shell--centered .auth-stage-bg');
    if (!host) return;

    try {
      const api = window.ParticlesBg;
      if (!api?.mount) return;
      const prev = host as HTMLElement & { __particles?: { destroy?: () => void } };
      try {
        prev.__particles?.destroy?.();
      } catch {
        /* ignore */
      }
      delete prev.__particles;
      host.querySelectorAll(':scope > .tsparticles-bg').forEach((n) => n.remove());
      await api.mount(host);
    } catch (e) {
      console.warn('[login-shell] particles', e);
    }
  }
}
