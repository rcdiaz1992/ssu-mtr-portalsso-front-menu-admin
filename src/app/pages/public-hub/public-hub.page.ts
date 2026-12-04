import { AfterViewInit, Component, HostListener, NgZone, OnDestroy, OnInit } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { menuIconClass } from '../../data/menu-icons';
import { menuCubeColor } from '../../data/menu-v2.adapter';
import {
  PUBLIC_OCE_MENU,
  PublicMenuNode,
  findPublicNode,
} from '../../data/public-oce-menu';
import { SsoAuthService } from '../../services/sso-auth.service';
import {
  ParamItem,
  PublicConsultasService,
} from '../../services/public-consultas.service';
import { SumaSessionService } from '../../services/suma-session.service';
import { AccentOption, PortalAccent, ThemeService } from '../../services/theme.service';
import { LinkCryptoService } from '../../services/link-crypto.service';
import { environment } from 'src/environments/environment';

declare const grecaptcha: {
  render: (el: HTMLElement, opts: Record<string, unknown>) => number;
  getResponse: (id?: number) => string;
  reset: (id?: number) => void;
  ready?: (cb: () => void) => void;
};

/** Tipos de documento indexOce (utils.listaDocumentos). */
export const DOC_TIPOS_SSO: Array<{ codigo: string; descripcion: string }> = [
  { codigo: 'CRE', descripcion: 'CREDENCIAL CANCILLERIA' },
  { codigo: 'CIE', descripcion: 'CÉDULA DE EXTRANJERÍA' },
  { codigo: 'CI', descripcion: 'CÉDULA DE IDENTIDAD' },
  { codigo: 'DIE', descripcion: 'DOCUMENTO IDENTIFICACIÓN PAIS DE ORIGEN' },
  { codigo: 'IED', descripcion: 'IDENTIFICACIÓN ENTIDAD DIPLOMÁTICA' },
  { codigo: 'NIA', descripcion: 'NÚMERO DE IDENTIFICACIÓN DE ADUANA' },
  { codigo: 'NIT', descripcion: 'NÚMERO DE IDENTIFICACIÓN TRIBUTARIA' },
  { codigo: 'PAS', descripcion: 'PASAPORTE' },
  { codigo: 'RTE', descripcion: 'REGISTRO TRIBUTARIO EXTRANJERO' },
];

/** Tipos doc para Datos Operador (SSO filtra personas naturales). */
export const DOC_TIPOS_OCE_DATOS = DOC_TIPOS_SSO.filter((t) =>
  ['NIA', 'NIT', 'RTE'].includes(t.codigo)
);

/** Valija diplomática (indexOce): solo PAS / IED. */
export const DOC_TIPOS_VALIJA = DOC_TIPOS_SSO.filter((t) =>
  ['PAS', 'IED'].includes(t.codigo)
);

export interface EstadoOperadorRow {
  tipoOperador: string;
  estadoOperador: string;
  fecha: string;
  observacion: string;
}

export interface TramiteActividad {
  nro: number;
  titulo: string;
  observacion: string;
}

export interface TramiteRow {
  estado: string;
  observacion: string;
  actividades: TramiteActividad[];
}

const RECAPTCHA_SITE_KEY = '6Lf5f6QUAAAAAFQs34VIbewv201DpZxxwVXBIDnI';

@Component({
    selector: 'app-public-hub',
    templateUrl: './public-hub.page.html',
    styleUrls: ['./public-hub.page.scss'],
    standalone: false
})
export class PublicHubPage implements OnInit, AfterViewInit, OnDestroy {
  readonly menus = PUBLIC_OCE_MENU;
  readonly docTipos = DOC_TIPOS_SSO;
  readonly docTiposOceDatos = DOC_TIPOS_OCE_DATOS;
  readonly docTiposValija = DOC_TIPOS_VALIJA;

  /** Tipos doc del panel ops (valija → solo PAS/IED). */
  get opsDocTipos(): Array<{ codigo: string; descripcion: string }> {
    return this.activePanel === 'imp-valija' || this.activePanel === 'exp-valija'
      ? this.docTiposValija
      : this.docTipos;
  }

  activeSection: PublicMenuNode | null = null;
  expandedCubeId: string | null = null;
  /** Expansión del 3.er nivel bajo un cubo (Importación / OCE / etc.). */
  expandedSubCubeId: string | null = null;
  activeLeaf: PublicMenuNode | null = null;
  activePanel = '';
  /** OCE embebido (antes iba con window.location a oceImpExpNp / oceCharter). */
  moduleHref = '';
  moduleUrl: SafeResourceUrl | null = null;
  navOpen = false;
  /** Menú lateral retraído (solo iconos), como en el portal. */
  sideCollapsed = false;
  private readonly sideCollapsedKey = 'suma-hub-side-collapsed';
  accentPanelOpen = false;
  menuFilter = '';
  homeFilter = '';
  error = '';
  loading = false;
  resultText = '';
  /** Resultado tabular Consulta Estado del Operador (mismo formato SSO). */
  estadoRows: EstadoOperadorRow[] = [];
  tramiteRows: TramiteRow[] = [];
  damRows: any[] = [];
  dimRows: any[] = [];
  micInfo: any = null;
  micNotFound = false;

  /** Paramétricas Datos del Operador */
  operadores: ParamItem[] = [];
  paises: ParamItem[] = [];
  departamentos: ParamItem[] = [];
  municipios: ParamItem[] = [];
  showPais = false;

  /** Modelos ops / consultas */
  form: Record<string, string> = {};
  captchaToken = '';
  captchaSrc = '';
  private recaptchaWidgetId: number | null = null;
  /** Evita bucles navigate ↔ paramMap al sincronizar la URL del hub. */
  private applyingRoute = false;
  private routeSub?: Subscription;
  /** Tick para reiniciar stroke SVG (mapa Bolivia + wordmark SUMA). */
  private mapTick = Date.now();
  private mapReplayTimer: ReturnType<typeof setInterval> | null = null;
  private readonly bannerReplayMs = 8500;

