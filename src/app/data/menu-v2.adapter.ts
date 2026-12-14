import { SsoMenuNode } from '../services/sso-auth.service';

export type MenuEdition = 'v1' | 'v2';

export interface MenuV2OptionRef {
  id: string;
  name: string;
  orden: number;
  /** Nodo real del SSO (permiso + URL). */
  node: SsoMenuNode | null;
}

export interface MenuV2MenuCard {
  id: string;
  /** PK sga_auth.menu_group (admin/reorder). */
  dbId?: number;
  name: string;
  familyId: string;
  familyName: string;
  color: string;
  /** Clave de icono del grupo (menu_group.icon). */
  icon?: string;
  options: MenuV2OptionRef[];
  /** Opciones visibles con permiso SSO. */
  available: number;
}

export interface MenuV2Family {
  id: string;
  /** PK sga_auth.menu_family (admin/reorder). */
  dbId?: number;
  name: string;
  desc: string;
  color: string;
  icon: string;
  menus: MenuV2MenuCard[];
  available: number;
}

/** Entrada de opción en el catálogo V2 (editar en assets/data/menu-v2-catalog.json). */
export interface MenuV2CatalogOption {
  /** Id estable del catálogo (no tiene que ser el id SSO). */
  id: string;
  /** Texto visible en V2; también sirve de match por título. */
  name: string;
  orden: number;
  /** Id numérico del nodo SSO (match preferido). */
  ssoId?: string | number;
  /** Alias de título SSO para match. */
  matchNames?: string[];
  /** Subcadena de la URL del módulo SSO. */
  matchUrl?: string;
}

export interface MenuV2Catalog {
  version: number;
  families: Array<{
    id: string;
    name: string;
    desc: string;
    color?: string;
    icon?: string;
    menus: Array<{
      id: string;
      name: string;
      icon?: string;
      options: MenuV2CatalogOption[];
    }>;
  }>;
}

export interface BuildMenuV2Options {
  /** Si false, no crea la familia «Otros» con huérfanos SSO. Default true. */
  showUnmappedAsOtros?: boolean;
}

/** Fallback si no hay acento de tema (tonos institucionales). */
/** Paleta de colores de cubos (menú admin + fallback V2). */
export const MENU_CUBE_PALETTE = [
  '#1f6fb2',
  '#0f7a6c',
  '#0e7490',
  '#7a5af0',
  '#c2410c',
  '#0369a1',
  '#0d9488',
  '#4d7c0f',
  '#4338ca',
  '#b91c1c',
  '#be185d',
  '#b45309',
  '#475569',
  '#15803d',
] as const;

const FAMILY_COLORS = MENU_CUBE_PALETTE;

/** Pasos de matiz alrededor del acento (cubos distintos pero misma familia). */
const HUE_STEPS = [0, 28, 56, 84, 112, 148, 188, 220, 252, 288, 318, 340];

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return [h * 360, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + hue / 30) % 12;
    const c = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * Math.min(1, Math.max(0, c)));
  };
  const to = (v: number) => v.toString(16).padStart(2, '0');
  return `#${to(f(0))}${to(f(8))}${to(f(4))}`;
}

/** Variante armónica del acento para el cubo `index` (misma tonalidad / familia). */
function accentHarmonic(accentHex: string, index: number): string {
  try {
    const [r, g, b] = hexToRgb(accentHex);
    let [h, s, l] = rgbToHsl(r, g, b);
    // Neutro / gris: subir saturación para que los cubos se distingan.
    if (s < 0.12) {
      s = 0.42;
      h = 210;
    }
    const step = HUE_STEPS[index % HUE_STEPS.length];
    const hue = (h + step) % 360;
    const sat = Math.min(0.82, Math.max(0.38, s * 0.92 + 0.08));
    // Íconos legibles sobre cards oscuras/claras
    const lit = Math.min(0.58, Math.max(0.36, l < 0.35 ? 0.48 : l > 0.62 ? 0.45 : l));
    return hslToHex(hue, sat, lit);
  } catch {
    return FAMILY_COLORS[index % FAMILY_COLORS.length];
  }
}

