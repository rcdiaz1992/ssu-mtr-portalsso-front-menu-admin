-- =============================================================================
-- Opción de cubo: "Gestor de contenido y ubicación de cubos"
-- open_mode = PORTAL_ROUTE → el portal abre /portal/menu-admin (sin iframe)
-- Roles sugeridos: OCE_SOPORTE / OCE_GESTIONUSUARIOS (ajustar según ambiente)
-- =============================================================================

SET client_encoding TO 'UTF8';

BEGIN;

-- Item (idempotente por code)
INSERT INTO sga_auth.menu_item (
  code, title, description, item_type, sort_order, icon, enabled, created_by
)
SELECT
  'portal.gestor-cubos',
  'Gestor de contenido y ubicación de cubos',
  'Administrar cubos, grupos, opciones y roles del menú V2',
  'OPTION',
  0,
  'layout',
  true,
  'MANUAL'
WHERE NOT EXISTS (
  SELECT 1 FROM sga_auth.menu_item WHERE code = 'portal.gestor-cubos'
);

-- Target nativo del portal
INSERT INTO sga_auth.menu_target (
  menu_item_id, module_id, path, open_mode, portal_route, created_by
)
SELECT mi.id, NULL, 'menu-admin', 'PORTAL_ROUTE', '/portal/menu-admin', 'MANUAL'
FROM sga_auth.menu_item mi
WHERE mi.code = 'portal.gestor-cubos'
ON CONFLICT (menu_item_id) DO UPDATE SET
  module_id = EXCLUDED.module_id,
  path = EXCLUDED.path,
  open_mode = EXCLUDED.open_mode,
  portal_route = EXCLUDED.portal_route,
  updated_at = now(),
  updated_by = 'MANUAL';

-- Ubicar en familia admin / primer grupo disponible (o crear grupo tools)
INSERT INTO sga_auth.menu_group (family_id, code, name, icon, sort_order, enabled, created_by)
SELECT f.id, 'admin-gestor', 'Gestor de menú', 'folder', 5, true, 'MANUAL'
FROM sga_auth.menu_family f
WHERE f.code = 'admin'
  AND NOT EXISTS (SELECT 1 FROM sga_auth.menu_group g WHERE g.code = 'admin-gestor');

INSERT INTO sga_auth.menu_group_item (group_id, menu_item_id, sort_order, created_by)
SELECT g.id, mi.id, 10, 'MANUAL'
FROM sga_auth.menu_group g
JOIN sga_auth.menu_item mi ON mi.code = 'portal.gestor-cubos'
WHERE g.code = 'admin-gestor'
ON CONFLICT (group_id, menu_item_id) DO NOTHING;

-- Roles que ven la opción
INSERT INTO sga_auth.role_menu_item (role_id, menu_item_id, created_by)
SELECT r.id, mi.id, 'MANUAL'
FROM sga_auth.roles r
JOIN sga_auth.menu_item mi ON mi.code = 'portal.gestor-cubos'
WHERE r.nombre_role IN ('OCE_SOPORTE', 'OCE_GESTIONUSUARIOS')
  AND COALESCE(r.disabled, false) = false
ON CONFLICT (role_id, menu_item_id) DO NOTHING;

COMMIT;
