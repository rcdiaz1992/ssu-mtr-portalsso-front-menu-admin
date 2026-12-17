import { AfterViewInit, Component, HostListener, NgZone, OnDestroy, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { from } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { MENU_CONFIG, resolvePortalNativeRoute } from '../../config/menu';
import {
  buildMenuV2View,
  mapPortalMenuV2FromApi,
  menuCubeColor,
  menuV2IconClass,
  retintMenuV2Families,
  MenuEdition,
  MenuV2Catalog,
  MenuV2Family,
  MenuV2MenuCard,
} from '../../data/menu-v2.adapter';
import { menuIconClass } from '../../data/menu-icons';
import { KeycloakDirectLoginService } from '../../services/keycloak-direct-login.service';
import { KeycloakSessionService } from '../../services/keycloak-session.service';
import { SsoAuthService, SsoMenuNode } from '../../services/sso-auth.service';
import { SumaSessionService } from '../../services/suma-session.service';
import { AccentOption, PortalAccent, ThemeService } from '../../services/theme.service';

const FAV_KEY = 'suma.menu.favorites';
const MENU_EDITION_KEY = MENU_CONFIG.editionStorageKey;
/** Máximo de favoritos en acceso rápido (antes 6). */
const FAV_SLOTS = 12;
/** Huecos vacíos visibles como guía (no llenar los 12). */
const FAV_EMPTY_HINT = 2;

@Component({
    selector: 'app-portal-home',
    templateUrl: './portal-home.page.html',
    styleUrls: ['./portal-home.page.scss'],
    standalone: false
})
export class PortalHomePage implements OnInit, AfterViewInit, OnDestroy {
  usuario = '';
  nombre = '';
  tipo = '';
  perfil = '';
  /** Todos los roles SSO de la sesión (menú V1 = unión de todos). */
  sessionRoles: string[] = [];
  initials = 'SU';
  documento = '';
  correo = '';
  dependencia = '';
  menuFilter = '';
  homeFilter = '';
  menus: SsoMenuNode[] = [];
  loading = false;
  error = '';
  /** Ingreso por Keycloak sin token SUMA (canje desactivado o rechazado): sin menú ni módulos legacy. */
  keycloakNotice = '';
  navOpen = false;
  /** Menú lateral retraído (solo iconos). */
  sideCollapsed = false;
  private readonly sideCollapsedKey = 'suma-portal-side-collapsed';
  userPanelOpen = false;
  accentPanelOpen = false;
  /** Tab del banner: firma | soporte | seguimiento. */
  bannerTab: 'firma' | 'soporte' | 'seguimiento' = 'firma';
  private readonly bannerTabs: Array<'firma' | 'soporte' | 'seguimiento'> = [
    'firma',
    'soporte',
    'seguimiento',
  ];
  private readonly bannerRotateMs = 8500;
  private bannerRotateTimer: ReturnType<typeof setInterval> | null = null;
  /** Tick para reiniciar stroke SVG (mapa Bolivia + wordmark SUMA). */
  private mapTick = Date.now();
  /** Sección (cubo de 1.er nivel) activa → mini-menú lateral. */
  activeSection: SsoMenuNode | null = null;
  /** Cubo expandido en el home (submenú inline, estilo Impuestos). */
  expandedCubeId: number | null = null;
  /** V1 = árbol SSO tal cual · V2 = catálogo JSON + diseño mosaico (misma data de sesión). */
  menuEdition: MenuEdition = MENU_CONFIG.defaultEdition;
  /** Si false, se ocultan los botones V1/V2 (ver menu.config.ts). */
  readonly showMenuEditionToggle = MENU_CONFIG.showEditionToggle;
  private menuV2Catalog: MenuV2Catalog | null = null;
  /** Familias V2 desde API DB (useDbMenuV2); null = usar catálogo JSON. */
  private menuV2FromDb: MenuV2Family[] | null = null;
  menuV2Families: MenuV2Family[] = [];
  /** Familia expandida en home (acordeón). */
  v2OpenFamilyId: string | null = null;
  /** Menú dentro del desplegable con opciones abiertas. */
  v2OpenMenuId: string | null = null;
  /** Familia activa en navegación V2 (equivalente a activeSection de V1). */
  v2ActiveFamilyId: string | null = null;
  /** Menú expandido en la vista sección / lateral V2. */
  v2SectionMenuId: string | null = null;
  /** Acceso rápido visible en V2 (toggle del bosquejo). */
  v2QuickAccessOn = true;
  favoriteIds = new Set<number>();
  /** Opción abierta dentro del shell (iframe), como el portal SUMA. */
  activeId: number | null = null;
  activeTitle = '';
  moduleHref = '';
  moduleUrl: SafeResourceUrl | null = null;
  moduleWarning = '';
  /** Charter / acceso directo: banner + iframe sin menú lateral. */
  directEmbed = false;
  private pendingEmbed = '';
  readonly favSlots = FAV_SLOTS;
  /** Zona de favoritos resaltada al arrastrar una opción. */
  favDropActive = false;
  private dragFavId: number | null = null;
  /** Arrastre táctil (HTML5 DnD no funciona bien en celular). */
  private touchDragId: number | null = null;
  private touchDragging = false;
  private touchStartX = 0;
  private touchStartY = 0;
  private touchTimer: ReturnType<typeof setTimeout> | null = null;
  private touchListenersBound = false;
  private touchGhost: HTMLElement | null = null;
  private suppressClickUntil = 0;
  private readonly onTouchMoveBound = (ev: TouchEvent) => this.onFavTouchMove(ev);
  private readonly onTouchEndBound = (ev: TouchEvent) => this.onFavTouchEnd(ev);

  constructor(
    private router: Router,
    private route: ActivatedRoute,
    private sso: SsoAuthService,
    private session: SumaSessionService,
    private keycloak: KeycloakSessionService,
    private keycloakDirect: KeycloakDirectLoginService,
    private themeSvc: ThemeService,
    private sanitizer: DomSanitizer,
    private zone: NgZone,
    private http: HttpClient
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

  /** Roles de sesión en el panel: se omite USER/USUARIO porque se confunde con el usuario. */
  get visibleSessionRoles(): string[] {
    return (this.sessionRoles || []).filter((rol) => !this.isGenericUserRole(rol));
  }

  /** Dependencia real; no se reusa un rol (PKI_ADUANA, USER, etc.). */
  get visibleDependencia(): string {
    const raw = (this.dependencia || '').trim();
    if (!raw || this.isGenericUserRole(raw) || this.isListedSessionRole(raw)) {
      return '';
    }
    return raw;
  }

  private isGenericUserRole(value: string): boolean {
    return /^(user|usuario)$/i.test((value || '').trim());
  }

  private isListedSessionRole(value: string): boolean {
    const upper = (value || '').trim().toUpperCase();
    if (!upper) return false;
    return (this.sessionRoles || []).some((r) => r.trim().toUpperCase() === upper);
  }

  get boliviaBannerSvgSrc(): string {
    return `assets/img/bolivia-departments-outline.svg?v=stroke&t=${this.mapTick}`;
  }

  get sumaBannerSvgSrc(): string {
    return `assets/img/suma-wordmark.svg?v=sg-tight&t=${this.mapTick}`;
  }


  /**
   * Salidas desde iframes legacy (proxy patchTopBreakout / frame-guard):
   * - SUMA_OCE_HOME → Cancelar / Salir / Finalizar → home menú V2 (no portal V1).
   * - SUMA_LEGACY_LOGIN → Charter a legacy; resto: mantener sesión del shell.
   */
  @HostListener('window:message', ['$event'])
  onFrameMessage(ev: MessageEvent): void {
    const type = ev?.data?.type;
    if (type === 'SUMA_OCE_HOME') {
      this.zone.run(() => {
        if (this.directEmbed || this.session.usuario === 'REG_CHARTER') {
          this.leaveCharterToLegacyPortal();
          return;
        }
        this.returnFromLegacyModuleToV2();
      });
      return;
    }
    if (type !== 'SUMA_LEGACY_LOGIN') return;
    if (this.directEmbed || this.session.usuario === 'REG_CHARTER') {
      const dest =
        typeof ev.data.url === 'string' && ev.data.url
          ? ev.data.url
          : this.session.legacyPortalHomeUrl();
      this.session.logoutExternal(dest, 'logout');
      return;
    }
    this.seedLegacySessionCookies();
    this.moduleWarning =
      'El módulo intentó ir al login SSO. Se mantuvo la sesión del portal; reabrí la opción o usá «Abrir aparte».';
  }

  /** Cierra el iframe y vuelve al home del menú V2 (nunca portal/index.html V1). */
  private returnFromLegacyModuleToV2(): void {
    if (this.menuEdition !== 'v2') {
      this.setMenuEdition('v2');
    }
    this.goHome();
  }

  @HostListener('document:click')
  onDocClick(): void {
    if (this.userPanelOpen) this.userPanelOpen = false;
    if (this.accentPanelOpen) this.accentPanelOpen = false;
  }

  @HostListener('document:keydown.escape')
  onEsc(): void {
    if (this.accentPanelOpen) this.accentPanelOpen = false;
    if (this.v2OpenFamilyId) this.closeV2Panels();
  }

  ngOnInit(): void {
    // OCE (Charter y otros) llama parent.hideScroll / showScroll en modales Bootstrap.
    const w = window as Window & { hideScroll?: () => void; showScroll?: () => void };
    if (typeof w.hideScroll !== 'function') w.hideScroll = () => undefined;
    if (typeof w.showScroll !== 'function') w.showScroll = () => undefined;

    try {
      this.sideCollapsed = localStorage.getItem(this.sideCollapsedKey) === '1';
    } catch {
      this.sideCollapsed = false;
    }
    try {
      // Con useDbMenuV2 forzar V2 para validar el backend (ignora preferencia local).
      if (MENU_CONFIG.useDbMenuV2) {
        this.menuEdition = 'v2';
      } else {
        const stored = localStorage.getItem(MENU_EDITION_KEY);
        this.menuEdition =
          stored === 'v2' || stored === 'v1' ? stored : MENU_CONFIG.defaultEdition;
      }
    } catch {
      this.menuEdition = MENU_CONFIG.defaultEdition;
    }
    if (!MENU_CONFIG.useDbMenuV2) {
      this.loadMenuV2Catalog();
    }

    const token = this.session.token;
    this.usuario = this.session.usuario;
    const raw = this.session.tipo;
    if (raw === 'NO_HABITUAL') {
      this.router.navigateByUrl('/hub/no-habituales');
      return;
    }
    if (!token) {
      if (this.keycloak.isLoggedIn()) {
        this.startFromKeycloak();
        return;
      }
      this.session.logout('missing');
      return;
    }
    this.startSumaSession(token, raw);
  }

  /** Ingreso por redirección a Keycloak: canjea el access token por la sesión SUMA de b-sso. */
  private startFromKeycloak(): void {
    if (!this.keycloak.sumaExchange) {
      this.loadKeycloakUser();
      return;
    }
    const tipo = this.keycloak.user()?.tipo || '';
    this.loading = true;
    from(this.keycloak.accessToken())
      .pipe(switchMap((accessToken) => this.sso.exchangeKeycloakToken(accessToken, tipo)))
      .subscribe({
        next: (res) => {
          this.loading = false;
          this.session.establish(res);
          this.usuario = res.usuario;
          this.startSumaSession(res.token, res.tipo);
        },
        error: (err) => {
          this.loading = false;
          this.loadKeycloakUser(String(err?.message || 'error desconocido'));
        },
      });
  }

  private startSumaSession(token: string, raw: string): void {
    this.capturePendingEmbed();
    this.tipo = raw;
    this.initials = this.makeInitials(this.usuario || 'SU');
    this.loadFavorites();
    this.session.startWatch();
    this.loading = true;
    this.sso.credentialPortal(token).subscribe({
      next: (session) => {
        this.loading = false;
        this.usuario = session.usuario || this.usuario;
        this.nombre = session.nombre;
        this.tipo = session.tipo || this.tipo;
        this.sessionRoles = [...(session.roles || [])].sort((a, b) =>
          a.localeCompare(b, 'es')
        );
        this.perfil =
          this.visibleSessionRoles.length > 0
            ? this.visibleSessionRoles.join(' · ')
            : session.tipo || 'SUMA';
        this.documento = session.documento;
        this.correo = session.correo;
        this.dependencia = session.dependencia || '';
        this.menus = session.menus;
        this.rebuildMenuV2();
        this.loadMenuV2FromDb(token);
        this.initials = this.makeInitials(this.nombre || this.usuario || 'SU');
        if (session.tipo) sessionStorage.setItem('suma.tipoUser', session.tipo);
        if (session.usuario) sessionStorage.setItem('suma.usuario', session.usuario);
        this.session.setOperadorCookies(
          session.documento || undefined,
          session.tipoDocumento || 'NIT'
        );
        this.tryOpenPendingEmbed();
        this.syncPortalView();
      },
      error: (err) => {
        this.loading = false;
        const msg = String(err?.message || err?.error?.result || '');
        if (this.session.isSessionDeadMessage(msg) && !this.pendingEmbed) {
          this.session.logout(
            /otro (equipo|dispositivo)|concurrente/i.test(msg) ? 'remote' : 'expired',
            this.session.messageFor(
              /otro (equipo|dispositivo)|concurrente/i.test(msg) ? 'remote' : 'expired',
              msg
            )
          );
          return;
        }
        if (!this.pendingEmbed) {
          this.error = msg || 'No se pudo cargar el menú del SSO';
        }
        this.tryOpenPendingEmbed();
        this.syncPortalView();
      },
    });
  }

  /**
   * Sin token SUMA (canje desactivado o rechazado por b-sso): solo la identidad de Keycloak,
   * sin credentialPortal ni cookies legacy.
   */
  private loadKeycloakUser(exchangeError = ''): void {
    const user = this.keycloak.user();
    if (!user) return;
    this.usuario = user.usuario;
    this.nombre = user.nombre;
    this.correo = user.correo;
    this.tipo = user.tipo;
    this.sessionRoles = [...(user.roles || [])].sort((a, b) => a.localeCompare(b, 'es'));
    this.perfil =
      this.visibleSessionRoles.length > 0
        ? this.visibleSessionRoles.join(' · ')
        : user.tipo || 'SUMA';
    this.dependencia = [user.gerencia, user.unidad].filter(Boolean).join(' · ');
    this.initials = this.makeInitials(this.nombre || this.usuario || 'SU');
    this.menus = [];
    this.keycloakNotice = exchangeError
      ? `Ingresó con SSO SUMA (Keycloak), pero b-sso no abrió la sesión SUMA (${exchangeError}). ` +
        'Sin esa sesión no hay menú ni módulos: cierre sesión y entre con el ingreso clásico.'
      : 'Ingresó con SSO SUMA (Keycloak). El menú y los módulos SUMA requieren la sesión de b-sso, ' +
        'que no se solicita en este ambiente: para usarlos, cierre sesión y entre con el ingreso clásico.';
    this.syncPortalView();
  }

  ngAfterViewInit(): void {
    queueMicrotask(() => this.mountEffects());
  }

  ngOnDestroy(): void {
    this.stopBannerRotate();
    this.clearTouchDrag();
    this.session.stopWatch();
    document.documentElement.removeAttribute('data-portal-view');
    document.documentElement.removeAttribute('data-portal-embed');
  }

  private makeInitials(value: string): string {
    const parts = (value || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'SU';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  toggleTheme(ev?: Event): void {
    ev?.stopPropagation();
    this.accentPanelOpen = false;
    this.themeSvc.toggle();
    this.retintCubes();
    queueMicrotask(() => void this.mountEffects());
    setTimeout(() => void this.mountEffects(), 160);
  }

  toggleAccentPanel(ev: Event): void {
    ev.stopPropagation();
    this.userPanelOpen = false;
    this.accentPanelOpen = !this.accentPanelOpen;
  }

  keepAccentPanel(ev: Event): void {
    ev.stopPropagation();
  }

  setAccent(id: PortalAccent, ev?: Event): void {
    ev?.stopPropagation();
    this.themeSvc.setAccent(id);
    this.retintCubes();
    queueMicrotask(() => void this.mountEffects());
    setTimeout(() => void this.mountEffects(), 160);
  }

  toggleUserPanel(ev: Event): void {
    ev.stopPropagation();
    this.accentPanelOpen = false;
    this.userPanelOpen = !this.userPanelOpen;
  }

  keepUserPanel(ev: Event): void {
    ev.stopPropagation();
  }

  goHomeFromPanel(): void {
    this.userPanelOpen = false;
    this.goHome();
  }

  get portalView(): 'home' | 'section' | 'module' {
    if (this.moduleUrl) return 'module';
    if (this.menuEdition === 'v2' && this.v2ActiveFamilyId) return 'section';
    if (this.activeSection) return 'section';
    return 'home';
  }

  get v2ActiveFamily(): MenuV2Family | null {
    if (!this.v2ActiveFamilyId) return null;
    return this.menuV2Families.find((f) => f.id === this.v2ActiveFamilyId) || null;
  }

  v2SideMenus(): MenuV2MenuCard[] {
    const fam = this.v2ActiveFamily;
    if (!fam) return [];
    const q = this.menuFilter.trim().toLowerCase();
    if (!q) return fam.menus;
    return fam.menus
      .map((m) => ({
        ...m,
        options: m.options.filter(
          (o) =>
            (o.name || '').toLowerCase().includes(q) ||
            (o.node?.titulo || '').toLowerCase().includes(q) ||
            m.name.toLowerCase().includes(q)
        ),
      }))
      .filter((m) => m.options.length || m.name.toLowerCase().includes(q));
  }

  private syncPortalView(): void {
    document.documentElement.setAttribute('data-portal-view', this.portalView);
    if (this.directEmbed) {
      document.documentElement.setAttribute('data-portal-embed', '1');
    } else {
      document.documentElement.removeAttribute('data-portal-embed');
    }
    // Tras *ngIf del lateral: esperar layout real (altura > 0) antes de montar redes.
    setTimeout(() => void this.mountHomeParticles(), 0);
    setTimeout(() => void this.mountHomeParticles(), 120);
  }

  private capturePendingEmbed(): void {
    const raw = this.route.snapshot.queryParamMap.get('embed') || '';
    if (!raw) return;
    this.pendingEmbed = raw;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {},
      replaceUrl: true,
    });
  }

  private tryOpenPendingEmbed(): void {
    if (!this.pendingEmbed) return;
    const href = this.normalizeEmbedHref(this.pendingEmbed);
    this.pendingEmbed = '';
    if (!href) return;
    const title = /oceCharter/i.test(href) ? 'Registro Charter' : 'Módulo';
    this.openEmbedUrl(href, title, true);
  }

  private normalizeEmbedHref(raw: string): string {
    return this.sso.toEmbedSrc(raw);
  }

  openEmbedUrl(href: string, title: string, direct = false): void {
    this.moduleWarning = '';
    this.seedLegacySessionCookies();
    if (/oceCharter/i.test(href)) {
      this.session.seedCharterEntryCookies();
    }
    const framed = this.withCacheBust(href);
    this.directEmbed = direct;
    this.activeId = -1;
    this.activeTitle = title;
    this.moduleHref = framed;
    this.moduleUrl = this.sanitizer.bypassSecurityTrustResourceUrl(framed);
    this.navOpen = false;
    this.syncPortalView();
  }

  setBannerTab(tab: 'firma' | 'soporte' | 'seguimiento'): void {
    if (this.bannerTab === tab) {
      this.replayBannerSvg();
      this.startBannerRotate();
      return;
    }
    this.bannerTab = tab;
    queueMicrotask(() => this.replayBannerSvg());
    this.startBannerRotate();
  }

  private async mountEffects(): Promise<void> {
    this.replayBannerSvg();
    this.startBannerRotate();
    try {
      if (window.ParticlesBg?.autoMount) {
        await window.ParticlesBg.autoMount();
      }
    } catch {
      /* ignore */
    }
    // Mapa / autoformas = SVG stroke. Solo redes tsParticles.
    await this.mountHomeParticles(true);
  }

  private startBannerRotate(): void {
    this.stopBannerRotate();
    this.bannerRotateTimer = setInterval(() => this.advanceBannerTab(), this.bannerRotateMs);
  }

  private stopBannerRotate(): void {
    if (this.bannerRotateTimer) {
      clearInterval(this.bannerRotateTimer);
      this.bannerRotateTimer = null;
    }
  }

  private advanceBannerTab(): void {
    const i = this.bannerTabs.indexOf(this.bannerTab);
    const next = this.bannerTabs[(i + 1) % this.bannerTabs.length];
    this.bannerTab = next;
    queueMicrotask(() => this.replayBannerSvg());
  }

  /** Reinicia stroke animation: mapa Bolivia + wordmark SUMA (+ tabs banner). */
  private replayBannerSvg(): void {
    this.zone.run(() => {
      this.mapTick = Date.now();
    });
    // Tabs legacy que aún usan <object>
    document
      .querySelectorAll<HTMLObjectElement>('object.soporte-svg, object.seguimiento-svg')
      .forEach((obj) => {
        const base = (obj.getAttribute('data') || obj.data || '').split('?')[0];
        if (!base) return;
        obj.data = `${base}?t=${Date.now()}`;
      });
  }

  /** Fondo de redes (tsParticles) en tablero, lateral, barra superior y banner. */
  private async mountHomeParticles(forceRemount = false): Promise<void> {
    try {
      const nodes = document.querySelectorAll<HTMLElement>(
        '.suma-banner-slot[data-particles], .home-board[data-particles], .shell-side-fx[data-particles], .shell-top[data-particles]'
      );
      for (const el of Array.from(nodes)) {
        const host = el as HTMLElement & {
          __particles?: { resize?: () => void; refresh?: () => void; destroy?: () => void };
        };
        const box = el.getBoundingClientRect();
        if (box.width < 2 || box.height < 2) continue;

        if (host.__particles) {
          if (!forceRemount) {
            try {
              host.__particles.resize?.();
              host.__particles.refresh?.();
            } catch {
              /* ignore */
            }
            const canvas = el.querySelector(':scope > .tsparticles-bg canvas');
            if (canvas && canvas.clientHeight > 0) continue;
          }
          try {
            host.__particles.destroy?.();
          } catch {
            /* ignore */
          }
          delete host.__particles;
        }
        await window.ParticlesBg?.mount?.(el);
      }
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    } catch {
      /* ignore */
    }
  }

  /** Cubos del primer nivel (raíz del menú SSO). */
  rootCubes(): SsoMenuNode[] {
    const q = this.homeFilter.trim().toLowerCase();
    if (!q) return this.menus;
    return this.menus.filter(
      (item) =>
        this.nodeMatches(item, q) || this.leaves(item).some((leaf) => this.nodeMatches(leaf, q))
    );
  }

  /** Resultados planos del buscador (hojas). */
  searchLeaves(): SsoMenuNode[] {
    const q = this.homeFilter.trim().toLowerCase();
    if (!q) return [];
    return this.menus
      .reduce((acc, item) => acc.concat(this.leaves(item)), [] as SsoMenuNode[])
      .filter((leaf) => this.nodeMatches(leaf, q));
  }

  sideMenu(): SsoMenuNode[] {
    if (!this.activeSection) return [];
    const q = this.menuFilter.trim().toLowerCase();
    const kids = this.activeSection.opciones;
    if (!q) return kids;
    return kids
      .map((item) => this.filterNode(item, q))
      .filter((item): item is SsoMenuNode => !!item);
  }

  sectionChildren(): SsoMenuNode[] {
    return this.activeSection?.opciones || [];
  }

  leaves(item: SsoMenuNode): SsoMenuNode[] {
    if (!item.opciones.length) return [item];
    return item.opciones.reduce((acc, child) => acc.concat(this.leaves(child)), [] as SsoMenuNode[]);
  }

  initialsOf(titulo: string): string {
    const parts = (titulo || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '·';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  iconOf(item: SsoMenuNode): string {
    return menuIconClass(item.titulo, item.descripcion);
  }

  cubeColor(index: number): string {
    return menuCubeColor(index, this.accentHex);
  }

  cubeOptionsLabel(n: number): string {
    return n === 1 ? '1 opción' : `${n} opciones`;
  }

  childCount(item: SsoMenuNode): number {
    return this.leaves(item).length;
  }

  hasChildren(item: SsoMenuNode): boolean {
    return !!item.opciones?.length;
  }

  /**
   * Cubo con lista de opciones → no navega (solo la flecha despliega).
   * Cubo hoja (sin opciones) → abre el módulo.
   */
  onCubeClick(item: SsoMenuNode): void {
    if (this.shouldSuppressNavClick()) return;
    if (this.hasChildren(item)) return;
    this.openNode(item);
  }

  /** Flecha: solo despliega / pliega las opciones del cubo. */
  toggleCubeOptions(item: SsoMenuNode, ev: Event): void {
    ev.stopPropagation();
    if (!this.hasChildren(item)) return;
    this.expandedCubeId = this.expandedCubeId === item.id ? null : item.id;
  }

  /** Opción hija: si tiene hijos → mini menú lateral; si es hoja → módulo. */
  onOptionClick(child: SsoMenuNode, parent: SsoMenuNode): void {
    if (this.shouldSuppressNavClick()) return;
    if (this.hasChildren(child)) {
      this.enterSection(child);
      return;
    }
    this.openFromHome(child, parent);
  }

  enterSection(item: SsoMenuNode): void {
    this.activeSection = item;
    this.expandedCubeId = null;
    this.homeFilter = '';
    this.menuFilter = '';
    this.moduleUrl = null;
    this.moduleHref = '';
    this.activeId = null;
    this.activeTitle = '';
    this.moduleWarning = '';
    this.navOpen = false;
    this.syncPortalView();
  }

  openFromHome(leaf: SsoMenuNode, section?: SsoMenuNode): void {
    if (this.shouldSuppressNavClick()) return;
    if (section) this.activeSection = section;
    else this.activeSection = this.findRootFor(leaf);
    this.openNode(leaf);
  }

  openNode(node: SsoMenuNode): void {
    const rawUrl = String(node.url || '').trim();
    // PORTAL_ROUTE: V2 (portal://…) y V1 (%ip…/menu-admin/… → misma pantalla Angular).
    // Solo paths en PORTAL_NATIVE_ROUTES; el resto sigue a iframe legacy.
    const portalRoute = resolvePortalNativeRoute(rawUrl);
    if (portalRoute) {
      this.navOpen = false;
      this.closeV2Panels();
      this.moduleUrl = null;
      this.moduleHref = '';
      this.activeId = null;
      this.router.navigateByUrl(portalRoute);
      return;
    }
    let href = this.sso.resolveMenuUrl(rawUrl);
    if (!href) {
      if (node.opciones.length) {
        this.enterSection(node);
        return;
      }
      this.moduleWarning =
        `La opción «${node.titulo || 'sin título'}» no tiene URL de módulo configurada.`;
      this.moduleUrl = null;
      this.moduleHref = '';
      this.activeTitle = node.titulo || 'Módulo';
      this.syncPortalView();
      return;
    }
    // Misma regla que hub: no strippear hostIp (en desa-suma2 /sso y /oce no son el SSO).
    href = this.sso.toEmbedSrc(href);
    this.moduleWarning = '';
    this.seedLegacySessionCookies();
    const framed = this.withCacheBust(href);
    this.activeId = node.id;
    this.activeTitle = node.titulo || node.descripcion || 'Módulo';
    this.moduleHref = framed;
    this.moduleUrl = this.sanitizer.bypassSecurityTrustResourceUrl(framed);
    if (!this.activeSection && !(this.menuEdition === 'v2' && this.v2ActiveFamilyId)) {
      this.activeSection = this.findRootFor(node);
    }
    this.navOpen = false;
    this.syncPortalView();
  }

  private seedLegacySessionCookies(): void {
    this.session.seedCookies();
  }

  openExternal(): void {
    if (this.moduleHref) {
      window.open(this.moduleHref, '_blank', 'noopener');
    }
  }

  onModuleFrameLoad(ev: Event): void {
    // FRVMR (y otros) pueden limpiar storage del mismo origen; re-sembrar shell.
    this.seedLegacySessionCookies();
    const iframe = ev.target as HTMLIFrameElement;
    try {
      const href = iframe.contentWindow?.location?.href || '';
      if (!href || href === 'about:blank') return;
      // Cancelar/Salir/Finalizar → portal V1 o indexOce: volver al home V2 del shell.
      if (
        /\/portal\/(?:index\.html)?(?:\?|#|$)/i.test(href) ||
        /\/portal\/listener\.html/i.test(href) ||
        (/#\/home(?:\?|$)/i.test(href) && /\/portal\//i.test(href))
      ) {
        if (this.directEmbed || this.session.usuario === 'REG_CHARTER') {
          this.leaveCharterToLegacyPortal();
          return;
        }
        this.returnFromLegacyModuleToV2();
        return;
      }
      if (
        /\/sso\/indexOce\.html|\/sso\/indexLogin\.html|\/login(?:\/portal)?(?:\?|#|$)/i.test(
          href
        ) ||
        /#\/login(?:\/portal)?(?:\?|$)/i.test(href)
      ) {
        if (this.directEmbed || this.session.usuario === 'REG_CHARTER') {
          this.leaveCharterToLegacyPortal();
          return;
        }
        this.returnFromLegacyModuleToV2();
        return;
      }
      if (this.directEmbed) {
        this.fixEmbedFrameScroll(iframe);
      }
    } catch {
      /* cross-origin */
    }
  }

  /** Charter: scroll interno del iframe (sin auto-altura que deja huecos enormes). */
  private fixEmbedFrameScroll(iframe: HTMLIFrameElement): void {
    try {
      const win = iframe.contentWindow as (Window & {
        hideScroll?: () => void;
        showScroll?: () => void;
      }) | null;
      const doc = iframe.contentDocument || win?.document;
      if (!doc || !win) return;
      const noop = () => undefined;
      if (typeof win.hideScroll !== 'function') win.hideScroll = noop;
      if (typeof win.showScroll !== 'function') win.showScroll = noop;
      try {
        const p = win.parent as Window & { hideScroll?: () => void; showScroll?: () => void };
        if (p) {
          if (typeof p.hideScroll !== 'function') p.hideScroll = noop;
          if (typeof p.showScroll !== 'function') p.showScroll = noop;
        }
      } catch {
        /* ignore */
      }
      iframe.style.height = '';
      const styleId = 'suma-portal-embed-scroll';
      let style = doc.getElementById(styleId) as HTMLStyleElement | null;
      if (!style) {
        style = doc.createElement('style');
        style.id = styleId;
        (doc.head || doc.documentElement).appendChild(style);
      }
      style.textContent = `
        html {
          height: 100% !important;
          overflow: hidden !important;
        }
        body {
          height: 100% !important;
          max-height: 100% !important;
          min-height: 0 !important;
          overflow-x: hidden !important;
          overflow-y: auto !important;
          margin: 0 !important;
        }
        .main-container, .page-content, #main-container, .container,
        .tab-content, .widget-body, .widget-main, .panel-body {
          overflow: visible !important;
          max-height: none !important;
        }
        /* Alertas OCE visibles dentro del iframe */
        .modal,
        .modal.modal-central {
          position: fixed !important;
          top: 0 !important;
          right: 0 !important;
          bottom: 0 !important;
          left: 0 !important;
          overflow: auto !important;
          z-index: 10050 !important;
        }
        .modal-dialog,
        .modal-dialog-s {
          margin: 12vh auto !important;
          position: relative !important;
          z-index: 10051 !important;
        }
        .modal-backdrop {
          position: fixed !important;
          z-index: 10040 !important;
        }
      `;
    } catch {
      /* cross-origin */
    }
  }

  private withCacheBust(href: string): string {
    const hashAt = href.indexOf('#');
    const path = hashAt >= 0 ? href.slice(0, hashAt) : href;
    const hash = hashAt >= 0 ? href.slice(hashAt) : '';
    const join = path.includes('?') ? '&' : '?';
    return `${path}${join}_=${Date.now()}${hash}`;
  }

  /** Temporal: fin Charter → portal legacy #/home del ambiente. */
  private leaveCharterToLegacyPortal(): void {
    this.session.logoutExternal(this.session.legacyPortalHomeUrl(), 'logout');
  }

  goHome(): void {
    if (this.directEmbed) {
      this.leaveCharterToLegacyPortal();
      return;
    }
    this.activeSection = null;
    this.expandedCubeId = null;
    this.v2ActiveFamilyId = null;
    this.v2SectionMenuId = null;
    this.closeV2Panels();
    this.activeId = null;
    this.activeTitle = '';
    this.moduleHref = '';
    this.moduleUrl = null;
    this.moduleWarning = '';
    this.menuFilter = '';
    this.homeFilter = '';
    this.navOpen = false;
    this.directEmbed = false;
    this.syncPortalView();
  }

  closeModule(): void {
    if (this.directEmbed) {
      this.leaveCharterToLegacyPortal();
      return;
    }
    this.activeId = null;
    this.activeTitle = '';
    this.moduleHref = '';
    this.moduleUrl = null;
    this.moduleWarning = '';
    this.directEmbed = false;
    this.syncPortalView();
  }

  isActive(node: SsoMenuNode): boolean {
    return this.activeId != null && node.id === this.activeId;
  }

  isFavorite(node: SsoMenuNode): boolean {
    return this.favoriteIds.has(Number(node?.id));
  }

  toggleFavorite(node: SsoMenuNode, ev?: Event): void {
    ev?.stopPropagation();
    ev?.preventDefault();
    const id = Number(node?.id);
    if (!Number.isFinite(id) || id <= 0) return;
    if (this.favoriteIds.has(id)) {
      const next = new Set(this.favoriteIds);
      next.delete(id);
      this.favoriteIds = next;
    } else {
      this.addFavorite(id);
    }
    this.persistFavorites();
  }

  /** Solo hojas (opción con URL / sin hijos) se pueden arrastrar a favoritos. */
  canDragToFav(node: SsoMenuNode): boolean {
    return !!node && Number(node.id) > 0 && !this.hasChildren(node);
  }

  /** Evita que el click post-touch abra el módulo tras soltar en favoritos. */
  shouldSuppressNavClick(): boolean {
    return Date.now() < this.suppressClickUntil;
  }

  onFavDragStart(node: SsoMenuNode, ev: DragEvent): void {
    if (!this.canDragToFav(node)) {
      ev.preventDefault();
      return;
    }
    this.dragFavId = node.id;
    this.favDropActive = true;
    try {
      ev.dataTransfer?.setData('text/plain', String(node.id));
      ev.dataTransfer?.setData('application/x-suma-fav', String(node.id));
      if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'copyMove';
    } catch {
      /* algunos navegadores bloquean MIME custom; text/plain + dragFavId alcanzan */
    }
    // Evita que el click del botón dispare navegación al soltar
    this.suppressClickUntil = Date.now() + 350;
  }

  onFavDragEnd(): void {
    this.dragFavId = null;
    this.favDropActive = false;
  }

  onFavDragOver(ev: DragEvent): void {
    // Durante dragover muchos browsers no exponen MIME custom; confiar en dragFavId / flag
    if (!this.isFavDrag(ev) && this.dragFavId == null && !this.favDropActive) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (ev.dataTransfer) {
      ev.dataTransfer.dropEffect = this.favoriteIds.has(this.dragFavId ?? -1) ? 'move' : 'copy';
    }
    this.favDropActive = true;
  }

  onFavDragLeave(ev: DragEvent): void {
    const t = ev.currentTarget as HTMLElement | null;
    const related = ev.relatedTarget as Node | null;
    if (t && related && t.contains(related)) return;
    this.favDropActive = false;
  }

  onFavDrop(ev: DragEvent, beforeId?: number): void {
    ev.preventDefault();
    ev.stopPropagation();
    this.favDropActive = false;
    const raw =
      ev.dataTransfer?.getData('application/x-suma-fav') ||
      ev.dataTransfer?.getData('text/plain') ||
      (this.dragFavId != null ? String(this.dragFavId) : '');
    const id = Number(String(raw).trim());
    this.dragFavId = null;
    this.suppressClickUntil = Date.now() + 450;
    if (!Number.isFinite(id) || id <= 0) return;
    const node = this.resolveFavoriteNode(id);
    if (!node || this.hasChildren(node)) return;
    this.addFavorite(id, beforeId);
    this.persistFavorites();
  }

  /**
   * Celular: mantener ~0,2s y arrastrar hasta «Acceso rápido».
   * (drag HTML5 casi no existe en touch).
   */
  onFavTouchStart(node: SsoMenuNode, ev: TouchEvent): void {
    if (!this.canDragToFav(node) || !ev.touches.length) return;
    const t = ev.touches[0];
    this.clearTouchDrag(false);
    this.touchDragId = node.id;
    this.touchDragging = false;
    this.touchStartX = t.clientX;
    this.touchStartY = t.clientY;
    this.bindTouchDragListeners();
    this.touchTimer = setTimeout(() => {
      this.zone.run(() => {
        if (this.touchDragId !== node.id) return;
        this.touchDragging = true;
        this.favDropActive = true;
        this.ensureFavStripVisible();
        this.mountTouchGhost(node, this.touchStartX, this.touchStartY);
        if (navigator.vibrate) {
          try {
            navigator.vibrate(18);
          } catch {
            /* ignore */
          }
        }
      });
    }, 220);
  }

  private onFavTouchMove(ev: TouchEvent): void {
    if (this.touchDragId == null || !ev.touches.length) return;
    const t = ev.touches[0];
    const dx = t.clientX - this.touchStartX;
    const dy = t.clientY - this.touchStartY;
    if (!this.touchDragging) {
      if (Math.hypot(dx, dy) > 14) {
        this.zone.run(() => this.clearTouchDrag(false));
      }
      return;
    }
    ev.preventDefault();
    this.moveTouchGhost(t.clientX, t.clientY);
    const overFav = this.isPointOverFavStrip(t.clientX, t.clientY);
    if (this.favDropActive !== overFav) {
      this.zone.run(() => {
        this.favDropActive = overFav;
      });
    }
  }

  private onFavTouchEnd(ev: TouchEvent): void {
    if (this.touchDragId == null) {
      this.zone.run(() => this.clearTouchDrag());
      return;
    }
    const id = this.touchDragId;
    const wasDragging = this.touchDragging;
    this.zone.run(() => {
      if (wasDragging) {
        const touch = ev.changedTouches?.[0];
        const x = touch?.clientX ?? -1;
        const y = touch?.clientY ?? -1;
        if (this.isPointOverFavStrip(x, y)) {
          const node = this.resolveFavoriteNode(id);
          if (node && !this.hasChildren(node)) {
            this.addFavorite(id);
            this.persistFavorites();
            this.suppressClickUntil = Date.now() + 500;
          }
        }
      }
      this.clearTouchDrag();
    });
  }

  private bindTouchDragListeners(): void {
    if (this.touchListenersBound) return;
    this.touchListenersBound = true;
    document.addEventListener('touchmove', this.onTouchMoveBound, { passive: false });
    document.addEventListener('touchend', this.onTouchEndBound);
    document.addEventListener('touchcancel', this.onTouchEndBound);
  }

  private unbindTouchDragListeners(): void {
    if (!this.touchListenersBound) return;
    this.touchListenersBound = false;
    document.removeEventListener('touchmove', this.onTouchMoveBound);
    document.removeEventListener('touchend', this.onTouchEndBound);
    document.removeEventListener('touchcancel', this.onTouchEndBound);
  }

  private clearTouchDrag(unbind = true): void {
    if (this.touchTimer) {
      clearTimeout(this.touchTimer);
      this.touchTimer = null;
    }
    this.touchDragId = null;
    this.touchDragging = false;
    this.favDropActive = false;
    this.removeTouchGhost();
    if (unbind) this.unbindTouchDragListeners();
  }

  private ensureFavStripVisible(): void {
    const strip = document.querySelector('.fav-strip') as HTMLElement | null;
    strip?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  private isPointOverFavStrip(x: number, y: number): boolean {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    return !!el?.closest('.fav-strip');
  }

  private mountTouchGhost(node: SsoMenuNode, x: number, y: number): void {
    this.removeTouchGhost();
    const ghost = document.createElement('div');
    ghost.className = 'fav-drag-ghost';
    ghost.textContent = node.titulo || 'Favorito';
    document.body.appendChild(ghost);
    this.touchGhost = ghost;
    this.moveTouchGhost(x, y);
  }

  private moveTouchGhost(x: number, y: number): void {
    if (!this.touchGhost) return;
    this.touchGhost.style.transform = `translate(${x - 56}px, ${y - 28}px)`;
  }

  private removeTouchGhost(): void {
    this.touchGhost?.remove();
    this.touchGhost = null;
  }

  favoriteNodes(): SsoMenuNode[] {
    const byId = this.favoriteNodeIndex();
    return [...this.favoriteIds]
      .map((id) => byId.get(Number(id)))
      .filter((n): n is SsoMenuNode => !!n && !this.hasChildren(n));
  }

  emptyFavSlots(): number[] {
    const used = this.favoriteIds.size;
    const remaining = Math.max(0, FAV_SLOTS - used);
    const hint = Math.min(FAV_EMPTY_HINT, remaining);
    return Array.from({ length: hint }, (_, i) => i);
  }

  private isFavDrag(ev: DragEvent): boolean {
    const types = ev.dataTransfer?.types;
    if (!types) return false;
    return (
      Array.from(types as unknown as string[]).includes('application/x-suma-fav') ||
      Array.from(types as unknown as string[]).includes('text/plain')
    );
  }

  private addFavorite(id: number, beforeId?: number): void {
    const nid = Number(id);
    if (!Number.isFinite(nid) || nid <= 0) return;
    const order = [...this.favoriteIds].map(Number).filter((x) => x !== nid);
    const before = beforeId != null ? Number(beforeId) : NaN;
    if (Number.isFinite(before) && order.includes(before)) {
      order.splice(order.indexOf(before), 0, nid);
    } else {
      order.push(nid);
    }
    while (order.length > FAV_SLOTS) order.shift();
    this.favoriteIds = new Set(order);
    // Si el acceso rápido V2 estaba oculto, mostrarlo al agregar
    if (this.menuEdition === 'v2' && !this.v2QuickAccessOn) {
      this.v2QuickAccessOn = true;
    }
  }

  /** Índice V1 (SSO) + opciones V2 (DB/catálogo) para resolver favoritos. */
  private favoriteNodeIndex(): Map<number, SsoMenuNode> {
    const byId = new Map<number, SsoMenuNode>();
    const put = (n: SsoMenuNode | null | undefined) => {
      const id = Number(n?.id);
      if (!n || !Number.isFinite(id) || id <= 0) return;
      // Preferir hoja (sin hijos) si hay colisión de id
      const prev = byId.get(id);
      if (!prev || (!this.hasChildren(n) && this.hasChildren(prev))) {
        byId.set(id, n);
      }
    };
    const walk = (nodes: SsoMenuNode[] | undefined) => {
      for (const n of nodes || []) {
        put(n);
        walk(n.opciones);
      }
    };
    walk(this.menus);
    for (const fam of this.menuV2Families || []) {
      for (const menu of fam.menus || []) {
        for (const opt of menu.options || []) {
          put(opt.node);
        }
      }
    }
    return byId;
  }

  private resolveFavoriteNode(id: number): SsoMenuNode | null {
    return this.favoriteNodeIndex().get(Number(id)) || null;
  }

  private findNodeById(id: number): SsoMenuNode | null {
    return this.resolveFavoriteNode(id);
  }

  private loadFavorites(): void {
    try {
      const raw = localStorage.getItem(FAV_KEY);
      const ids = raw ? (JSON.parse(raw) as unknown[]) : [];
      const nums = (Array.isArray(ids) ? ids : [])
        .map((x) => Number(x))
        .filter((x) => Number.isFinite(x) && x > 0)
        .slice(0, FAV_SLOTS);
      this.favoriteIds = new Set(nums);
    } catch {
      this.favoriteIds = new Set();
    }
  }

  private persistFavorites(): void {
    localStorage.setItem(FAV_KEY, JSON.stringify([...this.favoriteIds].map(Number)));
  }

  private findRootFor(node: SsoMenuNode): SsoMenuNode | null {
    for (const root of this.menus) {
      if (root.id === node.id) return root;
      if (this.containsNode(root, node.id)) return root;
    }
    return null;
  }

  private containsNode(root: SsoMenuNode, id: number): boolean {
    return root.opciones.some((c) => c.id === id || this.containsNode(c, id));
  }

  private nodeMatches(item: SsoMenuNode, q: string): boolean {
    return (
      (item.titulo || '').toLowerCase().includes(q) ||
      (item.descripcion || '').toLowerCase().includes(q)
    );
  }

  setMenuEdition(edition: MenuEdition): void {
    if (this.menuEdition === edition) return;
    this.menuEdition = edition;
    this.v2OpenFamilyId = null;
    this.v2OpenMenuId = null;
    this.v2ActiveFamilyId = null;
    this.v2SectionMenuId = null;
    this.activeSection = null;
    this.expandedCubeId = null;
    this.moduleUrl = null;
    this.moduleHref = '';
    this.activeId = null;
    this.activeTitle = '';
    try {
      localStorage.setItem(MENU_EDITION_KEY, edition);
    } catch {
      /* ignore */
    }
    this.syncPortalView();
  }

  toggleV2QuickAccess(): void {
    this.v2QuickAccessOn = !this.v2QuickAccessOn;
  }

  /**
   * Entra al grupo V2 → solo menú lateral + submenú (sin cubos en el centro).
   */
  enterV2Family(fam: MenuV2Family, ev?: Event): void {
    ev?.stopPropagation();
    this.v2ActiveFamilyId = fam.id;
    this.v2SectionMenuId = null;
    this.activeSection = null;
    this.closeV2Panels();
    this.homeFilter = '';
    this.menuFilter = '';
    this.moduleUrl = null;
    this.moduleHref = '';
    this.activeId = null;
    this.activeTitle = '';
    this.moduleWarning = '';
    this.navOpen = false;
    this.syncPortalView();
  }

  /** Flecha: solo abre/cierra el desplegable del cubo en el home. */
  toggleV2Family(fam: MenuV2Family, ev?: Event): void {
    ev?.stopPropagation();
    if (this.v2OpenFamilyId === fam.id) {
      this.v2OpenFamilyId = null;
      this.v2OpenMenuId = null;
      return;
    }
    this.v2OpenFamilyId = fam.id;
    this.v2OpenMenuId = null;
  }

  logout(): void {
    this.keycloakDirect.logout().subscribe();
    if (this.keycloak.isLoggedIn()) {
      this.session.closeWithoutRedirect().subscribe(() => void this.keycloak.logout());
      return;
    }
    this.session.logout('logout');
  }

  toggleV2Menu(card: MenuV2MenuCard, ev?: Event): void {
    ev?.stopPropagation();
    this.v2OpenMenuId = this.v2OpenMenuId === card.id ? null : card.id;
  }

  toggleV2SectionMenu(card: MenuV2MenuCard, ev?: Event): void {
    ev?.stopPropagation();
    this.v2SectionMenuId = this.v2SectionMenuId === card.id ? null : card.id;
  }

  closeV2Panels(): void {
    this.v2OpenFamilyId = null;
    this.v2OpenMenuId = null;
  }

  openV2Option(
    node: SsoMenuNode | null | undefined,
    fam?: MenuV2Family | null,
    ev?: Event
  ): void {
    ev?.stopPropagation();
    if (!node) return;
    if (fam) this.v2ActiveFamilyId = fam.id;
    else if (!this.v2ActiveFamilyId) {
      const hit = this.findV2FamilyForNode(node);
      if (hit) this.v2ActiveFamilyId = hit.id;
    }
    this.activeSection = null;
    this.closeV2Panels();
    this.openNode(node);
  }

  private findV2FamilyForNode(node: SsoMenuNode): MenuV2Family | null {
    for (const fam of this.menuV2Families) {
      for (const menu of fam.menus) {
        if (menu.options.some((o) => o.node?.id === node.id)) return fam;
      }
    }
    return null;
  }

  v2IconOf(fam: MenuV2Family): string {
    return menuV2IconClass(fam.icon);
  }

  v2MenuIconOf(card: MenuV2MenuCard): string {
    return menuV2IconClass(card.icon || 'folder');
  }

  v2MenuCountLabel(n: number): string {
    return n === 1 ? '1 menú' : `${n} menús`;
  }

  v2SearchHits(): Array<{ node: SsoMenuNode; menu: string; family: string; color: string }> {
    const q = this.homeFilter.trim().toLowerCase();
    if (!q) return [];
    const hits: Array<{ node: SsoMenuNode; menu: string; family: string; color: string }> = [];
    for (const fam of this.menuV2Families) {
      for (const menu of fam.menus) {
        for (const opt of menu.options) {
          if (!opt.node) continue;
          const t = (opt.node.titulo || opt.name || '').toLowerCase();
          const d = (opt.node.descripcion || '').toLowerCase();
          if (t.includes(q) || d.includes(q) || menu.name.toLowerCase().includes(q) || fam.name.toLowerCase().includes(q)) {
            hits.push({ node: opt.node, menu: menu.name, family: fam.name, color: fam.color });
          }
        }
      }
    }
    return hits.slice(0, 40);
  }

  private loadMenuV2Catalog(): void {
    this.http.get<MenuV2Catalog>(MENU_CONFIG.catalogUrl).subscribe({
      next: (catalog) => {
        this.menuV2Catalog = catalog;
        this.rebuildMenuV2();
      },
      error: () => {
        this.menuV2Catalog = null;
        this.rebuildMenuV2();
      },
    });
  }

  /** Carga V2 desde tablas menu_* (API); mantiene fallback estable del home si falla. */
  private loadMenuV2FromDb(token: string): void {
    if (!MENU_CONFIG.useDbMenuV2 || !token) return;
    this.sso.menuPortalV2(token).subscribe({
      next: (res) => {
        const families = mapPortalMenuV2FromApi({ families: res.families });
        if (!families.length) {
          this.error =
            'Menú V2 vacío desde b-sso (/rest/menu/portal). Revisá roles/tablas menu_* o el WAR publicado.';
        } else if (this.error?.includes('/rest/menu/portal') || this.error?.includes('Menú V2')) {
          this.error = '';
        }
        this.menuV2FromDb = families.length ? families : null;
        this.rebuildMenuV2();
      },
      error: (err) => {
        this.menuV2FromDb = null;
        const msg = String(err?.message || err?.error?.result || err || '');
        this.error =
          msg ||
          'No se pudo cargar el menú V2 desde b-sso (/rest/menu/portal). El backend no respondió o no está publicado.';
        this.rebuildMenuV2();
      },
    });
  }

  private rebuildMenuV2(): void {
    if (MENU_CONFIG.useDbMenuV2 && this.menuV2FromDb?.length) {
      this.menuV2Families = this.menuV2FromDb.map((f) => ({
        ...f,
        menus: f.menus.map((m) => ({ ...m, options: [...m.options] })),
      }));
    } else {
      this.menuV2Families = buildMenuV2View(this.menus, this.menuV2Catalog, {
        showUnmappedAsOtros: MENU_CONFIG.showUnmappedAsOtros,
      });
    }
    this.retintCubes();
    if (this.v2OpenFamilyId && !this.menuV2Families.some((f) => f.id === this.v2OpenFamilyId)) {
      this.v2OpenFamilyId = null;
      this.v2OpenMenuId = null;
    }
    if (this.v2ActiveFamilyId && !this.menuV2Families.some((f) => f.id === this.v2ActiveFamilyId)) {
      this.v2ActiveFamilyId = null;
      this.v2SectionMenuId = null;
    }
  }

  /** Cubos V1/V2 siguen la tonalidad del acento del tema. */
  private retintCubes(): void {
    if (!this.menuV2Families.length) return;
    this.menuV2Families = retintMenuV2Families(this.menuV2Families, this.accentHex);
  }

  toggleNav(): void {
    this.navOpen = !this.navOpen;
  }

  toggleSideCollapse(): void {
    this.sideCollapsed = !this.sideCollapsed;
    try {
      localStorage.setItem(this.sideCollapsedKey, this.sideCollapsed ? '1' : '0');
    } catch {
      /* ignore */
    }
  }

  private filterNode(item: SsoMenuNode, q: string): SsoMenuNode | null {
    const kids = item.opciones
      .map((child) => this.filterNode(child, q))
      .filter((child): child is SsoMenuNode => !!child);
    const self = this.nodeMatches(item, q);
    if (!self && !kids.length) return null;
    return { ...item, opciones: kids.length ? kids : item.opciones };
  }
}
