import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  NgZone,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  CdkDragDrop,
  moveItemInArray,
  transferArrayItem,
} from '@angular/cdk/drag-drop';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { MENU_CONFIG } from '../../config/menu/menu.config';
import {
  PORTAL_NATIVE_ROUTES,
  resolvePortalNativeRoute,
} from '../../config/menu/portal-native-routes';
import {
  MENU_CUBE_ICON_PALETTE,
  MENU_CUBE_PALETTE,
  MenuEdition,
  menuV2IconClass,
} from '../../data/menu-v2.adapter';
import {
  MenuAdminCatalog,
  MenuAdminCatalogItem,
  MenuAdminFamily,
  MenuAdminGroup,
  MenuAdminItemState,
  MenuAdminModule,
  MenuAdminOption,
  MenuAdminRole,
  MenuAdminService,
} from '../../services/menu-admin.service';
import { KeycloakDirectLoginService } from '../../services/keycloak-direct-login.service';
import { KeycloakSessionService } from '../../services/keycloak-session.service';
import { SsoAuthService, SsoMenuNode } from '../../services/sso-auth.service';
import { SumaSessionService } from '../../services/suma-session.service';
import {
  AccentOption,
  PortalAccent,
  ThemeService,
} from '../../services/theme.service';

const MENU_ADMIN_KEY = 'menu-admin';
const MENU_ADMIN_ROUTE =
  PORTAL_NATIVE_ROUTES[MENU_ADMIN_KEY] || '/portal/menu-admin';

