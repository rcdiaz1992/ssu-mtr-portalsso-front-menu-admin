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
  name: string;
  familyId: string;
  familyName: string;
  color: string;
  options: MenuV2OptionRef[];
  /** Opciones visibles con permiso SSO. */
  available: number;
}

export interface MenuV2Family {
  id: string;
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

const FAMILY_COLORS = [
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
];

/** Lucide (bosquejo) → Tabler Icons del portal. */
const ICON_MAP: Record<string, string> = {
  'file-input': 'ti ti-file-import',
  plane: 'ti ti-plane',
  'plane-takeoff': 'ti ti-plane-departure',
  truck: 'ti ti-truck',
  warehouse: 'ti ti-building-warehouse',
  'scan-eye': 'ti ti-eye',
  'file-search': 'ti ti-file-search',
  'book-open': 'ti ti-book',
  factory: 'ti ti-building-factory-2',
  'building-2': 'ti ti-building',
  landmark: 'ti ti-building-bank',
  'pen-tool': 'ti ti-pencil',
  sparkles: 'ti ti-sparkles',
  star: 'ti ti-star',
  settings: 'ti ti-settings',
  'credit-card': 'ti ti-credit-card',
};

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

/** Color de acento por índice (V1 cubos / V2 familias). */
export function menuCubeColor(index: number): string {
  return colorOf(index);
}

export function menuV2IconClass(icon?: string): string {
  if (!icon) return 'ti ti-layout-grid';
  return ICON_MAP[icon] || 'ti ti-layout-grid';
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
