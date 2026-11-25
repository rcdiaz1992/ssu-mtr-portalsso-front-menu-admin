import { Component, HostListener, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { SumaSessionService } from '../../services/suma-session.service';
import { AccentOption, PortalAccent, ThemeService } from '../../services/theme.service';

@Component({
    selector: 'app-nh-hub',
    templateUrl: './nh-hub.page.html',
    styleUrls: ['./nh-hub.page.scss'],
    standalone: false
})
export class NhHubPage implements OnInit {
  accentPanelOpen = false;

  constructor(
    private router: Router,
    private session: SumaSessionService,
    private themeSvc: ThemeService
  ) {}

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

  ngOnInit(): void {
    if (!this.session.isLoggedIn() || this.session.tipo !== 'NO_HABITUAL') {
      this.router.navigateByUrl('/login/no-habituales');
    }
  }

  /** Cubo 1: alta nuevo operador → portal SUMA legacy #/home por ambiente. */
  goRegistro(): void {
    const dest = this.session.legacyPortalHomeUrl();
    this.session.clearLocal();
    window.location.href = dest;
  }

  goOps(): void {
    void this.router.navigateByUrl('/hub/no-habituales/ops');
  }

  logout(): void {
    this.session.logout('logout');
  }
}
