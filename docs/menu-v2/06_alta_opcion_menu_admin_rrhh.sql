-- =============================================================================
-- Alta opción "Gestor de menú / menu-admin" + permiso rol RRHH
-- Dual-write: V1 (legacy) + V2 (portal) — convivencia
-- Ambiente: bds01 / esquema sga_auth
-- =============================================================================
-- Orden:
--  V1  1) menus
--  V1  2) menu_opciones (colgar bajo mismo padre que gestionRoles / 132)
--  V1  3) modulo_role_menu → RRHH
--  V2  4) menu_item (+ legacy_menu_id = menus.id)
--  V2  5) menu_target PORTAL_ROUTE → /portal/menu-admin
--  V2  6) árbol family/group/group_item
--  V2  7) role_menu_item → RRHH
--  --  8) verificación V1 + V2
--
-- Nota: V2 abre con PORTAL_ROUTE → /portal/menu-admin.
--       V1 arma %ip+sso_admin+/menu-admin/… ; el front intercepta el path
--       menu-admin (PORTAL_NATIVE_ROUTES) y navega al mismo shell Angular.
--       menus.url DEBE ser exactamente 'menu-admin' (clave del mapa FE).
-- =============================================================================

SET client_encoding TO 'UTF8';
BEGIN;

-- -----------------------------------------------------------------------------
-- 0) Compartido — verificar rol RRHH
-- -----------------------------------------------------------------------------
SELECT id, nombre_role, descripcion, disabled
FROM sga_auth.roles
WHERE nombre_role = 'RRHH';
-- => si no hay filas, abortar

-- =============================================================================
-- BLOQUE V1 (tablas legacy: menus / menu_opciones / modulo_role_menu)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- V1-1) Crear opción legacy en menus
--      url = 'menu-admin' (identificador; el portal nuevo no usa esta URL)
-- -----------------------------------------------------------------------------
INSERT INTO sga_auth.menus (
  disabled, version, created_at, created_by, descripcion, titulo, url, orden
)
SELECT
  false,
  0,
  now(),
  'MANUAL',
  'Administrar cubos, grupos, opciones y roles del menú V2',
  'Gestor de contenido y ubicación de cubos',
  'menu-admin',
  0
WHERE NOT EXISTS (
  SELECT 1
  FROM sga_auth.menus
  WHERE url = 'menu-admin'
    AND titulo = 'Gestor de contenido y ubicación de cubos'
);

-- Guardar id V1 (consultar)
SELECT id AS v1_menu_id, titulo, url
FROM sga_auth.menus
WHERE url = 'menu-admin'
  AND titulo = 'Gestor de contenido y ubicación de cubos';

-- -----------------------------------------------------------------------------
-- V1-2) Ubicar en árbol legacy (menu_opciones)
--      Mismo padre que la opción 132 (Asignación de roles / gestionRoles),
--      si existe esa relación en el ambiente.
-- -----------------------------------------------------------------------------
INSERT INTO sga_auth.menu_opciones (menu_id, opcion_id)
SELECT DISTINCT mo.menu_id, m_new.id
FROM sga_auth.menu_opciones mo
JOIN sga_auth.menus m_new
  ON m_new.url = 'menu-admin'
 AND m_new.titulo = 'Gestor de contenido y ubicación de cubos'
WHERE mo.opcion_id = 132
  AND NOT EXISTS (
    SELECT 1
    FROM sga_auth.menu_opciones x
    WHERE x.menu_id = mo.menu_id
      AND x.opcion_id = m_new.id
  );

-- Si 132 no tiene padre en este ambiente, el INSERT no inserta filas
-- (la opción V1 igual queda creada; solo no cuelga de un menú padre).

-- -----------------------------------------------------------------------------
-- V1-3) Permiso rol ↔ opción V1 (modulo_role_menu)
--      Módulo: sso_admin (herramienta de administración SSO/portal)
-- -----------------------------------------------------------------------------
INSERT INTO sga_auth.modulo_role_menu (menu_id, modulo_id, role_id)
SELECT m.id, mod.id, r.id
FROM sga_auth.menus m
JOIN sga_auth.roles r ON r.nombre_role = 'RRHH' AND COALESCE(r.disabled, false) = false
JOIN sga_auth.modulos mod ON mod.codigo = 'sso_admin'
WHERE m.url = 'menu-admin'
  AND m.titulo = 'Gestor de contenido y ubicación de cubos'
ON CONFLICT DO NOTHING;

-- =============================================================================
-- BLOQUE V2 (tablas nuevas: menu_item / target / árbol / role_menu_item)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- V2-4) Crear opción menu_item y enlazar con V1 (legacy_menu_id)
-- -----------------------------------------------------------------------------
INSERT INTO sga_auth.menu_item (
  code, title, description, item_type, sort_order, icon, enabled,
  legacy_menu_id, created_by
)
SELECT
  'portal.gestor-cubos',
  'Gestor de contenido y ubicación de cubos',
  'Administrar cubos, grupos, opciones y roles del menú V2',
  'OPTION',
  0,
  'layout',
  true,
  m.id,
  'MANUAL'
FROM sga_auth.menus m
WHERE m.url = 'menu-admin'
  AND m.titulo = 'Gestor de contenido y ubicación de cubos'
  AND NOT EXISTS (
    SELECT 1 FROM sga_auth.menu_item WHERE code = 'portal.gestor-cubos'
  );