/** Lucide (catálogo / BD) → Tabler Icons del portal. */
const ICON_MAP: Record<string, string> = {
  box: 'ti ti-box',
  folder: 'ti ti-folder',
  'folder-open': 'ti ti-folder-open',
  'file-input': 'ti ti-file-import',
  'file-up': 'ti ti-upload',
  'file-output': 'ti ti-file-export',
  'file-minus': 'ti ti-file-minus',
  'file-text': 'ti ti-file-text',
  'file-search': 'ti ti-file-search',
  'file-signature': 'ti ti-file-certificate',
  'file-box': 'ti ti-package',
  plane: 'ti ti-plane',
  'plane-takeoff': 'ti ti-plane-departure',
  'plane-landing': 'ti ti-plane-arrival',
  truck: 'ti ti-truck',
  warehouse: 'ti ti-building-warehouse',
  'scan-eye': 'ti ti-eye',
  'scan-line': 'ti ti-scan',
  'book-open': 'ti ti-book',
  'book-marked': 'ti ti-bookmark',
  factory: 'ti ti-building-factory-2',
  'building-2': 'ti ti-building',
  landmark: 'ti ti-building-bank',
  'pen-tool': 'ti ti-pencil',
  sparkles: 'ti ti-sparkles',
  star: 'ti ti-star',
  settings: 'ti ti-settings',
  'credit-card': 'ti ti-credit-card',
  users: 'ti ti-users',
  'users-round': 'ti ti-users',
  'user-check': 'ti ti-user-check',
  'user-cog': 'ti ti-user-cog',
  'id-card': 'ti ti-id',
  shield: 'ti ti-shield',
  'shield-check': 'ti ti-shield-check',
  'shield-alert': 'ti ti-shield-exclamation',
  briefcase: 'ti ti-briefcase',
  receipt: 'ti ti-receipt',
  upload: 'ti ti-upload',
  mail: 'ti ti-mail',
  'mail-warning': 'ti ti-mail-exclamation',
  'calendar-days': 'ti ti-calendar',
  'log-out': 'ti ti-logout',
  'log-in': 'ti ti-login',
  'life-buoy': 'ti ti-lifebuoy',
  container: 'ti ti-container',
  'clipboard-check': 'ti ti-clipboard-check',
  'clipboard-list': 'ti ti-clipboard-list',
  'clipboard-pen': 'ti ti-clipboard',
  boxes: 'ti ti-boxes',
  package: 'ti ti-package',
  'package-plus': 'ti ti-package',
  'alert-triangle': 'ti ti-alert-triangle',
  anchor: 'ti ti-anchor',
  'badge-check': 'ti ti-circle-check',
  'bar-chart-3': 'ti ti-chart-bar',
  'bell-ring': 'ti ti-bell',
  calculator: 'ti ti-calculator',
  car: 'ti ti-car',
  clock: 'ti ti-clock',
  coins: 'ti ti-coins',
  'door-open': 'ti ti-door',
  flag: 'ti ti-flag',
  gauge: 'ti ti-gauge',
  gavel: 'ti ti-hammer',
  inbox: 'ti ti-inbox',
  'key-round': 'ti ti-key',
  'list-checks': 'ti ti-list-check',
  'message-square-text': 'ti ti-message',
  'pie-chart': 'ti ti-chart-pie',
  route: 'ti ti-route',
  scale: 'ti ti-scale',
  'send-to-back': 'ti ti-layers-subtract',
  ship: 'ti ti-ship',
  'shopping-bag': 'ti ti-shopping-bag',
  'sliders-horizontal': 'ti ti-adjustments-horizontal',
  vote: 'ti ti-checkbox',
  zap: 'ti ti-bolt',
  'layout-grid': 'ti ti-layout-grid',
};

/** Paleta de iconos existentes (clave BD = lucide → clase Tabler). */
export const MENU_CUBE_ICON_PALETTE: ReadonlyArray<{ id: string; cls: string }> = Object.keys(ICON_MAP)
  .sort((a, b) => a.localeCompare(b))
  .map((id) => ({ id, cls: ICON_MAP[id] }));

