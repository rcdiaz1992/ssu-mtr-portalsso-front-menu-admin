import { AfterViewInit, Component, HostListener, OnInit } from '@angular/core';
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
export class MenuAdminPage implements OnInit, AfterViewInit {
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
  initials = 'SU';
  userPanelOpen = false;
  accentPanelOpen = false;

  readonly colorPalette = MENU_CUBE_PALETTE;
  readonly iconPalette = MENU_CUBE_ICON_PALETTE;
  /** Migas armadas desde el árbol V2 (cubo → grupo → opción). */
  menuTrailV2: string[] = [];
  /** Migas armadas desde el menú V1 del SSO (cubo → … → opción). */
  menuTrailV1: string[] = [];
  newFamily = { code: '', name: '', icon: 'settings', color: '#1f6fb2' };
  newGroup = { code: '', name: '', icon: 'folder' };
  linkForm: {
    menuItemId: number | null;
    moduleId: number | null;
    path: string;
    itemQuery: string;
  } = { menuItemId: null, moduleId: null, path: '', itemQuery: '' };

  constructor(
    private menuAdmin: MenuAdminService,
    private session: SumaSessionService,
    private router: Router,
    private themeSvc: ThemeService,
    private sso: SsoAuthService,
    private keycloak: KeycloakSessionService,
    private keycloakDirect: KeycloakDirectLoginService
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
  }

  @HostListener('document:keydown.escape')
  onEsc(): void {
    if (this.accentPanelOpen) this.accentPanelOpen = false;
    if (this.userPanelOpen) this.userPanelOpen = false;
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
  }

  ngAfterViewInit(): void {
    void this.mountPortalParticles();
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
        this.dependencia = session.dependencia || session.roles?.[0] || '';
        this.tipo = session.tipo || this.tipo;
        this.initials = this.makeInitials(this.nombre || this.usuario || 'SU');
        this.menuTrailV1 = this.buildTrailFromV1Menus(session.menus || []);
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
  }

  pickFamilyColor(fam: MenuAdminFamily, hex: string): void {
    fam.color = hex;
  }

  pickNewFamilyIcon(id: string): void {
    this.newFamily.icon = id;
  }

  pickFamilyIcon(fam: MenuAdminFamily, id: string): void {
    fam.icon = id;
  }

  pickNewGroupIcon(id: string): void {
    this.newGroup.icon = id;
  }

  pickGroupIcon(group: MenuAdminGroup, id: string): void {
    group.icon = id;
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

  reload(): void {
    const token = this.session.token;
    if (!token) return;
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
        this.families = tree?.families || [];
        this.refreshTrailFromV2();
        if (catalog) {
          this.catalogItems = catalog.items || [];
          this.modules = catalog.modules || [];
          this.roles = catalog.roles || [];
        }
        this.loading = false;
        if (!this.saving) this.busyMsg = '';
        queueMicrotask(() => void this.mountPortalParticles());
      },
      error: (err) => {
        this.loading = false;
        if (!this.saving) this.busyMsg = '';
        this.error = String(err?.message || err || 'Error al cargar');
      },
    });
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
            this.okMsg = `Grupo «${name}» actualizado (V2 + V1 si aplica)`;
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

  async createGroup(fam: MenuAdminFamily): Promise<void> {
    const code = this.newGroup.code.trim();
    const name = this.newGroup.name.trim();
    if (!code || !name) {
      this.error = 'Código y nombre del grupo son obligatorios';
      return;
    }
    if (!(await this.confirmModify(`Se agregará el grupo «${name}» en «${fam.name}».`))) return;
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
            this.newGroup = { code: '', name: '', icon: 'folder' };
            this.okMsg = 'Grupo creado';
            this.reload();
          },
          error: (err) => {
            this.endSave();
            this.error = String(err?.message || err);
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
      } = {
        groupId: group.id,
        menuItemId: this.linkForm.menuItemId!,
        sortOrder: (group.options.length + 1) * 10,
      };
      if (this.linkForm.moduleId) {
        body.moduleId = this.linkForm.moduleId;
        body.path = (this.linkForm.path || '').trim();
      }
      this.menuAdmin.linkOption(token, body).subscribe({
        next: () => {
          this.endSave();
          this.linkForm = { menuItemId: null, moduleId: null, path: '', itemQuery: '' };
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
        `Se actualizarán los roles de «${opt.title}» (${this.draftRoleIds.length} seleccionado(s)).`
      ))
    ) {
      return;
    }
    this.withToken((token) => {
      this.beginSave('Guardando roles…');
      this.menuAdmin.setOptionRoles(token, { menuItemId: opt.id, roleIds: this.draftRoleIds }).subscribe({
        next: () => {
          this.endSave();
          opt.roleIds = [...this.draftRoleIds];
          this.okMsg = `Roles de «${opt.title}» guardados (${this.draftRoleIds.length})`;
        },
        error: (err) => {
          this.endSave();
          this.error = String(err?.message || err);
        },
      });
    });
  }
}