-- Si el item V2 ya existía (script 03/06 viejo), asegurar puente legacy_menu_id
UPDATE sga_auth.menu_item mi
SET legacy_menu_id = m.id,
    title = COALESCE(mi.title, m.titulo),
    description = COALESCE(mi.description, m.descripcion),
    updated_at = now(),
    updated_by = 'MANUAL'
FROM sga_auth.menus m
WHERE mi.code = 'portal.gestor-cubos'
  AND m.url = 'menu-admin'
  AND m.titulo = 'Gestor de contenido y ubicación de cubos'
  AND mi.legacy_menu_id IS DISTINCT FROM m.id;

-- -----------------------------------------------------------------------------
-- V2-5) Target de navegación portal (PORTAL_ROUTE)
-- -----------------------------------------------------------------------------
INSERT INTO sga_auth.menu_target (
  menu_item_id, module_id, path, open_mode, portal_route, created_by
)
SELECT mi.id, NULL, 'menu-admin', 'PORTAL_ROUTE', '/portal/menu-admin', 'MANUAL'
FROM sga_auth.menu_item mi
WHERE mi.code = 'portal.gestor-cubos'
ON CONFLICT (menu_item_id) DO UPDATE SET
  module_id    = EXCLUDED.module_id,
  path         = EXCLUDED.path,
  open_mode    = EXCLUDED.open_mode,
  portal_route = EXCLUDED.portal_route,
  updated_at   = now(),
  updated_by   = 'MANUAL';

-- -----------------------------------------------------------------------------
-- V2-6) Ubicar en árbol V2 (family → group → group_item)
-- -----------------------------------------------------------------------------
INSERT INTO sga_auth.menu_family (
  code, name, description, icon, color, sort_order, enabled, created_by
)
SELECT 'admin', 'Administración', 'Cubo administración', 'settings', '#334155', 90, true, 'MANUAL'
WHERE NOT EXISTS (
  SELECT 1 FROM sga_auth.menu_family WHERE code = 'admin'
);

INSERT INTO sga_auth.menu_group (
  family_id, code, name, icon, sort_order, enabled, created_by
)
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

-- -----------------------------------------------------------------------------
-- V2-7) Permiso rol ↔ opción V2 (role_menu_item)
-- -----------------------------------------------------------------------------
INSERT INTO sga_auth.role_menu_item (role_id, menu_item_id, created_by)
SELECT r.id, mi.id, 'MANUAL'
FROM sga_auth.roles r
JOIN sga_auth.menu_item mi ON mi.code = 'portal.gestor-cubos'
WHERE r.nombre_role = 'RRHH'
  AND COALESCE(r.disabled, false) = false
ON CONFLICT (role_id, menu_item_id) DO NOTHING;

COMMIT;

-- =============================================================================
-- 8) Verificación V1 + V2
-- =============================================================================

-- Puente V1 ↔ V2
SELECT
  m.id AS v1_menus_id,
  m.titulo AS v1_titulo,
  m.url AS v1_url,
  mi.id AS v2_item_id,
  mi.code AS v2_code,
  mi.legacy_menu_id,
  mt.open_mode,
  mt.portal_route
FROM sga_auth.menus m
LEFT JOIN sga_auth.menu_item mi ON mi.legacy_menu_id = m.id
LEFT JOIN sga_auth.menu_target mt ON mt.menu_item_id = mi.id
WHERE m.url = 'menu-admin'
  AND m.titulo = 'Gestor de contenido y ubicación de cubos';

-- V1: padre en menu_opciones
SELECT mo.menu_id AS padre_v1, p.titulo AS padre_titulo, mo.opcion_id AS hijo_v1, h.titulo AS hijo_titulo
FROM sga_auth.menu_opciones mo
JOIN sga_auth.menus h ON h.id = mo.opcion_id
LEFT JOIN sga_auth.menus p ON p.id = mo.menu_id
WHERE h.url = 'menu-admin'
  AND h.titulo = 'Gestor de contenido y ubicación de cubos';

-- V1: permiso RRHH
SELECT r.nombre_role, m.id AS menu_id, m.titulo, mod.codigo AS modulo, rm.modulo_id
FROM sga_auth.modulo_role_menu rm
JOIN sga_auth.roles r ON r.id = rm.role_id
JOIN sga_auth.menus m ON m.id = rm.menu_id
LEFT JOIN sga_auth.modulos mod ON mod.id = rm.modulo_id
WHERE r.nombre_role = 'RRHH'
  AND m.url = 'menu-admin';

-- V2: ubicación árbol
SELECT f.code AS family, g.code AS grupo, mi.code AS opcion, gi.sort_order
FROM sga_auth.menu_group_item gi
JOIN sga_auth.menu_group g ON g.id = gi.group_id
JOIN sga_auth.menu_family f ON f.id = g.family_id
JOIN sga_auth.menu_item mi ON mi.id = gi.menu_item_id
WHERE mi.code = 'portal.gestor-cubos';

-- V2: permiso RRHH
SELECT r.nombre_role, mi.code, mi.title
FROM sga_auth.role_menu_item rmi
JOIN sga_auth.roles r ON r.id = rmi.role_id
JOIN sga_auth.menu_item mi ON mi.id = rmi.menu_item_id
WHERE mi.code = 'portal.gestor-cubos'
  AND r.nombre_role = 'RRHH';