  constructor(
    private router: Router,
    private route: ActivatedRoute,
    private themeSvc: ThemeService,
    private sso: SsoAuthService,
    private consultas: PublicConsultasService,
    private session: SumaSessionService,
    private linkCrypto: LinkCryptoService,
    private sanitizer: DomSanitizer,
    private zone: NgZone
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

  get boliviaBannerSvgSrc(): string {
    return `assets/img/bolivia-departments-outline.svg?v=stroke&t=${this.mapTick}`;
  }

  get sumaBannerSvgSrc(): string {
    return `assets/img/suma-wordmark.svg?v=sg-tight&t=${this.mapTick}`;
  }

  /** Badge del panel (estilo kc-logo de registro habituales). */
  get panelBadge(): string {
    const t = this.activeLeaf?.titulo || 'SU';
    const stop = new Set([
      'de',
      'del',
      'la',
      'las',
      'los',
      'el',
      'y',
      'e',
      'o',
      'u',
      'a',
      'en',
      'con',
      'para',
      'por',
      'al',
    ]);
    const words = t
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .filter((w) => !stop.has(w.toLowerCase()));
    if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return t.slice(0, 2).toUpperCase();
  }

  resetPanelForm(): void {
    this.form = { tipoDoc: '', tipoId: '', tipoOperador: '', pais: '', departamento: '', municipio: '', razonsocial: '', placa: '', numero: '', documento: '', captcha: '' };
    this.clearConsultaResults();
    this.showPais = false;
    this.municipios = [];
    if (this.activePanel.includes('socorro') || this.activePanel === 'oce-agencias') {
      this.refreshCaptcha();
    }
    if (this.needsRecaptcha(this.activePanel)) {
      this.resetRecaptcha();
    }
  }

  private clearConsultaResults(): void {
    this.error = '';
    this.resultText = '';
    this.estadoRows = [];
    this.tramiteRows = [];
    this.damRows = [];
    this.dimRows = [];
    this.micInfo = null;
    this.micNotFound = false;
  }

  private needsRecaptcha(panel: string): boolean {
    return panel === 'con-dam' || panel === 'con-dim' || panel === 'con-prm';
  }

  /**
   * Lateral solo cuando los hijos de la sección activa son hojas
   * (2.º nivel en árboles de 2; 3.er nivel en árboles de 3).
   */
  get showSide(): boolean {
    if (!this.activeSection?.opciones?.length) return false;
    return this.activeSection.opciones.every((c) => !c.opciones?.length);
  }

  get portalView(): 'home' | 'section' | 'module' {
    if (this.moduleUrl || this.activePanel || this.activeLeaf) return 'module';
    if (this.activeSection) return 'section';
    return 'home';
  }

  /** Layout CSS: lateral solo en 2.º (hojas) o 3.er nivel; nivel intermedio a ancho completo. */
  get layoutView(): 'home' | 'section' | 'module' {
    if (this.moduleUrl) return this.showSide ? 'module' : 'home';
    if (this.activePanel || this.activeLeaf) return this.showSide ? 'module' : 'home';
    if (this.activeSection && this.showSide) return 'section';
    return 'home';
  }

  ngOnInit(): void {
    try {
      this.sideCollapsed = localStorage.getItem(this.sideCollapsedKey) === '1';
    } catch {
      this.sideCollapsed = false;
    }

    this.routeSub = this.route.paramMap.subscribe((params) => {
      if (this.applyingRoute) return;

      // 1) Ruta cifrada: /hub/p/:token
      const token = params.get('token');
      if (token) {
        const decoded = this.linkCrypto.decryptSegments(token);
        if (decoded) {
          this.applyHubPath(decoded, false);
          return;
        }
        this.goHome(true);
        return;
      }

      // 2) Ruta clara /hub/:l1/:l2/:l3 (compat) → aplica y reescribe cifrada
      const fromPath = ['l1', 'l2', 'l3']
        .map((k) => params.get(k))
        .filter((v): v is string => !!v);
      // Evitar interpretar "p" solo como segmento claro
      if (fromPath[0] === LinkCryptoService.HUB_TOKEN_PREFIX) {
        this.goHome(true);
        return;
      }

      const qSection = this.route.snapshot.queryParamMap.get('s');
      const qOption = this.route.snapshot.queryParamMap.get('o');
      const segments =
        fromPath.length > 0
          ? fromPath
          : [qSection, qOption].filter((v): v is string => !!v);

      this.applyHubPath(segments, true);
      this.tryOpenEmbedFromQuery();
    });
  }

  /** Login NH / Charter u otros: /hub?embed=/oce/.../{token} */
  private tryOpenEmbedFromQuery(): void {
    const raw = this.route.snapshot.queryParamMap.get('embed') || '';
    if (!raw) return;
    const href = this.normalizeOceHref(raw);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { embed: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    if (!href) return;
    let leafId = '';
    if (/oceCharter/i.test(href)) leafId = 'reg-charter';
    else if (/registroUsuarioNotificacion/i.test(href)) leafId = 'imp-notif';
    if (leafId) {
      const leaf = findPublicNode(leafId);
      if (leaf) {
        const parent = this.findParent(leaf.id);
        if (parent) this.activeSection = parent;
        this.activeLeaf = leaf;
        this.activePanel = '';
      }
    }
    const cod = /oceCharter/i.test(href)
      ? 'REG_CHARTER'
      : /registroUsuarioNotificacion/i.test(href)
        ? 'NOTIF'
        : 'NP';
    this.openOceFrame(href, cod);
  }

  ngAfterViewInit(): void {
    queueMicrotask(() => void this.mountEffects());
  }

  ngOnDestroy(): void {
    this.stopBannerSvgReplay();
    this.routeSub?.unsubscribe();
    this.destroyRecaptcha();
    document.documentElement.removeAttribute('data-portal-view');
  }

  @HostListener('document:click')
  onDocClick(): void {
    if (this.accentPanelOpen) this.accentPanelOpen = false;
  }

  @HostListener('document:keydown.escape')
  onEsc(): void {
    if (this.accentPanelOpen) this.accentPanelOpen = false;
  }

  /** Evita cerrar el embed si OCE dispara un home espurio al boot (NP/Charter). */
  private oceEmbedOpenedAt = 0;

  /**
   * Salidas OCE embebido:
   * - SUMA_LEGACY_LOGIN → Cancelar / Salir registro NP → /login Angular
   * - SUMA_OCE_HOME → salida a portal home (ops) → /hub
   */
  @HostListener('window:message', ['$event'])
  onFrameMessage(ev: MessageEvent): void {
    const type = ev?.data?.type;
    if (type === 'SUMA_LEGACY_LOGIN') {
      this.zone.run(() => this.exitOceToLogin());
      return;
    }
    if (type !== 'SUMA_OCE_HOME') return;
    // Ignorar redirects de arranque del módulo (rompe captcha → Continuar).
    if (Date.now() - this.oceEmbedOpenedAt < 3500) return;
    this.zone.run(() => this.returnFromOceModule());
  }

  toggleTheme(ev?: Event): void {
    ev?.stopPropagation();
    this.accentPanelOpen = false;
    this.themeSvc.toggle();
    queueMicrotask(() => void this.mountEffects());
    setTimeout(() => void this.mountEffects(), 160);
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
    queueMicrotask(() => void this.mountEffects());
    setTimeout(() => void this.mountEffects(), 160);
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

  iconOf(item: PublicMenuNode): string {
    return menuIconClass(item.titulo, item.descripcion);
  }

  /** Mismo acento de color que los cubos del portal (sigue el picker de tema). */
  cubeColor(idOrIndex: string | number): string {
    if (typeof idOrIndex === 'number') return menuCubeColor(idOrIndex, this.accentHex);
    const idx = this.menus.findIndex((m) => m.id === idOrIndex);
    return menuCubeColor(idx >= 0 ? idx : 0, this.accentHex);
  }

  cubeOptionsLabel(n: number): string {
    return n === 1 ? '1 opción' : `${n} opciones`;
  }

  hasChildren(item: PublicMenuNode): boolean {
    return !!item.opciones?.length;
  }

  childCount(item: PublicMenuNode): number {
    return item.opciones?.length || 0;
  }

  rootCubes(): PublicMenuNode[] {
    const q = this.homeFilter.trim().toLowerCase();
    if (!q) return this.menus;
    return this.menus.filter((m) => this.nodeOrDescendantMatches(m, q));
  }

  /** Home: Acceso a operadores (registro + ops) y Acceso público (consultas + utilitarios). */
  homeGroups(): { id: string; titulo: string; items: PublicMenuNode[] }[] {
    const cubes = this.rootCubes();
    const byId = (id: string) => cubes.find((c) => c.id === id);
    const operadores = [byId('registro'), byId('ops')].filter(
      (x): x is PublicMenuNode => !!x
    );
    const publico = [byId('consultas'), byId('utilitarios')].filter(
      (x): x is PublicMenuNode => !!x
    );
    const groups: { id: string; titulo: string; items: PublicMenuNode[] }[] = [];
    if (operadores.length) {
      groups.push({ id: 'operadores', titulo: 'Acceso a operadores', items: operadores });
    }
    if (publico.length) {
      groups.push({ id: 'publico', titulo: 'Acceso público', items: publico });
    }
    return groups;
  }

  /** Resultados del buscador: opciones (hoja o intermedias) en cualquier nivel. */
  searchHits(): Array<{ node: PublicMenuNode; path: string }> {
    const q = this.homeFilter.trim().toLowerCase();
    if (!q) return [];
    const hits: Array<{ node: PublicMenuNode; path: string }> = [];
    const walk = (node: PublicMenuNode, trail: string[]) => {
      const kids = node.opciones || [];
      // No listar cubos raíz; sí opciones de 2.º / 3.er nivel
      if (trail.length && this.nodeMatches(node, q)) {
        hits.push({
          node,
          path: trail.join(' · '),
        });
      }
      const next = [...trail, node.titulo];
      for (const child of kids) walk(child, next);
    };
    for (const root of this.menus) walk(root, []);
    return hits.slice(0, 40);
  }

  openFromSearch(node: PublicMenuNode): void {
    this.homeFilter = '';
    if (this.hasChildren(node)) {
      this.enterSection(node);
      return;
    }
    const parent = this.findParent(node.id);
    if (parent) {
      const grand = this.findParent(parent.id);
      this.activeSection = this.hasChildren(parent) ? parent : grand || parent;
    }
    this.openLeaf(node);
  }

  sectionChildren(): PublicMenuNode[] {
    return this.activeSection?.opciones || [];
  }

  sideMenu(): PublicMenuNode[] {
    const q = this.menuFilter.trim().toLowerCase();
    const list = this.activeSection?.opciones || [];
    if (!q) return list;
    return list
      .map((item) => this.filterNode(item, q))
      .filter((item): item is PublicMenuNode => !!item);
  }

  leaves(item: PublicMenuNode): PublicMenuNode[] {
    if (!item.opciones?.length) return [item];
    return item.opciones.reduce(
      (acc, child) => acc.concat(this.leaves(child)),
      [] as PublicMenuNode[]
    );
  }

  private nodeMatches(item: PublicMenuNode, q: string): boolean {
    return (
      (item.titulo || '').toLowerCase().includes(q) ||
      (item.descripcion || '').toLowerCase().includes(q)
    );
  }

  private nodeOrDescendantMatches(item: PublicMenuNode, q: string): boolean {
    if (this.nodeMatches(item, q)) return true;
    return (item.opciones || []).some((c) => this.nodeOrDescendantMatches(c, q));
  }

  private filterNode(item: PublicMenuNode, q: string): PublicMenuNode | null {
    const kids = (item.opciones || [])
      .map((c) => this.filterNode(c, q))
      .filter((c): c is PublicMenuNode => !!c);
    if (this.nodeMatches(item, q) || kids.length) {
      return { ...item, opciones: kids.length ? kids : item.opciones };
    }
    return null;
  }

  isActive(item: PublicMenuNode): boolean {
    return this.activeLeaf?.id === item.id;
  }

  /** En sección: cubo con hijos → entra (3.er nivel + lateral); hoja → abre. */
  onCubeClick(item: PublicMenuNode): void {
    if (this.hasChildren(item)) {
      this.enterSection(item);
      return;
    }
    this.openLeaf(item);
  }

  toggleCubeOptions(item: PublicMenuNode, ev: Event): void {
    ev.stopPropagation();
    if (!this.hasChildren(item)) return;
    const opening = this.expandedCubeId !== item.id;
    this.expandedCubeId = opening ? item.id : null;
    this.expandedSubCubeId = null;
  }

  /** Abre/cierra el 3.er nivel (opciones) bajo Importación, OCE, etc. */
  toggleSubCubeOptions(item: PublicMenuNode, ev: Event): void {
    ev.stopPropagation();
    if (!this.hasChildren(item)) return;
    this.expandedSubCubeId = this.expandedSubCubeId === item.id ? null : item.id;
  }

  onOptionClick(child: PublicMenuNode, parent: PublicMenuNode): void {
    if (this.hasChildren(child)) {
      this.enterSection(child);
      return;
    }
    if (!this.activeSection) this.activeSection = parent;
    this.openLeaf(child);
  }

  /** Entrar a un cubo raíz o intermedio con hijos. */
  enterFromHome(item: PublicMenuNode): void {
    if (this.hasChildren(item)) {
      this.enterSection(item);
      return;
    }
    this.openLeaf(item);
  }

  enterSection(item: PublicMenuNode, syncUrl = true): void {
    this.activeSection = item;
    this.expandedCubeId = null;
    this.expandedSubCubeId = null;
    this.activeLeaf = null;
    this.activePanel = '';
    this.clearOceFrame();
    this.clearConsultaResults();
    this.homeFilter = '';
    this.menuFilter = '';
    this.navOpen = false;
    this.syncPortalView();
    if (syncUrl) this.syncHubUrl();
  }

  goHome(syncUrl = true): void {
    this.activeSection = null;
    this.activeLeaf = null;
    this.activePanel = '';
    this.expandedCubeId = null;
    this.expandedSubCubeId = null;
    this.clearOceFrame();
    this.clearConsultaResults();
    this.navOpen = false;
    this.syncPortalView();
    if (syncUrl) this.syncHubUrl();
  }

  /** Volver un nivel: si la sección es 3.er nivel, subir al padre raíz. */
  goBack(): void {
    if (this.moduleUrl) {
      this.clearOceFrame();
      this.syncPortalView();
      this.syncHubUrl();
      return;
    }
    if (this.activePanel || this.activeLeaf) {
      this.activeLeaf = null;
      this.activePanel = '';
      this.clearOceFrame();
      this.clearConsultaResults();
      this.destroyRecaptcha();
      this.syncPortalView();
      this.syncHubUrl();
      return;
    }
    if (!this.activeSection) {
      this.goHome();
      return;
    }
    const parent = this.findParent(this.activeSection.id);
    if (parent) {
      this.enterSection(parent);
    } else {
      this.goHome();
    }
  }

  openLeaf(leaf: PublicMenuNode, syncUrl = true): void {
    this.clearOceFrame();
    this.clearConsultaResults();
    this.destroyRecaptcha();
    const action = leaf.action;
    if (!action) return;

    if (action.kind === 'route') {
      void this.router.navigate([action.path], { queryParams: action.query || {} });
      return;
    }
    if (action.kind === 'download') {
      window.location.href = this.absoluteUrl(action.path);
      return;
    }
    if (action.kind === 'external') {
      window.open(action.url, '_blank', 'noopener');
      return;
    }
    if (action.kind === 'ssoNotificacion') {
      if (!this.activeSection || !this.showSide) {
        const parent = this.findParent(leaf.id);
        if (parent) this.activeSection = parent;
      }
      this.activeLeaf = leaf;
      this.activePanel = '';
      // Misma pantalla SSO, embebida (banner + opción del lateral).
      this.openOceFrame('/sso/indexLogin.html#/registroUsuarioNotificacion');
      this.syncPortalView();
      if (syncUrl) this.syncHubUrl();
      return;
    }
    if (action.kind === 'panel') {
      if (!this.activeSection || !this.showSide) {
        const parent = this.findParent(leaf.id);
        if (parent) this.activeSection = parent;
      }
      this.activeLeaf = leaf;
      this.activePanel = action.panel;
      this.form = {
        tipoDoc: '',
        tipoId: '',
        tipoOperador: '',
        pais: '',
        departamento: '',
        municipio: '',
        razonsocial: '',
        placa: '',
        numero: '',
        documento: '',
        captcha: '',
      };
      this.showPais = false;
      this.municipios = [];
      if (action.panel.includes('socorro') || action.panel === 'oce-agencias') {
        this.refreshCaptcha();
      }
      if (action.panel === 'oce-datos') {
        this.loadOceDatosParams();
      }
      this.navOpen = false;
      this.syncPortalView();
      if (syncUrl) this.syncHubUrl();
      if (this.needsRecaptcha(action.panel)) {
        setTimeout(() => this.mountRecaptcha(), 80);
      }
    }
  }

  /** Ids desde la raíz hasta el nodo (cada parte = un segmento de ruta). */
  private ancestryIds(nodeId: string): string[] {
    const ids: string[] = [];
    let cur: string | null = nodeId;
    while (cur) {
      ids.unshift(cur);
      cur = this.findParent(cur)?.id || null;
    }
    return ids;
  }

  /**
   * Restaura el hub desde segmentos lógicos (ids de menú).
   * @param rewriteEncrypted si true, reescribe la URL a /hub/p/:token
   */
  private applyHubPath(segments: string[], rewriteEncrypted = false): void {
    if (!segments.length) {
      if (this.activeSection || this.activeLeaf) this.goHome(false);
      else this.syncPortalView();
      if (rewriteEncrypted) this.syncHubUrl();
      return;
    }

    const lastId = segments[segments.length - 1];
    const expected = this.ancestryIds(lastId);
    const currentTip = this.activeLeaf?.id || this.activeSection?.id || null;
    if (currentTip === lastId && this.hubPathIds().join('/') === expected.join('/')) {
      this.syncPortalView();
      if (rewriteEncrypted) this.syncHubUrl();
      return;
    }

    const node = findPublicNode(lastId);
    if (!node) {
      this.goHome(false);
      return;
    }

    if (node.action?.kind === 'panel' && !this.hasChildren(node)) {
      const parent = this.findParent(node.id);
      if (parent) this.activeSection = parent;
      this.openLeaf(node, rewriteEncrypted);
      return;
    }

    this.enterSection(node, rewriteEncrypted);
  }

  private hubPathIds(): string[] {
    const tip = this.activeLeaf || this.activeSection;
    return tip ? this.ancestryIds(tip.id) : [];
  }

  /**
   * Escribe la ruta cifrada del hub.
   * Ej: /hub/p/<token>  (token = encrypt "consultas/con-oce/oce-estado")
   */
  private syncHubUrl(): void {
    const ids = this.hubPathIds();
    const commands = this.linkCrypto.hubNavigateCommands(ids);
    const url = this.linkCrypto.buildHubLink(ids);
    if (this.router.url.split('?')[0] === url) return;

    this.applyingRoute = true;
    void this.router.navigate(commands, { replaceUrl: true }).finally(() => {
      this.applyingRoute = false;
    });
  }

  private loadOceDatosParams(): void {
    this.consultas.loadTiposOperador().subscribe((list) => (this.operadores = list));
    this.consultas.loadPaisesLimitrofes().subscribe((list) => (this.paises = list));
    this.consultas.loadDepartamentos().subscribe((list) => (this.departamentos = list));
  }

  onOperadorChange(): void {
    const cod = String(this.form['tipoOperador'] || '');
    this.showPais = cod === 'TRE' || cod === 'FLU' || cod === 'OCA';
    if (this.showPais) {
      this.form['departamento'] = '';
      this.form['municipio'] = '';
      this.municipios = [];
    } else {
      this.form['pais'] = '';
    }
  }

  onDepartamentoChange(): void {
    const dep = String(this.form['departamento'] || '');
    this.form['municipio'] = '';
    this.municipios = [];
    if (!dep) return;
    this.consultas.loadMunicipios(dep).subscribe((list) => (this.municipios = list));
  }

  private mountRecaptcha(): void {
    const el = document.getElementById('pub-recaptcha');
    if (!el) return;
    const tryRender = () => {
      if (typeof grecaptcha === 'undefined' || typeof grecaptcha.render !== 'function') {
        setTimeout(tryRender, 200);
        return;
      }
      el.innerHTML = '';
      try {
        this.recaptchaWidgetId = grecaptcha.render(el, {
          sitekey: RECAPTCHA_SITE_KEY,
          theme: 'light',
          callback: () => this.zone.run(() => undefined),
        });
      } catch {
        /* already rendered */
      }
    };
    tryRender();
  }

  private resetRecaptcha(): void {
    if (this.recaptchaWidgetId != null && typeof grecaptcha !== 'undefined') {
      try {
        grecaptcha.reset(this.recaptchaWidgetId);
      } catch {
        this.mountRecaptcha();
      }
    } else {
      this.mountRecaptcha();
    }
  }

  private destroyRecaptcha(): void {
    this.recaptchaWidgetId = null;
    const el = document.getElementById('pub-recaptcha');
    if (el) el.innerHTML = '';
  }

  private getRecaptchaResponse(): string {
    if (typeof grecaptcha === 'undefined') return '';
    try {
      return String(
        this.recaptchaWidgetId != null
          ? grecaptcha.getResponse(this.recaptchaWidgetId)
          : grecaptcha.getResponse()
      ).trim();
    } catch {
      return '';
    }
  }

  private findParent(id: string, nodes: PublicMenuNode[] = this.menus): PublicMenuNode | null {
    for (const n of nodes) {
      if (n.opciones?.some((c) => c.id === id)) return n;
      const deeper = this.findParent(id, n.opciones || []);
      if (deeper) return deeper;
    }
    return null;
  }

  private absoluteUrl(path: string): string {
    const host = this.sso.ssoHost() || 'https://suma-dev.aduana.gob.bo';
    if (/^https?:\/\//i.test(path)) return path;
    return `${host}${path.startsWith('/') ? path : '/' + path}`;
  }

  private syncPortalView(): void {
    document.documentElement.setAttribute('data-portal-view', this.layoutView);
    // Remount tras *ngIf del formulario (partículas detrás del panel)
    setTimeout(() => void this.mountHomeParticles(), 0);
    setTimeout(() => void this.mountHomeParticles(), 120);
    setTimeout(() => void this.mountHomeParticles(), 320);
  }

  private async mountEffects(): Promise<void> {
    this.replayBannerSvg();
    this.startBannerSvgReplay();
    try {
      if ((window as any).ParticlesBg?.autoMount) {
        await (window as any).ParticlesBg.autoMount();
      }
    } catch {
      /* ignore */
    }
    await this.mountHomeParticles(true);
  }

  /** Reinicia stroke animation: mapa Bolivia + wordmark SUMA. */
  private replayBannerSvg(): void {
    this.zone.run(() => {
      this.mapTick = Date.now();
    });
  }

  private startBannerSvgReplay(): void {
    this.stopBannerSvgReplay();
    this.mapReplayTimer = setInterval(() => this.replayBannerSvg(), this.bannerReplayMs);
  }

  private stopBannerSvgReplay(): void {
    if (this.mapReplayTimer) {
      clearInterval(this.mapReplayTimer);
      this.mapReplayTimer = null;
    }
  }

  private async mountHomeParticles(_force = false): Promise<void> {
    try {
      const api = (window as any).ParticlesBg;
      if (api?.mountAll) await api.mountAll();
      else if (api?.autoMount) await api.autoMount();
    } catch {
      /* ignore */
    }
  }

  refreshCaptcha(): void {
    this.captchaToken = String(Math.floor(Math.random() * 123456789));
    this.captchaSrc = this.sso.captchaImageUrl(this.captchaToken);
    this.form['captcha'] = '';
  }

  private seedNhDoc(cod: string, doc?: string, tipoDoc?: string): void {
    const nro = String(doc || '').trim();
    const tip = String(tipoDoc || '').trim();
    if (!nro) return;
    const expires = new Date(Date.now() + 8 * 60 * 60 * 1000).toUTCString();
    const cookiePaths =
      cod === 'VALIJA'
        ? ['/', '/portal', '/portal/', '/ingreso', '/ingreso/', '/oce', '/oce/']
        : ['/', '/oce', '/oce/', '/oce/oceImpExpNp', '/oce/oceImpExpNp/'];
    for (const path of cookiePaths) {
      document.cookie = `NitExt=${encodeURIComponent(nro)}; path=${path}; expires=${expires}; SameSite=Lax`;
      if (tip) {
        document.cookie = `TipExt=${encodeURIComponent(tip)}; path=${path}; expires=${expires}; SameSite=Lax`;
      }
    }
    if (cod === 'MMC') {
      sessionStorage.setItem('agmNit', nro);
      if (tip) sessionStorage.setItem('agmTipoDocumentoIdentificacion', tip);
    }
    if (cod === 'VALIJA') {
      sessionStorage.setItem('vdNit', nro);
      if (tip) sessionStorage.setItem('vdTipoDocumentoIdentificacion', tip);
    }
    if (cod === 'DIMS') {
      localStorage.setItem('DimNitExtU', nro);
      if (tip) localStorage.setItem('DimTipExtU', tip);
    }
    if (cod === 'OCA' || cod === 'CHARTER') {
      localStorage.setItem(cod === 'CHARTER' ? 'chaNit' : 'ocaNit', nro);
      if (tip) {
        localStorage.setItem(
          cod === 'CHARTER' ? 'chaTipoDocumentoIdentificacion' : 'ocaTipoDocumentoIdentificacion',
          tip
        );
      }
    }
  }

  enterCodigo(cod: string, fallback: string, requireDoc = true): void {
    this.error = '';
    const doc = String(this.form['documento'] || '').trim();
    const tipoDoc = String(this.form['tipoDoc'] || this.form['tipoId'] || '').trim();
    if (requireDoc && !doc) {
      this.error = 'Complete el documento de identificación.';
      return;
    }
    if (requireDoc && !tipoDoc) {
      this.error = 'Seleccione el tipo de documento.';
      return;
    }
    this.loading = true;
    this.sso.loginByCodigo(cod).subscribe({
      next: (res) => {
        this.loading = false;
        this.seedNhDoc(cod, doc, tipoDoc);
        // Como SSO: ir al módulo con url/token (no iframe local → evita falso “sesión expiró”).
        this.goToOceModule(res, fallback, cod);
      },
      error: (err) => {
        this.loading = false;
        this.error = err?.message || `No se pudo ingresar (${cod})`;
      },
    });
  }

  /**
   * OCA — Empresas de transporte extranjeras con permiso ocasional (indexOce):
   * 1) login/OCA → token
   * 2) firmaDigital + tipoOperador OCA
   * 3) sesión en este shell → /portal (menú SSO: Salida / Ingreso / Porteo)
   *    con diseño nuevo; los módulos CRT/MIC/etc. se abren en iframe.
   */
  enterOca(): void {
    this.error = '';
    const doc = String(this.form['documento'] || '').trim();
    const tipoDoc = String(this.form['tipoDoc'] || '').trim();
    if (!doc) {
      this.error = 'Complete el número de documento.';
      return;
    }
    if (!tipoDoc) {
      this.error = 'Seleccione el tipo de documento.';
      return;
    }
    this.loading = true;
    this.sso.loginByCodigo('OCA').subscribe({
      next: (res) => {
        this.consultas.checkOperadorOca(res.token, doc, tipoDoc).subscribe({
          next: (check) => {
            if (!check.ok) {
              this.loading = false;
              this.error = check.message || 'El operador no es ocasional.';
              return;
            }
            this.seedNhDoc('OCA', doc, tipoDoc);
            this.seedModuleToken(res.token, '/portal/');
            this.session.establish({
              token: res.token,
              url: res.url || '/portal/listener.html#/listener',
              tipo: 'EXTERNO',
              usuario: 'usuarioNoHabitualOCA',
            });
            this.session.setOperadorCookies(doc, tipoDoc);
            // Cookies NitExt / tipoDoc2 para módulos salida (como indexOce).
            const expires = new Date(Date.now() + 8 * 60 * 60 * 1000).toUTCString();
            for (const path of [
              '/',
              '/salida',
              '/salida/',
              '/salida/documento',
              '/salida/documento/',
              '/salida/manifiesto',
              '/salida/manifiesto/',
              '/ingreso',
              '/ingreso/',
            ]) {
              document.cookie = `NitExt=${encodeURIComponent(doc)}; path=${path}; expires=${expires}; SameSite=Lax`;
              document.cookie = `tipoDoc2=${encodeURIComponent(tipoDoc)}; path=${path}; expires=${expires}; SameSite=Lax`;
              document.cookie = `TipExt=${encodeURIComponent(tipoDoc)}; path=${path}; expires=${expires}; SameSite=Lax`;
            }
            this.loading = false;
            void this.router.navigateByUrl('/portal');
          },
          error: () => {
            this.loading = false;
            this.error = 'No se pudo validar el operador ocasional.';
          },
        });
      },
      error: (err) => {
        this.loading = false;
        this.error = err?.message || 'No se pudo ingresar (OCA)';
      },
    });
  }

  /**
   * Valija diplomática (mismo flujo indexOce):
   * 1) GET consultagt/diplomatico/{doc}/{tipo}
   * 2) GET usuario/login/VALIJA → url=/portal/listener.html#/listener + token
   * 3) iframe same-origin `/portal/...` (proxy) → portal abre
   *    REGISTRO DE FORMULARIO DE RETIRO DE VALIJA DIPLOMÁTICA
   *    (/ingreso/valija-diplomatica/#/registro-valija-diplomatica).
   */
  enterValija(): void {
    this.error = '';
    const doc = String(this.form['documento'] || '').trim();
    const tipoDoc = String(this.form['tipoDoc'] || '').trim();
    if (!doc) {
      this.error = 'Complete el número de documento.';
      return;
    }
    if (!tipoDoc) {
      this.error = 'Seleccione el tipo de documento (PAS o IED).';
      return;
    }
    if (!['PAS', 'IED'].includes(tipoDoc)) {
      this.error = 'Para valija diplomática use Pasaporte (PAS) o IED.';
      return;
    }
    this.loading = true;
    this.consultas.checkDiplomatico(doc, tipoDoc).subscribe({
      next: (check) => {
        if (!check.ok) {
          this.loading = false;
          this.error = check.message || 'No habilitado para valija diplomática.';
          return;
        }
        this.sso.loginByCodigo('VALIJA').subscribe({
          next: (res) => {
            this.loading = false;
            this.seedNhDoc('VALIJA', doc, tipoDoc);
            const dest = this.sso.absoluteModuleUrl(
              res,
              '/portal/listener.html#/listener'
            );
            this.seedModuleToken(res.token, dest);
            this.openOceFrame(dest, 'VALIJA');
          },
          error: (err) => {
            this.loading = false;
            this.error = err?.message || 'No se pudo ingresar (VALIJA)';
          },
        });
      },
      error: () => {
        this.loading = false;
        this.error = 'No se pudo validar la valija diplomática.';
      },
    });
  }

  /**
   * Navegación full-page al módulo OCE (mismo patrón indexOce / Charter).
   * En localhost el iframe a /oce sin proxy caía al SPA login y mostraba “sesión expiró”.
   */
  private goToOceModule(
    res: { url: string; token: string },
    fallback: string,
    cod: string
  ): void {
    const dest = this.sso.absoluteModuleUrl(res, fallback);
    this.seedOceEntryCookies(dest, cod);
    this.seedModuleToken(res.token, dest);
    window.location.href = dest;
  }

  private seedModuleToken(token: string, href: string): void {
    if (!token) return;
    const expires = new Date(Date.now() + 8 * 60 * 60 * 1000).toUTCString();
    const isCharter = /oceCharter/i.test(href);
    const isPortal = /\/portal\//i.test(href) || /\/ingreso\//i.test(href);
    const paths = isCharter
      ? ['/', '/oce', '/oce/', '/oce/oceCharter', '/oce/oceCharter/']
      : isPortal
        ? [
            '/',
            '/portal',
            '/portal/',
            '/ingreso',
            '/ingreso/',
            '/oce',
            '/oce/',
          ]
        : ['/', '/oce', '/oce/', '/oce/oceImpExpNp', '/oce/oceImpExpNp/'];
    for (const path of paths) {
      document.cookie = `token=${encodeURIComponent(token)}; path=${path}; expires=${expires}; SameSite=Lax`;
    }
    sessionStorage.setItem('Auth-Token', token);
    localStorage.setItem('Auth-Token', token);
    sessionStorage.setItem('suma.token', token);
  }

  /**
   * Embed en iframe del hub (mismo origen vía proxy /sso|/oce).
   * Ops NH que necesitan token OCE siguen en goToOceModule (navegación completa).
   */
  openOceFrame(absoluteOrPath: string, cod = ''): void {
    const href = this.normalizeOceHref(absoluteOrPath);
    if (!href) {
      this.error = 'No se pudo resolver la URL del módulo.';
      return;
    }
    this.error = '';
    this.oceEmbedOpenedAt = Date.now();
    this.seedOceEntryCookies(href, cod);
    if (/registroUsuarioNotificacion/i.test(href) || cod === 'NOTIF') {
      this.seedNotifCookies();
    }
    // Ruta relativa → localhost:4200/sso/... (proxy) o mismo host en deploy.
    this.moduleHref = this.withCacheBust(href);
    this.moduleUrl = this.sanitizer.bypassSecurityTrustResourceUrl(this.moduleHref);
    this.navOpen = false;
    this.syncPortalView();
  }

  /** Cookie canal OPE7 como indexOce para registro notificación. */
  private seedNotifCookies(): void {
    const expires = new Date(Date.now() + 8 * 60 * 60 * 1000).toUTCString();
    for (const path of ['/', '/sso', '/sso/']) {
      document.cookie = `tipoOperador=OPE7; path=${path}; expires=${expires}; SameSite=Lax`;
      document.cookie = `typeUser=EXTERNO; path=${path}; expires=${expires}; SameSite=Lax`;
    }
  }

  clearOceFrame(): void {
    this.moduleUrl = null;
    this.moduleHref = '';
  }

  private normalizeOceHref(raw: string): string {
    return this.sso.toEmbedSrc(raw);
  }

  private withCacheBust(href: string): string {
    const hashAt = href.indexOf('#');
    const path = hashAt >= 0 ? href.slice(0, hashAt) : href;
    const hash = hashAt >= 0 ? href.slice(hashAt) : '';
    const join = path.includes('?') ? '&' : '?';
    return `${path}${join}_=${Date.now()}${hash}`;
  }

  /** Cookies / storage que OCE espera al entrar por código (mismo origen que el iframe). */
  private seedOceEntryCookies(href: string, cod: string): void {
    const expires = new Date(Date.now() + 8 * 60 * 60 * 1000).toUTCString();
    const isCharter = /oceCharter/i.test(href) || cod === 'CHARTER' || cod === 'REG_CHARTER';
    const isPortalMod =
      cod === 'VALIJA' ||
      cod === 'SOCORRO' ||
      /\/portal\//i.test(href) ||
      /valija/i.test(href) ||
      /socorro/i.test(href);
    const paths = isCharter
      ? ['/', '/oce', '/oce/', '/oce/oceCharter', '/oce/oceCharter/']
      : isPortalMod
        ? ['/', '/portal', '/portal/', '/ingreso', '/ingreso/', '/oce', '/oce/']
        : ['/', '/oce', '/oce/', '/oce/oceImpExpNp', '/oce/oceImpExpNp/'];
    for (const path of paths) {
      document.cookie = `tipoIngreso=2; path=${path}; expires=${expires}; SameSite=Lax`;
      if (isCharter) {
        document.cookie = `usuarioperfil=${encodeURIComponent('REG_CHARTER')}; path=${path}; expires=${expires}; SameSite=Lax`;
        document.cookie = `username=${encodeURIComponent('REG_CHARTER')}; path=${path}; expires=${expires}; SameSite=Lax`;
      }
      if (isPortalMod) {
        const perfil = cod === 'SOCORRO' ? 'SOCORRO' : cod === 'VALIJA' ? 'VALIJA' : cod || 'VALIJA';
        document.cookie = `usuarioperfil=${encodeURIComponent(perfil)}; path=${path}; expires=${expires}; SameSite=Lax`;
        document.cookie = `username=${encodeURIComponent(perfil)}; path=${path}; expires=${expires}; SameSite=Lax`;
      }
    }
  }

  onOceFrameLoad(ev: Event): void {
    const iframe = ev.target as HTMLIFrameElement;
    try {
      const href = iframe.contentWindow?.location?.href || '';
      if (!href || href === 'about:blank') return;

      // Cancelar/Enviar que cayó en portal home legacy dentro del iframe.
      if (
        /portal\/index\.html/i.test(href) &&
        /#\/home/i.test(href) &&
        Date.now() - this.oceEmbedOpenedAt >= 3500
      ) {
        this.returnFromOceModule();
        return;
      }

      // Embed intencional: notificación / portal valija / ingreso.
      if (
        /registroUsuarioNotificacion/i.test(href) ||
        /registroUsuarioNotificacion/i.test(this.moduleHref) ||
        /\/portal\//i.test(href) ||
        /\/portal\//i.test(this.moduleHref) ||
        /\/ingreso\//i.test(href) ||
        /valija-diplomatica/i.test(href)
      ) {
        return;
      }
      // Módulo OCE que rebotó al login/indexOce.
      if (
        /\/sso\/indexOce\.html/i.test(href) ||
        (/\/sso\/indexLogin\.html/i.test(href) && !/registroUsuarioNotificacion/i.test(href)) ||
        /#\/login(?:\/portal)?(?:\?|$)/i.test(href)
      ) {
        this.clearOceFrame();
        this.error =
          'No se pudo abrir el módulo OCE (sesión o URL). Intente de nuevo.';
        this.syncPortalView();
      }
    } catch {
      /* cross-origin: ok */
    }
  }

  /** Salida limpia de un módulo OCE embebido → cubos del hub. */
  private returnFromOceModule(): void {
    this.error = '';
    this.clearOceFrame();
    this.activeLeaf = null;
    this.activePanel = '';
    this.syncPortalView();
    this.syncHubUrl();
    if (!/\/hub/i.test(this.router.url)) {
      void this.router.navigateByUrl('/hub');
    }
  }

  /** Cancelar / Finalizar registro NP (OCE top → indexOce) → login Angular nuevo. */
  private exitOceToLogin(): void {
    this.error = '';
    this.clearOceFrame();
    this.activeLeaf = null;
    this.activePanel = '';
    this.activeSection = null;
    // Navegación dura: mismo efecto que el top.location del OCE legacy.
    window.location.assign('/login');
  }

  submitOpsPanel(): void {
    const p = this.activePanel;
    if (p === 'imp-dims') return this.enterCodigo('DIMS', '/oce/oceImpExpNp');
    if (p === 'exp-nh') return this.enterCodigo('NH', '/oce/oceImpExpNp');
    if (p === 'imp-oca' || p === 'exp-oca') return this.enterOca();
    if (p === 'imp-print' || p === 'exp-print') {
      if (!this.form['nroDoc']?.trim() || !this.form['nroId']?.trim()) {
        this.error = 'Complete número de documento e identificación.';
        return;
      }
      return this.enterCodigo('NH', '/oce/oceImpExpNp', false);
    }
    if (p === 'imp-mmc' || p === 'exp-mmc') return this.enterCodigo('MMC', '/oce/oceImpExpNp');
    if (p === 'imp-air' || p === 'exp-air') return this.enterCodigo('CHARTER', '/oce/oceCharter');
    if (p === 'imp-valija' || p === 'exp-valija') return this.enterValija();
    if (p === 'imp-socorro' || p === 'exp-socorro') {
      const code = String(this.form['captcha'] || '').trim();
      if (!code) {
        this.error = 'Ingrese el código de verificación.';
        return;
      }
      this.loading = true;
      this.sso.validateCaptcha(this.captchaToken, code).subscribe({
        next: (ok) => {
          if (!ok) {
            this.loading = false;
            this.error = 'Código de verificación incorrecto';
            this.refreshCaptcha();
            return;
          }
          // indexOce: login/SOCORRO → /portal/listener.html#/listener/{token}
          this.sso.loginByCodigo('SOCORRO').subscribe({
            next: (res) => {
              this.loading = false;
              const dest = this.sso.absoluteModuleUrl(
                res,
                '/portal/listener.html#/listener'
              );
              this.seedModuleToken(res.token, dest);
              this.openOceFrame(dest, 'SOCORRO');
            },
            error: (err) => {
              this.loading = false;
              const msg = String(err?.message || '');
              this.error = /usuario o contrase[nñ]a/i.test(msg)
                ? 'El servicio SOCORRO no está habilitado en este ambiente (usuario SSO). Pruebe en suma-test o contacte a soporte.'
                : msg || 'No se pudo ingresar a Envíos de socorro';
              this.refreshCaptcha();
            },
          });
        },
        error: () => {
          this.loading = false;
          this.error = 'No se pudo validar el captcha';
          this.refreshCaptcha();
        },
      });
      return;
    }
  }

  private formatFechaSso(raw: unknown): string {
    const dt = new Date(raw as string | number);
    if (Number.isNaN(dt.getTime())) return '—';
    const dia = dt.getDate() < 10 ? `0${dt.getDate()}` : String(dt.getDate());
    const mesNum = dt.getMonth() + 1;
    const mes = mesNum < 10 ? `0${mesNum}` : String(mesNum);
    return `${dia}/${mes}/${dt.getFullYear()}`;
  }

  private mapEstadoRows(list: any[]): EstadoOperadorRow[] {
    return (list || []).map((value) => {
      let observacion = '';
      if (value?.observacion != null && value?.observacion !== undefined) {
        observacion = String(value.observacion);
      } else if (Array.isArray(value?.consultaTipoSuspensionList)) {
        observacion = value.consultaTipoSuspensionList
          .map((v: any) => `- ${v?.observacion || ''}`.trim())
          .filter(Boolean)
          .join('\n');
      }
      return {
        tipoOperador: String(value?.tipoOperador || ''),
        estadoOperador: String(value?.estadoOperador || ''),
        fecha: this.formatFechaSso(value?.fecha),
        observacion,
      };
    });
  }

  private mapTramiteRows(list: any[]): TramiteRow[] {
    return (list || []).map((value) => {
      const actividades: TramiteActividad[] = [];
      if (Array.isArray(value?.actividades)) {
        value.actividades.forEach((a: any, i: number) => {
          actividades.push({
            nro: i + 1,
            titulo: String(a?.actividad?.valor || ''),
            observacion: String(a?.observacion || ''),
          });
        });
      }
      return {
        estado: String(value?.tarea?.estado || ''),
        observacion: String(value?.observacion || ''),
        actividades,
      };
    });
  }

  private pct(v: string): string {
    const t = String(v || '').trim();
    return t || '%';
  }

  /** Consultas públicas: misma lógica indexOce. */
  submitConsulta(): void {
    this.clearConsultaResults();
    const p = this.activePanel;
    const doc = String(this.form['documento'] || '').trim();
    const tipo = String(this.form['tipoDoc'] || '').trim();

    if (p === 'oce-estado') {
      if (!doc) {
        this.error = 'Ingrese el código de operador (número de documento).';
        return;
      }
      if (!tipo) {
        this.error = 'Seleccione el tipo de documento.';
        return;
      }
      this.loading = true;
      this.consultas.consultaEstadoOperador(doc, tipo).subscribe({
        next: (res) => {
          this.loading = false;
          if (!res?.success) {
            this.error = typeof res?.result === 'string' ? res.result : 'Sin resultados';
            return;
          }
          this.estadoRows = this.mapEstadoRows(Array.isArray(res.result) ? res.result : []);
          if (!this.estadoRows.length) this.error = 'Sin resultados para la consulta.';
        },
        error: () => {
          this.loading = false;
          this.error = 'No se pudo consultar el estado del operador.';
        },
      });
      return;
    }

    if (p === 'oce-datos') {
      const nit = String(this.form['documento'] || '').trim();
      const razon = String(this.form['razonsocial'] || '').trim();
      const tipOp = String(this.form['tipoOperador'] || '').trim();
      if ((nit || tipo) && !(nit && tipo)) {
        this.error = 'Complete número de documento y tipo de documento.';
        return;
      }
      if (!nit && !razon && !tipOp) {
        this.error = 'Seleccione el tipo de operador (o indique documento / razón social).';
        return;
      }
      const params = {
        nit: this.pct(nit),
        tipoDocumento: this.pct(tipo),
        razonsocial: this.pct(razon),
        pais: this.pct(this.form['pais'] || ''),
        departamento: this.pct(this.form['departamento'] || ''),
        municipio: String(this.form['municipio'] || '').trim() || '0',
        tipoOperador: this.pct(tipOp),
      };
      this.loading = true;
      this.consultas
        .openPdfReport(
          '/b-oce/rest/reportes/consultaExterna/datosGeneralesOperadoresExternosTodoPublico',
          params
        )
        .subscribe({
          next: () => (this.loading = false),
          error: () => {
            this.loading = false;
            this.error = 'No se pudo generar el reporte del operador.';
          },
        });
      return;
    }

    if (p === 'oce-medios') {
      const placa = String(this.form['placa'] || '').trim();
      if (!placa) {
        this.error = 'Debe introducir una placa.';
        return;
      }
      this.loading = true;
      this.consultas
        .openPdfReport('/b-oce/rest/reportes/consultaExterna/mediosTransportePlaca', {
          placa,
        })
        .subscribe({
          next: () => (this.loading = false),
          error: () => {
            this.loading = false;
            this.error = 'No se pudo generar el reporte de medios de transporte.';
          },
        });
      return;
    }

    if (p === 'oce-agencias') {
      const code = String(this.form['captcha'] || '').trim();
      if (!code) {
        this.error = 'Código de verificación es obligatorio.';
        return;
      }
      this.loading = true;
      this.sso.validateCaptcha(this.captchaToken, code).subscribe({
        next: (ok) => {
          if (!ok) {
            this.loading = false;
            this.error = 'El código de seguridad ingresado es incorrecto.';
            this.refreshCaptcha();
            return;
          }
          this.consultas
            .openPdfReport(
              '/b-oce/rest/reportes/consultaExterna/reporteOCEagenciaDespachantePortal',
              {}
            )
            .subscribe({
              next: () => {
                this.loading = false;
                this.refreshCaptcha();
              },
              error: () => {
                this.loading = false;
                this.error = 'No se pudo generar el reporte de agencias.';
                this.refreshCaptcha();
              },
            });
        },
        error: () => {
          this.loading = false;
          this.error = 'No se pudo validar el captcha';
          this.refreshCaptcha();
        },
      });
      return;
    }

    if (p === 'oce-tramite') {
      if (!doc) {
        this.error = 'Ingrese su código de Operador (Nro. CI o NIT).';
        return;
      }
      if (!tipo) {
        this.error = 'Seleccione el tipo de documento.';
        return;
      }
      this.loading = true;
      this.consultas.consultaTramiteRegistro(doc, tipo).subscribe({
        next: (res) => {
          this.loading = false;
          if (!res?.success) {
            this.error = typeof res?.result === 'string' ? res.result : 'Sin resultados';
            return;
          }
          this.tramiteRows = this.mapTramiteRows(Array.isArray(res.result) ? res.result : []);
          if (!this.tramiteRows.length) this.error = 'Sin trámites para el número ingresado.';
        },
        error: () => {
          this.loading = false;
          this.error = 'No se pudo consultar el trámite.';
        },
      });
      return;
    }

    if (p === 'con-dam' || p === 'con-dim') {
      const num = String(this.form['numero'] || '').trim();
      if (!num || !doc) {
        this.error = 'Complete número y documento del importador.';
        return;
      }
      if (!tipo) {
        this.error = 'Seleccione el tipo de documento.';
        return;
      }
      const captcha = this.getRecaptchaResponse();
      if (!captcha) {
        this.error = 'Por favor resuelva el captcha';
        return;
      }
      const body = {
        'data.num': num,
        'data.imp.numDoc': doc,
        'data.imp.codTipDoc': tipo,
        gRecaptchaResponse: captcha,
      };
      this.loading = true;
      const req =
        p === 'con-dam' ? this.consultas.consultaDam(body) : this.consultas.consultaDim(body);
      req.subscribe({
        next: (res) => {
          this.loading = false;
          this.resetRecaptcha();
          const rows = Array.isArray(res) ? res : [];
          if (!rows.length) {
            this.error = 'No se encontró resultados para la búsqueda';
            return;
          }
          if (p === 'con-dam') this.damRows = rows;
          else this.dimRows = rows;
        },
        error: () => {
          this.loading = false;
          this.resetRecaptcha();
          this.error = 'Error en Conexion, intente mas tarde';
        },
      });
      return;
    }

    if (p === 'con-prm') {
      const captcha = this.getRecaptchaResponse();
      if (!captcha) {
        this.error = 'Por favor resuelva el captcha';
        return;
      }
      this.loading = true;
      this.sso.loginByCodigo('DEP').subscribe({
        next: (res) => {
          this.loading = false;
          window.location.href = this.sso.absoluteModuleUrl(res, '/portal/listener.html#/listener');
        },
        error: () => {
          this.loading = false;
          this.resetRecaptcha();
          this.error = 'Error en Conexion, intente mas tarde!';
        },
      });
      return;
    }

    if (p === 'con-mic') {
      const num = String(this.form['numero'] || '').trim();
      if (!num) {
        this.error = 'Ingrese el número de MIC.';
        return;
      }
      this.loading = true;
      this.consultas.consultaMic(num).subscribe({
        next: (res) => {
          this.loading = false;
          if (res?.success != null) {
            this.micInfo = res;
            this.micNotFound = false;
          } else {
            this.micInfo = null;
            this.micNotFound = true;
          }
        },
        error: () => {
          this.loading = false;
          this.error = 'Error en Conexion, intente mas tarde';
        },
      });
    }
  }

  formatDateTime(raw: unknown): string {
    const dt = new Date(raw as string | number);
    if (Number.isNaN(dt.getTime())) return '—';
    const pad = (n: number) => (n < 10 ? `0${n}` : String(n));
    return `${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}/${dt.getFullYear()} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  }

  micOk(): boolean {
    const est = String(this.micInfo?.est || '');
    return est === 'AUTORIZADO' || est === 'CONCLUIDO';
  }

  micAlert(): boolean {
    const est = String(this.micInfo?.est || '');
    return est === 'REGISTRADO' || est === 'ANULADO' || est === 'OBSERVADO';
  }

  goLogin(): void {
    void this.router.navigateByUrl('/login');
  }

  /** Evita unused env warning if tree-shaken elsewhere */
  get envName(): string {
    return environment.environmentName || '';
  }
}
