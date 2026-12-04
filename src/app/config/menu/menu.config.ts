import { MenuEdition } from '../../data/menu-v2.adapter';

/**
 * Configuración central del menú del portal (V1 / V2).
 *
 * - V1: árbol que viene del SSO (no requiere catálogo).
 * - V2: agrupa ese mismo árbol según el catálogo JSON.
 *
 * Para agregar opciones a V2 → editar el archivo indicado en `catalogUrl`
 * y seguir `src/app/config/menu/README.md`.
 */
export const MENU_CONFIG = {
  /** Edición inicial si el usuario no eligió ninguna. */
  defaultEdition: 'v1' as MenuEdition,

  /** Mostrar botones V1 / V2 en el home. */
  showEditionToggle: true,

  /**
   * true = V2 desde GET /rest/menu/portal/{token}?edition=v2 (tablas menu_*).
   * false = V2 desde catálogo JSON + match con credentialPortal (legacy).
   * Si la API falla, se usa el catálogo JSON como fallback.
   */
  useDbMenuV2: true,

  /**
   * Catálogo V2 (familias → menús → opciones).
   * Fallback local cuando useDbMenuV2 es false o la API no responde.
   */
  catalogUrl: 'assets/data/menu-v2-catalog.json',

  /**
   * Si true, opciones del SSO no mapeadas en el catálogo van a
   * la familia «Otros (según sesión)».
   */
  showUnmappedAsOtros: true,

  /** Clave localStorage de la preferencia V1/V2. */
  editionStorageKey: 'suma.menu.edition',
} as const;

export type MenuConfig = typeof MENU_CONFIG;