function norm(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function flattenLeaves(nodes: SsoMenuNode[], acc: SsoMenuNode[] = []): SsoMenuNode[] {
  for (const n of nodes) {
    if (!n.opciones?.length) {
      if (n.url || n.id) acc.push(n);
    } else {
      flattenLeaves(n.opciones, acc);
    }
  }
  return acc;
}

function colorOf(index: number, explicit?: string): string {
  if (explicit) return explicit;
  return FAMILY_COLORS[index % FAMILY_COLORS.length];
}

/**
 * Color de acento por índice (V1 cubos / V2 familias).
 * Con `accentHex` (picker de tema) genera variantes de la misma tonalidad.
 */
export function menuCubeColor(index: number, accentHex?: string): string {
  if (accentHex) return accentHarmonic(accentHex, index);
  return colorOf(index);
}

/** Reaplica colores de familias V2 según el acento actual del tema. */
export function retintMenuV2Families(
  families: MenuV2Family[],
  accentHex: string
): MenuV2Family[] {
  return families.map((f, i) => {
    const color = menuCubeColor(i, accentHex);
    return {
      ...f,
      color,
      menus: f.menus.map((m) => ({ ...m, color })),
    };
  });
}

/** Payload crudo de GET /rest/menu/portal/{token}?edition=v2. */
interface PortalMenuV2ApiNode {
  id?: number | string;
  orden?: number | string;
  titulo?: string;
  descripcion?: string;
  url?: string;
}

interface PortalMenuV2ApiOption {
  id?: string | number;
  name?: string;
  orden?: number | string;
  node?: PortalMenuV2ApiNode | null;
}

interface PortalMenuV2ApiMenu {
  id?: string;
  dbId?: number | string;
  name?: string;
  familyId?: string;
  familyName?: string;
  color?: string;
  icon?: string;
  options?: PortalMenuV2ApiOption[];
}

interface PortalMenuV2ApiFamily {
  id?: string;
  dbId?: number | string;
  name?: string;
  desc?: string;
  color?: string;
  icon?: string;
  menus?: PortalMenuV2ApiMenu[];
}

interface PortalMenuV2ApiResponse {
  families?: PortalMenuV2ApiFamily[];
}

/**
 * Normaliza la respuesta de GET /rest/menu/portal/{token}?edition=v2
 * al shape MenuV2Family que usa el portal.
 */
export function mapPortalMenuV2FromApi(raw: unknown): MenuV2Family[] {
  const root = raw as PortalMenuV2ApiResponse | null;
  if (!root || !Array.isArray(root.families)) return [];
  return root.families
    .map((fam): MenuV2Family | null => {
      const id = String(fam.id || '');
      if (!id) return null;
      const menusRaw = Array.isArray(fam.menus) ? fam.menus : [];
      const menus: MenuV2MenuCard[] = menusRaw
        .map((menu): MenuV2MenuCard | null => {
          const menuId = String(menu.id || '');
          if (!menuId) return null;
          const optionsRaw = Array.isArray(menu.options) ? menu.options : [];
          const options: MenuV2OptionRef[] = optionsRaw
            .map((opt): MenuV2OptionRef | null => {
              const nodeRaw = opt.node;
              if (!nodeRaw) return null;
              const nodeId = Number(nodeRaw.id);
              if (!Number.isFinite(nodeId)) return null;
              const node: SsoMenuNode = {
                id: nodeId,
                orden: Number(nodeRaw.orden) || 0,
                titulo: String(nodeRaw.titulo || opt.name || ''),
                descripcion: String(nodeRaw.descripcion || ''),
                url: String(nodeRaw.url || ''),
                opciones: [],
              };
              return {
                id: String(opt.id || nodeId),
                name: String(opt.name || node.titulo),
                orden: Number(opt.orden) || node.orden,
                node,
              };
            })
            .filter((o): o is MenuV2OptionRef => !!o)
            .sort((a, b) => a.orden - b.orden);
          const menuDbId = Number(menu.dbId);
          return {
            id: menuId,
            dbId: Number.isFinite(menuDbId) ? menuDbId : undefined,
            name: String(menu.name || menuId),
            familyId: String(menu.familyId || id),
            familyName: String(menu.familyName || fam.name || ''),
            color: String(menu.color || fam.color || '#1f6fb2'),
            icon: String(menu.icon || 'folder'),
            options,
            available: options.length,
          };
        })
        .filter((m): m is MenuV2MenuCard => !!m && m.available > 0);
      const available = menus.reduce((n, m) => n + m.available, 0);
      if (!available) return null;
      const famDbId = Number(fam.dbId);
      return {
        id,
        dbId: Number.isFinite(famDbId) ? famDbId : undefined,
        name: String(fam.name || id),
        desc: String(fam.desc || ''),
        color: String(fam.color || '#1f6fb2'),
        icon: String(fam.icon || ''),
        menus,
        available,
      };
    })
    .filter((f): f is MenuV2Family => !!f);
}

export function menuV2IconClass(icon?: string): string {
  const raw = String(icon || '').trim();
  if (!raw) return 'ti ti-layout-grid';
  if (/^ti\s+ti-/i.test(raw) || raw.startsWith('ti-')) {
    return raw.startsWith('ti ') ? raw : `ti ${raw}`;
  }
  return ICON_MAP[raw] || (raw ? `ti ti-${raw}` : 'ti ti-layout-grid');
}

/**
 * Arma la vista V2 (familias del catálogo) filtrada por lo que
 * realmente devolvió el SSO. No altera `menus` originales.
 *
 * Catálogo editable: `src/assets/data/menu-v2-catalog.json`
 * Guía: `src/app/config/menu/README.md`
 */
export function buildMenuV2View(
  menus: SsoMenuNode[],
  catalog: MenuV2Catalog | null,
  opts: BuildMenuV2Options = {},
): MenuV2Family[] {
  if (!catalog?.families?.length) {
    return fallbackFamiliesFromApi(menus);
  }

  const showUnmappedAsOtros = opts.showUnmappedAsOtros !== false;
  const leaves = flattenLeaves(menus);
  const byId = new Map<string, SsoMenuNode>();
  const byTitle = new Map<string, SsoMenuNode>();
  for (const leaf of leaves) {
    if (leaf.id) byId.set(String(leaf.id), leaf);
    const key = norm(leaf.titulo);
    if (key && !byTitle.has(key)) byTitle.set(key, leaf);
  }

  const resolve = (opt: MenuV2CatalogOption): SsoMenuNode | null => {
    if (opt.ssoId != null && String(opt.ssoId) !== '') {
      const bySso = byId.get(String(opt.ssoId));
      if (bySso) return bySso;
    }
    if (opt.id && byId.has(opt.id)) return byId.get(opt.id)!;

    const titles = [opt.name, ...(opt.matchNames || [])];
    for (const t of titles) {
      const key = norm(t);
      if (key && byTitle.has(key)) return byTitle.get(key)!;
    }

    if (opt.matchUrl) {
      const needle = String(opt.matchUrl).toLowerCase();
      const hit = leaves.find((l) => (l.url || '').toLowerCase().includes(needle));
      if (hit) return hit;
    }
    return null;
  };

  const out: MenuV2Family[] = [];
  catalog.families.forEach((fam, i) => {
    const color = colorOf(i, fam.color);
    const cards: MenuV2MenuCard[] = [];
    for (const menu of fam.menus) {
      const options: MenuV2OptionRef[] = menu.options
        .map((o) => ({
          id: o.id,
          name: o.name,
          orden: o.orden,
          node: resolve(o),
        }))
        .filter((o) => !!o.node)
        .sort((a, b) => a.orden - b.orden || a.name.localeCompare(b.name, 'es'));
      if (!options.length) continue;
      cards.push({
        id: menu.id,
        name: menu.name,
        familyId: fam.id,
        familyName: fam.name,
        color,
        icon: menu.icon || 'folder',
        options,
        available: options.length,
      });
    }
    if (!cards.length) return;
    out.push({
      id: fam.id,
      name: fam.name,
      desc: fam.desc || cards.map((c) => c.name).slice(0, 3).join(', ') + (cards.length > 3 ? '…' : ''),
      color,
      icon: fam.icon || '',
      menus: cards,
      available: cards.reduce((n, m) => n + m.available, 0),
    });
  });

  if (!showUnmappedAsOtros) return out;

  // Opciones SSO no clasificadas en el catálogo
  const claimed = new Set<number>();
  for (const f of out) {
    for (const m of f.menus) {
      for (const o of m.options) {
        if (o.node?.id) claimed.add(o.node.id);
      }
    }
  }
  const orphans = leaves.filter((l) => l.id && !claimed.has(l.id));
  if (orphans.length) {
    out.push({
      id: 'otros',
      name: 'Otros (según sesión)',
      desc: 'Opciones del SSO no mapeadas en el catálogo V2',
      color: colorOf(out.length),
      icon: 'settings',
      menus: [
        {
          id: 'otros-menu',
          name: 'Disponibles',
          familyId: 'otros',
          familyName: 'Otros',
          color: colorOf(out.length),
          options: orphans.map((n, i) => ({
            id: String(n.id),
            name: n.titulo,
            orden: n.orden || i,
            node: n,
          })),
          available: orphans.length,
        },
      ],
      available: orphans.length,
    });
  }

  return out;
}

/** Fallback V2 si no hay catálogo: una familia por cubo raíz del API. */
function fallbackFamiliesFromApi(menus: SsoMenuNode[]): MenuV2Family[] {
  return menus.map((root, i) => {
    const color = colorOf(i);
    const leaves = flattenLeaves([root]);
    return {
      id: String(root.id || i),
      name: root.titulo,
      desc: root.descripcion,
      color,
      icon: '',
      menus: [
        {
          id: String(root.id || i),
          name: root.titulo,
          familyId: String(root.id || i),
          familyName: root.titulo,
          color,
          options: leaves.map((n) => ({
            id: String(n.id),
            name: n.titulo,
            orden: n.orden,
            node: n,
          })),
          available: leaves.length,
        },
      ],
      available: leaves.length,
    };
  });
}
