/**
 * Opciones nativas del shell Angular (menu_target.open_mode = PORTAL_ROUTE).
 *
 * - V2: b-sso ya manda `portal://portal/menu-admin` → se resuelve directo.
 * - V1: credentialPortal arma `%ip`+módulo+`/<path>/`+código+token+rol;
 *   el <path> es menus.url (ej. menu-admin). Se detecta ese segmento y se
 *   navega al router; el resto de URLs sigue a iframe sin cambios.
 *
 * Agregar aquí cada nueva pantalla PORTAL_ROUTE (clave = path corto / menus.url).
 */
export const PORTAL_NATIVE_ROUTES: Readonly<Record<string, string>> = {
  'menu-admin': '/portal/menu-admin',
};

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Ruta Angular a navegar, o null si debe abrirse como módulo legacy (iframe). */
export function resolvePortalNativeRoute(rawUrl: string): string | null {
  const raw = String(rawUrl || '').trim();
  if (!raw || raw === 'null') return null;

  if (/^portal:\/\//i.test(raw)) {
    return '/' + raw.replace(/^portal:\/\//i, '').replace(/^\/+/, '');
  }

  for (const [pathKey, route] of Object.entries(PORTAL_NATIVE_ROUTES)) {
    const re = new RegExp(`(?:^|/)${escapeRegex(pathKey)}(?:/|$)`, 'i');
    if (re.test(raw)) {
      return route;
    }
  }
  return null;
}