@Component({
  selector: 'app-menu-admin',
  templateUrl: './menu-admin.page.html',
  styleUrls: ['./menu-admin.page.scss'],
  standalone: false,
})
export class MenuAdminPage implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('pickFloat') pickFloatRef?: ElementRef<HTMLElement>;

  families: MenuAdminFamily[] = [];
  catalogItems: MenuAdminCatalogItem[] = [];
  modules: MenuAdminModule[] = [];
  roles: MenuAdminRole[] = [];
  loading = false;
  saving = false;
  /** Texto del overlay de espera (carga / guardado). */
  busyMsg = '';
  error = '';
  okMsg = '';
  /** Diálogo de confirmación (reemplaza window.confirm). */
  confirmOpen = false;
  confirmMessage = '';
  private confirmResolver: ((ok: boolean) => void) | null = null;
  openFamilyIds = new Set<number>();
  openGroupIds = new Set<number>();
  rolesForOptionId: number | null = null;
  roleFilter = '';
  draftRoleIds: number[] = [];
  /** Destino de reparentado por optionId → groupId */
  moveDraft: Record<number, number | null> = {};
  private mapTick = Date.now();

  usuario = '';
  nombre = '';
  documento = '';
  correo = '';
  dependencia = '';
  tipo = '';
  /** Roles del usuario logueado (sesión SSO), no los de una opción del menú. */
  sessionRoles: string[] = [];
  initials = 'SU';
  userPanelOpen = false;
  accentPanelOpen = false;
  /** Id del selector color/icono abierto (paleta compacta tipo select). */
  paletteOpen: string | null = null;
  /** Posición fixed del panel (evita quedar debajo de cubos / overflow). */
  pickPanelStyle: Record<string, string> = {};
  private readonly onScrollClosePalette = (ev: Event): void => {
    if (!this.paletteOpen) return;
    const t = ev.target as Element | null;
    // No cerrar al scrollear dentro de la paleta flotante.
    if (t && typeof t.closest === 'function' && t.closest('.ma-pick-float')) return;
    this.ngZone.run(() => this.closePicker());
  };

  readonly colorPalette = MENU_CUBE_PALETTE;
  readonly iconPalette = MENU_CUBE_ICON_PALETTE;
  /** Migas armadas desde el árbol V2 (cubo → grupo → opción). */
  menuTrailV2: string[] = [];
  /** Migas armadas desde el menú V1 del SSO (cubo → … → opción). */
  menuTrailV1: string[] = [];
  /** Árbol menú V1 de tu sesión (credentialPortal) para previsualizar rutas. */
  v1SessionMenus: SsoMenuNode[] = [];
  /** Carpeta padre V1 elegida por opción (menu id raíz/carpeta). */
  v1ParentDraft: Record<number, number | null> = {};
  newFamily = { code: '', name: '', icon: 'settings', color: '#1f6fb2' };
  newGroup = { code: '', name: '', icon: 'folder' };
  /** Validación reactiva del formulario «Agregar grupo». */
  groupFormAttempted = false;
  groupCodeTouched = false;
  groupNameTouched = false;
  groupFormError = '';
  linkForm: {
    menuItemId: number | null;
    moduleId: number | null;
    path: string;
    itemQuery: string;
    /** V1 permitido (menus.id). Se consulta en BD; si no existe, el API rechaza. */
    legacyMenuId: number | null;
  } = { menuItemId: null, moduleId: null, path: '', itemQuery: '', legacyMenuId: null };

  constructor(
    private menuAdmin: MenuAdminService,
    private session: SumaSessionService,
    private router: Router,
    private themeSvc: ThemeService,
    private sso: SsoAuthService,
    private keycloak: KeycloakSessionService,
    private keycloakDirect: KeycloakDirectLoginService,
    private ngZone: NgZone,
    private cdr: ChangeDetectorRef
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

  /** Edición activa del portal (misma preferencia que el home). */
  get menuEdition(): MenuEdition {
    try {
      const stored = localStorage.getItem(MENU_CONFIG.editionStorageKey);
      if (stored === 'v1' || stored === 'v2') return stored;
    } catch {
      /* ignore */
    }
    return MENU_CONFIG.defaultEdition;
  }

  /** Ruta de menú visible: cubos de la edición activa, con fallback a la otra. */
  get menuTrail(): string[] {
    if (this.menuEdition === 'v1') {
      return this.menuTrailV1.length ? this.menuTrailV1 : this.menuTrailV2;
    }
    return this.menuTrailV2.length ? this.menuTrailV2 : this.menuTrailV1;
  }

  get menuTrailLabel(): string {
    return this.menuTrail.join(' > ');
  }

  get isBusy(): boolean {
    return this.loading || this.saving;
  }

  get boliviaBannerSvgSrc(): string {
    return `assets/img/bolivia-departments-outline.svg?v=stroke&t=${this.mapTick}`;
  }

  get sumaBannerSvgSrc(): string {
    return `assets/img/suma-wordmark.svg?v=sg-tight&t=${this.mapTick}`;
  }

  @HostListener('document:click')
  onDocClick(): void {
    if (this.userPanelOpen) this.userPanelOpen = false;
    if (this.accentPanelOpen) this.accentPanelOpen = false;
    if (this.paletteOpen) this.paletteOpen = null;
  }

  @HostListener('document:keydown.escape')
  onEsc(): void {
    if (this.accentPanelOpen) this.accentPanelOpen = false;
    if (this.userPanelOpen) this.userPanelOpen = false;
    if (this.paletteOpen) this.paletteOpen = null;
  }

  isPickerOpen(id: string): boolean {
    return this.paletteOpen === id;
  }

  isIconPaletteOpen(): boolean {
    return !!this.paletteOpen && this.paletteOpen.includes('icon');
  }

  isFamilyPicking(fam: MenuAdminFamily): boolean {
    if (!this.paletteOpen) return false;
    if (this.paletteOpen === `fam-color-${fam.id}` || this.paletteOpen === `fam-icon-${fam.id}`) {
      return true;
    }
    if (this.paletteOpen === 'new-group-icon') return this.isFamilyOpen(fam.id);
    if (this.paletteOpen.startsWith('group-icon-')) {
      const gid = Number(this.paletteOpen.slice('group-icon-'.length));
      return fam.groups.some((g) => g.id === gid);
    }
    return false;
  }

  currentPickColor(): string {
    const id = this.paletteOpen || '';
    if (id === 'new-fam-color') return this.newFamily.color;
    if (id.startsWith('fam-color-')) {
      const fid = Number(id.slice('fam-color-'.length));
      return this.families.find((f) => f.id === fid)?.color || '#1f6fb2';
    }
    return '#1f6fb2';
  }

  currentPickIcon(): string {
    const id = this.paletteOpen || '';
    if (id === 'new-fam-icon') return this.newFamily.icon;
    if (id === 'new-group-icon') return this.newGroup.icon || 'folder';
    if (id.startsWith('fam-icon-')) {
      const fid = Number(id.slice('fam-icon-'.length));
      return this.families.find((f) => f.id === fid)?.icon || 'settings';
    }
    if (id.startsWith('group-icon-')) {
      const gid = Number(id.slice('group-icon-'.length));
      for (const fam of this.families) {
        const g = fam.groups.find((x) => x.id === gid);
        if (g) return g.icon || 'folder';
      }
    }
    return 'settings';
  }

  pickFromFloatColor(hex: string): void {
    const id = this.paletteOpen || '';
    if (id === 'new-fam-color') {
      this.pickNewFamilyColor(hex);
      return;
    }
    if (id.startsWith('fam-color-')) {
      const fid = Number(id.slice('fam-color-'.length));
      const fam = this.families.find((f) => f.id === fid);
      if (fam) this.pickFamilyColor(fam, hex);
    }
  }

  pickFromFloatIcon(iconId: string): void {
    const id = this.paletteOpen || '';
    if (id === 'new-fam-icon') {
      this.pickNewFamilyIcon(iconId);
      return;
    }
    if (id === 'new-group-icon') {
      this.pickNewGroupIcon(iconId);
      return;
    }
    if (id.startsWith('fam-icon-')) {
      const fid = Number(id.slice('fam-icon-'.length));
      const fam = this.families.find((f) => f.id === fid);
      if (fam) this.pickFamilyIcon(fam, iconId);
      return;
    }
    if (id.startsWith('group-icon-')) {
      const gid = Number(id.slice('group-icon-'.length));
      for (const fam of this.families) {
        const g = fam.groups.find((x) => x.id === gid);
        if (g) {
          this.pickGroupIcon(g, iconId);
          return;
        }
      }
    }
  }

  togglePicker(id: string, ev: Event): void {
    ev.stopPropagation();
    if (this.paletteOpen === id) {
      this.closePicker();
      return;
    }
    this.paletteOpen = id;
    const btn = ev.currentTarget as HTMLElement | null;
    this.cdr.detectChanges();
    this.mountPickFloatOnBody();
    if (btn) this.placePickPanel(btn);
  }

  closePicker(): void {
    this.paletteOpen = null;
    this.pickPanelStyle = {};
  }

  private mountPickFloatOnBody(): void {
    const el = this.pickFloatRef?.nativeElement;
    if (el && el.parentElement !== document.body) {
      document.body.appendChild(el);
    }
  }

  private placePickPanel(btn: HTMLElement): void {
    this.mountPickFloatOnBody();
    const r = btn.getBoundingClientRect();
    const isIcons = (this.paletteOpen || '').includes('icon');
    const maxW = Math.min(window.innerWidth - 16, isIcons ? 448 : 280);
    const minW = Math.max(r.width, isIcons ? 280 : 180);
    const width = Math.min(Math.max(minW, r.width), maxW);
    let left = r.left;
    if (left + width > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - width - 8);
    }
    const panelH = isIcons ? 280 : 130;
    const spaceBelow = window.innerHeight - r.bottom;
    const openUp = spaceBelow < panelH && r.top > spaceBelow;
    this.pickPanelStyle = openUp
      ? {
          position: 'fixed',
          left: `${Math.round(left)}px`,
          bottom: `${Math.round(window.innerHeight - r.top + 6)}px`,
          top: 'auto',
          width: `${Math.round(width)}px`,
          maxWidth: `${maxW}px`,
          zIndex: '20000',
        }
      : {
          position: 'fixed',
          left: `${Math.round(left)}px`,
          top: `${Math.round(r.bottom + 6)}px`,
          width: `${Math.round(width)}px`,
          maxWidth: `${maxW}px`,
          zIndex: '20000',
        };
  }

  @HostListener('window:resize')
  onWinResize(): void {
    if (this.paletteOpen) this.closePicker();
  }

  iconEntry(id?: string | null): { id: string; cls: string } {
    const key = String(id || '').trim().toLowerCase();
    return this.iconPalette.find((ic) => ic.id.toLowerCase() === key) || this.iconPalette[0];
  }

  /** Confirmación antes de cualquier cambio en BD (componente, no alert). */
  private confirmModify(detail: string): Promise<boolean> {
    this.confirmMessage = detail;
    this.confirmOpen = true;
    return new Promise((resolve) => {
      this.confirmResolver = resolve;
    });
  }

  onConfirmAccepted(): void {
    this.confirmOpen = false;
    const resolve = this.confirmResolver;
    this.confirmResolver = null;
    resolve?.(true);
  }

  onConfirmCancelled(): void {
    this.confirmOpen = false;
    const resolve = this.confirmResolver;
    this.confirmResolver = null;
    resolve?.(false);
  }

  private beginSave(msg: string): void {
    this.saving = true;
    this.busyMsg = msg;
    this.error = '';
    this.okMsg = '';
  }

  private endSave(): void {
    this.saving = false;
    if (!this.loading) this.busyMsg = '';
  }

  ngOnInit(): void {
    if (!this.session.token) {
      this.router.navigateByUrl('/login');
      return;
    }
    this.usuario = this.session.usuario;
    this.tipo = this.session.tipo;
    this.initials = this.makeInitials(this.usuario || 'SU');
    this.loadUserProfile();
    this.reload();
    document.addEventListener('scroll', this.onScrollClosePalette, true);
  }

  ngAfterViewInit(): void {
    void this.mountPortalParticles();
  }

  ngOnDestroy(): void {
    document.removeEventListener('scroll', this.onScrollClosePalette, true);
    const el = this.pickFloatRef?.nativeElement;
    if (el?.parentElement === document.body) {
      el.remove();
    }
  }

  goHome(): void {
    this.router.navigateByUrl('/portal');
  }

  goHomeFromPanel(): void {
    this.userPanelOpen = false;
    this.goHome();
  }

  back(): void {
    this.goHome();
  }

  toggleTheme(ev?: Event): void {
    ev?.stopPropagation();
    this.accentPanelOpen = false;
    this.themeSvc.toggle();
    queueMicrotask(() => void this.mountPortalParticles());
    setTimeout(() => void this.mountPortalParticles(), 160);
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
    queueMicrotask(() => void this.mountPortalParticles());
    setTimeout(() => void this.mountPortalParticles(), 160);
  }

  toggleUserPanel(ev: Event): void {
    ev.stopPropagation();
    this.accentPanelOpen = false;
    this.userPanelOpen = !this.userPanelOpen;
  }

  keepUserPanel(ev: Event): void {
    ev.stopPropagation();
  }

  logout(): void {
    this.keycloakDirect.logout().subscribe();
    if (this.keycloak.isLoggedIn()) {
      this.session.closeWithoutRedirect().subscribe(() => void this.keycloak.logout());
      return;
    }
    this.session.logout('logout');
  }

  private loadUserProfile(): void {
    const token = this.session.token;
    if (!token) return;
    this.sso.credentialPortal(token).subscribe({
      next: (session) => {
        this.usuario = session.usuario || this.usuario;
        this.nombre = session.nombre || '';
        this.documento = session.documento || '';
        this.correo = session.correo || '';
        this.sessionRoles = [...(session.roles || [])].sort((a, b) => a.localeCompare(b, 'es'));
        this.dependencia = session.dependencia || '';
        this.tipo = session.tipo || this.tipo;
        this.initials = this.makeInitials(this.nombre || this.usuario || 'SU');
        this.v1SessionMenus = session.menus || [];
        this.menuTrailV1 = this.buildTrailFromV1Menus(this.v1SessionMenus);
      },
      error: () => {
        /* barra de usuario sigue con datos de sesión local */
      },
    });
  }

  private makeInitials(value: string): string {
    const parts = (value || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'SU';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  /** Localiza esta opción en el árbol V2 y arma Cubo > Grupo > Opción. */
  private refreshTrailFromV2(): void {
    this.menuTrailV2 = this.buildTrailFromV2Families(this.families);
  }

  private isMenuAdminPath(raw: string | null | undefined): boolean {
    const value = String(raw || '').trim();
    if (!value) return false;
    if (resolvePortalNativeRoute(value) === MENU_ADMIN_ROUTE) return true;
    return /(?:^|\/)menu-admin(?:\/|$)/i.test(value) || value.toLowerCase() === MENU_ADMIN_KEY;
  }

  private buildTrailFromV2Families(families: MenuAdminFamily[]): string[] {
    for (const fam of families || []) {
      for (const group of fam.groups || []) {
        for (const opt of group.options || []) {
          if (this.isMenuAdminPath(opt.path)) {
            return [fam.name, group.name, opt.title].map((s) => String(s || '').trim()).filter(Boolean);
          }
        }
      }
    }
    return [];
  }

  /** Recorre menú V1 del SSO y arma Cubo > … > opción que abre menu-admin. */
  private buildTrailFromV1Menus(menus: SsoMenuNode[]): string[] {
    const walk = (nodes: SsoMenuNode[], ancestors: string[]): string[] | null => {
      for (const node of nodes || []) {
        const title = String(node.titulo || node.descripcion || '').trim();
        const chain = title ? [...ancestors, title] : [...ancestors];
        if (this.isMenuAdminPath(node.url)) {
          return chain;
        }
        const hit = walk(node.opciones || [], chain);
        if (hit) return hit;
      }
      return null;
    };
    return walk(menus, []) || [];
  }

  isPaletteColor(current: string | null | undefined, hex: string): boolean {
    return String(current || '').trim().toLowerCase() === hex.toLowerCase();
  }

  isPaletteIcon(current: string | null | undefined, id: string): boolean {
    return String(current || '').trim().toLowerCase() === id.toLowerCase();
  }

  iconClass(icon?: string | null): string {
    return menuV2IconClass(icon || undefined);
  }

  pickNewFamilyColor(hex: string): void {
    this.newFamily.color = hex;
    this.closePicker();
  }

  pickFamilyColor(fam: MenuAdminFamily, hex: string): void {
    fam.color = hex;
    this.closePicker();
  }

  pickNewFamilyIcon(id: string): void {
    this.newFamily.icon = id;
    this.closePicker();
  }

  pickFamilyIcon(fam: MenuAdminFamily, id: string): void {
    fam.icon = id;
    this.closePicker();
  }

  pickNewGroupIcon(id: string): void {
    this.newGroup.icon = id;
    this.closePicker();
  }

  pickGroupIcon(group: MenuAdminGroup, id: string): void {
    group.icon = id;
    this.closePicker();
    // Marca visual inmediata; persistir con «Guardar» (ya incluye icon en renameGroup).
  }

  /** Mismo fondo de redes que el portal (banner + tablero). */
  private async mountPortalParticles(): Promise<void> {
    try {
      const nodes = document.querySelectorAll<HTMLElement>(
        'app-menu-admin .suma-banner-slot[data-particles], app-menu-admin .shell-top[data-particles], app-menu-admin .ma-page[data-particles]'
      );
      for (const el of Array.from(nodes)) {
        const host = el as HTMLElement & {
          __particles?: { resize?: () => void; refresh?: () => void; destroy?: () => void };
        };
        const box = el.getBoundingClientRect();
        if (box.width < 2 || box.height < 2) continue;
        if (host.__particles) {
          try {
            host.__particles.resize?.();
            host.__particles.refresh?.();
          } catch {
            /* ignore */
          }
          continue;
        }
        await window.ParticlesBg?.mount?.(el);
      }
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    } catch {
      /* ignore */
    }
  }

  reload(opts?: {
    keepError?: boolean;
    keepOk?: boolean;
    expect?: { optionId: number; moduleId: number | null; path: string; legacyChangedFrom?: number | null; requireLegacyChange?: boolean };
  }): void {
    const token = this.session.token;
    if (!token) return;
    const prevError = opts?.keepError ? this.error : '';
    const prevOk = opts?.keepOk ? this.okMsg : '';
    this.loading = true;
    this.busyMsg = 'Cargando menú y catálogo…';
    this.error = '';
    this.okMsg = '';
    forkJoin({
      tree: this.menuAdmin.getTree(token),
      catalog: this.menuAdmin.getCatalog(token).pipe(
        catchError(() => of(null as MenuAdminCatalog | null))
      ),
    }).subscribe({
      next: ({ tree, catalog }) => {
        this.families = this.normalizeTree(tree?.families || []);
        this.syncV1ParentDraftsFromTree();
        this.refreshTrailFromV2();
        if (catalog) {
          this.catalogItems = (catalog.items || []).map((it) => ({
            ...it,
            moduleId: it.moduleId != null ? Number(it.moduleId) : undefined,
            legacyMenuId: it.legacyMenuId != null ? Number(it.legacyMenuId) : undefined,
          }));
          this.modules = (catalog.modules || []).map((m) => ({
            ...m,
            id: Number(m.id),
          }));
          this.roles = catalog.roles || [];
        }
        this.loading = false;
        if (!this.saving) this.busyMsg = '';
        this.error = prevError;
        this.okMsg = prevOk;
        if (opts?.expect) {
          this.verifySavedTarget(opts.expect);
        }
        queueMicrotask(() => void this.mountPortalParticles());
      },
      error: (err) => {
        this.loading = false;
        if (!this.saving) this.busyMsg = '';
        this.error = String(err?.message || err || 'Error al cargar');
      },
    });
  }

  private findOption(optionId: number): MenuAdminOption | null {
    for (const f of this.families || []) {
      for (const g of f.groups || []) {
        const hit = (g.options || []).find((o) => o.id === optionId);
        if (hit) return hit;
      }
    }
    return null;
  }

  private verifySavedTarget(expect: {
    optionId: number;
    moduleId: number | null;
    path: string;
    legacyChangedFrom?: number | null;
    /** Solo exigir otro V1 si el módulo/path de curso cambió de verdad. */
    requireLegacyChange?: boolean;
  }): void {
    const opt = this.findOption(expect.optionId);
    if (!opt) return;
    const moduleOk =
      expect.moduleId == null || Number(opt.moduleId) === Number(expect.moduleId);
    const pathOk = !expect.path || String(opt.path || '') === expect.path;
    if (!moduleOk || !pathOk) {
      this.error =
        'Tras recargar, módulo/path no quedaron en BD. El b-sso de suma-dev no aplicó el guardado — redeployá el WAR nuevo.';
      this.okMsg = '';
      return;
    }
    const newLegacy = opt.legacyMenuId != null ? Number(opt.legacyMenuId) : null;
    const prev = expect.legacyChangedFrom != null ? Number(expect.legacyChangedFrom) : null;
    if (prev != null && newLegacy != null && prev !== newLegacy) {
      this.okMsg = `Módulo/path OK. V1 actualizado: #${prev} → #${newLegacy}`;
      this.error = '';
      return;
    }
    if (expect.requireLegacyChange && prev != null && newLegacy === prev) {
      this.error =
        `Módulo/path OK, pero V1 sigue #${prev}. El puente no se realineó al nuevo módulo.`;
      this.okMsg = '';
      return;
    }
    if (newLegacy != null) {
      this.okMsg = this.okMsg || `Módulo/path OK. V1 actual: #${newLegacy}`;
    }
  }

  iconOf(fam: MenuAdminFamily): string {
    return menuV2IconClass(fam.icon);
  }

  groupCountLabel(n: number): string {
    return n === 1 ? '1 menú' : `${n} menús`;
  }

  isFamilyOpen(id: number): boolean {
    return this.openFamilyIds.has(id);
  }

  isGroupOpen(id: number): boolean {
    return this.openGroupIds.has(id);
  }

  toggleFamily(id: number): void {
    const next = new Set(this.openFamilyIds);
    if (next.has(id)) {
      next.delete(id);
      const closed = new Set(this.openGroupIds);
      const fam = this.families.find((f) => f.id === id);
      for (const g of fam?.groups || []) closed.delete(g.id);
      this.openGroupIds = closed;
      this.rolesForOptionId = null;
    } else {
      next.add(id);
    }
    this.openFamilyIds = next;
  }

  toggleGroup(id: number): void {
    const next = new Set(this.openGroupIds);
    if (next.has(id)) {
      next.delete(id);
      this.rolesForOptionId = null;
    } else {
      next.add(id);
    }
    this.openGroupIds = next;
  }

  expandAll(): void {
    this.openFamilyIds = new Set(this.families.map((f) => f.id));
    this.openGroupIds = new Set(this.families.flatMap((f) => (f.groups || []).map((g) => g.id)));
  }

  collapseAll(): void {
    this.openFamilyIds = new Set();
    this.openGroupIds = new Set();
    this.rolesForOptionId = null;
  }

  otherGroupTargets(excludeGroupId: number): { groupId: number; groupName: string; familyName: string }[] {
    const out: { groupId: number; groupName: string; familyName: string }[] = [];
    for (const fam of this.families) {
      for (const g of fam.groups || []) {
        if (g.id === excludeGroupId) continue;
        out.push({ groupId: g.id, groupName: g.name, familyName: fam.name });
      }
    }
    return out;
  }

  setMoveDraft(optionId: number, groupId: number | null): void {
    this.moveDraft = { ...this.moveDraft, [optionId]: groupId };
  }

  /** Ids de listas CDK conectadas para arrastrar opciones entre grupos. */
  optionDropListIds(): string[] {
    return this.families.flatMap((f) => (f.groups || []).map((g) => this.optionListId(g.id)));
  }

  optionListId(groupId: number): string {
    return `opts-${groupId}`;
  }

  dropFamily(ev: CdkDragDrop<MenuAdminFamily[]>): void {
    if (ev.previousIndex === ev.currentIndex) return;
    moveItemInArray(this.families, ev.previousIndex, ev.currentIndex);
    this.persistFamilyOrder();
  }

  dropGroup(ev: CdkDragDrop<MenuAdminGroup[]>, fam: MenuAdminFamily): void {
    if (ev.previousIndex === ev.currentIndex) return;
    moveItemInArray(fam.groups, ev.previousIndex, ev.currentIndex);
    this.persistGroupOrder(fam);
  }

  dropOption(ev: CdkDragDrop<MenuAdminOption[]>, toGroup: MenuAdminGroup): void {
    if (ev.previousContainer === ev.container) {
      if (ev.previousIndex === ev.currentIndex) return;
      moveItemInArray(toGroup.options, ev.previousIndex, ev.currentIndex);
      this.persistOptionOrder(toGroup);
      return;
    }
    const fromGroupId = Number(String(ev.previousContainer.id).replace(/^opts-/, ''));
    const fromGroup = this.families
      .flatMap((f) => f.groups || [])
      .find((g) => g.id === fromGroupId);
    transferArrayItem(ev.previousContainer.data, ev.container.data, ev.previousIndex, ev.currentIndex);
    const moved = toGroup.options[ev.currentIndex];
    if (!moved || !fromGroup) {
      this.reload();
      return;
    }
    this.persistReparentAndOrders(fromGroup, toGroup, moved);
  }

  private async persistFamilyOrder(): Promise<void> {
    if (!(await this.confirmModify('Se guardará el nuevo orden de cubos.'))) {
      this.reload();
      return;
    }
    this.withToken((token) => {
      this.beginSave('Guardando orden de cubos…');
      this.menuAdmin.reorder(token, { level: 'family', orderedIds: this.families.map((f) => f.id) }).subscribe({
        next: () => {
          this.endSave();
          this.okMsg = 'Orden de cubos guardado en BD';
        },
        error: (err) => {
          this.endSave();
          this.error = String(err?.message || err);
          this.reload();
        },
      });
    });
  }

  private async persistGroupOrder(fam: MenuAdminFamily): Promise<void> {
    if (!(await this.confirmModify(`Se guardará el nuevo orden de grupos en «${fam.name}».`))) {
      this.reload();
      return;
    }
    this.withToken((token) => {
      this.beginSave('Guardando orden de grupos…');
      this.menuAdmin.reorder(token, { level: 'group', orderedIds: fam.groups.map((g) => g.id) }).subscribe({
        next: () => {
          this.endSave();
          this.okMsg = 'Orden de grupos guardado en BD';
        },
        error: (err) => {
          this.endSave();
          this.error = String(err?.message || err);
          this.reload();
        },
      });
    });
  }

  private async persistOptionOrder(group: MenuAdminGroup): Promise<void> {
    if (!(await this.confirmModify(`Se guardará el nuevo orden de opciones en «${group.name}».`))) {
      this.reload();
      return;
    }
    this.withToken((token) => {
      this.beginSave('Guardando orden de opciones…');
      this.menuAdmin
        .reorder(token, {
          level: 'option',
          parentId: group.id,
          orderedIds: group.options.map((o) => o.id),
        })
        .subscribe({
          next: () => {
            this.endSave();
            this.okMsg = 'Orden de opciones guardado en BD';
          },
          error: (err) => {
            this.endSave();
            this.error = String(err?.message || err);
            this.reload();
          },
        });
    });
  }

  private async persistReparentAndOrders(
    fromGroup: MenuAdminGroup,
    toGroup: MenuAdminGroup,
    opt: MenuAdminOption
  ): Promise<void> {
    if (
      !(await this.confirmModify(
        `Se moverá «${opt.title}» de «${fromGroup.name}» a «${toGroup.name}».`
      ))
    ) {
      this.reload();
      return;
    }
    this.withToken((token) => {
      this.beginSave('Moviendo opción…');
      this.menuAdmin.unlinkOption(token, fromGroup.id, opt.id).subscribe({
        next: () => {
          this.menuAdmin
            .linkOption(token, {
              groupId: toGroup.id,
              menuItemId: opt.id,
              sortOrder: (Math.max(0, toGroup.options.findIndex((o) => o.id === opt.id)) + 1) * 10,
              moduleId: opt.moduleId,
              path: opt.path,
            })
            .subscribe({
              next: () => {
                this.menuAdmin
                  .reorder(token, {
                    level: 'option',
                    parentId: toGroup.id,
                    orderedIds: toGroup.options.map((o) => o.id),
                  })
                  .subscribe({
                    next: () => {
                      this.endSave();
                      this.okMsg = `«${opt.title}» movida a «${toGroup.name}» (persistido)`;
                    },
                    error: () => {
                      this.endSave();
                      this.okMsg = `«${opt.title}» movida (orden parcial)`;
                      this.reload();
                    },
                  });
              },
              error: (err) => {
                this.endSave();
                this.error = String(err?.message || err);
                this.reload();
              },
            });
        },
        error: (err) => {
          this.endSave();
          this.error = String(err?.message || err);
          this.reload();
        },
      });
    });
  }

  async reparentOption(fromGroup: MenuAdminGroup, opt: MenuAdminOption): Promise<void> {
    const toGroupId = this.moveDraft[opt.id];
    if (!toGroupId || toGroupId === fromGroup.id) {
      this.error = 'Elegí otra rama (grupo) destino';
      return;
    }
    const dest = this.families
      .flatMap((f) => f.groups || [])
      .find((g) => g.id === toGroupId);
    if (!dest) {
      this.error = 'Grupo destino no encontrado';
      return;
    }
    if (
      !(await this.confirmModify(`Se moverá «${opt.title}» de «${fromGroup.name}» a «${dest.name}».`))
    ) {
      return;
    }
    this.withToken((token) => {
      this.beginSave('Moviendo opción…');
      this.menuAdmin.unlinkOption(token, fromGroup.id, opt.id).subscribe({
        next: () => {
          this.menuAdmin
            .linkOption(token, {
              groupId: toGroupId,
              menuItemId: opt.id,
              sortOrder: ((dest.options || []).length + 1) * 10,
              moduleId: opt.moduleId,
              path: opt.path,
            })
            .subscribe({
              next: () => {
                this.endSave();
                this.moveDraft = { ...this.moveDraft, [opt.id]: null };
                this.okMsg = `«${opt.title}» movida a «${dest.name}»`;
                this.openFamilyIds = new Set([...this.openFamilyIds, ...this.families.filter((f) => f.groups?.some((g) => g.id === toGroupId)).map((f) => f.id)]);
                this.openGroupIds = new Set([...this.openGroupIds, toGroupId]);
                this.reload();
              },
              error: (err) => {
                this.endSave();
                this.error = String(err?.message || err);
                this.reload();
              },
            });
        },
        error: (err) => {
          this.endSave();
          this.error = String(err?.message || err);
        },
      });
    });
  }

  filteredItems(): MenuAdminCatalogItem[] {
    const q = (this.linkForm.itemQuery || '').trim().toLowerCase();
    const list = this.catalogItems || [];
    if (!q) return list.slice(0, 80);
    return list
      .filter(
        (it) =>
          (it.title || '').toLowerCase().includes(q) ||
          String(it.legacyMenuId || '').includes(q) ||
          String(it.id).includes(q)
      )
      .slice(0, 80);
  }

  /** Catálogo con puente V1 ya conocido (valores permitidos sugeridos). */
  catalogItemsWithV1(): MenuAdminCatalogItem[] {
    return (this.catalogItems || []).filter((it) => !!it.legacyMenuId);
  }

  /**
   * Al elegir opción del catálogo, sugerir V1 + módulo/path permitidos
   * (mismos datos que traía el alta SQL / target V2).
   */
  onLinkCatalogItemChange(): void {
    const item = this.catalogItems.find((it) => it.id === this.linkForm.menuItemId);
    this.linkForm.legacyMenuId = item?.legacyMenuId != null ? Number(item.legacyMenuId) : null;
    this.linkForm.moduleId = item?.moduleId != null ? Number(item.moduleId) : null;
    this.linkForm.path = (item?.path || '').trim();
  }

  filteredRoles(): MenuAdminRole[] {
    const q = (this.roleFilter || '').trim().toLowerCase();
    const list = !q
      ? [...this.roles]
      : this.roles.filter(
          (r) =>
            (r.nombreRole || '').toLowerCase().includes(q) ||
            (r.descripcion || '').toLowerCase().includes(q)
        );
    return list.sort((a, b) => {
      const aOn = this.draftRoleIds.includes(a.id) ? 0 : 1;
      const bOn = this.draftRoleIds.includes(b.id) ? 0 : 1;
      if (aOn !== bOn) return aOn - bOn;
      return (a.nombreRole || '').localeCompare(b.nombreRole || '', 'es');
    });
  }

  selectedDraftRoles(): MenuAdminRole[] {
    const byId = new Map(this.roles.map((r) => [r.id, r]));
    return this.draftRoleIds
      .map((id) => byId.get(id))
      .filter((r): r is MenuAdminRole => !!r);
  }

  roleName(id: number): string {
    return this.roles.find((r) => r.id === id)?.nombreRole || String(id);
  }

  /** Roles asignados a la opción en V2 (quién puede verla), no los roles del usuario logueado. */
  optionRoleSummary(opt: MenuAdminOption): string {
    const ids = opt.roleIds || [];
    if (!ids.length) return 'ningún rol (no se ve en portal)';
    return ids.map((id) => this.roleName(id)).join(', ');
  }

  /** True si algún rol de la opción coincide con los roles de tu sesión SSO. */
  currentUserWouldSeeOption(opt: MenuAdminOption): boolean {
    const assigned = (opt.roleIds || []).map((id) => this.roleName(id));
    if (!assigned.length || !this.sessionRoles.length) return false;
    const session = new Set(this.sessionRoles.map((r) => r.toUpperCase()));
    return assigned.some((name) => session.has(name.toUpperCase()));
  }

  openUserRolesPanel(ev: Event): void {
    ev.stopPropagation();
    this.accentPanelOpen = false;
    this.userPanelOpen = true;
  }

  clearDraftRoles(): void {
    this.draftRoleIds = [];
  }

  private withToken(fn: (token: string) => void): void {
    const token = this.session.token;
    if (!token) {
      this.error = 'Sin sesión';
      return;
    }
    fn(token);
  }

  async saveFamilyName(fam: MenuAdminFamily): Promise<void> {
    const name = (fam.name || '').trim();
    if (!name) return;
    if (!(await this.confirmModify(`Se actualizará el cubo «${name}».`))) return;
    this.withToken((token) => {
      this.beginSave('Guardando cubo…');
      this.menuAdmin
        .renameFamily(token, fam.id, {
          name,
          color: fam.color,
          icon: fam.icon,
          enabled: fam.enabled,
        })
        .subscribe({
          next: () => {
            this.endSave();
            this.okMsg = `Cubo «${name}» actualizado (V2 + V1 si aplica)`;
          },
          error: (err) => {
            this.endSave();
            this.error = String(err?.message || err);
          },
        });
    });
  }

  async toggleFamilyEnabled(fam: MenuAdminFamily): Promise<void> {
    const next = !fam.enabled;
    const action = next ? 'reactivar' : 'dar de baja';
    if (!(await this.confirmModify(`Se va a ${action} el cubo «${fam.name}» en V2 y V1.`))) return;
    this.withToken((token) => {
      this.beginSave(next ? 'Reactivando cubo…' : 'Dando de baja el cubo…');
      this.menuAdmin
        .renameFamily(token, fam.id, {
          name: fam.name,
          color: fam.color,
          icon: fam.icon,
          enabled: next,
        })
        .subscribe({
          next: () => {
            fam.enabled = next;
            this.endSave();
            this.okMsg = next ? `Cubo «${fam.name}» reactivado` : `Cubo «${fam.name}» dado de baja`;
          },
          error: (err) => {
            this.endSave();
            this.error = String(err?.message || err);
          },
        });
    });
  }

  async saveGroupName(group: MenuAdminGroup): Promise<void> {
    const name = (group.name || '').trim();
    if (!name) return;
    if (!(await this.confirmModify(`Se actualizará el grupo «${name}».`))) return;
    this.withToken((token) => {
      this.beginSave('Guardando grupo…');
      this.menuAdmin
        .renameGroup(token, group.id, { name, icon: group.icon, enabled: group.enabled })
        .subscribe({
          next: () => {
            this.endSave();
            this.okMsg = `Grupo «${name}» actualizado (icono «${group.icon || 'folder'}»). Redeploy WAR si el portal aún muestra carpeta/archivo.`;
          },
          error: (err) => {
            this.endSave();
            this.error = String(err?.message || err);
          },
        });
    });
  }

  async toggleGroupEnabled(group: MenuAdminGroup): Promise<void> {
    const next = !group.enabled;
    const action = next ? 'reactivar' : 'dar de baja';
    if (!(await this.confirmModify(`Se va a ${action} el grupo «${group.name}» en V2 y V1.`))) return;
    this.withToken((token) => {
      this.beginSave(next ? 'Reactivando grupo…' : 'Dando de baja el grupo…');
      this.menuAdmin
        .renameGroup(token, group.id, { name: group.name, icon: group.icon, enabled: next })
        .subscribe({
          next: () => {
            group.enabled = next;
            this.endSave();
            this.okMsg = next ? `Grupo «${group.name}» reactivado` : `Grupo «${group.name}» dado de baja`;
          },
          error: (err) => {
            this.endSave();
            this.error = String(err?.message || err);
          },
        });
    });
  }

  async saveOptionTitle(opt: MenuAdminOption): Promise<void> {
    const title = (opt.title || '').trim();
    if (!title) return;
    if (!(await this.confirmModify(`Se actualizará el título de la opción «${title}».`))) return;
    this.withToken((token) => {
      this.beginSave('Guardando opción…');
      this.menuAdmin.renameItem(token, opt.id, { title, enabled: opt.enabled }).subscribe({
        next: () => {
          this.endSave();
          this.okMsg = `Opción «${title}» actualizada`;
        },
        error: (err) => {
          this.endSave();
          this.error = String(err?.message || err);
        },
      });
    });
  }

  /** Compara ids de módulo en el select (number vs string del API). */
  sameModuleId(a: number | null, b: number | null): boolean {
    if (a == null && b == null) return true;
    if (a == null || b == null) return false;
    return Number(a) === Number(b);
  }

  private syncV1ParentDraftsFromTree(): void {
    for (const fam of this.families || []) {
      for (const g of fam.groups || []) {
        for (const o of g.options || []) {
          if (o.legacyV1ParentMenuId != null) {
            this.v1ParentDraft[o.id] = Number(o.legacyV1ParentMenuId);
          }
        }
      }
    }
  }

  /** Ruta visible en portal V2 (cubos). */
  v2WherePath(fam: MenuAdminFamily, group: MenuAdminGroup, opt: MenuAdminOption): string {
    return [fam.name, group.name, opt.title].filter(Boolean).join(' › ');
  }

  /** Carpetas raíz del menú V1 que ve tu sesión (candidatas para colgar la hoja). */
  v1RootFolderChoices(): { id: number; titulo: string }[] {
    return (this.v1SessionMenus || [])
      .map((m) => ({ id: Number(m.id), titulo: String(m.titulo || m.descripcion || '').trim() }))
      .filter((m) => m.id > 0 && m.titulo);
  }

  v1ParentTitleForOption(opt: MenuAdminOption): string {
    const draftId = this.v1ParentDraft[opt.id];
    const id =
      draftId != null
        ? draftId
        : opt.legacyV1ParentMenuId != null
          ? Number(opt.legacyV1ParentMenuId)
          : null;
    if (id == null) return '';
    const fromSession = this.v1RootFolderChoices().find((c) => c.id === id)?.titulo;
    if (fromSession) return fromSession;
    return opt.legacyV1ParentTitle || `menú #${id}`;
  }

  /** Cómo se vería la hoja en el menú lateral V1 (carpeta › opción). */
  v1WherePath(opt: MenuAdminOption, group: MenuAdminGroup): string {
    const leaf = (opt.title || '').trim() || 'opción';
    if (!opt.legacyMenuId) {
      return `Aún sin puente V1 — tras guardar módulo/path y roles. Por defecto carpeta del grupo «${group.name}».`;
    }
    const parent = this.v1ParentTitleForOption(opt);
    if (!parent) {
      return `Hoja #${opt.legacyMenuId} — elegí carpeta V1 abajo (ej. Gestión de Usuarios).`;
    }
    return `${parent} › ${leaf}`;
  }

  v1DefaultParentHint(group: MenuAdminGroup): string {
    return `Si no elegís otra: carpeta del grupo V2 «${group.name}» (url v2g:${group.code}).`;
  }

  setV1ParentDraft(optionId: number, parentId: number | null): void {
    this.v1ParentDraft = { ...this.v1ParentDraft, [optionId]: parentId };
  }

  async saveV1ParentPlacement(opt: MenuAdminOption, fam: MenuAdminFamily, group: MenuAdminGroup): Promise<void> {
    const parentId = this.v1ParentDraft[opt.id];
    if (parentId == null) {
      this.error = 'Elegí una carpeta del menú V1 (ej. Gestión de Usuarios).';
      return;
    }
    if (!opt.legacyMenuId) {
      this.error = 'Primero guardá módulo/path para crear el puente V1 de la opción.';
      return;
    }
    const folder = this.v1RootFolderChoices().find((c) => c.id === parentId)?.titulo || `#${parentId}`;
    if (
      !(await this.confirmModify(
        `En V1 la opción «${opt.title}» quedará bajo «${folder}». ` +
          `En V2 sigue en «${fam.name} › ${group.name}».`
      ))
    ) {
      return;
    }
    this.withToken((token) => {
      this.beginSave('Guardando ubicación V1…');
      this.menuAdmin
        .renameItem(token, opt.id, {
          title: (opt.title || '').trim() || undefined,
          v1ParentMenuId: parentId,
        })
        .subscribe({
          next: () => {
            this.endSave();
            opt.legacyV1ParentMenuId = parentId;
            opt.legacyV1ParentTitle = folder;
            this.okMsg = `V1: «${folder} › ${opt.title}». V2 sin cambios: ${this.v2WherePath(fam, group, opt)}.`;
            this.reload({ keepOk: true });
          },
          error: (err) => {
            this.endSave();
            this.error = String(err?.error?.result || err?.message || err);
          },
        });
    });
  }

  private normalizeTree(families: MenuAdminFamily[]): MenuAdminFamily[] {
    return (families || []).map((f) => ({
      ...f,
      groups: (f.groups || []).map((g) => ({
        ...g,
        options: (g.options || []).map((o) => ({
          ...o,
          groupId: o.groupId != null ? Number(o.groupId) : Number(g.id),
          moduleId: o.moduleId != null ? Number(o.moduleId) : undefined,
          legacyMenuId: o.legacyMenuId != null ? Number(o.legacyMenuId) : undefined,
          legacyV1ParentMenuId:
            (o as MenuAdminOption).legacyV1ParentMenuId != null
              ? Number((o as MenuAdminOption).legacyV1ParentMenuId)
              : undefined,
          legacyV1ParentTitle: (o as MenuAdminOption).legacyV1ParentTitle,
          roleIds: (o.roleIds || []).map((r) => Number(r)),
          ...({
            _lastSavedModuleId: o.moduleId != null ? Number(o.moduleId) : undefined,
          } as object),
        })),
      })),
    }));
  }


  /**
   * V1 permitido del catálogo para el par módulo+path (curso legacy).
   * Si el puente actual no calza, hay que cambiar legacy_menu_id al guardar.
   */
  private resolveLegacyForModulePath(
    moduleId: number | null,
    path: string,
    excludeItemId?: number
  ): number | null {
    const p = (path || '').trim().toLowerCase();
    if (!p || moduleId == null) return null;
    const hits = (this.catalogItems || []).filter((it) => {
      if (excludeItemId != null && Number(it.id) === Number(excludeItemId)) return false;
      if (it.legacyMenuId == null) return false;
      if (Number(it.moduleId) !== Number(moduleId)) return false;
      return String(it.path || '').trim().toLowerCase() === p;
    });
    if (!hits.length) return null;
    // Preferir el legacy más bajo (opción histórica / SQL)
    hits.sort((a, b) => Number(a.legacyMenuId) - Number(b.legacyMenuId));
    return Number(hits[0].legacyMenuId);
  }

  private applyItemState(opt: MenuAdminOption, state: MenuAdminItemState | void | undefined): void {
    if (!state) return;
    if (state.moduleId !== undefined) {
      opt.moduleId = state.moduleId != null ? Number(state.moduleId) : undefined;
    }
    if (state.path !== undefined) {
      opt.path = state.path || '';
    }
    if (state.legacyMenuId !== undefined) {
      opt.legacyMenuId = state.legacyMenuId != null ? Number(state.legacyMenuId) : undefined;
    }
    if (state.enabled != null) {
      opt.enabled = !!state.enabled;
    }
    if (state.title) {
      opt.title = state.title;
    }
    const mod = this.modules.find((m) => Number(m.id) === Number(opt.moduleId));
    opt.moduleCode = mod?.codigo;
    (opt as MenuAdminOption & { _lastSavedModuleId?: number })._lastSavedModuleId =
      opt.moduleId != null ? Number(opt.moduleId) : undefined;
  }

  /**
   * Guardar módulo/path:
   * 1) renameItem (módulo/path + autoResolve V1) — WAR nuevo
   * 2) link-option de refuerzo por si el target no aplicó
   */
  async saveOptionTarget(opt: MenuAdminOption): Promise<void> {
    const path = (opt.path || '').trim();
    const wantedModuleId = opt.moduleId != null ? Number(opt.moduleId) : null;
    const prevLegacy = opt.legacyMenuId != null ? Number(opt.legacyMenuId) : null;
    const prevModuleId =
      (opt as MenuAdminOption & { _lastSavedModuleId?: number })._lastSavedModuleId ?? null;
    const moduleCourseChanged =
      prevModuleId != null && wantedModuleId != null && Number(prevModuleId) !== Number(wantedModuleId);
    const resolvedLegacy = this.resolveLegacyForModulePath(wantedModuleId, path, opt.id);
    const wantedLegacy =
      resolvedLegacy != null && resolvedLegacy !== prevLegacy ? resolvedLegacy : null;
    const mod = this.modules.find((m) => Number(m.id) === wantedModuleId);
    const modLabel = mod?.codigo || (wantedModuleId != null ? String(wantedModuleId) : 'sin módulo');
    const groupId = opt.groupId != null ? Number(opt.groupId) : null;
    if (!groupId) {
      this.error = 'No se pudo guardar: falta groupId de la opción. Recargá la página.';
      return;
    }
    const v1Hint =
      wantedLegacy != null
        ? `V1 pasará de #${prevLegacy ?? '—'} a #${wantedLegacy}`
        : `V1 se realineará (hoy #${prevLegacy ?? 'sin puente'}; no se conserva un puente ajeno)` ;
    if (
      !(await this.confirmModify(
        `Se guardará módulo «${modLabel}» / path «${path || '—'}» de «${opt.title}». ${v1Hint}.`
      ))
    ) {
      return;
    }
    this.withToken((token) => {
      this.beginSave('Guardando módulo / path (V1 automático)…');
      const finish = (state: MenuAdminItemState | void | undefined, note?: string) => {
        this.endSave();
        if (state) {
          this.applyItemState(opt, state);
          this.okMsg = state.note || note ||
            `Módulo/path guardados; V1 ${opt.legacyMenuId ? '#' + opt.legacyMenuId : 'sin puente'} para «${opt.title}»`;
        } else {
          this.okMsg = note || 'Módulo/path enviados.';
        }
        this.reload({
          keepOk: true,
          keepError: true,
          expect: {
            optionId: opt.id,
            moduleId: wantedModuleId,
            path,
            legacyChangedFrom: prevLegacy,
            requireLegacyChange: moduleCourseChanged,
          },
        });
      };
      // Primero renameItem: realinea V1 aunque el módulo en BD ya sea el mismo
      this.menuAdmin
        .renameItem(token, opt.id, {
          title: (opt.title || '').trim() || undefined,
          enabled: opt.enabled,
          path,
          moduleId: wantedModuleId,
          legacyMenuId: wantedLegacy ?? undefined,
          autoResolveLegacy: true,
        })
        .subscribe({
          next: (state) => {
            const moduleOk =
              !state ||
              wantedModuleId == null ||
              Number(state.moduleId) === wantedModuleId;
            if (moduleOk) {
              finish(state);
              return;
            }
            // Refuerzo target si el WAR no aplicó moduleId en rename
            const linkBody: {
              groupId: number;
              menuItemId: number;
              sortOrder?: number;
              moduleId?: number;
              path?: string;
              legacyMenuId?: number;
            } = {
              groupId,
              menuItemId: opt.id,
              sortOrder: opt.sortOrder,
            };
            if (wantedModuleId != null) linkBody.moduleId = wantedModuleId;
            if (path) linkBody.path = path;
            if (wantedLegacy != null) linkBody.legacyMenuId = wantedLegacy;
            else if (state?.legacyMenuId != null) linkBody.legacyMenuId = Number(state.legacyMenuId);
            this.menuAdmin.linkOption(token, linkBody).subscribe({
              next: () => finish(state, 'V1 alineado; módulo reforzado con link-option'),
              error: () => finish(state),
            });
          },
          error: (err) => {
            // Fallback: al menos persistir target
            const linkBody: {
              groupId: number;
              menuItemId: number;
              sortOrder?: number;
              moduleId?: number;
              path?: string;
              legacyMenuId?: number;
            } = {
              groupId,
              menuItemId: opt.id,
              sortOrder: opt.sortOrder,
            };
            if (wantedModuleId != null) linkBody.moduleId = wantedModuleId;
            if (path) linkBody.path = path;
            if (wantedLegacy != null) linkBody.legacyMenuId = wantedLegacy;
            this.menuAdmin.linkOption(token, linkBody).subscribe({
              next: () =>
                finish(
                  undefined,
                  `Target guardado vía link-option. Align V1 falló: ${err?.message || err}`
                ),
              error: (err2) => {
                this.endSave();
                this.error = String(err2?.message || err?.message || err);
              },
            });
          },
        });
    });
  }

  async toggleOptionEnabled(opt: MenuAdminOption): Promise<void> {
    const next = !opt.enabled;
    const action = next ? 'reactivar' : 'dar de baja';
    if (!(await this.confirmModify(`Se va a ${action} la opción «${opt.title}» en V2 y V1 (si tiene puente).`)))
      return;
    this.withToken((token) => {
      this.beginSave(next ? 'Reactivando opción…' : 'Dando de baja la opción…');
      this.menuAdmin.renameItem(token, opt.id, { title: opt.title, enabled: next }).subscribe({
        next: () => {
          opt.enabled = next;
          this.endSave();
          this.okMsg = next ? `Opción «${opt.title}» reactivada` : `Opción «${opt.title}» dada de baja`;
        },
        error: (err) => {
          this.endSave();
          this.error = String(err?.message || err);
        },
      });
    });
  }

  async moveFamily(index: number, dir: -1 | 1): Promise<void> {
    const j = index + dir;
    if (j < 0 || j >= this.families.length) return;
    if (!(await this.confirmModify('Se guardará el nuevo orden de cubos.'))) return;
    const copy = [...this.families];
    [copy[index], copy[j]] = [copy[j], copy[index]];
    this.families = copy;
    this.withToken((token) => {
      this.beginSave('Guardando orden de cubos…');
      this.menuAdmin.reorder(token, { level: 'family', orderedIds: this.families.map((f) => f.id) }).subscribe({
        next: () => {
          this.endSave();
          this.okMsg = 'Orden de cubos guardado';
        },
        error: (err) => {
          this.endSave();
          this.error = String(err?.message || err);
          this.reload();
        },
      });
    });
  }

  async moveGroup(fam: MenuAdminFamily, index: number, dir: -1 | 1): Promise<void> {
    const j = index + dir;
    if (j < 0 || j >= fam.groups.length) return;
    if (!(await this.confirmModify(`Se guardará el nuevo orden de grupos en «${fam.name}».`))) return;
    const copy = [...fam.groups];
    [copy[index], copy[j]] = [copy[j], copy[index]];
    fam.groups = copy;
    this.withToken((token) => {
      this.beginSave('Guardando orden de grupos…');
      this.menuAdmin.reorder(token, { level: 'group', orderedIds: fam.groups.map((g) => g.id) }).subscribe({
        next: () => {
          this.endSave();
          this.okMsg = 'Orden de grupos guardado';
        },
        error: (err) => {
          this.endSave();
          this.error = String(err?.message || err);
          this.reload();
        },
      });
    });
  }

  async moveOption(group: MenuAdminGroup, index: number, dir: -1 | 1): Promise<void> {
    const j = index + dir;
    if (j < 0 || j >= group.options.length) return;
    if (!(await this.confirmModify(`Se guardará el nuevo orden de opciones en «${group.name}».`))) return;
    const copy = [...group.options];
    [copy[index], copy[j]] = [copy[j], copy[index]];
    group.options = copy;
    this.withToken((token) => {
      this.beginSave('Guardando orden de opciones…');
      this.menuAdmin
        .reorder(token, {
          level: 'option',
          parentId: group.id,
          orderedIds: group.options.map((o) => o.id),
        })
        .subscribe({
          next: () => {
            this.endSave();
            this.okMsg = 'Orden de opciones guardado';
          },
          error: (err) => {
            this.endSave();
            this.error = String(err?.message || err);
            this.reload();
          },
        });
    });
  }

  async createFamily(): Promise<void> {
    const code = this.newFamily.code.trim();
    const name = this.newFamily.name.trim();
    if (!code || !name) {
      this.error = 'Código y nombre del cubo son obligatorios';
      return;
    }
    if (!(await this.confirmModify(`Se creará el cubo «${name}» (${code}).`))) return;
    this.withToken((token) => {
      this.beginSave('Creando cubo…');
      this.menuAdmin
        .createFamily(token, {
          code,
          name,
          icon: this.newFamily.icon || 'box',
          color: this.newFamily.color || '#1f6fb2',
          sortOrder: (this.families.length + 1) * 10,
        })
        .subscribe({
          next: () => {
            this.endSave();
            this.newFamily = { code: '', name: '', icon: 'settings', color: '#1f6fb2' };
            this.okMsg = 'Cubo creado';
            this.reload();
          },
          error: (err) => {
            this.endSave();
            this.error = String(err?.message || err);
          },
        });
    });
  }

  get groupCodeTrimmed(): string {
    return (this.newGroup.code || '').trim();
  }

  get groupNameTrimmed(): string {
    return (this.newGroup.name || '').trim();
  }

  get groupCodeError(): string | null {
    const c = this.groupCodeTrimmed;
    const showEmpty = this.groupFormAttempted || this.groupCodeTouched;
    if (!c) {
      return showEmpty ? 'El código es obligatorio' : null;
    }
    if (!/^[a-zA-Z][a-zA-Z0-9_-]{1,79}$/.test(c)) {
      return 'Usá letras, números o guión (ej. gestor-prueba)';
    }
    if (c.toLowerCase() === 'menu-admin') {
      return '«menu-admin» es un path de opción, no código de grupo. Usá p.ej. gestor-prueba';
    }
    return null;
  }

  get groupNameError(): string | null {
    const n = this.groupNameTrimmed;
    const showEmpty = this.groupFormAttempted || this.groupNameTouched;
    if (!n) {
      return showEmpty ? 'El nombre es obligatorio' : null;
    }
    if (n.length < 2) {
      return 'El nombre debe tener al menos 2 caracteres';
    }
    return null;
  }

  get canCreateGroup(): boolean {
    return !this.groupCodeError && !this.groupNameError && !!this.groupCodeTrimmed && !!this.groupNameTrimmed;
  }

  onGroupCodeInput(): void {
    this.groupFormError = '';
    const raw = this.newGroup.code || '';
    const normalized = raw.replace(/\s+/g, '-');
    if (normalized !== raw) {
      this.newGroup.code = normalized;
    }
  }

  onGroupNameInput(): void {
    this.groupFormError = '';
  }

  onGroupCodeBlur(): void {
    this.groupCodeTouched = true;
  }

  onGroupNameBlur(): void {
    this.groupNameTouched = true;
  }

  private resetGroupForm(): void {
    this.newGroup = { code: '', name: '', icon: 'folder' };
    this.groupFormAttempted = false;
    this.groupCodeTouched = false;
    this.groupNameTouched = false;
    this.groupFormError = '';
  }

  private groupApiError(err: unknown): string {
    const e = err as { error?: { result?: unknown }; message?: unknown };
    if (typeof e?.error?.result === 'string' && e.error.result.trim()) {
      return e.error.result;
    }
    if (typeof e?.message === 'string' && e.message.trim()) {
      return e.message;
    }
    return String(err || 'No se pudo crear el grupo');
  }

  async createGroup(fam: MenuAdminFamily): Promise<void> {
    this.groupFormAttempted = true;
    this.groupCodeTouched = true;
    this.groupNameTouched = true;
    this.groupFormError = '';
    this.error = '';
    if (!this.canCreateGroup) {
      this.groupFormError = 'Completá los campos obligatorios (código y nombre).';
      return;
    }
    const code = this.groupCodeTrimmed;
    const name = this.groupNameTrimmed;
    const dupLocal = (fam.groups || []).some((g) => (g.code || '').toLowerCase() === code.toLowerCase());
    if (dupLocal) {
      this.groupFormError = `Ya hay un grupo «${code}» en este cubo. Usá otro código.`;
      return;
    }
    if (!(await this.confirmModify(`Se agregará el grupo «${name}» (${code}) en «${fam.name}».`))) return;
    this.withToken((token) => {
      this.beginSave('Creando grupo…');
      this.menuAdmin
        .createGroup(token, {
          familyId: fam.id,
          code,
          name,
          icon: this.newGroup.icon || 'folder',
          sortOrder: (fam.groups.length + 1) * 10,
        })
        .subscribe({
          next: () => {
            this.endSave();
            this.resetGroupForm();
            this.okMsg = `Grupo «${name}» creado`;
            this.openFamilyIds = new Set([...this.openFamilyIds, fam.id]);
            this.reload({ keepOk: true });
          },
          error: (err) => {
            this.endSave();
            const msg = this.groupApiError(err);
            this.groupFormError = msg;
            this.error = msg;
          },
        });
    });
  }

  async linkOption(group: MenuAdminGroup): Promise<void> {
    if (!this.linkForm.menuItemId) {
      this.error = 'Elegí una opción del catálogo';
      return;
    }
    const item = this.catalogItems.find((it) => it.id === this.linkForm.menuItemId);
    const label = item?.title || `id ${this.linkForm.menuItemId}`;
    if (!(await this.confirmModify(`Se enlazará «${label}» al grupo «${group.name}».`))) return;
    this.withToken((token) => {
      this.beginSave('Enlazando opción…');
      const body: {
        groupId: number;
        menuItemId: number;
        sortOrder: number;
        moduleId?: number;
        path?: string;
        legacyMenuId?: number;
      } = {
        groupId: group.id,
        menuItemId: this.linkForm.menuItemId!,
        sortOrder: (group.options.length + 1) * 10,
      };
      const path = (this.linkForm.path || '').trim();
      if (this.linkForm.moduleId) {
        body.moduleId = this.linkForm.moduleId;
        body.path = path;
      } else if (path) {
        // Portal nativo (ej. menu-admin) o path conocido: el BE completa módulo desde V1
        body.path = path;
      }
      if (this.linkForm.legacyMenuId) {
        body.legacyMenuId = this.linkForm.legacyMenuId;
      }
      this.menuAdmin.linkOption(token, body).subscribe({
        next: () => {
          this.endSave();
          this.linkForm = {
            menuItemId: null,
            moduleId: null,
            path: '',
            itemQuery: '',
            legacyMenuId: null,
          };
          this.okMsg = 'Opción enlazada al grupo';
          this.reload();
        },
        error: (err) => {
          this.endSave();
          this.error = String(err?.message || err);
        },
      });
    });
  }

  async unlinkOption(group: MenuAdminGroup, opt: MenuAdminOption): Promise<void> {
    if (!(await this.confirmModify(`Se quitará «${opt.title}» del grupo «${group.name}».`))) return;
    this.withToken((token) => {
      this.beginSave('Quitando opción…');
      this.menuAdmin.unlinkOption(token, group.id, opt.id).subscribe({
        next: () => {
          this.endSave();
          this.okMsg = 'Opción quitada del grupo';
          this.reload();
        },
        error: (err) => {
          this.endSave();
          this.error = String(err?.message || err);
        },
      });
    });
  }

  openRoles(opt: MenuAdminOption): void {
    this.rolesForOptionId = this.rolesForOptionId === opt.id ? null : opt.id;
    this.draftRoleIds = [...(opt.roleIds || [])];
    this.roleFilter = '';
  }

  toggleDraftRole(roleId: number): void {
    if (this.draftRoleIds.includes(roleId)) {
      this.draftRoleIds = this.draftRoleIds.filter((id) => id !== roleId);
    } else {
      this.draftRoleIds = [...this.draftRoleIds, roleId];
    }
  }

  async saveRoles(opt: MenuAdminOption): Promise<void> {
    if (
      !(await this.confirmModify(
        `Se actualizarán los roles de «${opt.title}» (${this.draftRoleIds.length} seleccionado(s)). ` +
          `También se completa el puente V1 (carpeta del grupo + permiso del rol).`
      ))
    ) {
      return;
    }
    this.withToken((token) => {
      this.beginSave('Guardando roles y puente V1…');
      this.menuAdmin.setOptionRoles(token, { menuItemId: opt.id, roleIds: this.draftRoleIds }).subscribe({
        next: () => {
          this.endSave();
          opt.roleIds = [...this.draftRoleIds];
          const groupName =
            this.families
              .flatMap((f) => f.groups || [])
              .find((g) => g.id === opt.groupId)?.name || 'su grupo';
          this.okMsg =
            `Roles de «${opt.title}» guardados (${this.draftRoleIds.length}). ` +
            `En V1 debe verse bajo la carpeta «${groupName}» tras re-login` +
            (opt.legacyMenuId ? ` (hoy puente #${opt.legacyMenuId})` : '');
          this.reload({ keepOk: true });
        },
        error: (err) => {
          this.endSave();
          this.error = String(err?.error?.result || err?.message || err);
        },
      });
    });
  }
}

